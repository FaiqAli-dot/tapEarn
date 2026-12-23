/**
 * Full-launch QA integration suite for the YORZA Telegram Mini App backend.
 * Uses in-memory MongoDB + Supertest against createApp(). Testnet-only; no secrets committed.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { beginCell, storeStateInit } from 'ton-core';
import Ton from 'ton';
import { keyPairFromSeed, sha256, sign } from 'ton-crypto';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import { ADMIN_PANEL_TOKEN_TYPE } from '../src/constants/adminPanel.js';
import { bootstrapAdminPanelUser } from '../src/services/adminPanelService.js';
import {
  confirmStarsPayment,
  reviewStarsPreCheckout
} from '../src/services/starsPaymentService.js';
import { resetTapRateLimits, MAX_TAPS_PER_MINUTE } from '../src/services/clickService.js';
import { awardXp, xpRequiredForLevel, getLevelReward } from '../src/services/xpService.js';
import { awardPoints } from '../src/services/pointsService.js';
import User from '../src/models/User.js';
import Payment from '../src/models/Payment.js';
import Campaign from '../src/models/Campaign.js';
import PointTransaction from '../src/models/PointTransaction.js';
import XpTransaction from '../src/models/XpTransaction.js';
import CampaignCompletion from '../src/models/CampaignCompletion.js';
import AdminPanelUser from '../src/models/AdminPanelUser.js';
import TonProofNonce from '../src/models/TonProofNonce.js';
import VideoCode from '../src/models/VideoCode.js';

const { WalletContractV4 } = Ton;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const TEST_BOT_TOKEN = '123456:QA-TEST-BOT-TOKEN';
const TEST_JWT_SECRET = 'full-launch-qa-jwt-secret';
const PANEL_USER = 'qa-panel-admin';
const PANEL_PASS = 'qa-panel-pass-full-launch-9';
const TON_DOMAIN = 'localhost';

let memoryServer;
let app;
let originalFetch;

function authHeader(telegramId, extra = {}) {
  const token = signSessionToken({ telegramId: String(telegramId), ...extra });
  return { Authorization: `Bearer ${token}` };
}

function adminPanelAuthHeader(panelUserId = 'panel-user-1') {
  const token = signSessionToken({
    type: ADMIN_PANEL_TOKEN_TYPE,
    panelUserId: String(panelUserId),
    username: PANEL_USER
  });
  return { Authorization: `Bearer ${token}` };
}

async function createUser(telegramId, overrides = {}) {
  const user = new User({
    telegramId: String(telegramId),
    username: overrides.username || `user${telegramId}`,
    firstName: overrides.firstName || 'Test',
    ...overrides
  });
  await user.save();
  return user;
}

function buildInitData(botToken, user, extra = {}) {
  const params = new URLSearchParams();
  params.set('user', JSON.stringify(user));
  params.set('auth_date', String(extra.auth_date ?? Math.floor(Date.now() / 1000)));
  if (extra.start_param) params.set('start_param', extra.start_param);

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

async function buildTonProofPayload(telegramId) {
  const challenge = await request(app)
    .post('/api/ton-proof/challenge')
    .set(authHeader(telegramId));
  assert.equal(challenge.status, 200);
  const { nonce, domain } = challenge.body.data;
  assert.equal(domain, TON_DOMAIN);

  const seed = crypto.randomBytes(32);
  const kp = keyPairFromSeed(seed);
  const wallet = WalletContractV4.create({ workchain: 0, publicKey: kp.publicKey });
  const address = wallet.address.toString({ bounceable: false, testOnly: true });
  const state_init = beginCell().store(storeStateInit(wallet.init)).endCell().toBoc().toString('base64');
  const timestamp = Math.floor(Date.now() / 1000);
  const domainBuf = Buffer.from(domain);

  const wc = Buffer.alloc(4);
  wc.writeUInt32BE(wallet.address.workChain, 0);
  const ts = Buffer.alloc(8);
  ts.writeBigUInt64LE(BigInt(timestamp), 0);
  const dl = Buffer.alloc(4);
  dl.writeUInt32LE(domainBuf.length, 0);

  const msg = Buffer.concat([
    Buffer.from('ton-proof-item-v2/'),
    wc,
    wallet.address.hash,
    dl,
    domainBuf,
    ts,
    Buffer.from(nonce)
  ]);
  const msgHash = Buffer.from(await sha256(msg));
  const fullMsg = Buffer.concat([
    Buffer.from([0xff, 0xff]),
    Buffer.from('ton-connect'),
    msgHash
  ]);
  const toSign = Buffer.from(await sha256(fullMsg));
  const signature = sign(toSign, kp.secretKey).toString('base64');

  return {
    address,
    publicKey: kp.publicKey.toString('hex'),
    proof: {
      timestamp,
      domain: { lengthBytes: domainBuf.length, value: domain },
      payload: nonce,
      signature,
      state_init
    },
    nonce
  };
}

async function panelLogin() {
  const res = await request(app)
    .post('/api/admin-panel/login')
    .send({ username: PANEL_USER, password: PANEL_PASS });
  assert.equal(res.status, 200);
  return res.body.token;
}

before(async () => {
  process.env.USE_MEMORY_MONGO = 'true';
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.TELEGRAM_BOT_TOKEN = TEST_BOT_TOKEN;
  process.env.ADMIN_TELEGRAM_IDS = '999001';
  process.env.PAYMENT_WEBHOOK_SECRET = 'qa-webhook-secret';
  process.env.TON_NETWORK = 'testnet';
  process.env.TON_CONNECT_DOMAIN = TON_DOMAIN;
  process.env.TAP_RATE_LIMIT_MAX = '1000';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.STARS_SUBSCRIPTION_AMOUNT = '100';
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;
  process.env.FEATURE_REFERRAL_MILESTONES = 'true';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';
  process.env.FEATURE_STARS_REFUND = 'true';
  process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'true';

  originalFetch = globalThis.fetch;
  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('tapearn-full-launch-qa'));
  app = createApp();
});

after(async () => {
  globalThis.fetch = originalFetch;
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  resetTapRateLimits();
  process.env.NODE_ENV = 'test';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.TELEGRAM_BOT_TOKEN = TEST_BOT_TOKEN;
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;
  process.env.TON_CONNECT_DOMAIN = TON_DOMAIN;
  globalThis.fetch = originalFetch;

  await Promise.all([
    User.deleteMany({}),
    Payment.deleteMany({}),
    Campaign.deleteMany({}),
    PointTransaction.deleteMany({}),
    XpTransaction.deleteMany({}),
    CampaignCompletion.deleteMany({}),
    AdminPanelUser.deleteMany({}),
    TonProofNonce.deleteMany({}),
    VideoCode.deleteMany({})
  ]);
  await bootstrapAdminPanelUser();
});

describe('1. Auth & session security', () => {
  it('valid Telegram initData HMAC creates user and returns JWT', async () => {
    const initData = buildInitData(TEST_BOT_TOKEN, {
      id: 88001,
      first_name: 'Alice',
      username: 'alice_qa'
    });

    const res = await request(app)
      .post('/api/auth/telegram')
      .send({ initData });

    assert.equal(res.status, 200);
    assert.ok(res.body.token);
    assert.equal(res.body.user.telegramId, '88001');

    const me = await request(app)
      .get('/api/users/me')
      .set({ Authorization: `Bearer ${res.body.token}` });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.telegramId, '88001');
  });

  it('expired or tampered initData returns 401', async () => {
    const expired = buildInitData(
      TEST_BOT_TOKEN,
      { id: 88002, first_name: 'Old' },
      { auth_date: Math.floor(Date.now() / 1000) - 25 * 3600 }
    );
    const expiredRes = await request(app).post('/api/auth/telegram').send({ initData: expired });
    assert.equal(expiredRes.status, 401);
    assert.match(expiredRes.body.error, /expired/i);

    const valid = buildInitData(TEST_BOT_TOKEN, { id: 88003, first_name: 'Tamper' });
    const tampered = valid.replace(/hash=[0-9a-f]+/, 'hash=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');
    const tamperedRes = await request(app).post('/api/auth/telegram').send({ initData: tampered });
    assert.equal(tamperedRes.status, 401);
    assert.match(tamperedRes.body.error, /signature|Invalid/i);
  });

  it('ALLOW_DEV_AUTH is strictly rejected when NODE_ENV === production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ALLOW_DEV_AUTH = 'true';

    const res = await request(app)
      .post('/api/auth/dev')
      .send({ telegramId: '88004' });

    assert.equal(res.status, 403);
    assert.match(res.body.error, /disabled/i);
    process.env.NODE_ENV = 'test';
  });

  it('protected /api/users/* reject missing, malformed, or admin-panel JWTs', async () => {
    const missing = await request(app).get('/api/users/me');
    assert.equal(missing.status, 401);

    const malformed = await request(app)
      .get('/api/users/me')
      .set({ Authorization: 'Bearer not-a-jwt' });
    assert.equal(malformed.status, 401);

    await createUser('88005');
    const panelDenied = await request(app)
      .get('/api/users/me')
      .set(adminPanelAuthHeader());
    assert.equal(panelDenied.status, 401);
    assert.match(panelDenied.body.error, /Player session|Authentication/i);
  });
});

describe('2. Tap economy / energy / anti-cheat', () => {
  it('single tap deducts 1 energy and credits effectiveTapPower YP idempotently', async () => {
    await createUser('tap-1', { energy: 50, maxEnergy: 50, tapPower: 3, lastActive: new Date() });

    const tap = await request(app).post('/api/users/tap').set(authHeader('tap-1'));
    assert.equal(tap.status, 200);
    assert.equal(tap.body.pointsEarned, 3);
    assert.equal(tap.body.energy, 49);

    const txs = await PointTransaction.find({ userId: 'tap-1', type: 'CLICK' });
    assert.equal(txs.length, 1);
    assert.equal(txs[0].amount, 3);
    assert.equal(txs[0].referenceId, 'tap-1');
  });

  it('batch sync-taps including chunks of 100 deduct energy and credit YP', async () => {
    await createUser('tap-2', {
      energy: 1000,
      maxEnergy: 1000,
      tapPower: 2,
      lastActive: new Date()
    });

    const sync = await request(app)
      .post('/api/users/sync-taps')
      .set(authHeader('tap-2'))
      .send({ tapCount: 100 });

    assert.equal(sync.status, 200);
    assert.equal(sync.body.syncedTaps, 100);
    assert.equal(sync.body.pointsEarned, 200);
    assert.equal(sync.body.energy, 900);

    const user = await User.findOne({ telegramId: 'tap-2' });
    assert.equal(user.totalTaps, 100);
    assert.equal(user.points, 200);

    const oversize = await request(app)
      .post('/api/users/sync-taps')
      .set(authHeader('tap-2'))
      .send({ tapCount: 101 });
    assert.equal(oversize.status, 400);
    assert.match(oversize.body.error, /Maximum 100/);
  });

  it('tapping beyond energy clamps to current energy and never goes negative', async () => {
    await createUser('tap-3', { energy: 7, maxEnergy: 100, tapPower: 1, lastActive: new Date() });

    const sync = await request(app)
      .post('/api/users/sync-taps')
      .set(authHeader('tap-3'))
      .send({ tapCount: 50 });

    assert.equal(sync.status, 200);
    assert.equal(sync.body.syncedTaps, 7);
    assert.equal(sync.body.pointsEarned, 7);
    assert.equal(sync.body.energy, 0);

    const user = await User.findOne({ telegramId: 'tap-3' });
    assert.ok(user.energy >= 0);
    assert.equal(user.energy, 0);

    const empty = await request(app)
      .post('/api/users/sync-taps')
      .set(authHeader('tap-3'))
      .send({ tapCount: 10 });
    assert.equal(empty.status, 400);
    assert.match(empty.body.error, /energy/i);
  });

  it('rapid requests exceeding per-minute tap budget are rejected', async () => {
    await createUser('tap-4', {
      energy: 1000,
      maxEnergy: 1000,
      tapPower: 1,
      lastActive: new Date()
    });

    // Exhaust in-memory per-minute budget via service, then assert HTTP rejection.
    const { recordTapActivity } = await import('../src/services/clickService.js');
    recordTapActivity('tap-4', MAX_TAPS_PER_MINUTE);

    const blocked = await request(app)
      .post('/api/users/sync-taps')
      .set(authHeader('tap-4'))
      .send({ tapCount: 1 });
    assert.equal(blocked.status, 400);
    assert.match(blocked.body.error, /rate limit/i);
  });
});

describe('3. Upgrades / quests / streaks / milestones', () => {
  it('tap_power and energy_regen deduct exact YP up to caps and reject insufficient/max', async () => {
    await createUser('up-1', {
      points: 1000,
      tapPower: 1,
      energyRegenRate: 3
    });

    const list = await request(app).get('/api/users/upgrades').set(authHeader('up-1'));
    assert.equal(list.status, 200);
    const ids = list.body.data.map((u) => u.id);
    assert.ok(ids.includes('tap_power'));
    assert.ok(ids.includes('energy_regen'));
    assert.ok(!ids.includes('offline_earning'));

    const buyPower = await request(app)
      .post('/api/users/purchase-upgrade')
      .set(authHeader('up-1'))
      .send({ upgradeId: 'tap_power' });
    assert.equal(buyPower.status, 200);
    assert.equal(buyPower.body.tapPower, 2);
    assert.equal(buyPower.body.points, 900);

    const offline = await request(app)
      .post('/api/users/purchase-upgrade')
      .set(authHeader('up-1'))
      .send({ upgradeId: 'offline_earning' });
    assert.equal(offline.status, 400);
    assert.match(offline.body.error, /no longer available/i);

    await User.updateOne({ telegramId: 'up-1' }, { $set: { tapPower: 5, points: 500 } });
    const atMax = await request(app)
      .post('/api/users/purchase-upgrade')
      .set(authHeader('up-1'))
      .send({ upgradeId: 'tap_power' });
    assert.equal(atMax.status, 400);
    const afterMax = await User.findOne({ telegramId: 'up-1' });
    assert.equal(afterMax.points, 500);
    assert.equal(afterMax.tapPower, 5);

    await User.updateOne(
      { telegramId: 'up-1' },
      { $set: { energyRegenRate: 10, points: 50, tapPower: 1 } }
    );
    const poor = await request(app)
      .post('/api/users/purchase-upgrade')
      .set(authHeader('up-1'))
      .send({ upgradeId: 'energy_regen' });
    assert.equal(poor.status, 400);

    await User.updateOne({ telegramId: 'up-1' }, { $set: { points: 150 } });
    const regenMax = await request(app)
      .post('/api/users/purchase-upgrade')
      .set(authHeader('up-1'))
      .send({ upgradeId: 'energy_regen' });
    assert.equal(regenMax.status, 400);
    const still = await User.findOne({ telegramId: 'up-1' });
    assert.equal(still.points, 150);
    assert.equal(still.energyRegenRate, 10);

    await User.updateOne({ telegramId: 'up-1' }, { $set: { energyRegenRate: 9, points: 150 } });
    const regenOk = await request(app)
      .post('/api/users/purchase-upgrade')
      .set(authHeader('up-1'))
      .send({ upgradeId: 'energy_regen' });
    assert.equal(regenOk.status, 200);
    assert.equal(regenOk.body.energyRegenRate, 10);
    assert.equal(regenOk.body.points, 0);
  });

  it('daily quests reject early/double claims; all-primary bonus only after 3 primaries', async () => {
    const user = await createUser('quest-1', { points: 0 });
    // Ensure quests exist for today
    const state = await request(app).get('/api/users/engagement').set(authHeader('quest-1'));
    assert.equal(state.status, 200);
    assert.equal(state.body.data.quests.quests.length, 3);

    const early = await request(app)
      .post('/api/users/quests/quest_easy/complete')
      .set(authHeader('quest-1'));
    assert.equal(early.status, 400);

    await User.updateOne(
      { telegramId: 'quest-1' },
      {
        $set: {
          'dailyStats.date': new Date().toISOString().slice(0, 10),
          'dailyStats.taps': 100,
          'dailyStats.pointsEarned': 2500,
          'dailyStats.campaignsCompleted': 1,
          'dailyStats.referralsToday': 1
        }
      }
    );

    for (const id of ['quest_easy', 'quest_medium', 'quest_hard']) {
      const claim = await request(app)
        .post(`/api/users/quests/${id}/complete`)
        .set(authHeader('quest-1'));
      assert.equal(claim.status, 200, id);
      assert.equal(claim.body.quest.completed, true);

      const dup = await request(app)
        .post(`/api/users/quests/${id}/complete`)
        .set(authHeader('quest-1'));
      assert.equal(dup.status, 400);
    }

    const refreshed = await User.findOne({ telegramId: 'quest-1' });
    assert.equal(refreshed.primaryQuestBonusClaimed, true);
    const bonusTx = await PointTransaction.findOne({
      userId: 'quest-1',
      type: 'QUEST_BONUS',
      referenceId: new RegExp(`^all-primary-`)
    });
    assert.ok(bonusTx);
    assert.equal(bonusTx.amount, 1500);

    const bonusAgain = await request(app)
      .post('/api/users/quests/claim-all-primary-bonus')
      .set(authHeader('quest-1'));
    assert.equal(bonusAgain.status, 200);
    assert.equal(bonusAgain.body.duplicate, true);

    const bonusGone = await request(app)
      .post('/api/users/quests/quest_bonus/complete')
      .set(authHeader('quest-1'));
    assert.equal(bonusGone.status, 400);

    // Non-admin cannot reset daily tasks
    const resetDenied = await request(app)
      .post('/api/users/reset-daily-tasks')
      .set(authHeader('quest-1'));
    assert.equal(resetDenied.status, 403);

    await createUser('999001', { username: 'admin_tg' });
    const resetOk = await request(app)
      .post('/api/users/reset-daily-tasks')
      .set(authHeader('999001'));
    assert.equal(resetOk.status, 200);
  });

  it('XP level-ups and lifetime YP milestones award bonus YP idempotently', async () => {
    await createUser('xp-1', { points: 0, totalPointsEarned: 0, xp: 0, level: 1 });

    const needed = xpRequiredForLevel(2);
    const leveled = await awardXp('xp-1', needed, 'QUEST', {
      referenceId: 'qa-level-up',
      description: 'QA level'
    });
    assert.ok(leveled.levelUp);
    assert.equal(leveled.level, 2);

    const levelTx = await PointTransaction.find({
      userId: 'xp-1',
      type: 'LEVEL_REWARD',
      referenceId: 'level-2'
    });
    assert.equal(levelTx.length, 1);
    assert.equal(levelTx[0].amount, getLevelReward(2));

    await awardXp('xp-1', 1, 'QUEST', { referenceId: 'qa-noop', description: 'noop' });
    assert.equal(
      await PointTransaction.countDocuments({
        userId: 'xp-1',
        type: 'LEVEL_REWARD',
        referenceId: 'level-2'
      }),
      1
    );

    await createUser('ms-1', { points: 0, totalPointsEarned: 0 });
    await awardPoints('ms-1', 1000, 'CLICK', { referenceId: 'ms-seed', description: 'seed' });

    const milestoneTx = await PointTransaction.find({
      userId: 'ms-1',
      type: 'LIFETIME_MILESTONE',
      referenceId: 'lifetime-1000'
    });
    assert.equal(milestoneTx.length, 1);
    assert.equal(milestoneTx[0].amount, 100);

    await awardPoints('ms-1', 1, 'CLICK', { referenceId: 'ms-seed-2', description: 'more' });
    assert.equal(
      await PointTransaction.countDocuments({
        userId: 'ms-1',
        type: 'LIFETIME_MILESTONE',
        referenceId: 'lifetime-1000'
      }),
      1
    );
  });
});

describe('4. Referrals & ton_proof', () => {
  it('start_param ref_<CODE> locks referrerId; later codes ignored; self-referral rejected', async () => {
    const referrer = await createUser('ref-1', { username: 'referrer' });
    const other = await createUser('ref-2', { username: 'other' });

    const signup = await request(app)
      .post('/api/auth/dev')
      .send({ telegramId: 'ref-3', start: `ref_${referrer.referralCode}` });
    assert.equal(signup.status, 200);

    let referred = await User.findOne({ telegramId: 'ref-3' });
    assert.equal(referred.referrerId, 'ref-1');
    assert.equal(referred.referredBy, referrer.referralCode);

    await request(app)
      .post('/api/auth/dev')
      .send({ telegramId: 'ref-3', start: `ref_${other.referralCode}` });
    referred = await User.findOne({ telegramId: 'ref-3' });
    assert.equal(referred.referrerId, 'ref-1');

    // Self-referral: applyReferralOnSignup rejects when code matches the new user's own code.
    const lonely = await createUser('ref-6');
    const { applyReferralOnSignup } = await import('../src/services/referralService.js');
    const selfResult = await applyReferralOnSignup(lonely, lonely.referralCode);
    assert.equal(selfResult.applied, false);
    assert.equal(selfResult.reason, 'self_referral');
    assert.ok(!lonely.referrerId);
  });

  it('PATCH /api/users/update cannot set walletAddress or walletVerified', async () => {
    await createUser('patch-1', {
      walletAddress: null,
      walletVerified: false
    });

    const res = await request(app)
      .patch('/api/users/update')
      .set(authHeader('patch-1'))
      .send({
        walletAddress: 'EQattackerWallet',
        walletVerified: true,
        firstName: 'Patched'
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.firstName, 'Patched');
    assert.equal(res.body.data.walletVerified, false);
    assert.ok(!res.body.data.walletAddress || res.body.data.walletAddress !== 'EQattackerWallet');

    const user = await User.findOne({ telegramId: 'patch-1' });
    assert.equal(user.walletVerified, false);
    assert.notEqual(user.walletAddress, 'EQattackerWallet');
  });

  it('ton_proof nonce is single-use, domain-bound, and sets walletVerified on valid signature', async () => {
    await createUser('ton-1');
    const payload = await buildTonProofPayload('ton-1');

    const ok = await request(app)
      .post('/api/ton-proof/verify')
      .set(authHeader('ton-1'))
      .send(payload);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.walletVerified, true);
    assert.ok(ok.body.data.walletAddress);

    const user = await User.findOne({ telegramId: 'ton-1' });
    assert.equal(user.walletVerified, true);
    assert.equal(user.walletAddress, payload.address);

    const replay = await request(app)
      .post('/api/ton-proof/verify')
      .set(authHeader('ton-1'))
      .send(payload);
    assert.equal(replay.status, 400);
    assert.match(replay.body.error || replay.body.message || '', /nonce|Invalid/i);

    // Domain-bound: challenge for another user, mutate domain
    const payload2 = await buildTonProofPayload('ton-1');
    payload2.proof.domain.value = 'evil.example';
    const badDomain = await request(app)
      .post('/api/ton-proof/verify')
      .set(authHeader('ton-1'))
      .send(payload2);
    assert.equal(badDomain.status, 400);
  });
});

describe('5. Telegram Stars (XTR)', () => {
  it('creates PENDING STARS_SUBSCRIPTION invoice for 100 Stars', async () => {
    await createUser('stars-1');
    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$test-invoice' })
    });

    const res = await request(app)
      .post('/api/payments/stars/invoice')
      .set(authHeader('stars-1'));

    assert.equal(res.status, 200);
    assert.equal(res.body.stars, 100);
    assert.ok(res.body.paymentId);
    assert.equal(res.body.invoiceLink, 'https://t.me/$test-invoice');

    const payment = await Payment.findById(res.body.paymentId);
    assert.equal(payment.status, 'PENDING');
    assert.equal(payment.paymentKind, 'STARS_SUBSCRIPTION');
    assert.equal(payment.currency, 'XTR');
    assert.equal(payment.starsAmount, 100);
    assert.equal(payment.amount, 100);
  });

  it('pre_checkout_query validates amount/user and rejects mismatches', async () => {
    await createUser('stars-2');
    const payment = await Payment.create({
      userId: 'stars-2',
      externalPaymentId: 'stars-pre-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100
    });

    const ok = await reviewStarsPreCheckout({
      invoice_payload: String(payment._id),
      total_amount: 100,
      currency: 'XTR',
      from: { id: 'stars-2' }
    });
    assert.equal(ok.ok, true);

    const badAmount = await reviewStarsPreCheckout({
      invoice_payload: String(payment._id),
      total_amount: 50,
      currency: 'XTR',
      from: { id: 'stars-2' }
    });
    assert.equal(badAmount.ok, false);

    const badUser = await reviewStarsPreCheckout({
      invoice_payload: String(payment._id),
      total_amount: 100,
      currency: 'XTR',
      from: { id: 'someone-else' }
    });
    assert.equal(badUser.ok, false);
  });

  it('successful_payment activates 30 days; game-state reflects subscriber perks; replay is idempotent', async () => {
    await createUser('stars-3', {
      tapPower: 2,
      maxEnergy: 1000,
      energy: 1000,
      lastActive: new Date()
    });
    const payment = await Payment.create({
      userId: 'stars-3',
      externalPaymentId: 'stars-act-1',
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
        telegram_payment_charge_id: 'charge-qa-1'
      },
      'stars-3'
    );
    assert.equal(confirmed.status, 'CONFIRMED');

    const state = await request(app).get('/api/users/game-state').set(authHeader('stars-3'));
    assert.equal(state.status, 200);
    // App exposes tonSubscription.active (not a top-level isSubscriber field).
    assert.equal(state.body.data.tonSubscription.active, true);
    assert.equal(state.body.data.effectiveTapPower, 4);
    assert.equal(state.body.data.maxEnergy, 2000);
    assert.equal(state.body.data.tapPower, 2);
    assert.equal(state.body.data.baseMaxEnergy, 1000);

    const beforeExpiry = await User.findOne({ telegramId: 'stars-3' });
    const firstExpiry = new Date(beforeExpiry.tonSubscriptionExpiresAt).getTime();

    const again = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(payment._id),
        telegram_payment_charge_id: 'charge-qa-1'
      },
      'stars-3'
    );
    assert.equal(String(again._id), String(payment._id));

    const afterReplay = await User.findOne({ telegramId: 'stars-3' });
    assert.equal(new Date(afterReplay.tonSubscriptionExpiresAt).getTime(), firstExpiry);

    // Past expiry reverts to free-tier for game-state and sync-taps
    await User.updateOne(
      { telegramId: 'stars-3' },
      {
        $set: {
          tonSubscriptionExpiresAt: new Date(Date.now() - 60_000),
          energy: 10,
          lastActive: new Date()
        }
      }
    );

    const freeState = await request(app).get('/api/users/game-state').set(authHeader('stars-3'));
    assert.equal(freeState.body.data.tonSubscription.active, false);
    assert.equal(freeState.body.data.effectiveTapPower, 2);
    assert.equal(freeState.body.data.maxEnergy, 1000);

    const sync = await request(app)
      .post('/api/users/sync-taps')
      .set(authHeader('stars-3'))
      .send({ tapCount: 5 });
    assert.equal(sync.status, 200);
    assert.equal(sync.body.pointsEarned, 10); // 5 taps * tapPower 2 (free tier)
  });
});

describe('6. First-month referral split & admin settlement', () => {
  it('first Stars payment credits 50 PENDING when inviter walletVerified; renewals and unverified are 0', async () => {
    await createUser('inv-1', {
      walletAddress: 'EQVerifiedInviter',
      walletVerified: true
    });
    await createUser('buy-1', { referrerId: 'inv-1', tonFirstCommissionConsumed: false });

    const pay1 = await Payment.create({
      userId: 'buy-1',
      externalPaymentId: 'stars-split-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100
    });

    const first = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(pay1._id),
        telegram_payment_charge_id: 'split-charge-1'
      },
      'buy-1'
    );
    assert.equal(first.referrerShareStars, 50);
    assert.equal(first.referrerShareStatus, 'PENDING');
    assert.equal(first.referrerId, 'inv-1');

    const buyer = await User.findOne({ telegramId: 'buy-1' });
    assert.equal(buyer.tonFirstCommissionConsumed, true);
    const expiry1 = new Date(buyer.tonSubscriptionExpiresAt).getTime();

    // Month-2 renewal → 0
    const pay2 = await Payment.create({
      userId: 'buy-1',
      externalPaymentId: 'stars-split-2',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100
    });
    const second = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(pay2._id),
        telegram_payment_charge_id: 'split-charge-2'
      },
      'buy-1'
    );
    assert.equal(second.referrerShareStars, 0);
    assert.equal(second.referrerShareStatus, 'NONE');

    const afterRenew = await User.findOne({ telegramId: 'buy-1' });
    assert.ok(new Date(afterRenew.tonSubscriptionExpiresAt).getTime() > expiry1);

    // Unverified inviter → 0 (still consumes first-commission flag)
    await createUser('inv-2', { walletVerified: false, walletAddress: null });
    await createUser('buy-2', { referrerId: 'inv-2', tonFirstCommissionConsumed: false });
    const pay3 = await Payment.create({
      userId: 'buy-2',
      externalPaymentId: 'stars-split-3',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100
    });
    const unverified = await confirmStarsPayment(
      {
        currency: 'XTR',
        total_amount: 100,
        invoice_payload: String(pay3._id),
        telegram_payment_charge_id: 'split-charge-3'
      },
      'buy-2'
    );
    assert.equal(unverified.referrerShareStars, 0);
    assert.equal(unverified.referrerShareStatus, 'NONE');
    const buy2 = await User.findOne({ telegramId: 'buy-2' });
    assert.equal(buy2.tonFirstCommissionConsumed, true);
  });

  it('admin panel lists pending payouts and settles with txHash; player JWTs get 401/403', async () => {
    await createUser('inv-3', {
      username: 'payout_ref',
      walletAddress: 'EQPayoutWallet',
      walletVerified: true
    });
    const payment = await Payment.create({
      userId: 'buy-3',
      externalPaymentId: 'stars-admin-settle-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      referrerId: 'inv-3',
      referrerShareStars: 50,
      referrerShareStatus: 'PENDING',
      confirmedAt: new Date(Date.now() - 22 * 24 * 60 * 60 * 1000)
    });

    const noAuth = await request(app).get('/api/admin-panel/referral-payouts');
    assert.equal(noAuth.status, 401);

    await createUser('player-1');
    const playerDenied = await request(app)
      .get('/api/admin-panel/referral-payouts')
      .set(authHeader('player-1'));
    assert.equal(playerDenied.status, 403);

    const token = await panelLogin();
    const list = await request(app)
      .get('/api/admin-panel/referral-payouts')
      .set({ Authorization: `Bearer ${token}` });
    assert.equal(list.status, 200);
    assert.ok(list.body.data.some((r) => r.paymentId === String(payment._id)));

    const settle = await request(app)
      .post(`/api/admin-panel/referral-payouts/${payment._id}/settle`)
      .set({ Authorization: `Bearer ${token}` })
      .send({ txHash: 'qa-testnet-txhash-abc' });
    assert.equal(settle.status, 200);
    assert.equal(settle.body.data.referrerShareStatus, 'SETTLED');
    assert.equal(settle.body.data.settlementTxHash, 'qa-testnet-txhash-abc');
  });
});

describe('7. Campaigns, video codes & admin panel', () => {
  it('completing an active campaign awards YP/XP once and rejects duplicates', async () => {
    await createUser('camp-1');
    const campaign = await Campaign.create({
      type: 'SPONSORED_POST',
      title: 'QA Campaign',
      rewardPoints: 500,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 1000)
    });

    const complete = await request(app)
      .post(`/api/campaigns/${campaign._id}/complete`)
      .set(authHeader('camp-1'));
    assert.equal(complete.status, 200);
    assert.equal(complete.body.reward, 500);
    assert.equal(complete.body.duplicate, false);

    const campaignYp = await PointTransaction.findOne({
      userId: 'camp-1',
      type: 'SPONSORED_TASK',
      referenceId: String(campaign._id)
    });
    assert.ok(campaignYp);
    assert.equal(campaignYp.amount, 500);

    const user = await User.findOne({ telegramId: 'camp-1' });
    assert.ok(user.xp >= 100);
    // 500 campaign YP + possible level-up YP from campaign XP (idempotent ledger)
    assert.ok(user.points >= 500);

    const xpTx = await XpTransaction.findOne({
      userId: 'camp-1',
      referenceId: String(campaign._id)
    });
    assert.ok(xpTx);
    assert.equal(xpTx.amount, 100);

    const pointsAfterFirst = user.points;
    const dup = await request(app)
      .post(`/api/campaigns/${campaign._id}/complete`)
      .set(authHeader('camp-1'));
    assert.equal(dup.body.duplicate, true);

    const after = await User.findOne({ telegramId: 'camp-1' });
    assert.equal(after.points, pointsAfterFirst);
    assert.equal(
      await PointTransaction.countDocuments({
        userId: 'camp-1',
        type: 'SPONSORED_TASK',
        referenceId: String(campaign._id)
      }),
      1
    );
  });

  it('admin-panel login, access control, and no hardcoded bootstrap password constants', async () => {
    const wrong = await request(app)
      .post('/api/admin-panel/login')
      .send({ username: PANEL_USER, password: 'wrong-password' });
    assert.equal(wrong.status, 401);

    const ok = await request(app)
      .post('/api/admin-panel/login')
      .send({ username: PANEL_USER, password: PANEL_PASS });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);

    const blocked = await request(app).get('/api/admin-panel/me');
    assert.equal(blocked.status, 401);

    const me = await request(app)
      .get('/api/admin-panel/me')
      .set({ Authorization: `Bearer ${ok.body.token}` });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.username, PANEL_USER);

    // Assert source has no DEFAULT_BOOTSTRAP_PASSWORD-style constant
    const servicePath = path.join(__dirname, '../src/services/adminPanelService.js');
    const source = fs.readFileSync(servicePath, 'utf8');
    assert.equal(/DEFAULT_BOOTSTRAP_PASSWORD/.test(source), false);
    assert.equal(/DEFAULT_BOOTSTRAP_USERNAME/.test(source), false);
    assert.equal(/admin123|password123|changeme/i.test(source), false);

    // Video codes are admin-gated
    await createUser('vid-player');
    const playerVid = await request(app)
      .get('/api/video-codes')
      .set(authHeader('vid-player'));
    assert.equal(playerVid.status, 403);

    await createUser('999001');
    await VideoCode.create({
      taskId: 'qa-video-1',
      videoUrl: 'https://www.youtube.com/watch?v=qa',
      code: 'YORZAQA',
      hint: 'QA hint',
      points: 50,
      isActive: true
    });
    const adminVid = await request(app)
      .get('/api/video-codes')
      .set(authHeader('999001'));
    assert.equal(adminVid.status, 200);
  });
});
