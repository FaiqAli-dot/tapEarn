/**
 * Phase 2 — Cooperative Boss Events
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
import { POINT_SOURCES } from '../src/constants/leagues.js';
import { processTapBatch, resetTapRateLimits } from '../src/services/clickService.js';
import { applyBossDamage } from '../src/services/bossDamageService.js';
import {
  createBossEvent,
  bossEventsEnabled,
  getCurrentBossView,
  getBossLeaderboard,
  advanceBossLifecycles
} from '../src/services/bossEventService.js';
import {
  settleBossEvent,
  settleDueBossEvents
} from '../src/services/bossSettlementService.js';
import { defaultMilestones } from '../src/constants/bossEvents.js';
import { ensureCurrentSeason } from '../src/services/seasonService.js';
import User from '../src/models/User.js';
import BossEvent from '../src/models/BossEvent.js';
import BossContribution from '../src/models/BossContribution.js';
import PointTransaction from '../src/models/PointTransaction.js';
import Season from '../src/models/Season.js';
import SeasonEntry from '../src/models/SeasonEntry.js';
import AdminPanelUser from '../src/models/AdminPanelUser.js';

const PANEL_USER = 'bossadmin';
const PANEL_PASS = 'boss-admin-pass-1';

let memoryServer;
let app;

function auth(telegramId) {
  return {
    Authorization: `Bearer ${signSessionToken({ telegramId: String(telegramId) })}`
  };
}

function panelAuth(panelUserId = 'panel-1') {
  return {
    Authorization: `Bearer ${signSessionToken({
      type: ADMIN_PANEL_TOKEN_TYPE,
      panelUserId: String(panelUserId),
      username: PANEL_USER
    })}`
  };
}

async function createUser(telegramId, overrides = {}) {
  const user = new User({
    telegramId: String(telegramId),
    username: overrides.username || `u${telegramId}`,
    firstName: 'P2',
    energy: overrides.energy ?? 1000,
    maxEnergy: overrides.maxEnergy ?? 1000,
    tapPower: overrides.tapPower ?? 1,
    ...overrides
  });
  await user.save();
  return user;
}

async function makeActiveBoss(overrides = {}) {
  const now = new Date();
  const startsAt = overrides.startsAt || new Date(now.getTime() - 60_000);
  const endsAt = overrides.endsAt || new Date(now.getTime() + 60 * 60_000);
  return createBossEvent(
    {
      name: overrides.name || 'Test Boss',
      description: overrides.description || 'Phase 2 test boss',
      maxHp: overrides.maxHp ?? 1000,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      minContribution: overrides.minContribution ?? 100,
      milestoneYp: overrides.milestoneYp || { 25: 50, 50: 100, 75: 150, 100: 250 }
    },
    'test-admin'
  );
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'phase2-jwt-secret';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.FEATURE_BOSS_EVENTS = 'true';
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';
  process.env.BOSS_SETTLEMENT_STALE_MS = '1000';
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('phase2'));
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_BOSS_EVENTS = 'true';
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  resetTapRateLimits();
  await Promise.all([
    User.deleteMany({}),
    BossEvent.deleteMany({}),
    BossContribution.deleteMany({}),
    PointTransaction.deleteMany({}),
    Season.deleteMany({}),
    SeasonEntry.deleteMany({}),
    AdminPanelUser.deleteMany({})
  ]);
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;
  await bootstrapAdminPanelUser();
});

describe('feature flag', () => {
  it('returns 503 and tap-sync boss:null when FEATURE_BOSS_EVENTS=false', async () => {
    process.env.FEATURE_BOSS_EVENTS = 'false';
    assert.equal(bossEventsEnabled(), false);
    await createUser('flag-off');

    const current = await request(app).get('/api/boss/current').set(auth('flag-off'));
    assert.equal(current.status, 503);
    assert.equal(current.body.feature, 'FEATURE_BOSS_EVENTS');

    const sync = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('flag-off'))
      .send({ tapCount: 5 });
    assert.equal(sync.status, 200);
    assert.equal(sync.body.boss, null);
    assert.equal(await BossContribution.countDocuments({}), 0);
  });
});

describe('concurrent taps HP floor', () => {
  it('never goes negative under Promise.all overload and marks DEFEATED', async () => {
    const boss = await makeActiveBoss({ maxHp: 50, minContribution: 1 });
    const users = [];
    for (let i = 0; i < 20; i += 1) {
      users.push(
        await createUser(`race-${i}`, {
          energy: 2000,
          maxEnergy: 2000,
          tapPower: 5
        })
      );
    }

    await Promise.all(
      users.map((u) => processTapBatch(u.telegramId, 10))
    );

    const refreshed = await BossEvent.findById(boss._id);
    assert.equal(refreshed.remainingHp, 0);
    assert.ok(refreshed.remainingHp >= 0);
    assert.equal(refreshed.status, 'DEFEATED');
    assert.ok(refreshed.defeatedAt);

    const totalDamage = await BossContribution.aggregate([
      { $match: { bossEventId: boss._id } },
      { $group: { _id: null, total: { $sum: '$damage' } } }
    ]);
    assert.equal(totalDamage[0]?.total, 50);
  });
});

describe('tap power & energy gating', () => {
  it('applies member 2× tap power to boss damage and includes boss in sync', async () => {
    await makeActiveBoss({ maxHp: 10_000, minContribution: 1 });
    const free = await createUser('free-tap', { tapPower: 3, energy: 100 });
    const member = await createUser('member-tap', {
      tapPower: 3,
      energy: 100,
      tonSubscriptionActive: true,
      tonSubscriptionExpiresAt: new Date(Date.now() + 86400_000)
    });

    const freeSync = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('free-tap'))
      .send({ tapCount: 10 });
    assert.equal(freeSync.status, 200);
    assert.ok(freeSync.body.boss);
    assert.equal(freeSync.body.boss.myContribution, 30); // 3 * 10

    const memberSync = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('member-tap'))
      .send({ tapCount: 10 });
    assert.equal(memberSync.status, 200);
    assert.equal(memberSync.body.boss.myContribution, 60); // 3*2 * 10
    assert.ok(memberSync.body.boss.maxHp);
    assert.ok(typeof memberSync.body.boss.remainingHp === 'number');

    void free;
    void member;
  });

  it('energy-empty validated taps deal 0 boss damage', async () => {
    const boss = await makeActiveBoss({ maxHp: 5000, minContribution: 1 });
    await createUser('empty-e', { energy: 0, maxEnergy: 1000, tapPower: 5 });

    await assert.rejects(() => processTapBatch('empty-e', 5), /energy/i);

    const contrib = await BossContribution.findOne({
      bossEventId: boss._id,
      userId: 'empty-e'
    });
    assert.equal(contrib, null);

    const result = await applyBossDamage('empty-e', 5, 0);
    assert.equal(result.appliedDamage, 0);
  });
});

describe('minimum contribution rule', () => {
  it('below minContribution gets 0 milestone YP and no top badge', async () => {
    const boss = await makeActiveBoss({
      maxHp: 400,
      minContribution: 100,
      milestoneYp: { 25: 50, 50: 100, 75: 150, 100: 250 }
    });
    await createUser('low-c', { energy: 2000, maxEnergy: 2000, tapPower: 1 });
    await createUser('high-c', { energy: 2000, maxEnergy: 2000, tapPower: 5 });

    // low: 50 damage (< 100)
    await processTapBatch('low-c', 50);
    // high: deal enough to defeat (400 HP) with room to spare
    await processTapBatch('high-c', 100);

    const refreshed = await BossEvent.findById(boss._id);
    assert.equal(refreshed.remainingHp, 0);
    assert.equal(refreshed.status, 'DEFEATED');

    await settleBossEvent(boss._id);
    await settleBossEvent(boss._id); // idempotent

    const lowTx = await PointTransaction.find({
      userId: 'low-c',
      type: 'BOSS_REWARD'
    });
    assert.equal(lowTx.length, 0);

    const highTx = await PointTransaction.find({
      userId: 'high-c',
      type: 'BOSS_REWARD'
    });
    assert.ok(highTx.length >= 1);

    const lowUser = await User.findOne({ telegramId: 'low-c' });
    const highUser = await User.findOne({ telegramId: 'high-c' });
    assert.ok(!(lowUser.earnedBadges || []).some((b) => String(b).startsWith('boss-')));
    assert.ok((highUser.earnedBadges || []).some((b) => String(b).startsWith('boss-')));
  });
});

describe('reward idempotency & league isolation', () => {
  it('settlement concurrent/repeated grants YP once and does not inflate season score', async () => {
    await ensureCurrentSeason();
    const boss = await makeActiveBoss({
      maxHp: 100,
      minContribution: 10,
      milestoneYp: { 25: 40, 50: 60, 75: 80, 100: 100 }
    });
    await createUser('idem-1', { energy: 500, maxEnergy: 500, tapPower: 5 });
    await processTapBatch('idem-1', 30); // 150 damage → defeat

    const refreshed = await BossEvent.findById(boss._id);
    assert.equal(refreshed.status, 'DEFEATED');

    await Promise.all([
      settleBossEvent(boss._id),
      settleBossEvent(boss._id),
      settleBossEvent(boss._id)
    ]);
    await settleBossEvent(boss._id);

    const txs = await PointTransaction.find({
      userId: 'idem-1',
      type: 'BOSS_REWARD'
    });
    const refs = txs.map((t) => t.referenceId).sort();
    assert.equal(new Set(refs).size, refs.length);
    assert.ok(refs.every((r) => String(r).startsWith(`boss-milestone-${boss._id}-`)));

    const totalBossYp = txs.reduce((s, t) => s + t.amount, 0);
    // All four milestones for one qualifying user
    assert.equal(totalBossYp, 40 + 60 + 80 + 100);

    const season = await Season.findOne({});
    const entry = await SeasonEntry.findOne({
      userId: 'idem-1',
      seasonId: season._id
    });
    // Tap score only (base power × taps), no boss YP
    assert.equal(entry.score, 30 * 5);

    const contrib = await BossContribution.findOne({
      bossEventId: boss._id,
      userId: 'idem-1'
    });
    assert.deepEqual(
      [...(contrib.milestoneRewardsGranted || [])].sort((a, b) => a - b),
      [25, 50, 75, 100]
    );
    assert.equal(contrib.topRewardGranted, true);

    const user = await User.findOne({ telegramId: 'idem-1' });
    const badges = user.earnedBadges || [];
    assert.equal(badges.filter((b) => b === 'boss-champion').length, 1);

    void POINT_SOURCES;
  });
});

describe('read-only view & leaderboard privacy', () => {
  it('GET /boss/current does not create 0-damage contribution; leaderboard hides userId', async () => {
    const boss = await makeActiveBoss({ maxHp: 5000, minContribution: 10 });
    await createUser('viewer');
    await createUser('attacker', { energy: 100, tapPower: 2 });
    await processTapBatch('attacker', 20);

    const before = await BossContribution.countDocuments({ bossEventId: boss._id });
    assert.equal(before, 1);

    const view = await request(app).get('/api/boss/current').set(auth('viewer'));
    assert.equal(view.status, 200);
    assert.ok(view.body.data.boss);
    assert.equal(view.body.data.boss.myContribution, 0);

    const after = await BossContribution.countDocuments({ bossEventId: boss._id });
    assert.equal(after, 1);

    // Direct service path also read-only
    await getCurrentBossView('viewer');
    assert.equal(await BossContribution.countDocuments({ bossEventId: boss._id }), 1);

    const board = await request(app)
      .get(`/api/boss/${boss._id}/leaderboard`)
      .set(auth('viewer'));
    assert.equal(board.status, 200);
    const payload = JSON.stringify(board.body);
    // Must not expose raw Telegram ids as fields (displayName may include username).
    assert.ok(!/"userId"\s*:/.test(payload));
    assert.ok(!/"telegramId"\s*:/.test(payload));
    for (const entry of board.body.data.entries) {
      assert.ok(entry.rank);
      assert.ok(entry.displayName);
      assert.equal(typeof entry.damage, 'number');
      assert.equal(typeof entry.isMe, 'boolean');
      assert.equal(entry.userId, undefined);
      assert.equal(entry.telegramId, undefined);
    }

    const svc = await getBossLeaderboard(boss._id, 'attacker');
    assert.ok(svc.me);
    assert.equal(svc.me.userId, undefined);
  });
});

describe('admin CRUD & lifecycle', () => {
  it('create validates overlap with 409; cancel stops further damage', async () => {
    const panel = await AdminPanelUser.findOne({ username: PANEL_USER });
    const now = Date.now();
    const createRes = await request(app)
      .post('/api/admin-panel/boss-events')
      .set(panelAuth(panel._id))
      .send({
        name: 'Alpha Boss',
        maxHp: 1000,
        startsAt: new Date(now - 1000).toISOString(),
        endsAt: new Date(now + 3_600_000).toISOString(),
        minContribution: 50
      });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.status, 'ACTIVE');

    const overlap = await request(app)
      .post('/api/admin-panel/boss-events')
      .set(panelAuth(panel._id))
      .send({
        name: 'Overlap Boss',
        maxHp: 500,
        startsAt: new Date(now + 60_000).toISOString(),
        endsAt: new Date(now + 7_200_000).toISOString()
      });
    assert.equal(overlap.status, 409);

    const list = await request(app)
      .get('/api/admin-panel/boss-events')
      .set(panelAuth(panel._id));
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 1);

    await createUser('dmg-user', { energy: 100, tapPower: 1 });
    await processTapBatch('dmg-user', 10);
    let contrib = await BossContribution.findOne({ userId: 'dmg-user' });
    assert.equal(contrib.damage, 10);

    const cancel = await request(app)
      .post(`/api/admin-panel/boss-events/${createRes.body.data._id}/cancel`)
      .set(panelAuth(panel._id))
      .send({});
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.data.status, 'CANCELED');

    await processTapBatch('dmg-user', 10);
    contrib = await BossContribution.findOne({ userId: 'dmg-user' });
    assert.equal(contrib.damage, 10); // no further damage after cancel
  });

  it('admin APIs return 503 when feature disabled', async () => {
    process.env.FEATURE_BOSS_EVENTS = 'false';
    const panel = await AdminPanelUser.findOne({ username: PANEL_USER });
    const res = await request(app)
      .get('/api/admin-panel/boss-events')
      .set(panelAuth(panel._id));
    assert.equal(res.status, 503);
  });
});

describe('actual damage capped to remaining HP', () => {
  it('credits only remaining HP when tap damage exceeds remaining', async () => {
    const boss = await makeActiveBoss({ maxHp: 7, minContribution: 1 });
    await createUser('cap-1', { energy: 100, tapPower: 5 });
    const result = await processTapBatch('cap-1', 5); // would be 25 raw
    assert.ok(result.boss);
    assert.equal(result.boss.remainingHp, 0);
    assert.equal(result.boss.myContribution, 7);

    const refreshed = await BossEvent.findById(boss._id);
    assert.equal(refreshed.remainingHp, 0);
    assert.equal(refreshed.status, 'DEFEATED');
  });
});

describe('stuck lifecycle recovery', () => {
  it('SCHEDULED past endsAt advances to ENDED', async () => {
    const now = new Date();
    const stuck = await BossEvent.create({
      name: 'Missed Window',
      maxHp: 500,
      remainingHp: 500,
      startsAt: new Date(now.getTime() - 3_600_000),
      endsAt: new Date(now.getTime() - 60_000),
      minContribution: 10,
      milestones: defaultMilestones(),
      status: 'SCHEDULED',
      createdAt: now,
      updatedAt: now
    });

    const result = await advanceBossLifecycles(now);
    assert.ok(result.expiredScheduled >= 1);

    const refreshed = await BossEvent.findById(stuck._id);
    assert.equal(refreshed.status, 'ENDED');
  });

  it('ACTIVE at remainingHp===0 advances to DEFEATED and settles top rewards', async () => {
    const now = new Date();
    const stuck = await BossEvent.create({
      name: 'Missed Defeat',
      maxHp: 100,
      remainingHp: 0,
      startsAt: new Date(now.getTime() - 60_000),
      endsAt: new Date(now.getTime() + 3_600_000),
      minContribution: 10,
      milestones: defaultMilestones({ 25: 10, 50: 20, 75: 30, 100: 40 }).map((m) => ({
        ...m,
        reachedAt: now
      })),
      status: 'ACTIVE',
      defeatedAt: null,
      createdAt: now,
      updatedAt: now
    });

    await createUser('stuck-top', { energy: 100, tapPower: 1 });
    await BossContribution.create({
      bossEventId: stuck._id,
      userId: 'stuck-top',
      damage: 100,
      tapCount: 100,
      lastTapAt: now,
      milestoneRewardsGranted: [],
      topRewardGranted: false
    });

    const lifecycle = await advanceBossLifecycles(now);
    assert.ok(lifecycle.defeated >= 1);

    let refreshed = await BossEvent.findById(stuck._id);
    assert.equal(refreshed.status, 'DEFEATED');
    assert.ok(refreshed.defeatedAt);

    await settleDueBossEvents(now);
    refreshed = await BossEvent.findById(stuck._id);
    assert.ok(refreshed.settledAt);

    const contrib = await BossContribution.findOne({
      bossEventId: stuck._id,
      userId: 'stuck-top'
    });
    assert.equal(contrib.topRewardGranted, true);
    assert.ok(contrib.rewardBadge);

    const user = await User.findOne({ telegramId: 'stuck-top' });
    assert.ok((user.earnedBadges || []).some((b) => String(b).startsWith('boss-')));
  });
});

describe('bounded settlement + read-only GET current', () => {
  it('does not re-select fully settled historical bosses', async () => {
    const now = new Date();
    const historical = await BossEvent.create({
      name: 'Old Settled Boss',
      maxHp: 100,
      remainingHp: 0,
      startsAt: new Date(now.getTime() - 7 * 86_400_000),
      endsAt: new Date(now.getTime() - 6 * 86_400_000),
      minContribution: 1,
      milestones: defaultMilestones().map((m) => ({
        ...m,
        reachedAt: now,
        settledAt: now
      })),
      status: 'DEFEATED',
      defeatedAt: now,
      settledAt: now,
      settlementClaimedAt: now,
      createdAt: now,
      updatedAt: now
    });

    await createUser('hist-user');
    await BossContribution.create({
      bossEventId: historical._id,
      userId: 'hist-user',
      damage: 100,
      tapCount: 100,
      lastTapAt: now,
      milestoneRewardsGranted: [25, 50, 75, 100],
      topRewardGranted: true,
      rewardBadge: 'boss-champion'
    });

    const beforeTx = await PointTransaction.countDocuments({});
    const result = await settleDueBossEvents(now);
    assert.equal(
      result.settled.some((s) => String(s.bossEventId) === String(historical._id)),
      false
    );
    assert.equal(await PointTransaction.countDocuments({}), beforeTx);
  });

  it('GET /api/boss/current does not run settlement writes', async () => {
    const now = new Date();
    const boss = await BossEvent.create({
      name: 'Unsettled Terminal',
      maxHp: 100,
      remainingHp: 0,
      startsAt: new Date(now.getTime() - 60_000),
      endsAt: new Date(now.getTime() + 3_600_000),
      minContribution: 1,
      milestones: defaultMilestones({ 100: 50 }).map((m) => ({
        ...m,
        reachedAt: m.percent === 100 ? now : null,
        settledAt: null
      })),
      status: 'DEFEATED',
      defeatedAt: now,
      settledAt: null,
      createdAt: now,
      updatedAt: now
    });

    await createUser('ro-viewer');
    await createUser('ro-attacker');
    await BossContribution.create({
      bossEventId: boss._id,
      userId: 'ro-attacker',
      damage: 100,
      tapCount: 100,
      lastTapAt: now,
      milestoneRewardsGranted: [],
      topRewardGranted: false
    });

    const beforeTx = await PointTransaction.countDocuments({ type: 'BOSS_REWARD' });
    const beforeSettledAt = (await BossEvent.findById(boss._id)).settledAt;

    const res = await request(app).get('/api/boss/current').set(auth('ro-viewer'));
    assert.equal(res.status, 200);
    assert.ok(res.body.data.boss);

    assert.equal(await PointTransaction.countDocuments({ type: 'BOSS_REWARD' }), beforeTx);
    const after = await BossEvent.findById(boss._id);
    assert.equal(after.settledAt?.getTime?.() ?? after.settledAt, beforeSettledAt?.getTime?.() ?? beforeSettledAt);
    const contrib = await BossContribution.findOne({
      bossEventId: boss._id,
      userId: 'ro-attacker'
    });
    assert.equal(contrib.topRewardGranted, false);
    assert.deepEqual(contrib.milestoneRewardsGranted || [], []);
  });
});

describe('same-user concurrent first-tap upsert race', () => {
  it('credits all applied HP and never drops boss from responses', async () => {
    const boss = await makeActiveBoss({ maxHp: 1000, minContribution: 1 });
    await createUser('race-user', { energy: 2000, maxEnergy: 2000, tapPower: 1 });

    const results = await Promise.all(
      Array.from({ length: 20 }, () => applyBossDamage('race-user', 1, 1))
    );

    for (const r of results) {
      assert.ok(r.compact, 'boss compact must not be null');
      assert.equal(r.compact.id, String(boss._id));
    }

    const totalApplied = results.reduce((s, r) => s + (r.appliedDamage || 0), 0);
    const contrib = await BossContribution.findOne({
      bossEventId: boss._id,
      userId: 'race-user'
    });
    assert.ok(contrib);
    assert.equal(contrib.damage, totalApplied);

    const refreshed = await BossEvent.findById(boss._id);
    assert.equal(refreshed.remainingHp, 1000 - totalApplied);
    assert.ok(refreshed.remainingHp >= 0);
  });
});

describe('canceled boss forfeit + maxHp validation', () => {
  it('admin settle on CANCELED boss with reached unsettled milestone grants nothing (409)', async () => {
    const panel = await AdminPanelUser.findOne({ username: PANEL_USER });
    const now = new Date();
    const boss = await BossEvent.create({
      name: 'Canceled Midway',
      maxHp: 400,
      remainingHp: 200,
      startsAt: new Date(now.getTime() - 60_000),
      endsAt: new Date(now.getTime() + 3_600_000),
      minContribution: 10,
      milestones: defaultMilestones({ 25: 50, 50: 100, 75: 150, 100: 250 }).map((m) => ({
        ...m,
        reachedAt: m.percent === 25 ? now : null,
        settledAt: null
      })),
      status: 'CANCELED',
      canceledAt: now,
      canceledBy: 'admin',
      createdAt: now,
      updatedAt: now
    });

    await createUser('cancel-user');
    await BossContribution.create({
      bossEventId: boss._id,
      userId: 'cancel-user',
      damage: 150,
      tapCount: 150,
      lastTapAt: now,
      milestoneRewardsGranted: [],
      topRewardGranted: false
    });

    const settle = await request(app)
      .post(`/api/admin-panel/boss-events/${boss._id}/settle`)
      .set(panelAuth(panel._id))
      .send({});
    assert.equal(settle.status, 409);
    assert.match(String(settle.body.error || ''), /forfeit|cancel/i);

    assert.equal(
      await PointTransaction.countDocuments({ userId: 'cancel-user', type: 'BOSS_REWARD' }),
      0
    );
    const contrib = await BossContribution.findOne({
      bossEventId: boss._id,
      userId: 'cancel-user'
    });
    assert.deepEqual(contrib.milestoneRewardsGranted || [], []);
    assert.equal(contrib.topRewardGranted, false);

    const due = await settleDueBossEvents(now);
    assert.equal(
      due.settled.some((s) => String(s.bossEventId) === String(boss._id) && !s.skipped),
      false
    );
    assert.equal(
      await PointTransaction.countDocuments({ userId: 'cancel-user', type: 'BOSS_REWARD' }),
      0
    );
  });

  it('rejects maxHp: 0.5 with 400', async () => {
    const panel = await AdminPanelUser.findOne({ username: PANEL_USER });
    const now = Date.now();
    const res = await request(app)
      .post('/api/admin-panel/boss-events')
      .set(panelAuth(panel._id))
      .send({
        name: 'Fractional HP',
        maxHp: 0.5,
        startsAt: new Date(now + 60_000).toISOString(),
        endsAt: new Date(now + 3_600_000).toISOString()
      });
    assert.equal(res.status, 400);
    assert.match(String(res.body.error || ''), /maxHp/i);
  });
});
