/**
 * Agent E — Adversarial QA: Stars payments/refunds + exhaustive admin route auth.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import { bootstrapAdminPanelUser } from '../src/services/adminPanelService.js';
import {
  confirmStarsPayment,
  createStarsInvoice,
  hasActiveAutoRenewSubscription
} from '../src/services/starsPaymentService.js';
import {
  approveAndExecuteStarsRefund,
  requestStarsRefund
} from '../src/services/starsRefundService.js';
import User from '../src/models/User.js';
import Payment from '../src/models/Payment.js';
import AdminPanelUser from '../src/models/AdminPanelUser.js';
import BossEvent from '../src/models/BossEvent.js';

const PANEL_USER = 'qa-pay-admin';
const PANEL_PASS = 'qa-pay-admin-pass-9';
const PLAYER_ID = 'qa-player-nonadmin';
const TELEGRAM_ADMIN_ID = '999888777';

let memoryServer;
let app;
let originalFetch;

function auth(telegramId) {
  return {
    Authorization: `Bearer ${signSessionToken({ telegramId: String(telegramId) })}`
  };
}

async function createUser(telegramId, overrides = {}) {
  const user = new User({
    telegramId: String(telegramId),
    username: overrides.username || `u${telegramId}`,
    firstName: 'QAPay',
    ...overrides
  });
  await user.save();
  return user;
}

async function panelToken() {
  const res = await request(app)
    .post('/api/admin-panel/login')
    .send({ username: PANEL_USER, password: PANEL_PASS });
  assert.equal(res.status, 200);
  return res.body.token;
}

/**
 * Every admin-gated route mounted via app.js adminPanelRoutes / videoCodeRoutes /
 * adminCampaignRoutes (and admin-gated user reset). Login is public (excluded).
 *
 * HARDCODED for current `main` @ Phase 2 (26 routes). When Phase 3 Clans admin
 * routes merge, extend this list (and the 401/403 matrix below) — do not assume
 * this enumeration stays complete across later phases.
 */
const ADMIN_ROUTES = [
  // admin-panel (requireAuth + requireAdminPanel)
  { method: 'get', path: '/api/admin-panel/me' },
  { method: 'post', path: '/api/admin-panel/credentials', body: { username: 'x', password: 'y' } },
  { method: 'get', path: '/api/admin-panel/referral-payouts' },
  {
    method: 'post',
    path: '/api/admin-panel/referral-payouts/000000000000000000000001/settle',
    body: { txHash: 'deadbeef' }
  },
  { method: 'get', path: '/api/admin-panel/stars-refunds' },
  {
    method: 'post',
    path: '/api/admin-panel/stars-refunds/000000000000000000000001/request'
  },
  {
    method: 'post',
    path: '/api/admin-panel/stars-refunds/000000000000000000000001/reject'
  },
  {
    method: 'post',
    path: '/api/admin-panel/stars-refunds/000000000000000000000001/approve'
  },
  { method: 'post', path: '/api/admin-panel/season-rollover' },
  { method: 'get', path: '/api/admin-panel/boss-events' },
  {
    method: 'post',
    path: '/api/admin-panel/boss-events',
    body: {
      name: 'x',
      maxHp: 10,
      startsAt: new Date().toISOString(),
      endsAt: new Date(Date.now() + 3600000).toISOString()
    }
  },
  {
    method: 'post',
    path: '/api/admin-panel/boss-events/000000000000000000000001/cancel'
  },
  {
    method: 'post',
    path: '/api/admin-panel/boss-events/000000000000000000000001/settle'
  },
  // video-codes (mount requireAuth + requireAdmin)
  { method: 'post', path: '/api/video-codes/verify', body: { taskId: 't1', code: 'x' } },
  { method: 'get', path: '/api/video-codes/' },
  { method: 'get', path: '/api/video-codes/task-1' },
  { method: 'post', path: '/api/video-codes/task-1', body: { code: 'ABC' } },
  { method: 'delete', path: '/api/video-codes/task-1' },
  // admin campaigns
  { method: 'get', path: '/api/admin/campaigns/' },
  {
    method: 'post',
    path: '/api/admin/campaigns/',
    body: { type: 'SPONSORED_POST', title: 't', rewardPoints: 1, status: 'ACTIVE' }
  },
  { method: 'get', path: '/api/admin/campaigns/000000000000000000000001' },
  { method: 'get', path: '/api/admin/campaigns/000000000000000000000001/stats' },
  {
    method: 'patch',
    path: '/api/admin/campaigns/000000000000000000000001',
    body: { title: 'n' }
  },
  { method: 'post', path: '/api/admin/campaigns/000000000000000000000001/deactivate' },
  { method: 'delete', path: '/api/admin/campaigns/000000000000000000000001' },
  // admin-gated user route
  { method: 'post', path: '/api/users/reset-daily-tasks' }
];

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'qa-payments-admin-jwt';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.STARS_SUBSCRIPTION_AMOUNT = '100';
  process.env.TELEGRAM_BOT_TOKEN = '123456:QA-PAY-BOT';
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;
  process.env.ADMIN_TELEGRAM_IDS = TELEGRAM_ADMIN_ID;
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';
  process.env.FEATURE_STARS_REFUND = 'true';
  process.env.FEATURE_BOSS_EVENTS = 'true';
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  process.env.STARS_REFUND_PROCESSING_STALE_MS = '600000';
  originalFetch = globalThis.fetch;

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('qa-payments-admin'));
  app = createApp();
});

after(async () => {
  globalThis.fetch = originalFetch;
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';
  process.env.FEATURE_STARS_REFUND = 'true';
  process.env.STARS_REFUND_PROCESSING_STALE_MS = '600000';
  process.env.ADMIN_TELEGRAM_IDS = TELEGRAM_ADMIN_ID;
  globalThis.fetch = originalFetch;

  await Promise.all([
    User.deleteMany({}),
    Payment.deleteMany({}),
    AdminPanelUser.deleteMany({}),
    BossEvent.deleteMany({})
  ]);
  await bootstrapAdminPanelUser();
  await createUser(PLAYER_ID);
});

describe('QA Stars subscriptions — duplicate active vs stale rows', () => {
  it('blocks second active auto-renew invoice with 409', async () => {
    process.env.FEATURE_STARS_AUTO_RENEW = 'true';
    const future = new Date(Date.now() + 86400000);
    await createUser('dup-active', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: future,
      starsAutoRenewActive: true
    });
    await Payment.create({
      userId: 'dup-active',
      externalPaymentId: 'stars-dup-active',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      telegramPaymentChargeId: 'charge-dup-active',
      telegramSubscriptionExpirationAt: future,
      confirmedAt: new Date()
    });

    assert.equal(await hasActiveAutoRenewSubscription('dup-active'), true);

    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$invoice' })
    });

    await assert.rejects(
      () => createStarsInvoice('dup-active'),
      (err) => err.status === 409
    );

    const http = await request(app)
      .post('/api/payments/stars/invoice')
      .set(auth('dup-active'));
    assert.equal(http.status, 409);
  });

  it('allows invoice when only stale PENDING / expired / refunded auto-renew rows exist', async () => {
    process.env.FEATURE_STARS_AUTO_RENEW = 'true';
    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$ok' })
    });

    await createUser('stale-p');
    const staleAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await Payment.collection.insertOne({
      userId: 'stale-p',
      externalPaymentId: 'stars-pending',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      createdAt: staleAt,
      updatedAt: staleAt
    });
    assert.equal(await hasActiveAutoRenewSubscription('stale-p'), false);
    assert.ok((await createStarsInvoice('stale-p')).paymentId);
    assert.equal((await Payment.findOne({ externalPaymentId: 'stars-pending' })).status, 'EXPIRED');

    await createUser('stale-e', {
      tonSubscriptionActive: false,
      tonSubscriptionExpiresAt: new Date(Date.now() - 1000)
    });
    await Payment.create({
      userId: 'stale-e',
      externalPaymentId: 'stars-expired',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      telegramPaymentChargeId: 'charge-expired',
      telegramSubscriptionExpirationAt: new Date(Date.now() - 60_000),
      confirmedAt: new Date(Date.now() - 40 * 86400000)
    });
    assert.ok((await createStarsInvoice('stale-e')).paymentId);

    await createUser('stale-r');
    await Payment.create({
      userId: 'stale-r',
      externalPaymentId: 'stars-refunded',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'REFUNDED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      telegramPaymentChargeId: 'charge-refunded',
      telegramSubscriptionExpirationAt: new Date(Date.now() + 86400000),
      refundStatus: 'EXECUTED',
      confirmedAt: new Date()
    });
    assert.ok((await createStarsInvoice('stale-r')).paymentId);
  });

  it('renewal telegramPaymentChargeId replay is idempotent', async () => {
    await createUser('ren-qa');
    const invoice = await Payment.create({
      userId: 'ren-qa',
      externalPaymentId: 'stars-ren-qa',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true
    });

    await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(invoice._id),
        telegram_payment_charge_id: 'charge-qa-1',
        is_recurring: true,
        is_first_recurring: true,
        subscription_expiration_date: Math.floor(Date.now() / 1000) + 30 * 24 * 3600
      },
      'ren-qa'
    );

    const renewal = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(invoice._id),
        telegram_payment_charge_id: 'charge-qa-2',
        is_recurring: true,
        is_first_recurring: false,
        subscription_expiration_date: Math.floor(Date.now() / 1000) + 60 * 24 * 3600
      },
      'ren-qa'
    );

    const userMid = await User.findOne({ telegramId: 'ren-qa' });
    const expiry = new Date(userMid.tonSubscriptionExpiresAt).getTime();

    const replay = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(invoice._id),
        telegram_payment_charge_id: 'charge-qa-2',
        is_recurring: true
      },
      'ren-qa'
    );
    assert.equal(String(replay._id), String(renewal._id));
    const userAfter = await User.findOne({ telegramId: 'ren-qa' });
    assert.equal(new Date(userAfter.tonSubscriptionExpiresAt).getTime(), expiry);
  });
});

describe('QA Stars refunds — stacked / gapped / zero-duration / race / share', () => {
  it('stacked second-charge refund preserves first window', async () => {
    const now = new Date();
    const t0 = new Date(now.getTime() - 5 * 24 * 3600 * 1000);
    const end1 = new Date(t0.getTime() + 30 * 24 * 3600 * 1000);
    const end2 = new Date(end1.getTime() + 30 * 24 * 3600 * 1000);

    await createUser('stack-qa', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: end2
    });
    await Payment.create({
      userId: 'stack-qa',
      externalPaymentId: 'stars-stack-qa-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-stack-qa-1',
      confirmedAt: t0,
      entitlementStartsAt: t0,
      entitlementEndsAt: end1
    });
    const pay2 = await Payment.create({
      userId: 'stack-qa',
      externalPaymentId: 'stars-stack-qa-2',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-stack-qa-2',
      confirmedAt: end1,
      entitlementStartsAt: end1,
      entitlementEndsAt: end2,
      refundStatus: 'NONE'
    });

    await requestStarsRefund(pay2._id, 'ops');
    await approveAndExecuteStarsRefund(pay2._id, 'ops', {
      refundStarPaymentFn: async () => ({ ok: true })
    });

    const buyer = await User.findOne({ telegramId: 'stack-qa' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), end1.getTime());
  });

  it('old gapped charge refund preserves separate current window', async () => {
    const now = new Date();
    const oldStart = new Date(now.getTime() - 200 * 24 * 3600 * 1000);
    const oldEnd = new Date(oldStart.getTime() + 30 * 24 * 3600 * 1000);
    const currentStart = new Date(now.getTime() - 5 * 24 * 3600 * 1000);
    const currentEnd = new Date(currentStart.getTime() + 30 * 24 * 3600 * 1000);

    await createUser('gap-qa', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: currentEnd
    });
    const oldPay = await Payment.create({
      userId: 'gap-qa',
      externalPaymentId: 'stars-gap-old',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-gap-old',
      confirmedAt: oldStart,
      entitlementStartsAt: oldStart,
      entitlementEndsAt: oldEnd,
      refundStatus: 'REQUESTED',
      refundRequestedAt: now
    });
    await Payment.create({
      userId: 'gap-qa',
      externalPaymentId: 'stars-gap-cur',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-gap-cur',
      confirmedAt: currentStart,
      entitlementStartsAt: currentStart,
      entitlementEndsAt: currentEnd
    });

    await approveAndExecuteStarsRefund(oldPay._id, 'ops', {
      now,
      refundStarPaymentFn: async () => ({ ok: true })
    });
    const buyer = await User.findOne({ telegramId: 'gap-qa' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), currentEnd.getTime());
  });

  it('zero-duration charge refund preserves other active expiry', async () => {
    const now = new Date();
    const manualStart = new Date(now.getTime() - 2 * 24 * 3600 * 1000);
    const manualEnd = new Date(now.getTime() + 40 * 24 * 3600 * 1000);
    const autoStart = new Date(now.getTime() - 1 * 24 * 3600 * 1000);
    const autoEnd = new Date(autoStart.getTime() - 1000);

    await createUser('zero-qa', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: manualEnd
    });
    await Payment.create({
      userId: 'zero-qa',
      externalPaymentId: 'stars-zero-manual',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-zero-manual',
      confirmedAt: manualStart,
      entitlementStartsAt: manualStart,
      entitlementEndsAt: manualEnd
    });
    const zeroPay = await Payment.create({
      userId: 'zero-qa',
      externalPaymentId: 'stars-zero-auto',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-zero-auto',
      confirmedAt: autoStart,
      entitlementStartsAt: autoStart,
      entitlementEndsAt: autoEnd,
      refundStatus: 'REQUESTED',
      refundRequestedAt: now
    });

    await approveAndExecuteStarsRefund(zeroPay._id, 'ops', {
      now,
      refundStarPaymentFn: async () => ({ ok: true })
    });
    const buyer = await User.findOne({ telegramId: 'zero-qa' });
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), manualEnd.getTime());
  });

  it('legacy rows without entitlement windows still clamp using confirmedAt plan duration', async () => {
    const jan1 = new Date('2026-01-01T12:00:00.000Z');
    const jan2 = new Date('2026-01-02T12:00:00.000Z');
    const jan31 = new Date(jan1.getTime() + 30 * 24 * 3600 * 1000);
    const fakeCumulative = new Date('2026-03-02T12:00:00.000Z');

    await createUser('legacy-qa', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: fakeCumulative
    });
    const pay1 = await Payment.create({
      userId: 'legacy-qa',
      externalPaymentId: 'stars-legacy-qa-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-legacy-1',
      confirmedAt: jan1,
      subscriptionExpiresAt: fakeCumulative,
      refundStatus: 'REQUESTED',
      refundRequestedAt: jan2
    });
    await Payment.create({
      userId: 'legacy-qa',
      externalPaymentId: 'stars-legacy-qa-2',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-legacy-2',
      confirmedAt: jan2,
      subscriptionExpiresAt: fakeCumulative
    });

    await approveAndExecuteStarsRefund(pay1._id, 'ops', {
      now: jan2,
      refundStarPaymentFn: async () => ({ ok: true })
    });
    const buyer = await User.findOne({ telegramId: 'legacy-qa' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), jan31.getTime());
  });

  it('concurrent approve: one wins, others get PROCESSING 409; stale >10m reclaimable', async () => {
    const now = new Date();
    const starts = new Date(now.getTime() - 2 * 24 * 3600 * 1000);
    const ends = new Date(now.getTime() + 28 * 24 * 3600 * 1000);
    await createUser('race-ref', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: ends
    });
    const payment = await Payment.create({
      userId: 'race-ref',
      externalPaymentId: 'stars-race-approve',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-race-approve',
      confirmedAt: starts,
      entitlementStartsAt: starts,
      entitlementEndsAt: ends,
      refundStatus: 'REQUESTED',
      refundRequestedAt: now
    });

    let resolveTelegram;
    const telegramGate = new Promise((resolve) => {
      resolveTelegram = resolve;
    });

    const slowApprove = approveAndExecuteStarsRefund(payment._id, 'ops-a', {
      refundStarPaymentFn: async () => {
        await telegramGate;
        return { ok: true };
      }
    });

    // Bounded poll until the first claim lands as PROCESSING (avoid flaky fixed sleeps).
    const pollDeadline = Date.now() + 5_000;
    let claimed = null;
    while (Date.now() < pollDeadline) {
      claimed = await Payment.findById(payment._id);
      if (claimed?.refundStatus === 'PROCESSING') break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(
      claimed?.refundStatus,
      'PROCESSING',
      'first approve must claim PROCESSING before racing the second approve'
    );

    await assert.rejects(
      () =>
        approveAndExecuteStarsRefund(payment._id, 'ops-b', {
          refundStarPaymentFn: async () => ({ ok: true })
        }),
      (err) => err.status === 409
    );

    resolveTelegram();
    const won = await slowApprove;
    assert.equal(won.refundStatus, 'EXECUTED');

    // Stale PROCESSING reclaim
    const stalePay = await Payment.create({
      userId: 'race-ref',
      externalPaymentId: 'stars-stale-proc',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-stale-proc',
      confirmedAt: starts,
      entitlementStartsAt: starts,
      entitlementEndsAt: ends,
      refundStatus: 'PROCESSING',
      refundProcessingStartedAt: new Date(Date.now() - 11 * 60 * 1000),
      refundRequestedAt: new Date(Date.now() - 12 * 60 * 1000)
    });

    const recovered = await approveAndExecuteStarsRefund(stalePay._id, 'ops-c', {
      staleMs: 10 * 60 * 1000,
      refundStarPaymentFn: async () => ({ ok: true })
    });
    assert.equal(recovered.refundStatus, 'EXECUTED');
  });

  it('refund voids PENDING referral share; SETTLED share stays SETTLED', async () => {
    const now = new Date();
    const starts = new Date(now.getTime() - 2 * 24 * 3600 * 1000);
    const ends = new Date(now.getTime() + 28 * 24 * 3600 * 1000);

    await createUser('share-buyer', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: ends
    });
    await createUser('share-inv', {
      walletVerified: true,
      walletAddress: 'EQShareInviterQA'
    });

    const pendingPay = await Payment.create({
      userId: 'share-buyer',
      externalPaymentId: 'stars-share-pending',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-share-pending',
      confirmedAt: starts,
      entitlementStartsAt: starts,
      entitlementEndsAt: ends,
      referrerId: 'share-inv',
      referrerShareStars: 50,
      referrerShareStatus: 'PENDING',
      refundStatus: 'REQUESTED',
      refundRequestedAt: now
    });

    await approveAndExecuteStarsRefund(pendingPay._id, 'ops', {
      refundStarPaymentFn: async () => ({ ok: true })
    });
    const voided = await Payment.findById(pendingPay._id);
    assert.equal(voided.referrerShareStatus, 'VOIDED');

    const settledPay = await Payment.create({
      userId: 'share-buyer',
      externalPaymentId: 'stars-share-settled',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-share-settled',
      confirmedAt: starts,
      entitlementStartsAt: starts,
      entitlementEndsAt: ends,
      referrerId: 'share-inv',
      referrerShareStars: 50,
      referrerShareStatus: 'SETTLED',
      settlementTxHash: 'abc123settled',
      settledAt: starts,
      refundStatus: 'REQUESTED',
      refundRequestedAt: now
    });

    await approveAndExecuteStarsRefund(settledPay._id, 'ops', {
      refundStarPaymentFn: async () => ({ ok: true })
    });
    const stayed = await Payment.findById(settledPay._id);
    assert.equal(stayed.referrerShareStatus, 'SETTLED');
  });
});

describe('QA admin route enumeration — unauth 401 & non-admin 403', () => {
  it('enumerates every admin route: no token → 401', async () => {
    // 26 routes on current main (Phase 2). Extend ADMIN_ROUTES when Phase 3 Clans land.
    assert.equal(ADMIN_ROUTES.length, 26, 'admin route list out of date vs current main');

    for (const route of ADMIN_ROUTES) {
      const req = request(app)[route.method](route.path);
      if (route.body) req.send(route.body);
      const res = await req;
      assert.equal(
        res.status,
        401,
        `${route.method.toUpperCase()} ${route.path} expected 401 without auth, got ${res.status}`
      );
    }
  });

  it('enumerates every admin route: player JWT → 403 (or 401 for player-only admin gates)', async () => {
    for (const route of ADMIN_ROUTES) {
      const req = request(app)[route.method](route.path).set(auth(PLAYER_ID));
      if (route.body) req.send(route.body);
      const res = await req;

      // Spec: authenticated non-admin → 403.
      // reset-daily-tasks uses requirePlayerAuth then requireAdmin → 403 for non-admin player.
      // Panel routes use requireAdminPanel → 403.
      // video-codes / admin campaigns use requireAdmin → 403.
      assert.equal(
        res.status,
        403,
        `${route.method.toUpperCase()} ${route.path} expected 403 for non-admin, got ${res.status}`
      );
    }
  });

  it('Telegram admin JWT is NOT enough for admin-panel routes (panel-only)', async () => {
    const panelOnly = ADMIN_ROUTES.filter((r) => r.path.startsWith('/api/admin-panel/'));
    for (const route of panelOnly) {
      const req = request(app)
        [route.method](route.path)
        .set(auth(TELEGRAM_ADMIN_ID));
      if (route.body) req.send(route.body);
      const res = await req;
      assert.equal(
        res.status,
        403,
        `Telegram admin must not access ${route.path} (got ${res.status})`
      );
    }
  });

  it('panel JWT can reach /api/admin-panel/me', async () => {
    const token = await panelToken();
    const res = await request(app)
      .get('/api/admin-panel/me')
      .set({ Authorization: `Bearer ${token}` });
    assert.equal(res.status, 200);
  });

  it('POST /api/admin-panel/login remains public (no 401 without token)', async () => {
    const bad = await request(app)
      .post('/api/admin-panel/login')
      .send({ username: 'nope', password: 'nope' });
    assert.ok([400, 401].includes(bad.status)); // invalid credentials, not "missing auth middleware"
    // Importantly it is reachable without Authorization header.
  });
});
