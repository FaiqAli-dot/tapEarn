/**
 * Stars invoice dedupe: block already-subscribed, reuse/supersede PENDING,
 * and race-safe single invoice creation (partial unique index).
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import {
  confirmStarsPayment,
  createStarsInvoice,
  PENDING_STARS_INVOICE_TTL_MS
} from '../src/services/starsPaymentService.js';
import User from '../src/models/User.js';
import Payment from '../src/models/Payment.js';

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
    firstName: 'StarsDedupe',
    ...overrides
  });
  await user.save();
  return user;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'stars-dedupe-jwt';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.STARS_SUBSCRIPTION_AMOUNT = '100';
  process.env.TELEGRAM_BOT_TOKEN = '123456:STARS-DEDUPE-BOT';
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';

  originalFetch = globalThis.fetch;
  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('stars-dedupe'));
  await Payment.syncIndexes();
  app = createApp();
});

after(async () => {
  globalThis.fetch = originalFetch;
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';
  process.env.TELEGRAM_BOT_TOKEN = '123456:STARS-DEDUPE-BOT';
  globalThis.fetch = originalFetch;
  await Promise.all([User.deleteMany({}), Payment.deleteMany({})]);
});

describe('already-subscribed invoice block', () => {
  it('returns 409 and creates no Payment / Telegram call for active membership', async () => {
    await createUser('sub-active', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date(Date.now() + 86400000)
    });

    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return { json: async () => ({ ok: true, result: 'https://t.me/$should-not' }) };
    };

    await assert.rejects(
      () => createStarsInvoice('sub-active'),
      (err) => err.status === 409 && /already have an active membership/i.test(err.message)
    );

    const viaHttp = await request(app)
      .post('/api/payments/stars/invoice')
      .set(auth('sub-active'));
    assert.equal(viaHttp.status, 409);
    assert.match(viaHttp.body.error, /already have an active membership/i);
    assert.equal(await Payment.countDocuments({ userId: 'sub-active' }), 0);
    assert.equal(fetchCalls, 0);
  });

  it('keeps Phase 0 auto-renew 409 when FEATURE_STARS_AUTO_RENEW=true', async () => {
    process.env.FEATURE_STARS_AUTO_RENEW = 'true';
    const future = new Date(Date.now() + 86400000);
    await createUser('auto-active', {
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: future,
      starsAutoRenewActive: true
    });
    await Payment.create({
      userId: 'auto-active',
      externalPaymentId: 'stars-auto-active',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      isAutoRenewInvoice: true,
      telegramPaymentChargeId: 'charge-auto-active',
      telegramSubscriptionExpirationAt: future,
      confirmedAt: new Date()
    });

    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$nope' })
    });

    await assert.rejects(
      () => createStarsInvoice('auto-active'),
      (err) => err.status === 409 && /auto-renewing/i.test(err.message)
    );
  });
});

describe('pending invoice reuse and stale supersede', () => {
  it('reuses a fresh PENDING invoice (no second Payment / Telegram create)', async () => {
    await createUser('pending-reuse');
    const existing = await Payment.create({
      userId: 'pending-reuse',
      externalPaymentId: 'stars-pending-reuse',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      invoiceLink: 'https://t.me/$existing-pending',
      isAutoRenewInvoice: false,
      expiresAt: new Date(Date.now() + PENDING_STARS_INVOICE_TTL_MS)
    });

    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return { json: async () => ({ ok: true, result: 'https://t.me/$new' }) };
    };

    const reused = await createStarsInvoice('pending-reuse');
    assert.equal(reused.paymentId, String(existing._id));
    assert.equal(reused.invoiceLink, 'https://t.me/$existing-pending');
    assert.equal(reused.reused, true);
    assert.equal(fetchCalls, 0);
    assert.equal(await Payment.countDocuments({ userId: 'pending-reuse' }), 1);

    const viaHttp = await request(app)
      .post('/api/payments/stars/invoice')
      .set(auth('pending-reuse'));
    assert.equal(viaHttp.status, 200);
    assert.equal(viaHttp.body.paymentId, String(existing._id));
    assert.equal(viaHttp.body.reused, true);
  });

  it('supersedes PENDING older than PENDING_STARS_INVOICE_TTL_MS (1 hour)', async () => {
    await createUser('pending-stale');
    const staleAt = new Date(Date.now() - PENDING_STARS_INVOICE_TTL_MS - 60_000);
    await Payment.collection.insertOne({
      userId: 'pending-stale',
      externalPaymentId: 'stars-pending-stale-row',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      network: 'stars',
      starsAmount: 100,
      invoiceLink: 'https://t.me/$stale',
      isAutoRenewInvoice: false,
      createdAt: staleAt,
      updatedAt: staleAt
    });

    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$fresh-after-stale' })
    });

    const created = await createStarsInvoice('pending-stale');
    assert.equal(created.reused, false);
    assert.equal(created.invoiceLink, 'https://t.me/$fresh-after-stale');

    const stale = await Payment.findOne({ externalPaymentId: 'stars-pending-stale-row' });
    assert.equal(stale.status, 'EXPIRED');
    assert.match(stale.failureReason, /Superseded/i);

    const open = await Payment.find({
      userId: 'pending-stale',
      status: 'PENDING'
    });
    assert.equal(open.length, 1);
    assert.equal(String(open[0]._id), created.paymentId);
  });
});

describe('concurrent invoice race safety', () => {
  it('two concurrent requests create only one PENDING invoice', async () => {
    await createUser('race-user');

    let releaseTelegram;
    const telegramGate = new Promise((resolve) => {
      releaseTelegram = resolve;
    });
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      await telegramGate;
      return { json: async () => ({ ok: true, result: 'https://t.me/$race-invoice' }) };
    };

    const p1 = createStarsInvoice('race-user');
    const p2 = createStarsInvoice('race-user');

    // Wait until exactly one PENDING row exists (unique partial index held).
    for (let i = 0; i < 100; i += 1) {
      const count = await Payment.countDocuments({
        userId: 'race-user',
        paymentKind: 'STARS_SUBSCRIPTION',
        status: 'PENDING'
      });
      if (count === 1) break;
      await new Promise((r) => setImmediate(r));
    }

    releaseTelegram();
    const settled = await Promise.allSettled([p1, p2]);
    const fulfilled = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    const rejected = settled.filter((r) => r.status === 'rejected');

    assert.ok(fulfilled.length >= 1);
    for (const r of rejected) {
      assert.equal(r.reason.status, 409);
    }

    const paymentIds = new Set(fulfilled.map((r) => r.paymentId));
    assert.equal(paymentIds.size, 1);

    const pendingCount = await Payment.countDocuments({
      userId: 'race-user',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING'
    });
    assert.equal(pendingCount, 1);
    assert.equal(fetchCalls, 1);

    const allStars = await Payment.find({
      userId: 'race-user',
      paymentKind: 'STARS_SUBSCRIPTION'
    });
    assert.equal(allStars.length, 1);
  });
});

describe('first purchase and repurchase after expiry still work', () => {
  it('first purchase creates a PENDING invoice', async () => {
    await createUser('first-buy');
    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$first' })
    });

    const created = await createStarsInvoice('first-buy');
    assert.equal(created.stars, 100);
    assert.equal(created.autoRenew, false);
    assert.equal(created.reused, false);

    const payment = await Payment.findById(created.paymentId);
    assert.equal(payment.status, 'PENDING');
    assert.equal(payment.paymentKind, 'STARS_SUBSCRIPTION');
  });

  it('confirm then repurchase after expiry creates a new invoice', async () => {
    await createUser('repurchase');
    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$repurchase-1' })
    });

    const first = await createStarsInvoice('repurchase');
    await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: first.paymentId,
        telegram_payment_charge_id: 'charge-repurchase-1'
      },
      'repurchase'
    );

    const user = await User.findOne({ telegramId: 'repurchase' });
    assert.equal(user.tonSubscriptionActive, true);
    user.tonSubscriptionExpiresAt = new Date(Date.now() - 1000);
    await user.save();

    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$repurchase-2' })
    });

    const second = await createStarsInvoice('repurchase');
    assert.notEqual(second.paymentId, first.paymentId);
    assert.equal(second.invoiceLink, 'https://t.me/$repurchase-2');
  });
});
