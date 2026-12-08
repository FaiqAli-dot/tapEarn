import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import User from '../src/models/User.js';
import Payment from '../src/models/Payment.js';
import {
  maskWalletAddress,
  parseSettledPayoutsLimit
} from '../src/services/publicAffiliateTrustService.js';

let memoryServer;
let app;

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-jwt-secret-public-affiliate-trust';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  delete process.env.PUBLIC_TON_TREASURY_ADDRESS;
  delete process.env.YORZA_PUBLIC_TREASURY_ADDRESS;
  delete process.env.PUBLIC_TONVIEWER_BASE;

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('tapearn-public-affiliate-trust'));
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Payment.deleteMany({})]);
  delete process.env.PUBLIC_TON_TREASURY_ADDRESS;
  delete process.env.YORZA_PUBLIC_TREASURY_ADDRESS;
  delete process.env.PUBLIC_TONVIEWER_BASE;
});

describe('publicAffiliateTrust helpers', () => {
  it('masks wallets and clamps limit to 1–20', () => {
    assert.equal(maskWalletAddress('EQAbcdefghijklmnopqrstuvwxyz1234'), 'EQAb…1234');
    assert.equal(parseSettledPayoutsLimit('3'), 3);
    assert.equal(parseSettledPayoutsLimit('99'), 20);
    assert.equal(parseSettledPayoutsLimit('0'), 1);
    assert.equal(parseSettledPayoutsLimit('nope'), 20);
  });
});

describe('GET /api/public affiliate trust', () => {
  it('returns null treasury when unset and empty settled list', async () => {
    const res = await request(app).get('/api/public/config');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.treasuryAddress, null);
    assert.equal(res.body.data.treasuryExplorerUrl, null);

    const feed = await request(app).get('/api/public/settled-referral-payouts');
    assert.equal(feed.status, 200);
    assert.deepEqual(feed.body.data, []);
  });

  it('exposes configured treasury via PUBLIC_TON_TREASURY_ADDRESS', async () => {
    process.env.PUBLIC_TON_TREASURY_ADDRESS = 'EQPublicTreasuryWalletAddress0001';
    const res = await request(app).get('/api/public/config');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.treasuryAddress, 'EQPublicTreasuryWalletAddress0001');
    assert.match(res.body.data.treasuryExplorerUrl, /tonviewer\.com/);
    assert.match(res.body.data.treasuryExplorerUrl, /EQPublicTreasuryWalletAddress0001/);
  });

  it('lists only SETTLED payouts with masked wallet and no PII', async () => {
    await User.create({
      telegramId: '8001',
      username: 'secret_referrer',
      firstName: 'Secret',
      walletAddress: 'EQVerifiedAffiliateWalletAAAA',
      walletConnected: true,
      walletVerified: true
    });

    await Payment.create({
      userId: '8002',
      externalPaymentId: 'stars-public-settled-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      referrerId: '8001',
      referrerShareStars: 50,
      referrerShareStatus: 'SETTLED',
      settlementTxHash: 'public-settlement-hash-1',
      settledAt: new Date('2026-12-01T12:00:00.000Z'),
      confirmedAt: new Date('2026-11-01T12:00:00.000Z')
    });

    await Payment.create({
      userId: '8003',
      externalPaymentId: 'stars-public-pending-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      referrerId: '8001',
      referrerShareStars: 50,
      referrerShareStatus: 'PENDING',
      confirmedAt: new Date('2026-11-15T12:00:00.000Z')
    });

    const res = await request(app).get('/api/public/affiliate-trust?limit=10');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.settledPayouts.length, 1);

    const row = res.body.data.settledPayouts[0];
    assert.equal(row.maskedWallet, 'EQVe…AAAA');
    assert.equal(row.referrerShareStars, 50);
    assert.equal(row.amountLabel, '50 Stars in TON');
    assert.equal(row.settlementTxHash, 'public-settlement-hash-1');
    assert.match(row.explorerUrl, /tonviewer\.com\/transaction\/public-settlement-hash-1/);
    assert.ok(row.settledAt);

    const raw = JSON.stringify(res.body);
    assert.equal(raw.includes('8001'), false);
    assert.equal(raw.includes('8002'), false);
    assert.equal(raw.includes('secret_referrer'), false);
    assert.equal(raw.includes('EQVerifiedAffiliateWalletAAAA'), false);
  });

  it('does not require auth', async () => {
    const res = await request(app).get('/api/public/settled-referral-payouts?limit=5');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
  });
});
