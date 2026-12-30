/**
 * Phase 0 launch-fix coverage: Stars renewals, duplicate-sub block, refunds,
 * active-invitee milestones, referral velocity, wallet unique, VIDEO earn block.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import { ADMIN_PANEL_TOKEN_TYPE } from '../src/constants/adminPanel.js';
import { bootstrapAdminPanelUser } from '../src/services/adminPanelService.js';
import {
  confirmStarsPayment,
  createStarsInvoice,
  hasActiveAutoRenewSubscription
} from '../src/services/starsPaymentService.js';
import {
  approveAndExecuteStarsRefund,
  clampSubscriptionAfterRefund,
  handleReferralShareOnRefund,
  requestStarsRefund,
  voidPendingReferralShare
} from '../src/services/starsRefundService.js';
import { applyReferralOnSignup, checkReferralVelocity } from '../src/services/referralService.js';
import { maybeCreditActiveReferral } from '../src/services/referralMilestoneService.js';
import { processTapBatch, resetTapRateLimits } from '../src/services/clickService.js';
import { awardXp, xpRequiredForLevel } from '../src/services/xpService.js';
import User from '../src/models/User.js';
import Payment from '../src/models/Payment.js';
import Campaign from '../src/models/Campaign.js';
import PointTransaction from '../src/models/PointTransaction.js';
import AdminPanelUser from '../src/models/AdminPanelUser.js';

const PANEL_USER = 'phase0-admin';
const PANEL_PASS = 'phase0-admin-pass-9';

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
    firstName: 'P0',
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

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'phase0-jwt-secret';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.TAP_RATE_LIMIT_MAX = '1000';
  process.env.STARS_SUBSCRIPTION_AMOUNT = '100';
  process.env.TELEGRAM_BOT_TOKEN = '123456:PHASE0-BOT';
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';
  process.env.FEATURE_STARS_REFUND = 'true';
  process.env.FEATURE_REFERRAL_MILESTONES = 'true';
  process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'true';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';
  process.env.REFERRAL_VELOCITY_PER_HOUR = '3';
  process.env.REFERRAL_VELOCITY_PER_DAY = '10';

  originalFetch = globalThis.fetch;
  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('phase0'));
  app = createApp();
});

after(async () => {
  globalThis.fetch = originalFetch;
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  resetTapRateLimits();
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';
  process.env.FEATURE_STARS_REFUND = 'true';
  process.env.FEATURE_REFERRAL_MILESTONES = 'true';
  process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'true';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';
  process.env.REFERRAL_VELOCITY_PER_HOUR = '3';
  process.env.REFERRAL_VELOCITY_PER_DAY = '10';
  process.env.TELEGRAM_BOT_TOKEN = '123456:PHASE0-BOT';
  globalThis.fetch = originalFetch;

  await Promise.all([
    User.deleteMany({}),
    Payment.deleteMany({}),
    Campaign.deleteMany({}),
    PointTransaction.deleteMany({}),
    AdminPanelUser.deleteMany({})
  ]);
  await bootstrapAdminPanelUser();
});

describe('Stars renewals & duplicate subscription block', () => {
  it('renewal successful_payment with new charge id extends once; replay is idempotent', async () => {
    await createUser('ren-1');
    const invoice = await Payment.create({
      userId: 'ren-1',
      externalPaymentId: 'stars-ren-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true
    });

    const first = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(invoice._id),
        telegram_payment_charge_id: 'charge-ren-1',
        is_recurring: true,
        is_first_recurring: true,
        subscription_expiration_date: Math.floor(Date.now() / 1000) + 30 * 24 * 3600
      },
      'ren-1'
    );
    assert.equal(first.status, 'CONFIRMED');
    assert.equal(first.telegramPaymentChargeId, 'charge-ren-1');

    const userAfterFirst = await User.findOne({ telegramId: 'ren-1' });
    const expiry1 = new Date(userAfterFirst.tonSubscriptionExpiresAt).getTime();

    const renewal = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(invoice._id),
        telegram_payment_charge_id: 'charge-ren-2',
        is_recurring: true,
        is_first_recurring: false,
        subscription_expiration_date: Math.floor(Date.now() / 1000) + 60 * 24 * 3600
      },
      'ren-1'
    );
    assert.ok(String(renewal._id) !== String(invoice._id));
    assert.equal(renewal.telegramPaymentChargeId, 'charge-ren-2');
    assert.equal(renewal.parentInvoicePaymentId.toString(), String(invoice._id));

    const userAfterRenew = await User.findOne({ telegramId: 'ren-1' });
    const expiry2 = new Date(userAfterRenew.tonSubscriptionExpiresAt).getTime();
    assert.ok(expiry2 > expiry1);

    const replay = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(invoice._id),
        telegram_payment_charge_id: 'charge-ren-2',
        is_recurring: true
      },
      'ren-1'
    );
    assert.equal(String(replay._id), String(renewal._id));
    const userAfterReplay = await User.findOne({ telegramId: 'ren-1' });
    assert.equal(new Date(userAfterReplay.tonSubscriptionExpiresAt).getTime(), expiry2);

    assert.equal(
      await Payment.countDocuments({
        userId: 'ren-1',
        paymentKind: 'STARS_SUBSCRIPTION',
        status: 'CONFIRMED'
      }),
      2
    );
  });

  it('refuses a second auto-renew invoice while active CONFIRMED auto-renew (409)', async () => {
    process.env.FEATURE_STARS_AUTO_RENEW = 'true';
    const future = new Date(Date.now() + 86400000);
    await createUser('dup-1', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: future,
      starsAutoRenewActive: true
    });
    await Payment.create({
      userId: 'dup-1',
      externalPaymentId: 'stars-dup-existing',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      telegramPaymentChargeId: 'charge-dup-1',
      telegramSubscriptionExpirationAt: future,
      confirmedAt: new Date()
    });

    assert.equal(await hasActiveAutoRenewSubscription('dup-1'), true);

    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$invoice' })
    });

    await assert.rejects(
      () => createStarsInvoice('dup-1'),
      (err) => err.status === 409 && /already have an active auto-renewing/i.test(err.message)
    );

    const viaHttp = await request(app)
      .post('/api/payments/stars/invoice')
      .set(auth('dup-1'));
    assert.equal(viaHttp.status, 409);
    assert.match(viaHttp.body.error, /already have an active auto-renewing/i);
  });

  it('does not block on stale PENDING, expired CONFIRMED, or refunded auto-renew rows', async () => {
    process.env.FEATURE_STARS_AUTO_RENEW = 'true';
    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$invoice-ok' })
    });

    await createUser('stale-pending');
    const staleCreatedAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await Payment.collection.insertOne({
      userId: 'stale-pending',
      externalPaymentId: 'stars-pending-stale',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      createdAt: staleCreatedAt,
      updatedAt: staleCreatedAt
    });
    assert.equal(await hasActiveAutoRenewSubscription('stale-pending'), false);
    const okPending = await createStarsInvoice('stale-pending');
    assert.ok(okPending.paymentId);
    const expiredStale = await Payment.findOne({ externalPaymentId: 'stars-pending-stale' });
    assert.equal(expiredStale.status, 'EXPIRED');

    await createUser('expired-auto', {
      tonSubscriptionActive: false,
      tonSubscriptionExpiresAt: new Date(Date.now() - 1000)
    });
    await Payment.create({
      userId: 'expired-auto',
      externalPaymentId: 'stars-expired-auto',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      telegramPaymentChargeId: 'charge-expired-auto',
      telegramSubscriptionExpirationAt: new Date(Date.now() - 60_000),
      confirmedAt: new Date(Date.now() - 40 * 86400000)
    });
    assert.equal(await hasActiveAutoRenewSubscription('expired-auto'), false);
    const okExpired = await createStarsInvoice('expired-auto');
    assert.ok(okExpired.paymentId);

    await createUser('refunded-auto');
    await Payment.create({
      userId: 'refunded-auto',
      externalPaymentId: 'stars-refunded-auto',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'REFUNDED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      telegramPaymentChargeId: 'charge-refunded-auto',
      telegramSubscriptionExpirationAt: new Date(Date.now() + 86400000),
      refundStatus: 'EXECUTED',
      confirmedAt: new Date()
    });
    assert.equal(await hasActiveAutoRenewSubscription('refunded-auto'), false);
    const okRefunded = await createStarsInvoice('refunded-auto');
    assert.ok(okRefunded.paymentId);
  });

  it('blocks manual repurchase while membership is still active (auto-renew off)', async () => {
    process.env.FEATURE_STARS_AUTO_RENEW = 'false';
    await createUser('man-1', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date(Date.now() + 86400000)
    });

    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$invoice-manual' })
    });

    await assert.rejects(
      () => createStarsInvoice('man-1'),
      (err) => err.status === 409 && /already have an active membership/i.test(err.message)
    );
    assert.equal(await Payment.countDocuments({ userId: 'man-1' }), 0);
  });

  it('allows manual non-recurring repurchase after membership expiry', async () => {
    process.env.FEATURE_STARS_AUTO_RENEW = 'false';
    await createUser('man-expired', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date(Date.now() - 1000)
    });

    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$invoice-manual-renew' })
    });

    const created = await createStarsInvoice('man-expired');
    assert.ok(created.paymentId);
    assert.equal(created.autoRenew, false);
    assert.equal(created.reused, false);
  });
});

describe('Stars refunds clamp membership and void PENDING referral share', () => {
  it('approve executes refund, clamps days, voids PENDING share; settle blocked', async () => {
    const now = new Date();
    const starts = new Date(now.getTime() - 2 * 24 * 3600 * 1000);
    const ends = new Date(now.getTime() + 28 * 24 * 3600 * 1000);

    await createUser('ref-buyer', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: ends,
      tonFirstCommissionConsumed: true
    });
    await createUser('ref-inv', {
      walletVerified: true,
      walletAddress: 'EQRefundInviter'
    });

    const payment = await Payment.create({
      userId: 'ref-buyer',
      externalPaymentId: 'stars-refund-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-refund-1',
      confirmedAt: starts,
      subscriptionStartsAt: starts,
      subscriptionExpiresAt: ends,
      entitlementStartsAt: starts,
      entitlementEndsAt: ends,
      referrerId: 'ref-inv',
      referrerShareStars: 50,
      referrerShareStatus: 'PENDING'
    });

    await requestStarsRefund(payment._id, 'ops');
    const result = await approveAndExecuteStarsRefund(payment._id, 'ops-admin', {
      refundStarPaymentFn: async () => ({ ok: true })
    });

    assert.equal(result.status, 'REFUNDED');
    assert.equal(result.refundStatus, 'EXECUTED');
    assert.equal(result.referrerShareStatus, 'VOIDED');
    assert.ok(result.refundLog.some((e) => e.action === 'void_referral_share'));
    assert.ok(result.refundLog.some((e) => e.action === 'clamp_subscription'));

    const buyer = await User.findOne({ telegramId: 'ref-buyer' });
    assert.ok(new Date(buyer.tonSubscriptionExpiresAt).getTime() <= now.getTime() + 1000);

    const settle = await request(app)
      .post(`/api/admin-panel/referral-payouts/${payment._id}/settle`)
      .set({ Authorization: `Bearer ${await panelToken()}` })
      .send({ txHash: 'should-fail' });
    assert.equal(settle.status, 409);

    const list = await request(app)
      .get('/api/admin-panel/referral-payouts')
      .set({ Authorization: `Bearer ${await panelToken()}` });
    assert.equal(list.status, 200);
    assert.equal(
      list.body.data.some((r) => r.paymentId === String(payment._id)),
      false
    );
  });

  it('refunding the second stacked charge preserves the first charge window', async () => {
    const now = new Date();
    const t0 = new Date(now.getTime() - 5 * 24 * 3600 * 1000);
    const end1 = new Date(t0.getTime() + 30 * 24 * 3600 * 1000);
    const end2 = new Date(end1.getTime() + 30 * 24 * 3600 * 1000);

    await createUser('stack-buyer', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: end2
    });

    await Payment.create({
      userId: 'stack-buyer',
      externalPaymentId: 'stars-stack-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-stack-1',
      confirmedAt: t0,
      entitlementStartsAt: t0,
      entitlementEndsAt: end1,
      subscriptionStartsAt: t0,
      subscriptionExpiresAt: end1
    });

    const pay2 = await Payment.create({
      userId: 'stack-buyer',
      externalPaymentId: 'stars-stack-2',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-stack-2',
      confirmedAt: end1,
      entitlementStartsAt: end1,
      entitlementEndsAt: end2,
      subscriptionStartsAt: end1,
      subscriptionExpiresAt: end2,
      refundStatus: 'NONE'
    });

    await requestStarsRefund(pay2._id, 'ops');
    await approveAndExecuteStarsRefund(pay2._id, 'ops-admin', {
      refundStarPaymentFn: async () => ({ ok: true })
    });

    const buyer = await User.findOne({ telegramId: 'stack-buyer' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), end1.getTime());
  });

  it('refunding the first stacked charge drops expiry by one month (not max remaining end)', async () => {
    // Jan 1 + Jan 2 stacked → Mar 2. Refund Charge 1 on Jan 2 → Jan 31.
    const jan1 = new Date('2026-01-01T12:00:00.000Z');
    const jan2 = new Date('2026-01-02T12:00:00.000Z');
    const jan31 = new Date(jan1.getTime() + 30 * 24 * 3600 * 1000);
    const mar2 = new Date(jan31.getTime() + 30 * 24 * 3600 * 1000);
    const refundNow = jan2;

    await createUser('stack-first', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: mar2
    });

    const pay1 = await Payment.create({
      userId: 'stack-first',
      externalPaymentId: 'stars-stack-first-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-stack-first-1',
      confirmedAt: jan1,
      entitlementStartsAt: jan1,
      entitlementEndsAt: jan31,
      subscriptionStartsAt: jan1,
      subscriptionExpiresAt: jan31,
      refundStatus: 'REQUESTED',
      refundRequestedAt: refundNow
    });

    await Payment.create({
      userId: 'stack-first',
      externalPaymentId: 'stars-stack-first-2',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-stack-first-2',
      confirmedAt: jan2,
      entitlementStartsAt: jan31,
      entitlementEndsAt: mar2,
      subscriptionStartsAt: jan31,
      subscriptionExpiresAt: mar2
    });

    await approveAndExecuteStarsRefund(pay1._id, 'ops-admin', {
      now: refundNow,
      refundStarPaymentFn: async () => ({ ok: true })
    });

    const buyer = await User.findOne({ telegramId: 'stack-first' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), jan31.getTime());
    assert.notEqual(new Date(buyer.tonSubscriptionExpiresAt).getTime(), mar2.getTime());
  });

  it('refunding first stacked charge after its duration elapsed floors expiry at now', async () => {
    const jan1 = new Date('2026-01-01T12:00:00.000Z');
    const jan2 = new Date('2026-01-02T12:00:00.000Z');
    const jan31 = new Date(jan1.getTime() + 30 * 24 * 3600 * 1000);
    const mar2 = new Date(jan31.getTime() + 30 * 24 * 3600 * 1000);
    const feb5 = new Date('2026-02-05T12:00:00.000Z');

    await createUser('stack-late', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: mar2
    });

    const pay1 = await Payment.create({
      userId: 'stack-late',
      externalPaymentId: 'stars-stack-late-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-stack-late-1',
      confirmedAt: jan1,
      entitlementStartsAt: jan1,
      entitlementEndsAt: jan31,
      refundStatus: 'REQUESTED',
      refundRequestedAt: feb5
    });

    await Payment.create({
      userId: 'stack-late',
      externalPaymentId: 'stars-stack-late-2',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-stack-late-2',
      confirmedAt: jan2,
      entitlementStartsAt: jan31,
      entitlementEndsAt: mar2
    });

    await approveAndExecuteStarsRefund(pay1._id, 'ops', {
      now: feb5,
      refundStarPaymentFn: async () => ({ ok: true })
    });

    const buyer = await User.findOne({ telegramId: 'stack-late' });
    assert.equal(buyer.tonSubscriptionActive, false);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), feb5.getTime());
  });

  it('old expired subscription window does not inflate current stacked clamp', async () => {
    const oldStart = new Date('2025-06-01T12:00:00.000Z');
    const oldEnd = new Date(oldStart.getTime() + 30 * 24 * 3600 * 1000);
    const jan1 = new Date('2026-01-01T12:00:00.000Z');
    const jan2 = new Date('2026-01-02T12:00:00.000Z');
    const jan31 = new Date(jan1.getTime() + 30 * 24 * 3600 * 1000);
    const mar2 = new Date(jan31.getTime() + 30 * 24 * 3600 * 1000);

    await createUser('stack-gap', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: mar2
    });

    await Payment.create({
      userId: 'stack-gap',
      externalPaymentId: 'stars-old-gap',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-old-gap',
      confirmedAt: oldStart,
      entitlementStartsAt: oldStart,
      entitlementEndsAt: oldEnd
    });

    const pay1 = await Payment.create({
      userId: 'stack-gap',
      externalPaymentId: 'stars-gap-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-gap-1',
      confirmedAt: jan1,
      entitlementStartsAt: jan1,
      entitlementEndsAt: jan31,
      refundStatus: 'REQUESTED',
      refundRequestedAt: jan2
    });

    await Payment.create({
      userId: 'stack-gap',
      externalPaymentId: 'stars-gap-2',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-gap-2',
      confirmedAt: jan2,
      entitlementStartsAt: jan31,
      entitlementEndsAt: mar2
    });

    await approveAndExecuteStarsRefund(pay1._id, 'ops', {
      now: jan2,
      refundStarPaymentFn: async () => ({ ok: true })
    });

    const buyer = await User.findOne({ telegramId: 'stack-gap' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), jan31.getTime());
  });

  it('refunding an old gapped charge preserves a later separate active window', async () => {
    const now = new Date();
    const oldStart = new Date(now.getTime() - 200 * 24 * 3600 * 1000);
    const oldEnd = new Date(oldStart.getTime() + 30 * 24 * 3600 * 1000);
    const currentStart = new Date(now.getTime() - 5 * 24 * 3600 * 1000);
    const currentEnd = new Date(currentStart.getTime() + 30 * 24 * 3600 * 1000);

    await createUser('gap-refund-old', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: currentEnd
    });

    const oldPay = await Payment.create({
      userId: 'gap-refund-old',
      externalPaymentId: 'stars-gap-refund-old',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-gap-refund-old',
      confirmedAt: oldStart,
      entitlementStartsAt: oldStart,
      entitlementEndsAt: oldEnd,
      refundStatus: 'REQUESTED',
      refundRequestedAt: now
    });

    await Payment.create({
      userId: 'gap-refund-old',
      externalPaymentId: 'stars-gap-refund-current',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-gap-refund-current',
      confirmedAt: currentStart,
      entitlementStartsAt: currentStart,
      entitlementEndsAt: currentEnd
    });

    await approveAndExecuteStarsRefund(oldPay._id, 'ops', {
      now,
      refundStarPaymentFn: async () => ({ ok: true })
    });

    const buyer = await User.findOne({ telegramId: 'gap-refund-old' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), currentEnd.getTime());
  });

  it('refunding a zero-duration charge preserves another active charge expiry', async () => {
    const now = new Date();
    const manualStart = new Date(now.getTime() - 2 * 24 * 3600 * 1000);
    const manualEnd = new Date(now.getTime() + 40 * 24 * 3600 * 1000);
    // Auto-renew charge whose telegram period ended before the existing manual expiry
    // → recorded entitlementEndsAt <= entitlementStartsAt (zero/negative duration).
    const autoStart = new Date(now.getTime() - 1 * 24 * 3600 * 1000);
    const autoEnd = new Date(autoStart.getTime() - 1000);

    await createUser('zero-dur', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: manualEnd
    });

    await Payment.create({
      userId: 'zero-dur',
      externalPaymentId: 'stars-zero-manual',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-zero-manual',
      confirmedAt: manualStart,
      entitlementStartsAt: manualStart,
      entitlementEndsAt: manualEnd
    });

    const zeroPay = await Payment.create({
      userId: 'zero-dur',
      externalPaymentId: 'stars-zero-auto',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-zero-auto',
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

    const buyer = await User.findOne({ telegramId: 'zero-dur' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), manualEnd.getTime());
  });

  it('legacy stacked charges without entitlement fields use plan duration from confirmedAt', async () => {
    const jan1 = new Date('2026-01-01T12:00:00.000Z');
    const jan2 = new Date('2026-01-02T12:00:00.000Z');
    const jan31 = new Date(jan1.getTime() + 30 * 24 * 3600 * 1000);
    // Misleading cumulative end that must NOT be used as surviving duration.
    const fakeCumulative = new Date('2026-03-02T12:00:00.000Z');

    await createUser('stack-legacy', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: fakeCumulative
    });

    const pay1 = await Payment.create({
      userId: 'stack-legacy',
      externalPaymentId: 'stars-legacy-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-legacy-1',
      confirmedAt: jan1,
      // No entitlementStartsAt / entitlementEndsAt
      subscriptionExpiresAt: fakeCumulative,
      refundStatus: 'REQUESTED',
      refundRequestedAt: jan2
    });

    await Payment.create({
      userId: 'stack-legacy',
      externalPaymentId: 'stars-legacy-2',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-legacy-2',
      confirmedAt: jan2,
      subscriptionExpiresAt: fakeCumulative
    });

    await approveAndExecuteStarsRefund(pay1._id, 'ops', {
      now: jan2,
      refundStarPaymentFn: async () => ({ ok: true })
    });

    const buyer = await User.findOne({ telegramId: 'stack-legacy' });
    assert.equal(buyer.tonSubscriptionActive, true);
    assert.equal(new Date(buyer.tonSubscriptionExpiresAt).getTime(), jan31.getTime());
    assert.notEqual(
      new Date(buyer.tonSubscriptionExpiresAt).getTime(),
      fakeCumulative.getTime()
    );
  });

  it('fresh PROCESSING approve is rejected with 409', async () => {
    const now = new Date();
    await createUser('proc-fresh', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date(now.getTime() + 20 * 86400000)
    });
    const payment = await Payment.create({
      userId: 'proc-fresh',
      externalPaymentId: 'stars-proc-fresh',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-proc-fresh',
      confirmedAt: now,
      entitlementStartsAt: now,
      entitlementEndsAt: new Date(now.getTime() + 20 * 86400000),
      refundStatus: 'PROCESSING',
      refundProcessingStartedAt: new Date(now.getTime() - 2 * 60 * 1000),
      updatedAt: new Date(now.getTime() - 2 * 60 * 1000)
    });

    await assert.rejects(
      () =>
        approveAndExecuteStarsRefund(payment._id, 'ops', {
          now,
          staleMs: 10 * 60 * 1000,
          refundStarPaymentFn: async () => ({ ok: true })
        }),
      (err) => err.status === 409 && /in progress/i.test(err.message)
    );
  });

  it('stale PROCESSING can be re-approved including CHARGE_ALREADY_REFUNDED', async () => {
    const now = new Date();
    const starts = new Date(now.getTime() - 5 * 86400000);
    const ends = new Date(now.getTime() + 25 * 86400000);
    const staleStarted = new Date(now.getTime() - 15 * 60 * 1000);

    await createUser('proc-stale', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: ends
    });
    const payment = await Payment.create({
      userId: 'proc-stale',
      externalPaymentId: 'stars-proc-stale',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-proc-stale',
      confirmedAt: starts,
      entitlementStartsAt: starts,
      entitlementEndsAt: ends,
      referrerShareStars: 40,
      referrerShareStatus: 'PENDING',
      refundStatus: 'PROCESSING',
      refundProcessingStartedAt: staleStarted,
      updatedAt: staleStarted,
      refundLog: [
        {
          action: 'approve_claim',
          actor: 'ops-old',
          detail: 'Atomic claim PROCESSING; calling Telegram',
          at: staleStarted
        }
      ]
    });

    const result = await approveAndExecuteStarsRefund(payment._id, 'ops-retry', {
      now,
      staleMs: 10 * 60 * 1000,
      refundStarPaymentFn: async () => {
        throw new Error('CHARGE_ALREADY_REFUNDED: Payment already refunded');
      }
    });

    assert.equal(result.status, 'REFUNDED');
    assert.equal(result.refundStatus, 'EXECUTED');
    assert.equal(result.referrerShareStatus, 'VOIDED');
    assert.ok(result.refundLog.some((e) => e.action === 'stale_processing_recovery'));
    assert.ok(result.refundLog.some((e) => e.action === 'telegram_already_refunded'));
    assert.ok(result.refundLog.some((e) => e.action === 'clamp_subscription'));
    assert.equal(result.refundProcessingStartedAt, null);

    const buyer = await User.findOne({ telegramId: 'proc-stale' });
    assert.equal(buyer.tonSubscriptionActive, false);
  });

  it('rejects approve when refundStatus is not REQUESTED', async () => {
    await createUser('req-buyer', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date(Date.now() + 86400000)
    });
    const payment = await Payment.create({
      userId: 'req-buyer',
      externalPaymentId: 'stars-req-pre',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-req-pre',
      confirmedAt: new Date(),
      entitlementEndsAt: new Date(Date.now() + 86400000),
      refundStatus: 'NONE'
    });

    await assert.rejects(
      () =>
        approveAndExecuteStarsRefund(payment._id, 'ops', {
          refundStarPaymentFn: async () => ({ ok: true })
        }),
      (err) => err.status === 400 && /REQUESTED/i.test(err.message)
    );
  });

  it('concurrent approve is safe; second call does not double-execute', async () => {
    await createUser('conc-buyer', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date(Date.now() + 10 * 86400000)
    });
    const payment = await Payment.create({
      userId: 'conc-buyer',
      externalPaymentId: 'stars-conc-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-conc-1',
      confirmedAt: new Date(),
      entitlementStartsAt: new Date(),
      entitlementEndsAt: new Date(Date.now() + 10 * 86400000),
      refundStatus: 'REQUESTED',
      refundRequestedAt: new Date()
    });

    let telegramCalls = 0;
    const refundFn = async () => {
      telegramCalls += 1;
      await new Promise((r) => setTimeout(r, 40));
      return { ok: true };
    };

    const [a, b] = await Promise.allSettled([
      approveAndExecuteStarsRefund(payment._id, 'ops-a', { refundStarPaymentFn: refundFn }),
      approveAndExecuteStarsRefund(payment._id, 'ops-b', { refundStarPaymentFn: refundFn })
    ]);

    const fulfilled = [a, b].filter((r) => r.status === 'fulfilled');
    const rejected = [a, b].filter((r) => r.status === 'rejected');
    // One atomic claim wins; the other either 409s mid-flight or returns the executed row.
    assert.ok(fulfilled.length >= 1);
    assert.equal(telegramCalls, 1);
    assert.ok(fulfilled.every((r) => r.value.refundStatus === 'EXECUTED'));
    if (rejected.length) {
      assert.ok(
        rejected.every(
          (r) =>
            r.reason?.status === 409 || /REQUESTED|in progress/i.test(r.reason?.message || '')
        )
      );
    }
  });

  it('Telegram CHARGE_ALREADY_REFUNDED still clamps and voids PENDING share', async () => {
    const ends = new Date(Date.now() + 20 * 86400000);
    await createUser('already-buyer', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: ends
    });
    const payment = await Payment.create({
      userId: 'already-buyer',
      externalPaymentId: 'stars-already-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-already-1',
      confirmedAt: new Date(),
      entitlementStartsAt: new Date(),
      entitlementEndsAt: ends,
      referrerShareStars: 50,
      referrerShareStatus: 'PENDING',
      refundStatus: 'REQUESTED',
      refundRequestedAt: new Date()
    });

    const result = await approveAndExecuteStarsRefund(payment._id, 'ops', {
      refundStarPaymentFn: async () => {
        const err = new Error('CHARGE_ALREADY_REFUNDED: Payment already refunded');
        throw err;
      }
    });

    assert.equal(result.status, 'REFUNDED');
    assert.equal(result.referrerShareStatus, 'VOIDED');
    assert.ok(result.refundLog.some((e) => e.action === 'telegram_already_refunded'));
    assert.ok(result.refundLog.some((e) => e.action === 'clamp_subscription'));
  });

  it('SETTLED referral share stays SETTLED and is flagged in refund log/response', async () => {
    const ends = new Date(Date.now() + 15 * 86400000);
    await createUser('settled-buyer', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: ends
    });
    const payment = await Payment.create({
      userId: 'settled-buyer',
      externalPaymentId: 'stars-settled-share',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-settled-share',
      confirmedAt: new Date(),
      entitlementEndsAt: ends,
      referrerShareStars: 50,
      referrerShareStatus: 'SETTLED',
      settlementTxHash: 'ton-tx-already-paid',
      refundStatus: 'REQUESTED',
      refundRequestedAt: new Date()
    });

    const result = await approveAndExecuteStarsRefund(payment._id, 'ops', {
      refundStarPaymentFn: async () => ({ ok: true })
    });

    assert.equal(result.referrerShareStatus, 'SETTLED');
    assert.equal(result.settledReferralWarning, true);
    assert.ok(result.refundLog.some((e) => e.action === 'settled_referral_share_warning'));
  });

  it('clampSubscriptionAfterRefund with no remaining charges deactivates', async () => {
    const now = new Date();
    const starts = new Date(now.getTime() - 5 * 86400000);
    const ends = new Date(now.getTime() + 10 * 86400000);
    const user = await createUser('clamp-solo', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: ends,
      starsAutoRenewActive: true
    });
    const payment = await Payment.create({
      userId: 'clamp-solo',
      externalPaymentId: 'stars-clamp-solo',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'charge-clamp-solo',
      confirmedAt: starts,
      entitlementStartsAt: starts,
      entitlementEndsAt: ends
    });

    const { clampedMs } = await clampSubscriptionAfterRefund(user, payment, now);
    assert.ok(clampedMs >= 0);
    assert.equal(user.tonSubscriptionActive, false);
  });

  it('voidPendingReferralShare is a no-op for SETTLED (warns via handleReferralShareOnRefund)', () => {
    const payment = {
      referrerShareStatus: 'SETTLED',
      referrerShareStars: 50,
      settlementTxHash: 'abc',
      refundLog: []
    };
    assert.equal(voidPendingReferralShare(payment, 'x'), false);
    assert.equal(payment.referrerShareStatus, 'SETTLED');
    const handled = handleReferralShareOnRefund(
      { ...payment, refundLog: [] },
      'x'
    );
    assert.equal(handled.settledWarning, true);
  });
});

describe('Active-invitee referral milestones', () => {
  it('credits inviter once at 100 taps and grants 500/1500/3000 YP at 1/5/10', async () => {
    const referrer = await createUser('ms-ref', { referralCode: 'REFCODE01' });
    const invitees = [];
    for (let i = 1; i <= 10; i += 1) {
      const u = await createUser(`ms-inv-${i}`, {
        referrerId: 'ms-ref',
        referredBy: 'REFCODE01',
        totalTaps: 0,
        level: 1,
        energy: 500,
        maxEnergy: 500
      });
      invitees.push(u);
    }

    // Below threshold — no credit
    await User.updateOne({ telegramId: 'ms-inv-1' }, { $set: { totalTaps: 50 } });
    let credit = await maybeCreditActiveReferral('ms-inv-1');
    assert.equal(credit.credited, false);

    // Reach 100 taps via sync path
    await User.updateOne(
      { telegramId: 'ms-inv-1' },
      { $set: { totalTaps: 0, energy: 200, maxEnergy: 200, lastActive: new Date() } }
    );
    await processTapBatch('ms-inv-1', 100);
    const inv1 = await User.findOne({ telegramId: 'ms-inv-1' });
    assert.equal(inv1.referralActiveCredited, true);

    let ref = await User.findOne({ telegramId: 'ms-ref' });
    assert.equal(ref.activeReferralCount, 1);
    assert.ok(
      await PointTransaction.findOne({
        userId: 'ms-ref',
        type: 'REFERRAL_MILESTONE',
        referenceId: 'referral-milestone-1'
      })
    );

    // Idempotent re-credit
    credit = await maybeCreditActiveReferral('ms-inv-1');
    assert.equal(credit.credited, false);
    ref = await User.findOne({ telegramId: 'ms-ref' });
    assert.equal(ref.activeReferralCount, 1);

    // Activate invitees 2–5 via level >= 2
    for (let i = 2; i <= 5; i += 1) {
      await User.updateOne(
        { telegramId: `ms-inv-${i}` },
        { $set: { level: 2, xp: xpRequiredForLevel(2) } }
      );
      await maybeCreditActiveReferral(`ms-inv-${i}`);
    }
    ref = await User.findOne({ telegramId: 'ms-ref' });
    assert.equal(ref.activeReferralCount, 5);
    assert.ok(
      await PointTransaction.findOne({
        userId: 'ms-ref',
        type: 'REFERRAL_MILESTONE',
        referenceId: 'referral-milestone-5'
      })
    );

    for (let i = 6; i <= 10; i += 1) {
      await User.updateOne({ telegramId: `ms-inv-${i}` }, { $set: { totalTaps: 100 } });
      await maybeCreditActiveReferral(`ms-inv-${i}`);
    }
    ref = await User.findOne({ telegramId: 'ms-ref' });
    assert.equal(ref.activeReferralCount, 10);
    const m10 = await PointTransaction.findOne({
      userId: 'ms-ref',
      type: 'REFERRAL_MILESTONE',
      referenceId: 'referral-milestone-10'
    });
    assert.ok(m10);
    assert.equal(m10.amount, 3000);

    // Milestone ledger idempotency
    await maybeCreditActiveReferral('ms-inv-10');
    assert.equal(
      await PointTransaction.countDocuments({
        userId: 'ms-ref',
        type: 'REFERRAL_MILESTONE',
        referenceId: 'referral-milestone-10'
      }),
      1
    );

    assert.equal(referrer.telegramId, 'ms-ref');
  });

  it('level-up path can activate an invitee', async () => {
    await createUser('lvl-ref');
    await createUser('lvl-inv', {
      referrerId: 'lvl-ref',
      xp: 0,
      level: 1,
      totalTaps: 0
    });
    const needed = xpRequiredForLevel(2);
    await awardXp('lvl-inv', needed, 'QUEST', { referenceId: 'phase0-level' });
    const inv = await User.findOne({ telegramId: 'lvl-inv' });
    assert.ok(inv.level >= 2);
    assert.equal(inv.referralActiveCredited, true);
    const ref = await User.findOne({ telegramId: 'lvl-ref' });
    assert.equal(ref.activeReferralCount, 1);
  });
});

describe('Referral velocity limits', () => {
  it('defaults to 3/hour and blocks further applies', async () => {
    const referrer = await createUser('vel-ref', { referralCode: 'VELCODE01' });
    const now = new Date();
    referrer.referrals = [
      { userId: 'a', username: 'a', joinedAt: now },
      { userId: 'b', username: 'b', joinedAt: now },
      { userId: 'c', username: 'c', joinedAt: now }
    ];
    await referrer.save();
    const check = checkReferralVelocity(referrer, now);
    assert.equal(check.ok, false);
    assert.equal(check.reason, 'velocity_hour');

    const newbie = await createUser('vel-new');
    await assert.rejects(
      () => applyReferralOnSignup(newbie, 'VELCODE01'),
      (err) => err.status === 429
    );
  });

  it('blocks at 10/day even if under hourly cap', async () => {
    process.env.REFERRAL_VELOCITY_PER_HOUR = '20';
    process.env.REFERRAL_VELOCITY_PER_DAY = '10';
    const referrer = await createUser('vel-day', { referralCode: 'VELDAY01' });
    const now = new Date();
    referrer.referrals = Array.from({ length: 10 }, (_, i) => ({
      userId: `d${i}`,
      username: `d${i}`,
      joinedAt: new Date(now.getTime() - (i + 1) * 2 * 3600 * 1000)
    }));
    await referrer.save();
    const check = checkReferralVelocity(referrer, now);
    assert.equal(check.ok, false);
    assert.equal(check.reason, 'velocity_day');
  });
});

describe('walletAddress partial unique', () => {
  it('rejects duplicate non-empty walletAddress; allows null and empty', async () => {
    await createUser('w1', { walletAddress: 'EQSameWallet123', walletVerified: true });
    await assert.rejects(
      () => createUser('w2', { walletAddress: 'EQSameWallet123', walletVerified: true }),
      (err) => err.code === 11000
    );
    await createUser('w3');
    await createUser('w4');
    await createUser('w5', { walletAddress: '' });
    await createUser('w6', { walletAddress: '' });
    await createUser('w7', { walletAddress: null });
  });
});

describe('VIDEO earn disabled', () => {
  it('hides VIDEO from list and rejects complete with 403', async () => {
    await createUser('vid-1');
    const video = await Campaign.create({
      type: 'VIDEO',
      title: 'Should be hidden',
      rewardPoints: 100,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 1000)
    });
    const post = await Campaign.create({
      type: 'SPONSORED_POST',
      title: 'Visible campaign',
      rewardPoints: 50,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 1000)
    });

    const list = await request(app).get('/api/campaigns').set(auth('vid-1'));
    assert.equal(list.status, 200);
    const ids = list.body.data.map((c) => String(c._id));
    assert.equal(ids.includes(String(video._id)), false);
    assert.equal(ids.includes(String(post._id)), true);

    const blocked = await request(app)
      .post(`/api/campaigns/${video._id}/complete`)
      .set(auth('vid-1'));
    assert.equal(blocked.status, 403);
  });
});

describe('Gross referral share wording constant path', () => {
  it('first Stars payment still awards floor(gross/2) Stars share', async () => {
    await createUser('gross-inv', {
      walletVerified: true,
      walletAddress: 'EQGrossInv'
    });
    await createUser('gross-buy', {
      referrerId: 'gross-inv',
      tonFirstCommissionConsumed: false
    });
    const pay = await Payment.create({
      userId: 'gross-buy',
      externalPaymentId: 'stars-gross-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100
    });
    const confirmed = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(pay._id),
        telegram_payment_charge_id: 'gross-charge-1'
      },
      'gross-buy'
    );
    assert.equal(confirmed.referrerShareStars, 50);
    assert.equal(confirmed.referrerShareStatus, 'PENDING');
  });
});
