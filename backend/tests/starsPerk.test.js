import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import User from '../src/models/User.js';
import { confirmStarsPayment } from '../src/services/starsPaymentService.js';
import Payment from '../src/models/Payment.js';
import { effectiveTapPower, effectiveMaxEnergy } from '../src/services/subscriptionPerk.js';

let memoryServer;
let app;

function auth(telegramId) {
  return { Authorization: `Bearer ${signSessionToken({ telegramId: String(telegramId) })}` };
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-jwt-secret';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  delete process.env.TELEGRAM_BOT_TOKEN;
  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('stars-perk'));
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

describe('subscription perk', () => {
  it('doubles tap power and raises the energy cap only while unexpired', () => {
    const future = new Date(Date.now() + 60_000);
    const past = new Date(Date.now() - 60_000);
    const active = {
      tapPower: 3,
      maxEnergy: 1000,
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: future
    };
    assert.equal(effectiveTapPower(active), 6);
    assert.equal(effectiveMaxEnergy(active), 2000);
    assert.equal(effectiveTapPower({ ...active, tonSubscriptionExpiresAt: past }), 3);
    assert.equal(effectiveMaxEnergy({ ...active, tonSubscriptionExpiresAt: past }), 1000);
  });

  it('rejects offline earning purchases', async () => {
    await User.create({
      telegramId: 'perk-1',
      username: 'perk',
      firstName: 'Perk',
      points: 500
    });
    const res = await request(app)
      .post('/api/users/purchase-upgrade')
      .set(auth('perk-1'))
      .send({ upgradeId: 'offline_earning' });
    assert.equal(res.status, 400);
    const user = await User.findOne({ telegramId: 'perk-1' });
    assert.equal(user.points, 500);
  });

  it('awards double tap points for an active subscriber', async () => {
    await User.create({
      telegramId: 'perk-2',
      username: 'sub',
      firstName: 'Sub',
      energy: 10,
      maxEnergy: 1000,
      tapPower: 2,
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date(Date.now() + 86_400_000)
    });
    const tap = await request(app).post('/api/users/tap').set(auth('perk-2'));
    assert.equal(tap.status, 200);
    assert.equal(tap.body.pointsEarned, 4);
    const state = await request(app).get('/api/users/game-state').set(auth('perk-2'));
    assert.equal(state.body.data.effectiveTapPower, 4);
    assert.equal(state.body.data.maxEnergy, 2000);
    assert.equal(state.body.data.tapPower, 2);
  });

  it('activates Stars only from a confirmed Telegram charge', async () => {
    await User.create({ telegramId: 'perk-3', username: 'buyer', firstName: 'Buyer' });
    const payment = await Payment.create({
      userId: 'perk-3',
      externalPaymentId: 'stars-perk-3',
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
        invoice_payload: String(payment._id),
        telegram_payment_charge_id: 'charge-1'
      },
      'perk-3'
    );
    assert.equal(confirmed.status, 'CONFIRMED');
    const user = await User.findOne({ telegramId: 'perk-3' });
    assert.equal(user.tonSubscriptionActive, true);
    const again = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(payment._id),
        telegram_payment_charge_id: 'charge-1'
      },
      'perk-3'
    );
    assert.equal(String(again._id), String(payment._id));
  });

  it('refuses a Stars invoice when the bot token is missing', async () => {
    await User.create({ telegramId: 'perk-4', username: 'nobot', firstName: 'No' });
    const res = await request(app).post('/api/payments/stars/invoice').set(auth('perk-4'));
    assert.equal(res.status, 503);
  });
});
