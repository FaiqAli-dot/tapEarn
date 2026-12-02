import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import User from '../src/models/User.js';
import Payment from '../src/models/Payment.js';
import AdminPanelUser from '../src/models/AdminPanelUser.js';
import { bootstrapAdminPanelUser } from '../src/services/adminPanelService.js';

const TEST_BOOTSTRAP_USERNAME = 'testadmin-referral-payouts';
const TEST_BOOTSTRAP_PASSWORD = 'test-bootstrap-pass-referral-1';

let memoryServer;
let app;

function telegramAuthHeader(telegramId) {
  const token = signSessionToken({ telegramId: String(telegramId) });
  return { Authorization: `Bearer ${token}` };
}

async function panelLogin() {
  const res = await request(app)
    .post('/api/admin-panel/login')
    .send({
      username: TEST_BOOTSTRAP_USERNAME,
      password: TEST_BOOTSTRAP_PASSWORD
    });
  assert.equal(res.status, 200);
  return res.body.token;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-jwt-secret-admin-referral-payouts';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.ADMIN_TELEGRAM_IDS = '999';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = TEST_BOOTSTRAP_USERNAME;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = TEST_BOOTSTRAP_PASSWORD;

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('tapearn-admin-referral-payouts'));
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Payment.deleteMany({}),
    AdminPanelUser.deleteMany({})
  ]);
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = TEST_BOOTSTRAP_USERNAME;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = TEST_BOOTSTRAP_PASSWORD;
  await bootstrapAdminPanelUser();
});

describe('Admin panel Stars referral payouts', () => {
  it('lists pending Stars referral payouts with referrer wallet join', async () => {
    await User.create({
      telegramId: '7001',
      username: 'referrer_alice',
      firstName: 'Alice',
      walletAddress: 'EQTestWalletAlice123',
      walletConnected: true,
      walletVerified: true
    });
    await User.create({
      telegramId: '7002',
      username: 'buyer_bob',
      firstName: 'Bob',
      referrerId: '7001'
    });

    const confirmedAt = new Date(Date.now() - 22 * 24 * 60 * 60 * 1000);
    const payment = await Payment.create({
      userId: '7002',
      externalPaymentId: 'stars-ref-list-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      referrerId: '7001',
      referrerShareStars: 50,
      referrerShareStatus: 'PENDING',
      confirmedAt
    });

    const token = await panelLogin();
    const res = await request(app)
      .get('/api/admin-panel/referral-payouts')
      .set({ Authorization: `Bearer ${token}` });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.length, 1);

    const row = res.body.data[0];
    assert.equal(row.paymentId, String(payment._id));
    assert.equal(row.referrerTelegramId, '7001');
    assert.equal(row.referrerUsername, 'referrer_alice');
    assert.equal(row.referrerWalletAddress, 'EQTestWalletAlice123');
    assert.equal(row.referrerShareStars, 50);
    assert.equal(row.referrerShareStatus, 'PENDING');
    assert.equal(row.isCleared21Days, true);
    assert.ok(row.fragmentHoldEndsAt);
    assert.equal(row.settlementTxHash, null);
  });

  it('settles a pending payout with txHash and returns updated record', async () => {
    await User.create({
      telegramId: '7101',
      username: 'ref_settle',
      firstName: 'Ref',
      walletAddress: 'EQSettleWallet',
      walletVerified: true
    });

    const payment = await Payment.create({
      userId: '7102',
      externalPaymentId: 'stars-ref-settle-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      referrerId: '7101',
      referrerShareStars: 50,
      referrerShareStatus: 'PENDING',
      confirmedAt: new Date()
    });

    const token = await panelLogin();
    const bad = await request(app)
      .post(`/api/admin-panel/referral-payouts/${payment._id}/settle`)
      .set({ Authorization: `Bearer ${token}` })
      .send({ txHash: '   ' });
    assert.equal(bad.status, 400);

    const res = await request(app)
      .post(`/api/admin-panel/referral-payouts/${payment._id}/settle`)
      .set({ Authorization: `Bearer ${token}` })
      .send({ txHash: '  abc123testhash  ' });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.referrerShareStatus, 'SETTLED');
    assert.equal(res.body.data.settlementTxHash, 'abc123testhash');
    assert.ok(res.body.data.settledAt);
    assert.ok(res.body.data.explorerUrl?.includes('testnet.tonscan.org'));

    const stored = await Payment.findById(payment._id);
    assert.equal(stored.referrerShareStatus, 'SETTLED');
    assert.equal(stored.settlementTxHash, 'abc123testhash');
    assert.ok(stored.settledAt);
  });

  it('rejects unauthenticated and non-admin access with 401/403', async () => {
    const noAuth = await request(app).get('/api/admin-panel/referral-payouts');
    assert.equal(noAuth.status, 401);

    await User.create({
      telegramId: '111',
      username: 'normie',
      firstName: 'Norm'
    });

    const userDenied = await request(app)
      .get('/api/admin-panel/referral-payouts')
      .set(telegramAuthHeader('111'));
    assert.equal(userDenied.status, 403);

    const settleDenied = await request(app)
      .post('/api/admin-panel/referral-payouts/000000000000000000000001/settle')
      .set(telegramAuthHeader('111'))
      .send({ txHash: 'hash' });
    assert.equal(settleDenied.status, 403);
  });

  it('includes Stars referral payouts in referrer payment history', async () => {
    await User.create({
      telegramId: '7201',
      username: 'history_ref',
      firstName: 'Hist',
      walletAddress: 'EQHist',
      walletVerified: true
    });

    await Payment.create({
      userId: '7202',
      externalPaymentId: 'stars-ref-history-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      referrerId: '7201',
      referrerShareStars: 50,
      referrerShareStatus: 'PENDING',
      confirmedAt: new Date()
    });

    const history = await request(app)
      .get('/api/payments/history')
      .set(telegramAuthHeader('7201'));

    assert.equal(history.status, 200);
    assert.equal(history.body.data.starsReferralPayouts.length, 1);
    assert.equal(
      history.body.data.starsReferralPayouts[0].label,
      '50 Stars owed (pending settlement)'
    );
    assert.equal(history.body.data.starsReferralPayouts[0].status, 'PENDING');
  });
});
