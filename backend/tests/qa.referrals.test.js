/**
 * Agent E — Adversarial QA: referral farming, velocity, milestones, wallet unique.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import { applyReferralOnSignup, checkReferralVelocity } from '../src/services/referralService.js';
import {
  maybeCreditActiveReferral,
  isInviteeActive
} from '../src/services/referralMilestoneService.js';
import {
  REFERRAL_ACTIVE_MIN_TAPS,
  REFERRAL_ACTIVE_MIN_LEVEL
} from '../src/constants/referralMilestones.js';
import { normalizeReferralCode } from '../src/utils/telegramAuth.js';
import { processTapBatch, resetTapRateLimits } from '../src/services/clickService.js';
import { referralVelocityLimits } from '../src/config/featureFlags.js';
import User from '../src/models/User.js';
import PointTransaction from '../src/models/PointTransaction.js';

let memoryServer;
let app;

function auth(telegramId) {
  return {
    Authorization: `Bearer ${signSessionToken({ telegramId: String(telegramId) })}`
  };
}

async function createUser(telegramId, overrides = {}) {
  const user = new User({
    telegramId: String(telegramId),
    username: overrides.username || `u${telegramId}`,
    firstName: 'QARef',
    ...overrides
  });
  await user.save();
  return user;
}

async function signupWithStart(telegramId, start) {
  const res = await request(app)
    .post('/api/auth/dev')
    .send({
      telegramId: String(telegramId),
      username: `u${telegramId}`,
      firstName: 'Invitee',
      start
    });
  return res;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'qa-referrals-jwt';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.TAP_RATE_LIMIT_MAX = '1000';
  process.env.FEATURE_REFERRAL_MILESTONES = 'true';
  process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'true';
  process.env.REFERRAL_VELOCITY_PER_HOUR = '3';
  process.env.REFERRAL_VELOCITY_PER_DAY = '10';
  process.env.FEATURE_WEEKLY_LEAGUES = 'false';
  process.env.FEATURE_BOSS_EVENTS = 'false';

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('qa-referrals'));
  // autoIndex builds run in the background after connect. The wallet-reuse
  // case below expects a duplicate to be rejected, so wait until the unique
  // index exists before any test writes users.
  await User.init();
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_REFERRAL_MILESTONES = 'true';
  process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'true';
  process.env.REFERRAL_VELOCITY_PER_HOUR = '3';
  process.env.REFERRAL_VELOCITY_PER_DAY = '10';
  resetTapRateLimits();
  await Promise.all([User.deleteMany({}), PointTransaction.deleteMany({})]);
});

describe('QA referral farming — multi-account & velocity boundaries', () => {
  it('velocity defaults are 3/hour and 10/day', () => {
    const limits = referralVelocityLimits();
    assert.equal(limits.perHour, 3);
    assert.equal(limits.perDay, 10);
  });

  it('allows exactly 3 invites/hour then blocks the 4th (429)', async () => {
    const referrer = await createUser('farm-ref', { referralCode: 'FARMCODE1' });
    const now = new Date();

    for (let i = 0; i < 3; i += 1) {
      const invitee = await createUser(`farm-ok-${i}`);
      const applied = await applyReferralOnSignup(invitee, 'FARMCODE1');
      assert.equal(applied.applied, true);
      await invitee.save();
    }

    const refreshed = await User.findOne({ telegramId: 'farm-ref' });
    assert.equal(refreshed.referrals.length, 3);
    const atCap = checkReferralVelocity(refreshed, now);
    assert.equal(atCap.ok, false);
    assert.equal(atCap.reason, 'velocity_hour');

    const blocked = await createUser('farm-block');
    await assert.rejects(
      () => applyReferralOnSignup(blocked, 'FARMCODE1'),
      (err) => err.status === 429
    );

    // Signup via HTTP still succeeds (velocity must not block account creation).
    const http = await signupWithStart('farm-http-4', 'FARMCODE1');
    assert.equal(http.status, 200);
    assert.equal(http.body.user.referredBy, null);
    void referrer;
  });

  it('daily cap (10/day) blocks even when under hourly limit', async () => {
    process.env.REFERRAL_VELOCITY_PER_HOUR = '20';
    process.env.REFERRAL_VELOCITY_PER_DAY = '10';
    const referrer = await createUser('day-ref', { referralCode: 'DAYCODE01' });
    const now = new Date();
    referrer.referrals = Array.from({ length: 10 }, (_, i) => ({
      userId: `day-u-${i}`,
      username: `day-u-${i}`,
      joinedAt: new Date(now.getTime() - (i + 1) * 90 * 60 * 1000) // spread >1h apart
    }));
    await referrer.save();

    const check = checkReferralVelocity(referrer, now);
    assert.equal(check.ok, false);
    assert.equal(check.reason, 'velocity_day');

    const newbie = await createUser('day-new');
    await assert.rejects(
      () => applyReferralOnSignup(newbie, 'DAYCODE01'),
      (err) => err.status === 429
    );
  });

  it('velocity flag-off allows unlimited applies', async () => {
    process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'false';
    await createUser('off-ref', { referralCode: 'OFFCODE01' });
    for (let i = 0; i < 5; i += 1) {
      const invitee = await createUser(`off-inv-${i}`);
      const applied = await applyReferralOnSignup(invitee, 'OFFCODE01');
      assert.equal(applied.applied, true);
      await invitee.save();
    }
    const ref = await User.findOne({ telegramId: 'off-ref' });
    assert.equal(ref.referrals.length, 5);
  });
});

describe('QA active-invitee milestones — races & thresholds', () => {
  it('isInviteeActive at exact boundaries (100 taps OR level 2)', () => {
    assert.equal(isInviteeActive({ totalTaps: REFERRAL_ACTIVE_MIN_TAPS - 1, level: 1 }), false);
    assert.equal(isInviteeActive({ totalTaps: REFERRAL_ACTIVE_MIN_TAPS, level: 1 }), true);
    assert.equal(isInviteeActive({ totalTaps: 0, level: REFERRAL_ACTIVE_MIN_LEVEL }), true);
    assert.equal(isInviteeActive({ totalTaps: 0, level: REFERRAL_ACTIVE_MIN_LEVEL - 1 }), false);
  });

  it('concurrent maybeCreditActiveReferral credits inviter exactly once', async () => {
    await createUser('race-ref', { referralCode: 'RACECODE1', activeReferralCount: 0 });
    await createUser('race-inv', {
      referrerId: 'race-ref',
      referredBy: 'RACECODE1',
      totalTaps: 100,
      level: 1,
      referralActiveCredited: false
    });

    const results = await Promise.all(
      Array.from({ length: 20 }, () => maybeCreditActiveReferral('race-inv'))
    );
    const credited = results.filter((r) => r.credited);
    assert.equal(credited.length, 1);

    const inv = await User.findOne({ telegramId: 'race-inv' });
    assert.equal(inv.referralActiveCredited, true);
    const ref = await User.findOne({ telegramId: 'race-ref' });
    assert.equal(ref.activeReferralCount, 1);
    assert.equal(
      await PointTransaction.countDocuments({
        userId: 'race-ref',
        type: 'REFERRAL_MILESTONE',
        referenceId: 'referral-milestone-1'
      }),
      1
    );
  });

  it('tap-sync path activates at 100 taps without double-count on repeat sync', async () => {
    await createUser('sync-ref', { referralCode: 'SYNCCODE1' });
    await createUser('sync-inv', {
      referrerId: 'sync-ref',
      referredBy: 'SYNCCODE1',
      energy: 500,
      maxEnergy: 500,
      totalTaps: 0,
      level: 1
    });

    await processTapBatch('sync-inv', 100);
    let inv = await User.findOne({ telegramId: 'sync-inv' });
    assert.ok(inv.totalTaps >= 100);
    assert.equal(inv.referralActiveCredited, true);

    resetTapRateLimits();
    await User.updateOne(
      { telegramId: 'sync-inv' },
      { $set: { energy: 50, lastActive: new Date() } }
    );
    await processTapBatch('sync-inv', 10);

    const ref = await User.findOne({ telegramId: 'sync-ref' });
    assert.equal(ref.activeReferralCount, 1);
  });
});

describe('QA self-referral & start-param variants', () => {
  it('rejects self-referral (same user / same code)', async () => {
    const self = await createUser('self-1', { referralCode: 'SELFCODE1' });
    const result = await applyReferralOnSignup(self, 'SELFCODE1');
    assert.equal(result.applied, false);
    assert.equal(result.reason, 'self_referral');
  });

  it('lowercase/mixed-case start params bind after normalizeReferralCode uppercasing', async () => {
    await createUser('case-ref', { referralCode: 'CASECODE1' });

    assert.equal(normalizeReferralCode('ref_CASECODE1'), 'CASECODE1');
    assert.equal(normalizeReferralCode('ref_casecode1'), 'CASECODE1');
    assert.equal(normalizeReferralCode('ref_CaseCode1'), 'CASECODE1');
    assert.equal(normalizeReferralCode('casecode1'), 'CASECODE1');

    // Raw lowercase still fails at the service (lookup is exact); normalize first.
    const inviteeRaw = await createUser('case-inv-raw');
    const lowerRaw = await applyReferralOnSignup(inviteeRaw, 'casecode1');
    assert.equal(lowerRaw.applied, false);
    assert.equal(lowerRaw.reason, 'invalid_referrer');

    const inviteeNorm = await createUser('case-inv-norm');
    const applied = await applyReferralOnSignup(
      inviteeNorm,
      normalizeReferralCode('ref_casecode1')
    );
    assert.equal(applied.applied, true);

    const http = await signupWithStart('case-inv-http', 'ref_CaSeCoDe1');
    assert.equal(http.status, 200);
    assert.equal(http.body.user.referredBy, 'CASECODE1');
  });

  it('duplicate start on existing user is ignored (permanent lock / no rebind)', async () => {
    await createUser('lock-ref', { referralCode: 'LOCKCODE1' });
    await createUser('lock-ref2', { referralCode: 'LOCKCODE2' });

    const first = await signupWithStart('lock-inv', 'LOCKCODE1');
    assert.equal(first.status, 200);
    assert.equal(first.body.user.referredBy, 'LOCKCODE1');

    const second = await signupWithStart('lock-inv', 'LOCKCODE2');
    assert.equal(second.status, 200);
    assert.equal(second.body.user.referredBy, 'LOCKCODE1');

    const inv = await User.findOne({ telegramId: 'lock-inv' });
    assert.equal(inv.referrerId, 'lock-ref');
    assert.equal(inv.referredBy, 'LOCKCODE1');
  });

  it('HTTP self-referral via own start param leaves referredBy null', async () => {
    const me = await createUser('http-self', { referralCode: 'HTTPSELF1' });
    const res = await signupWithStart('http-self-new', me.referralCode);
    // Different telegramId using someone else's... use own code via second account attempt:
    const selfSignup = await request(app)
      .post('/api/auth/dev')
      .send({
        telegramId: 'http-self',
        username: 'http-self',
        start: 'HTTPSELF1'
      });
    assert.equal(selfSignup.status, 200);
    // Existing user path — referral not re-applied; referredBy stays null
    const user = await User.findOne({ telegramId: 'http-self' });
    assert.equal(user.referredBy || null, null);
  });
});

describe('QA wallet reuse across accounts', () => {
  it('partial unique index: duplicate non-empty wallet rejected; null/"" allowed', async () => {
    await createUser('wal-1', { walletAddress: 'EQQaWalletReuseAAA', walletVerified: true });
    await assert.rejects(
      () => createUser('wal-2', { walletAddress: 'EQQaWalletReuseAAA', walletVerified: true }),
      (err) => err.code === 11000
    );

    await createUser('wal-null-a');
    await createUser('wal-null-b');
    await createUser('wal-empty-a', { walletAddress: '' });
    await createUser('wal-empty-b', { walletAddress: '' });
    await createUser('wal-null-c', { walletAddress: null });

    assert.equal(await User.countDocuments({ walletAddress: 'EQQaWalletReuseAAA' }), 1);
  });
});

describe('QA referral milestones feature flag', () => {
  it('flag-off: maybeCreditActiveReferral is a no-op', async () => {
    process.env.FEATURE_REFERRAL_MILESTONES = 'false';
    await createUser('flag-ref');
    await createUser('flag-inv', {
      referrerId: 'flag-ref',
      totalTaps: 200,
      level: 5
    });
    const result = await maybeCreditActiveReferral('flag-inv');
    assert.equal(result.credited, false);
    const ref = await User.findOne({ telegramId: 'flag-ref' });
    assert.equal(ref.activeReferralCount || 0, 0);
  });
});

// Keep auth helper referenced for potential HTTP milestone probes.
void auth;
