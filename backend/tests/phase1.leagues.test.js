/**
 * Phase 1 — Weekly Leagues & Seasons (incl. PR #24 review fixes).
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import {
  POINT_SOURCES,
  COHORT_TARGET_SIZE,
  computeZoneSizes,
  applyMemberCosmetic,
  rewardForRank
} from '../src/constants/leagues.js';
import { getSeasonBounds } from '../src/utils/seasonTime.js';
import { awardPoints } from '../src/services/pointsService.js';
import {
  addSeasonScore,
  allocateCohortSlot,
  ensureCurrentSeason,
  ensureSeasonEntry,
  sortEntriesForRanking,
  weeklyLeaguesEnabled
} from '../src/services/seasonService.js';
import {
  rolloverSeason,
  runDueSeasonRollovers,
  forceEndSeasonForTests
} from '../src/services/seasonRolloverService.js';
import { processTapBatch, resetTapRateLimits } from '../src/services/clickService.js';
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
    firstName: 'P1',
    ...overrides
  });
  await user.save();
  return user;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'phase1-jwt-secret';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';
  process.env.SEASON_ROLLOVER_STALE_MS = '1000';

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('phase1'));
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  resetTapRateLimits();
  await Promise.all([
    User.deleteMany({}),
    Season.deleteMany({}),
    SeasonEntry.deleteMany({}),
    PointTransaction.deleteMany({})
  ]);
});

describe('season time bounds', () => {
  it('uses Monday 00:00 UTC → next Monday for mid-week and Sunday', () => {
    const wed = getSeasonBounds(new Date('2026-03-25T15:30:00.000Z'));
    assert.equal(wed.seasonKey, '2026-03-23');
    assert.equal(wed.startsAt.toISOString(), '2026-03-23T00:00:00.000Z');
    assert.equal(wed.endsAt.toISOString(), '2026-03-30T00:00:00.000Z');

    const sun = getSeasonBounds(new Date('2026-03-29T23:59:59.000Z'));
    assert.equal(sun.seasonKey, '2026-03-23');

    const mon = getSeasonBounds(new Date('2026-03-30T00:00:00.000Z'));
    assert.equal(mon.seasonKey, '2026-03-30');
  });
});

describe('awardPoints season score attribution', () => {
  it('TAP and QUEST increment season score; excluded sources do not', async () => {
    await createUser('score-1');

    await awardPoints('score-1', 10, 'CLICK', {
      referenceId: 'tap-a',
      source: POINT_SOURCES.TAP
    });
    await awardPoints('score-1', 25, 'QUEST_REWARD', {
      referenceId: 'quest-a',
      source: POINT_SOURCES.QUEST
    });
    await awardPoints('score-1', 100, 'REFERRAL', {
      referenceId: 'ref-a',
      source: POINT_SOURCES.REFERRAL
    });
    await awardPoints('score-1', 50, 'REFERRAL_MILESTONE', {
      referenceId: 'refm-a',
      source: POINT_SOURCES.REFERRAL_MILESTONE
    });
    await awardPoints('score-1', 80, 'SPONSORED_TASK', {
      referenceId: 'camp-a',
      source: POINT_SOURCES.CAMPAIGN
    });
    await awardPoints('score-1', 40, 'LEVEL_REWARD', {
      referenceId: 'lvl-a',
      source: POINT_SOURCES.LEVEL_REWARD
    });
    await awardPoints('score-1', 15, 'SEASON_REWARD', {
      referenceId: 'season-a',
      source: POINT_SOURCES.SEASON_REWARD
    });

    const season = await Season.findOne({});
    assert.ok(season);
    const entry = await SeasonEntry.findOne({ userId: 'score-1', seasonId: season._id });
    assert.equal(entry.score, 35);
  });

  it('skips season score updates when FEATURE_WEEKLY_LEAGUES=false', async () => {
    process.env.FEATURE_WEEKLY_LEAGUES = 'false';
    assert.equal(weeklyLeaguesEnabled(), false);
    await createUser('score-off');
    await awardPoints('score-off', 50, 'CLICK', {
      referenceId: 'tap-off',
      source: POINT_SOURCES.TAP
    });
    assert.equal(await Season.countDocuments({}), 0);
    assert.equal(await SeasonEntry.countDocuments({}), 0);
  });

  it('member and free user with identical taps get identical season score; member earns more YP', async () => {
    await createUser('free-tap', { tapPower: 2, energy: 1000 });
    await createUser('member-tap', {
      tapPower: 2,
      energy: 2000,
      maxEnergy: 1000,
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date('2099-01-01')
    });

    await processTapBatch('free-tap', 10);
    await processTapBatch('member-tap', 10);

    const freeUser = await User.findOne({ telegramId: 'free-tap' });
    const memberUser = await User.findOne({ telegramId: 'member-tap' });
    assert.equal(freeUser.points, 20); // 10 * 2
    assert.equal(memberUser.points, 40); // 10 * 2 * 2 member

    const freeEntry = await SeasonEntry.findOne({ userId: 'free-tap' });
    const memberEntry = await SeasonEntry.findOne({ userId: 'member-tap' });
    assert.equal(freeEntry.score, 20); // 10 * base tapPower 2
    assert.equal(memberEntry.score, 20); // same base score, no 2× advantage
  });

  it('retries season score on referenceId replay after a failed first apply', async () => {
    await createUser('retry-1');

    // First grant succeeds for YP; then we simulate a failed season-score apply
    // by clearing the applied flag and wiping season state (as if addSeasonScore threw
    // after the PointTransaction was created but before the score stuck).
    const first = await awardPoints('retry-1', 11, 'CLICK', {
      referenceId: 'retry-ref',
      source: POINT_SOURCES.TAP,
      scoreAmount: 11
    });
    assert.equal(first.duplicate, false);
    const tx = first.transaction;
    assert.ok(tx);

    await PointTransaction.updateOne(
      { _id: tx._id },
      { $set: { seasonScoreApplied: false, seasonScoreAmount: 11 } }
    );
    await SeasonEntry.deleteMany({ userId: 'retry-1' });
    await Season.deleteMany({});

    const replay1 = await awardPoints('retry-1', 11, 'CLICK', {
      referenceId: 'retry-ref',
      source: POINT_SOURCES.TAP,
      scoreAmount: 11
    });
    assert.equal(replay1.duplicate, true);

    const entry = await SeasonEntry.findOne({ userId: 'retry-1' });
    assert.ok(entry);
    assert.equal(entry.score, 11);

    const txAfter = await PointTransaction.findById(tx._id);
    assert.equal(txAfter.seasonScoreApplied, true);

    const replay2 = await awardPoints('retry-1', 11, 'CLICK', {
      referenceId: 'retry-ref',
      source: POINT_SOURCES.TAP,
      scoreAmount: 11
    });
    assert.equal(replay2.duplicate, true);
    const entry2 = await SeasonEntry.findOne({ userId: 'retry-1' });
    assert.equal(entry2.score, 11); // no double-apply
  });
});

describe('cohort assignment', () => {
  it('mid-season joiner lands in BRONZE open cohort; 51st player opens cohort #2', async () => {
    const season = await ensureCurrentSeason();
    assert.equal(season.status, 'ACTIVE');

    for (let i = 0; i < COHORT_TARGET_SIZE; i += 1) {
      const u = await createUser(`c-${i}`);
      const entry = await ensureSeasonEntry(season, u);
      assert.equal(entry.tier, 'BRONZE');
      assert.equal(entry.cohortIndex, 0);
    }

    const overflow = await createUser('c-overflow');
    const entry51 = await ensureSeasonEntry(season, overflow);
    assert.equal(entry51.tier, 'BRONZE');
    assert.equal(entry51.cohortIndex, 1);

    const refreshed = await Season.findById(season._id);
    assert.equal(refreshed.cohortFill.BRONZE.index, 1);
    assert.equal(refreshed.cohortFill.BRONZE.count, 1);
  });

  it('allocateCohortSlot is safe under concurrent pressure', async () => {
    const season = await ensureCurrentSeason();
    const slots = await Promise.all(
      Array.from({ length: 60 }, () => allocateCohortSlot(season._id, 'SILVER'))
    );
    const counts = slots.reduce((acc, idx) => {
      acc[idx] = (acc[idx] || 0) + 1;
      return acc;
    }, {});
    assert.equal(counts[0], 50);
    assert.equal(counts[1], 10);
  });

  it('same-user concurrent ensureSeasonEntry does not leak cohortFill', async () => {
    const season = await ensureCurrentSeason();
    const user = await createUser('leak-1');

    await Promise.all(
      Array.from({ length: 12 }, () => ensureSeasonEntry(season, user))
    );

    assert.equal(await SeasonEntry.countDocuments({ userId: 'leak-1' }), 1);
    const refreshed = await Season.findById(season._id);
    assert.equal(refreshed.cohortFill.BRONZE.count, 1);
  });

  it('same-user concurrent awardPoints creates one SeasonEntry and cohortFill=1', async () => {
    await createUser('conc-1');
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        awardPoints('conc-1', 5, 'CLICK', {
          referenceId: `conc-tap-${i}`,
          source: POINT_SOURCES.TAP,
          scoreAmount: 5
        })
      )
    );

    assert.equal(await SeasonEntry.countDocuments({ userId: 'conc-1' }), 1);
    const season = await Season.findOne({});
    assert.equal(season.cohortFill.BRONZE.count, 1);
    const entry = await SeasonEntry.findOne({ userId: 'conc-1' });
    assert.equal(entry.score, 40);
  });
});

describe('zone sizing & rollover outcomes', () => {
  it('small-cohort cap (<40): 25% with min 1 when n>=2; no overlap; diamond/bronze bounds', () => {
    assert.deepEqual(computeZoneSizes(0, 'GOLD'), { promoteCount: 0, relegateCount: 0 });
    assert.deepEqual(computeZoneSizes(1, 'GOLD'), { promoteCount: 0, relegateCount: 0 });
    assert.deepEqual(computeZoneSizes(2, 'GOLD'), { promoteCount: 1, relegateCount: 1 });
    assert.deepEqual(computeZoneSizes(5, 'GOLD'), { promoteCount: 1, relegateCount: 1 });
    assert.deepEqual(computeZoneSizes(3, 'GOLD'), { promoteCount: 1, relegateCount: 1 });
    assert.deepEqual(computeZoneSizes(15, 'BRONZE'), { promoteCount: 3, relegateCount: 0 });
    assert.deepEqual(computeZoneSizes(15, 'DIAMOND'), { promoteCount: 0, relegateCount: 3 });
    assert.deepEqual(computeZoneSizes(20, 'GOLD'), { promoteCount: 5, relegateCount: 5 });
    assert.deepEqual(computeZoneSizes(39, 'SILVER'), { promoteCount: 9, relegateCount: 9 });
    assert.deepEqual(computeZoneSizes(40, 'GOLD'), { promoteCount: 10, relegateCount: 10 });
    assert.deepEqual(computeZoneSizes(50, 'GOLD'), { promoteCount: 10, relegateCount: 10 });
  });

  it('deterministic tie-break: higher score, then earlier firstScoreAt, then userId', () => {
    const sorted = sortEntriesForRanking([
      { userId: 'b', score: 10, firstScoreAt: new Date('2026-03-24T00:00:00Z') },
      { userId: 'a', score: 10, firstScoreAt: new Date('2026-03-24T00:00:00Z') },
      { userId: 'c', score: 10, firstScoreAt: new Date('2026-03-23T00:00:00Z') },
      { userId: 'd', score: 20, firstScoreAt: new Date('2026-03-25T00:00:00Z') }
    ]);
    assert.deepEqual(
      sorted.map((e) => e.userId),
      ['d', 'c', 'a', 'b']
    );
  });

  it('0-score entries receive no reward and are not relegated', async () => {
    const season = await ensureCurrentSeason(new Date('2026-03-25T12:00:00.000Z'));
    for (let i = 0; i < 5; i += 1) {
      const id = `zs-${i}`;
      await createUser(id, { currentLeagueTier: 'SILVER' });
      await SeasonEntry.create({
        seasonId: season._id,
        seasonKey: season.seasonKey,
        userId: id,
        tier: 'SILVER',
        cohortIndex: 0,
        score: i === 4 ? 0 : 50 - i,
        firstScoreAt: i === 4 ? null : new Date(Date.UTC(2026, 2, 23, i, 0, 0))
      });
    }

    await forceEndSeasonForTests(season._id, new Date('2026-03-22T00:00:00.000Z'));
    await rolloverSeason(season._id, new Date('2026-03-30T00:01:00.000Z'));

    const zero = await SeasonEntry.findOne({ userId: 'zs-4' });
    assert.equal(zero.outcome, 'STAYED');
    assert.equal(zero.rank, null);
    assert.equal(zero.rewardGranted, false);
    assert.equal(zero.rewardYp, 0);
    assert.equal((await User.findOne({ telegramId: 'zs-4' })).currentLeagueTier, 'SILVER');

    // Bottom scored player among 4 scored: floor(4*0.25)=1 → relegate 1
    const bottom = await SeasonEntry.findOne({ userId: 'zs-3' });
    assert.equal(bottom.outcome, 'RELEGATED');
    assert.ok(bottom.rewardGranted);
  });

  it('full multi-tier / multi-cohort rollover with scaled rewards', async () => {
    const season = await ensureCurrentSeason(new Date('2026-03-25T12:00:00.000Z'));

    for (let i = 0; i < 12; i += 1) {
      const id = `br-${i}`;
      await createUser(id, { currentLeagueTier: 'BRONZE' });
      await SeasonEntry.create({
        seasonId: season._id,
        seasonKey: season.seasonKey,
        userId: id,
        tier: 'BRONZE',
        cohortIndex: 0,
        score: 100 - i,
        firstScoreAt: new Date(Date.UTC(2026, 2, 23, i, 0, 0))
      });
    }

    for (let i = 0; i < 8; i += 1) {
      const id = `di-${i}`;
      await createUser(id, { currentLeagueTier: 'DIAMOND' });
      await SeasonEntry.create({
        seasonId: season._id,
        seasonKey: season.seasonKey,
        userId: id,
        tier: 'DIAMOND',
        cohortIndex: 0,
        score: 200 - i,
        firstScoreAt: new Date(Date.UTC(2026, 2, 23, i, 0, 0))
      });
    }

    for (let i = 0; i < 25; i += 1) {
      const id = `go-${i}`;
      await createUser(id, {
        currentLeagueTier: 'GOLD',
        tonSubscriptionActive: i === 0,
        tonSubscriptionExpiresAt: i === 0 ? new Date('2099-01-01') : null
      });
      await SeasonEntry.create({
        seasonId: season._id,
        seasonKey: season.seasonKey,
        userId: id,
        tier: 'GOLD',
        cohortIndex: 0,
        score: 300 - i,
        firstScoreAt: new Date(Date.UTC(2026, 2, 23, i % 24, 0, 0))
      });
    }

    await forceEndSeasonForTests(season._id, new Date('2026-03-22T00:00:00.000Z'));
    const first = await rolloverSeason(season._id, new Date('2026-03-30T00:01:00.000Z'));
    assert.equal(first.skipped, false);
    assert.equal(first.season.status, 'COMPLETED');

    // Bronze n=12 → promote floor(12*0.25)=3
    const bronzeTop = await SeasonEntry.findOne({ userId: 'br-0' });
    assert.equal(bronzeTop.outcome, 'PROMOTED');
    assert.equal(bronzeTop.rank, 1);
    assert.equal((await User.findOne({ telegramId: 'br-0' })).currentLeagueTier, 'SILVER');
    assert.equal(bronzeTop.rewardYp, rewardForRank('BRONZE', 1).yp);
    assert.equal(bronzeTop.rewardYp, 500);

    const bronzeBottom = await SeasonEntry.findOne({ userId: 'br-11' });
    assert.equal(bronzeBottom.outcome, 'STAYED');
    assert.equal((await User.findOne({ telegramId: 'br-11' })).currentLeagueTier, 'BRONZE');

    const diamondTop = await SeasonEntry.findOne({ userId: 'di-0' });
    assert.equal(diamondTop.outcome, 'STAYED');
    assert.equal(diamondTop.rewardYp, 2500);
    assert.equal((await User.findOne({ telegramId: 'di-0' })).currentLeagueTier, 'DIAMOND');

    // Diamond n=8 → relegate floor(8*0.25)=2
    const diamondBottom = await SeasonEntry.findOne({ userId: 'di-7' });
    assert.equal(diamondBottom.outcome, 'RELEGATED');
    assert.equal((await User.findOne({ telegramId: 'di-7' })).currentLeagueTier, 'PLATINUM');

    const goldChamp = await SeasonEntry.findOne({ userId: 'go-0' });
    assert.equal(goldChamp.rank, 1);
    assert.equal(goldChamp.outcome, 'PROMOTED');
    assert.equal(goldChamp.rewardGranted, true);
    assert.ok(goldChamp.isMemberCosmetic);
    assert.ok(String(goldChamp.rewardBadge).endsWith('-member'));
    assert.equal(goldChamp.rewardYp, 1000);

    const goldNonMember = await SeasonEntry.findOne({ userId: 'go-1' });
    assert.equal(goldNonMember.rewardYp, rewardForRank('GOLD', 2).yp);
    assert.equal(goldNonMember.isMemberCosmetic, false);

    const rewardTxCount = await PointTransaction.countDocuments({ type: 'SEASON_REWARD' });
    assert.equal(rewardTxCount, 12 + 8 + 25);

    const second = await rolloverSeason(season._id, new Date('2026-03-30T00:02:00.000Z'));
    assert.equal(second.skipped, true);
    assert.equal(second.reason, 'already_completed');
    assert.equal(
      await PointTransaction.countDocuments({ type: 'SEASON_REWARD' }),
      rewardTxCount
    );

    const nextSeason = await ensureCurrentSeason(new Date('2026-03-30T12:00:00.000Z'));
    assert.notEqual(String(nextSeason._id), String(season._id));
    await addSeasonScore('go-0', 7, POINT_SOURCES.TAP, new Date('2026-03-30T12:00:00.000Z'));
    const scored = await SeasonEntry.findOne({ userId: 'go-0', seasonId: nextSeason._id });
    assert.equal(scored.score, 7);
  });

  it('boundary race: pre-rollover new-season entry migrates to promoted tier with score kept', async () => {
    const oldSeason = await ensureCurrentSeason(new Date('2026-03-25T12:00:00.000Z'));
    await createUser('bound-1', { currentLeagueTier: 'BRONZE' });
    await SeasonEntry.create({
      seasonId: oldSeason._id,
      seasonKey: oldSeason.seasonKey,
      userId: 'bound-1',
      tier: 'BRONZE',
      cohortIndex: 0,
      score: 999,
      firstScoreAt: new Date('2026-03-23T01:00:00.000Z')
    });
    // Fill enough so bound-1 is #1 and promotes (n=2 → promote 1)
    await createUser('bound-2', { currentLeagueTier: 'BRONZE' });
    await SeasonEntry.create({
      seasonId: oldSeason._id,
      seasonKey: oldSeason.seasonKey,
      userId: 'bound-2',
      tier: 'BRONZE',
      cohortIndex: 0,
      score: 10,
      firstScoreAt: new Date('2026-03-24T01:00:00.000Z')
    });

    await forceEndSeasonForTests(oldSeason._id, new Date('2026-03-22T00:00:00.000Z'));

    // After Monday 00:00, before rollover: user taps into the NEW season at old tier.
    const monday = new Date('2026-03-30T00:05:00.000Z');
    const newSeason = await ensureCurrentSeason(monday);
    assert.notEqual(String(newSeason._id), String(oldSeason._id));
    assert.equal(newSeason.seasonKey, '2026-03-30');

    await SeasonEntry.create({
      seasonId: newSeason._id,
      seasonKey: newSeason.seasonKey,
      userId: 'bound-1',
      tier: 'BRONZE', // wrong — still old tier
      cohortIndex: 0,
      score: 42,
      firstScoreAt: new Date('2026-03-30T00:06:00.000Z')
    });
    // Manually bump cohort fill as if allocate happened
    await Season.updateOne(
      { _id: newSeason._id },
      { $set: { 'cohortFill.BRONZE.count': 1 } }
    );

    const result = await rolloverSeason(oldSeason._id, monday);
    assert.equal(result.skipped, false);

    const migrated = await SeasonEntry.findOne({
      userId: 'bound-1',
      seasonId: newSeason._id
    });
    assert.equal(migrated.tier, 'SILVER');
    assert.equal(migrated.score, 42);
    assert.ok(migrated.firstScoreAt);
    assert.equal(
      new Date(migrated.firstScoreAt).toISOString(),
      '2026-03-30T00:06:00.000Z'
    );
    assert.equal((await User.findOne({ telegramId: 'bound-1' })).currentLeagueTier, 'SILVER');
  });

  it('concurrent rollover claims grant rewards exactly once', async () => {
    const season = await ensureCurrentSeason(new Date('2026-04-01T12:00:00.000Z'));
    for (let i = 0; i < 5; i += 1) {
      const id = `race-${i}`;
      await createUser(id);
      await SeasonEntry.create({
        seasonId: season._id,
        seasonKey: season.seasonKey,
        userId: id,
        tier: 'SILVER',
        cohortIndex: 0,
        score: 50 - i,
        firstScoreAt: new Date()
      });
    }
    await forceEndSeasonForTests(season._id, new Date('2026-03-31T00:00:00.000Z'));

    const results = await Promise.all([
      rolloverSeason(season._id, new Date('2026-04-06T00:01:00.000Z')),
      rolloverSeason(season._id, new Date('2026-04-06T00:01:00.000Z')),
      rolloverSeason(season._id, new Date('2026-04-06T00:01:00.000Z'))
    ]);

    const completed = results.filter((r) => r.skipped === false);
    assert.ok(completed.length >= 1);
    assert.equal(await PointTransaction.countDocuments({ type: 'SEASON_REWARD' }), 5);
    for (const id of ['race-0', 'race-1', 'race-2', 'race-3', 'race-4']) {
      const txs = await PointTransaction.find({ userId: id, type: 'SEASON_REWARD' });
      assert.equal(txs.length, 1);
    }
  });
});

describe('member cosmetic only', () => {
  it('applyMemberCosmetic keeps YP identical and only mutates badge/frame ids', () => {
    const base = rewardForRank('PLATINUM', 1);
    const member = applyMemberCosmetic(base, true);
    const free = applyMemberCosmetic(base, false);
    assert.equal(member.yp, free.yp);
    assert.equal(member.yp, 1400);
    assert.equal(member.isMemberCosmetic, true);
    assert.equal(free.isMemberCosmetic, false);
    assert.ok(member.badge.endsWith('-member'));
    assert.equal(free.badge, base.badge);
  });
});

describe('GET /api/leagues', () => {
  it('does not create a SeasonEntry on view; returns joined:false preview', async () => {
    await createUser('view-1', { username: 'viewer' });
    const before = await SeasonEntry.countDocuments({ userId: 'view-1' });
    assert.equal(before, 0);

    const current = await request(app)
      .get('/api/leagues/current')
      .set(auth('view-1'));
    assert.equal(current.status, 200);
    assert.equal(current.body.data.enabled, true);
    assert.equal(current.body.data.me.joined, false);
    assert.equal(current.body.data.me.score, 0);
    assert.equal(current.body.data.me.rank, null);
    assert.deepEqual(current.body.data.standings, []);
    assert.equal(await SeasonEntry.countDocuments({ userId: 'view-1' }), 0);
  });

  it('returns current standings without raw userId + lastSeasonResult; history newest first', async () => {
    await createUser('api-1', { username: 'leaguehero' });
    await awardPoints('api-1', 42, 'CLICK', {
      referenceId: 'api-tap',
      source: POINT_SOURCES.TAP
    });

    const current = await request(app)
      .get('/api/leagues/current')
      .set(auth('api-1'));
    assert.equal(current.status, 200);
    assert.equal(current.body.success, true);
    assert.equal(current.body.data.enabled, true);
    assert.equal(current.body.data.me.joined, true);
    assert.equal(current.body.data.me.score, 42);
    assert.equal(current.body.data.me.tier, 'BRONZE');
    assert.ok(Array.isArray(current.body.data.standings));
    assert.ok(current.body.data.standings.some((s) => s.isMe && s.score === 42));
    assert.ok(current.body.data.season.remainingMs >= 0);

    for (const row of current.body.data.standings) {
      assert.equal(Object.prototype.hasOwnProperty.call(row, 'userId'), false);
      assert.ok(typeof row.displayName === 'string');
      assert.ok(typeof row.rank === 'number');
    }

    const prevKey = '2026-03-16';
    const prevSeason = await Season.create({
      seasonKey: prevKey,
      startsAt: new Date('2026-03-16T00:00:00.000Z'),
      endsAt: new Date('2026-03-23T00:00:00.000Z'),
      status: 'COMPLETED',
      rolledOverAt: new Date('2026-03-23T00:01:00.000Z')
    });
    await SeasonEntry.create({
      seasonId: prevSeason._id,
      seasonKey: prevKey,
      userId: 'api-1',
      tier: 'SILVER',
      cohortIndex: 0,
      score: 90,
      rank: 3,
      outcome: 'PROMOTED',
      rewardGranted: true,
      rewardYp: 450,
      rewardBadge: 'season-silver-top3',
      rewardFrame: 'season-silver-podium'
    });

    const current2 = await request(app)
      .get('/api/leagues/current')
      .set(auth('api-1'));
    assert.equal(current2.body.data.lastSeasonResult.rank, 3);
    assert.equal(current2.body.data.lastSeasonResult.outcome, 'PROMOTED');
    assert.equal(current2.body.data.lastSeasonResult.rewardYp, 450);

    const hist = await request(app)
      .get('/api/leagues/history')
      .set(auth('api-1'));
    assert.equal(hist.status, 200);
    assert.equal(hist.body.data.entries[0].seasonKey, prevKey);
    assert.equal(hist.body.data.entries[0].tier, 'SILVER');
  });

  it('returns clean feature-disabled response when flag is off', async () => {
    process.env.FEATURE_WEEKLY_LEAGUES = 'false';
    await createUser('api-off');
    const current = await request(app)
      .get('/api/leagues/current')
      .set(auth('api-off'));
    assert.equal(current.status, 503);
    assert.equal(current.body.enabled, false);
    assert.equal(current.body.feature, 'FEATURE_WEEKLY_LEAGUES');

    const hist = await request(app)
      .get('/api/leagues/history')
      .set(auth('api-off'));
    assert.equal(hist.status, 503);
    assert.equal(hist.body.enabled, false);
  });
});

describe('runDueSeasonRollovers no-op when disabled', () => {
  it('is a no-op', async () => {
    process.env.FEATURE_WEEKLY_LEAGUES = 'false';
    const result = await runDueSeasonRollovers();
    assert.equal(result.enabled, false);
    assert.deepEqual(result.rolled, []);
  });
});
