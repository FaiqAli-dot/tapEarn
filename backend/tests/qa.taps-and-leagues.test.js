/**
 * Agent E — Adversarial QA: taps, energy, season score, league rollover.
 * Tests & report only — documents current vs expected where production is buggy.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import { POINT_SOURCES, COHORT_TARGET_SIZE, computeZoneSizes } from '../src/constants/leagues.js';
import { getSeasonBounds } from '../src/utils/seasonTime.js';
import { awardPoints } from '../src/services/pointsService.js';
import {
  addSeasonScore,
  allocateCohortSlot,
  ensureCurrentSeason,
  ensureSeasonEntry,
  weeklyLeaguesEnabled
} from '../src/services/seasonService.js';
import {
  rolloverSeason,
  runDueSeasonRollovers,
  forceEndSeasonForTests
} from '../src/services/seasonRolloverService.js';
import {
  processTapBatch,
  processSingleTap,
  resetTapRateLimits,
  validateTapRate,
  recordTapActivity,
  MAX_TAPS_PER_REQUEST,
  MAX_TAPS_PER_MINUTE,
  MIN_TAP_INTERVAL_MS
} from '../src/services/clickService.js';
import User from '../src/models/User.js';
import Season from '../src/models/Season.js';
import SeasonEntry from '../src/models/SeasonEntry.js';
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
    firstName: 'QA',
    energy: overrides.energy ?? 1000,
    maxEnergy: overrides.maxEnergy ?? 1000,
    tapPower: overrides.tapPower ?? 1,
    ...overrides
  });
  await user.save();
  return user;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'qa-taps-leagues-jwt';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.TAP_RATE_LIMIT_MAX = '1000';
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  process.env.FEATURE_BOSS_EVENTS = 'false';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';
  process.env.SEASON_ROLLOVER_STALE_MS = '1000';

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('qa-taps-leagues'));
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  process.env.FEATURE_BOSS_EVENTS = 'false';
  process.env.SEASON_ROLLOVER_STALE_MS = '1000';
  resetTapRateLimits();
  await Promise.all([
    User.deleteMany({}),
    Season.deleteMany({}),
    SeasonEntry.deleteMany({}),
    PointTransaction.deleteMany({})
  ]);
});

describe('QA taps — batch abuse & rate/energy gates', () => {
  it('rejects oversized batch (> MAX_TAPS_PER_REQUEST) via HTTP and service', async () => {
    await createUser('tap-over');
    const oversized = MAX_TAPS_PER_REQUEST + 1;

    const http = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('tap-over'))
      .send({ tapCount: oversized });
    assert.equal(http.status, 400);
    assert.match(http.body.error, /Maximum|rate|tap/i);

    await assert.rejects(
      () => processTapBatch('tap-over', oversized),
      /Maximum|rate/i
    );
  });

  it('rejects negative tapCount; zero is a no-op sync', async () => {
    await createUser('tap-neg', { energy: 50 });

    const neg = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('tap-neg'))
      .send({ tapCount: -5 });
    assert.equal(neg.status, 400);

    await assert.rejects(() => processTapBatch('tap-neg', -1), /Invalid tap count/i);

    const zero = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('tap-neg'))
      .send({ tapCount: 0 });
    assert.equal(zero.status, 200);
    assert.equal(zero.body.syncedTaps, 0);
    assert.equal(zero.body.pointsEarned, 0);
  });

  it('TODO(QA-FINDING-P1-TAPCOUNT-VALIDATION): non-integer tapCount lacks strict route validation', async () => {
    await createUser('tap-nan', { energy: 100, totalTaps: 0, lastActive: new Date() });

    // Current guard: `tapCount === undefined || tapCount < 0` only.
    // Expected: reject unless Number.isInteger(tapCount) && tapCount >= 0.

    // Boolean true coerces via Math.min(true, budget) → 1 tap (CURRENT leak surface).
    const boolRes = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('tap-nan'))
      .send({ tapCount: true });
    if (boolRes.status === 200) {
      // Document current coercion; fix should make this 400.
      assert.equal(boolRes.body.syncedTaps, 1);
      await User.updateOne(
        { telegramId: 'tap-nan' },
        { $set: { totalTaps: 0, energy: 100, lastActive: new Date() } }
      );
      resetTapRateLimits();
    }

    for (const body of [{ tapCount: 'NaN' }, { tapCount: null }, { tapCount: {} }]) {
      const res = await request(app)
        .post('/api/users/sync-taps')
        .set(auth('tap-nan'))
        .send(body);
      assert.notEqual(res.status, 200, `unexpected success for ${JSON.stringify(body)}`);
    }

    const user = await User.findOne({ telegramId: 'tap-nan' });
    assert.equal(user.totalTaps, 0);
  });

  it('TODO(QA-FINDING-P2-TAPCOUNT-FLOAT): float tapCount is not integer-clamped at HTTP', async () => {
    await createUser('tap-float', { energy: 100, tapPower: 1, totalTaps: 0, lastActive: new Date() });

    const floatRes = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('tap-float'))
      .send({ tapCount: 3.9 });

    // Current: 3.9 passes `tapCount < 0` and reaches processTapBatch.
    // Assert no runaway over-credit; prefer Number.isInteger rejection (400).
    if (floatRes.status === 200) {
      const user = await User.findOne({ telegramId: 'tap-float' });
      assert.ok(user.totalTaps <= 4);
      assert.ok(user.totalTaps >= 3);
    } else {
      assert.equal(floatRes.status, 400);
    }
  });

  it('enforces per-minute tap budget (MAX_TAPS_PER_MINUTE) and clamps remaining', async () => {
    await createUser('tap-rate', { energy: 5000, maxEnergy: 5000 });
    recordTapActivity('tap-rate', MAX_TAPS_PER_MINUTE - 10);

    const check = validateTapRate('tap-rate', 50);
    assert.equal(check.ok, true);
    assert.equal(check.allowedTaps, 10);

    const result = await processTapBatch('tap-rate', 50);
    assert.equal(result.syncedTaps, 10);

    const blocked = validateTapRate('tap-rate', 1);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.allowedTaps, 0);
  });

  it('cannot bypass energy: empty energy rejects; sync clamps to current energy', async () => {
    await createUser('tap-energy', { energy: 0, maxEnergy: 1000, lastActive: new Date() });
    await assert.rejects(() => processSingleTap('tap-energy'), /energy/i);
    await assert.rejects(() => processTapBatch('tap-energy', 5), /energy/i);

    await User.updateOne(
      { telegramId: 'tap-energy' },
      { $set: { energy: 7, lastActive: new Date() } }
    );
    resetTapRateLimits();
    const capped = await processTapBatch('tap-energy', 100);
    assert.equal(capped.syncedTaps, 7);
  });

  it('TODO(QA-FINDING-P3-MIN-TAP-INTERVAL): MIN_TAP_INTERVAL_MS is exported but never enforced', () => {
    assert.equal(MIN_TAP_INTERVAL_MS, 50);
    // Current: no call sites enforce inter-tap spacing (only per-minute budget).
    // Rapid successive processSingleTap calls are allowed until minute budget.
    assert.ok(typeof MIN_TAP_INTERVAL_MS === 'number');
  });

  it('single-tap referenceId replay is idempotent for YP (tap-{totalTaps})', async () => {
    await createUser('tap-replay', { energy: 50, tapPower: 1, totalTaps: 0 });
    const first = await processSingleTap('tap-replay');
    assert.equal(first.duplicate, false);
    assert.equal(first.totalTaps, 1);

    // Replaying the same PointTransaction reference must not double YP.
    const replay = await awardPoints('tap-replay', 1, 'CLICK', {
      referenceId: 'tap-1',
      source: POINT_SOURCES.TAP,
      scoreAmount: 1
    });
    assert.equal(replay.duplicate, true);
    const user = await User.findOne({ telegramId: 'tap-replay' });
    assert.equal(user.points, first.points);
  });
});

describe('QA season score — parity, double-apply, Monday boundary', () => {
  it('member 2× YP does not inflate season score vs free peer', async () => {
    await createUser('free-par', { tapPower: 3, energy: 500 });
    await createUser('mem-par', {
      tapPower: 3,
      energy: 500,
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date('2099-01-01')
    });

    await processTapBatch('free-par', 20);
    await processTapBatch('mem-par', 20);

    const free = await User.findOne({ telegramId: 'free-par' });
    const mem = await User.findOne({ telegramId: 'mem-par' });
    assert.equal(free.points, 60);
    assert.equal(mem.points, 120);

    const freeEntry = await SeasonEntry.findOne({ userId: 'free-par' });
    const memEntry = await SeasonEntry.findOne({ userId: 'mem-par' });
    assert.equal(freeEntry.score, 60);
    assert.equal(memEntry.score, 60);
  });

  it('referenceId replay never double-applies season score', async () => {
    await createUser('score-dup');
    const first = await awardPoints('score-dup', 15, 'CLICK', {
      referenceId: 'qa-score-dup',
      source: POINT_SOURCES.TAP,
      scoreAmount: 15
    });
    assert.equal(first.duplicate, false);

    for (let i = 0; i < 5; i += 1) {
      const r = await awardPoints('score-dup', 15, 'CLICK', {
        referenceId: 'qa-score-dup',
        source: POINT_SOURCES.TAP,
        scoreAmount: 15
      });
      assert.equal(r.duplicate, true);
    }

    const entry = await SeasonEntry.findOne({ userId: 'score-dup' });
    assert.equal(entry.score, 15);
    assert.equal(
      await PointTransaction.countDocuments({
        userId: 'score-dup',
        referenceId: 'qa-score-dup'
      }),
      1
    );
  });

  it('Monday 00:00 UTC boundary: taps before/at/after rollover land in correct season', async () => {
    assert.equal(weeklyLeaguesEnabled(), true);

    const before = new Date('2026-03-29T23:59:59.000Z'); // Sunday
    const at = new Date('2026-03-30T00:00:00.000Z'); // Monday boundary
    const after = new Date('2026-03-30T00:00:01.000Z');

    const bBefore = getSeasonBounds(before);
    const bAt = getSeasonBounds(at);
    const bAfter = getSeasonBounds(after);
    assert.equal(bBefore.seasonKey, '2026-03-23');
    assert.equal(bAt.seasonKey, '2026-03-30');
    assert.equal(bAfter.seasonKey, '2026-03-30');
    assert.notEqual(bBefore.seasonKey, bAt.seasonKey);

    await createUser('bound-tap');

    await addSeasonScore('bound-tap', 10, POINT_SOURCES.TAP, before);
    let entryOld = await SeasonEntry.findOne({ userId: 'bound-tap', seasonKey: '2026-03-23' });
    assert.ok(entryOld);
    assert.equal(entryOld.score, 10);

    await addSeasonScore('bound-tap', 7, POINT_SOURCES.TAP, at);
    const entryNew = await SeasonEntry.findOne({ userId: 'bound-tap', seasonKey: '2026-03-30' });
    assert.ok(entryNew);
    assert.equal(entryNew.score, 7);

    entryOld = await SeasonEntry.findOne({ userId: 'bound-tap', seasonKey: '2026-03-23' });
    assert.equal(entryOld.score, 10); // prior week unchanged
  });
});

describe('QA league rollover — stale reclaim, zones, cohort concurrency', () => {
  it('stale ROLLING_OVER claim is reclaimed and completes', async () => {
    process.env.SEASON_ROLLOVER_STALE_MS = '1000';
    const season = await ensureCurrentSeason(new Date('2026-03-25T12:00:00.000Z'));
    await createUser('roll-1', { currentLeagueTier: 'BRONZE' });
    await SeasonEntry.create({
      seasonId: season._id,
      seasonKey: season.seasonKey,
      userId: 'roll-1',
      tier: 'BRONZE',
      cohortIndex: 0,
      score: 50,
      firstScoreAt: new Date('2026-03-23T01:00:00.000Z')
    });

    await forceEndSeasonForTests(season._id, new Date('2026-03-22T00:00:00.000Z'));

    // Simulated rollover clock — claim timestamp must be stale relative to THIS now,
    // not wall-clock Date.now() (which can be months after the fixture season).
    const rolloverNow = new Date('2026-03-30T00:01:00.000Z');
    await Season.updateOne(
      { _id: season._id },
      {
        $set: {
          status: 'ROLLING_OVER',
          rolloverClaimedAt: new Date(rolloverNow.getTime() - 60_000)
        }
      }
    );

    const result = await rolloverSeason(season._id, rolloverNow);
    assert.equal(result.skipped, false);
    assert.equal(result.recoveredStale, true);
    assert.equal(result.season.status, 'COMPLETED');
  });

  it('fresh ROLLING_OVER claim is held (not double-processed)', async () => {
    process.env.SEASON_ROLLOVER_STALE_MS = '600000';
    const season = await ensureCurrentSeason(new Date('2026-03-25T12:00:00.000Z'));
    await forceEndSeasonForTests(season._id, new Date('2026-03-22T00:00:00.000Z'));
    await Season.updateOne(
      { _id: season._id },
      {
        $set: {
          status: 'ROLLING_OVER',
          rolloverClaimedAt: new Date()
        }
      }
    );

    const held = await rolloverSeason(season._id, new Date('2026-03-30T00:01:00.000Z'));
    assert.equal(held.skipped, true);
    assert.equal(held.reason, 'claim_held');
  });

  it('small-cohort promote/relegate zones never overlap', () => {
    for (const tier of ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND']) {
      for (let n = 0; n <= 50; n += 1) {
        const { promoteCount, relegateCount } = computeZoneSizes(n, tier);
        assert.ok(promoteCount + relegateCount <= n || n === 0);
        if (tier === 'BRONZE') assert.equal(relegateCount, 0);
        if (tier === 'DIAMOND') assert.equal(promoteCount, 0);
        if (n >= 2 && promoteCount > 0 && relegateCount > 0) {
          // Zones: ranks 1..P promote, ranks (n-R+1)..n relegate — no overlap
          assert.ok(promoteCount < n - relegateCount + 1 || promoteCount + relegateCount <= n);
        }
      }
    }
  });

  it('cohort slot accounting under high concurrency stays exact', async () => {
    const season = await ensureCurrentSeason();
    const slots = await Promise.all(
      Array.from({ length: COHORT_TARGET_SIZE + 25 }, () =>
        allocateCohortSlot(season._id, 'GOLD')
      )
    );
    const counts = slots.reduce((acc, idx) => {
      acc[idx] = (acc[idx] || 0) + 1;
      return acc;
    }, {});
    assert.equal(counts[0], COHORT_TARGET_SIZE);
    assert.equal(counts[1], 25);

    const refreshed = await Season.findById(season._id);
    assert.equal(refreshed.cohortFill.GOLD.index, 1);
    assert.equal(refreshed.cohortFill.GOLD.count, 25);
  });

  it('runDueSeasonRollovers processes ended ACTIVE seasons', async () => {
    const season = await ensureCurrentSeason(new Date('2026-03-25T12:00:00.000Z'));
    await createUser('due-1', { currentLeagueTier: 'SILVER' });
    await ensureSeasonEntry(season, await User.findOne({ telegramId: 'due-1' }));
    await SeasonEntry.updateOne(
      { userId: 'due-1' },
      { $set: { score: 10, firstScoreAt: new Date('2026-03-24T00:00:00.000Z') } }
    );
    await forceEndSeasonForTests(season._id, new Date('2026-03-22T00:00:00.000Z'));

    const due = await runDueSeasonRollovers(new Date('2026-03-30T00:05:00.000Z'));
    assert.equal(due.enabled, true);
    assert.ok(due.rolled.some((r) => r.seasonKey === season.seasonKey && r.skipped === false));

    const done = await Season.findById(season._id);
    assert.equal(done.status, 'COMPLETED');
  });
});
