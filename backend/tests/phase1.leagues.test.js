/**
 * Phase 1 — Weekly Leagues & Seasons.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import { POINT_SOURCES } from '../src/constants/leagues.js';
import { computeZoneSizes, applyMemberCosmetic, rewardForRank } from '../src/constants/leagues.js';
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
import User from '../src/models/User.js';
import Season from '../src/models/Season.js';
import SeasonEntry from '../src/models/SeasonEntry.js';
import PointTransaction from '../src/models/PointTransaction.js';
import { COHORT_TARGET_SIZE } from '../src/constants/leagues.js';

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
    assert.equal(entry.score, 35); // 10 tap + 25 quest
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
});

describe('cohort assignment', () => {
  it('mid-season joiner lands in BRONZE open cohort; 51st player opens cohort #2', async () => {
    const season = await ensureCurrentSeason();
    assert.equal(season.status, 'ACTIVE');

    for (let i = 0; i < COHORT_TARGET_SIZE; i += 1) {
      const u = await createUser(`c-${i}`, { currentLeagueTier: undefined });
      // Clear default so resolveJoinTier → BRONZE (schema default is BRONZE anyway)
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
});

describe('zone sizing & rollover outcomes', () => {
  it('small cohorts never overlap; promotion takes precedence', () => {
    assert.deepEqual(computeZoneSizes(5, 'GOLD'), { promoteCount: 2, relegateCount: 2 });
    assert.deepEqual(computeZoneSizes(3, 'GOLD'), { promoteCount: 1, relegateCount: 1 });
    assert.deepEqual(computeZoneSizes(1, 'GOLD'), { promoteCount: 0, relegateCount: 0 });
    assert.deepEqual(computeZoneSizes(15, 'BRONZE'), { promoteCount: 7, relegateCount: 0 });
    assert.deepEqual(computeZoneSizes(15, 'DIAMOND'), { promoteCount: 0, relegateCount: 7 });
    assert.deepEqual(computeZoneSizes(20, 'GOLD'), { promoteCount: 10, relegateCount: 10 });
    // Overlap guard: if somehow base were large, relegation shrinks
    assert.deepEqual(computeZoneSizes(12, 'SILVER'), { promoteCount: 6, relegateCount: 6 });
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

  it('full multi-tier / multi-cohort rollover: promote/relegate bounds + rewards once', async () => {
    const season = await ensureCurrentSeason(new Date('2026-03-25T12:00:00.000Z'));

    // Bronze cohort 0: 12 players (small) — promote 6, no relegation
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

    // Diamond cohort 0: 8 players — no promotion, relegate 4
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

    // Gold cohort with 25 for standard bands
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

    const bronzeTop = await SeasonEntry.findOne({ userId: 'br-0' });
    assert.equal(bronzeTop.outcome, 'PROMOTED');
    assert.equal(bronzeTop.rank, 1);
    const bronzeUser = await User.findOne({ telegramId: 'br-0' });
    assert.equal(bronzeUser.currentLeagueTier, 'SILVER');

    const bronzeBottom = await SeasonEntry.findOne({ userId: 'br-11' });
    assert.equal(bronzeBottom.outcome, 'STAYED'); // no relegation from bronze
    assert.equal((await User.findOne({ telegramId: 'br-11' })).currentLeagueTier, 'BRONZE');

    const diamondTop = await SeasonEntry.findOne({ userId: 'di-0' });
    assert.equal(diamondTop.outcome, 'STAYED'); // no promotion above diamond
    assert.equal((await User.findOne({ telegramId: 'di-0' })).currentLeagueTier, 'DIAMOND');

    const diamondBottom = await SeasonEntry.findOne({ userId: 'di-7' });
    assert.equal(diamondBottom.outcome, 'RELEGATED');
    assert.equal((await User.findOne({ telegramId: 'di-7' })).currentLeagueTier, 'PLATINUM');

    const goldChamp = await SeasonEntry.findOne({ userId: 'go-0' });
    assert.equal(goldChamp.rank, 1);
    assert.equal(goldChamp.outcome, 'PROMOTED');
    assert.equal(goldChamp.rewardGranted, true);
    assert.ok(goldChamp.isMemberCosmetic);
    assert.ok(String(goldChamp.rewardBadge).endsWith('-member'));
    assert.equal(goldChamp.rewardYp, rewardForRank('GOLD', 1).yp);

    const goldNonMember = await SeasonEntry.findOne({ userId: 'go-1' });
    assert.equal(goldNonMember.rewardYp, rewardForRank('GOLD', 2).yp);
    assert.equal(goldNonMember.isMemberCosmetic, false);
    assert.ok(!String(goldNonMember.rewardBadge || '').endsWith('-member'));

    // Member and non-member same YP for same band (#1 vs would-be same)
    assert.equal(goldChamp.rewardYp, rewardForRank('GOLD', 1).yp);

    const rewardTxCount = await PointTransaction.countDocuments({ type: 'SEASON_REWARD' });
    assert.equal(rewardTxCount, 12 + 8 + 25);

    // Second rollover is idempotent — no extra YP / txs
    const second = await rolloverSeason(season._id, new Date('2026-03-30T00:02:00.000Z'));
    assert.equal(second.skipped, true);
    assert.equal(second.reason, 'already_completed');
    assert.equal(
      await PointTransaction.countDocuments({ type: 'SEASON_REWARD' }),
      rewardTxCount
    );

    // Season reward YP must not leak into the next season's score
    const nextSeason = await ensureCurrentSeason(new Date('2026-03-30T12:00:00.000Z'));
    assert.notEqual(String(nextSeason._id), String(season._id));
    const nextEntry = await SeasonEntry.findOne({
      userId: 'go-0',
      seasonId: nextSeason._id
    });
    // User may not have an entry yet until they score or open leagues
    if (nextEntry) {
      assert.equal(nextEntry.score, 0);
    }
    await addSeasonScore('go-0', 7, POINT_SOURCES.TAP, new Date('2026-03-30T12:00:00.000Z'));
    // Direct SEASON_REWARD-style credit path via awardPoints already excluded;
    // verify next season score is only the TAP we just added.
    const scored = await SeasonEntry.findOne({ userId: 'go-0', seasonId: nextSeason._id });
    assert.equal(scored.score, 7);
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
    assert.equal(member.isMemberCosmetic, true);
    assert.equal(free.isMemberCosmetic, false);
    assert.ok(member.badge.endsWith('-member'));
    assert.equal(free.badge, base.badge);
  });
});

describe('GET /api/leagues', () => {
  it('returns current standings + lastSeasonResult; history newest first', async () => {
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
    assert.equal(current.body.data.me.score, 42);
    assert.equal(current.body.data.me.tier, 'BRONZE');
    assert.ok(Array.isArray(current.body.data.standings));
    assert.ok(current.body.data.standings.some((s) => s.isMe && s.score === 42));
    assert.ok(current.body.data.season.remainingMs >= 0);

    // Seed a completed prior season result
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
      rewardYp: 45,
      rewardBadge: 'season-silver-top3',
      rewardFrame: 'season-silver-podium'
    });

    const current2 = await request(app)
      .get('/api/leagues/current')
      .set(auth('api-1'));
    assert.equal(current2.body.data.lastSeasonResult.rank, 3);
    assert.equal(current2.body.data.lastSeasonResult.outcome, 'PROMOTED');
    assert.equal(current2.body.data.lastSeasonResult.rewardYp, 45);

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
