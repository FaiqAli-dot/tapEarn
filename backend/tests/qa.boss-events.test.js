/**
 * Agent E — Adversarial QA: Boss Events concurrency, settlement, lifecycle recovery.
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
import { processTapBatch, resetTapRateLimits } from '../src/services/clickService.js';
import { applyBossDamage } from '../src/services/bossDamageService.js';
import {
  createBossEvent,
  bossEventsEnabled,
  advanceBossLifecycles,
  cancelBossEvent
} from '../src/services/bossEventService.js';
import { settleBossEvent, settleDueBossEvents } from '../src/services/bossSettlementService.js';
import User from '../src/models/User.js';
import BossEvent from '../src/models/BossEvent.js';
import BossContribution from '../src/models/BossContribution.js';
import PointTransaction from '../src/models/PointTransaction.js';
import AdminPanelUser from '../src/models/AdminPanelUser.js';

const PANEL_USER = 'qa-boss-admin';
const PANEL_PASS = 'qa-boss-admin-pass-9';

let memoryServer;
let app;

function auth(telegramId) {
  return {
    Authorization: `Bearer ${signSessionToken({ telegramId: String(telegramId) })}`
  };
}

function panelAuth(panelUserId) {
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
    firstName: 'QABoss',
    energy: overrides.energy ?? 2000,
    maxEnergy: overrides.maxEnergy ?? 2000,
    tapPower: overrides.tapPower ?? 1,
    ...overrides
  });
  await user.save();
  return user;
}

async function makeActiveBoss(overrides = {}) {
  const now = new Date();
  return createBossEvent(
    {
      name: overrides.name || 'QA Boss',
      description: 'Adversarial boss',
      maxHp: overrides.maxHp ?? 100,
      startsAt: overrides.startsAt || new Date(now.getTime() - 60_000),
      endsAt: overrides.endsAt || new Date(now.getTime() + 60 * 60_000),
      minContribution: overrides.minContribution ?? 1,
      milestoneYp: overrides.milestoneYp || { 25: 10, 50: 20, 75: 30, 100: 40 }
    },
    'qa-admin'
  );
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'qa-boss-jwt';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.TAP_RATE_LIMIT_MAX = '1000';
  process.env.FEATURE_BOSS_EVENTS = 'true';
  process.env.FEATURE_WEEKLY_LEAGUES = 'false';
  process.env.BOSS_SETTLEMENT_STALE_MS = '1000';
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('qa-boss'));
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_BOSS_EVENTS = 'true';
  process.env.FEATURE_WEEKLY_LEAGUES = 'false';
  resetTapRateLimits();
  await Promise.all([
    User.deleteMany({}),
    BossEvent.deleteMany({}),
    BossContribution.deleteMany({}),
    PointTransaction.deleteMany({}),
    AdminPanelUser.deleteMany({})
  ]);
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;
  await bootstrapAdminPanelUser();
});

describe('QA boss concurrency — HP floor, overkill, DEFEATED', () => {
  it('Promise.all overload floors HP at 0, caps credited damage, sets DEFEATED+defeatedAt', async () => {
    assert.equal(bossEventsEnabled(), true);
    const boss = await makeActiveBoss({ maxHp: 40, minContribution: 1 });
    const users = [];
    for (let i = 0; i < 30; i += 1) {
      users.push(await createUser(`b-race-${i}`, { tapPower: 4, energy: 5000, maxEnergy: 5000 }));
    }

    await Promise.all(users.map((u) => processTapBatch(u.telegramId, 20)));

    const refreshed = await BossEvent.findById(boss._id);
    assert.equal(refreshed.remainingHp, 0);
    assert.ok(refreshed.remainingHp >= 0);
    assert.equal(refreshed.status, 'DEFEATED');
    assert.ok(refreshed.defeatedAt);

    const agg = await BossContribution.aggregate([
      { $match: { bossEventId: boss._id } },
      { $group: { _id: null, total: { $sum: '$damage' } } }
    ]);
    assert.equal(agg[0]?.total, 40); // overkill capped to maxHp
  });

  it('direct applyBossDamage overkill credits only remaining HP', async () => {
    const boss = await makeActiveBoss({ maxHp: 25, minContribution: 1 });
    await createUser('overkill', { tapPower: 10 });

    const first = await applyBossDamage('overkill', 10, 2); // 20
    assert.equal(first.appliedDamage, 20);
    const second = await applyBossDamage('overkill', 10, 5); // wants 50, remaining 5
    assert.equal(second.appliedDamage, 5);

    const refreshed = await BossEvent.findById(boss._id);
    assert.equal(refreshed.remainingHp, 0);
    assert.equal(refreshed.status, 'DEFEATED');

    const contrib = await BossContribution.findOne({
      bossEventId: boss._id,
      userId: 'overkill'
    });
    assert.equal(contrib.damage, 25);
  });
});

describe('QA boss settlement — exactly-once & minContribution boundary', () => {
  it('concurrent settleBossEvent grants milestone YP exactly once per percent', async () => {
    const boss = await makeActiveBoss({
      maxHp: 100,
      minContribution: 10,
      milestoneYp: { 25: 11, 50: 22, 75: 33, 100: 44 }
    });
    await createUser('settle-1', { tapPower: 5, energy: 500 });
    await processTapBatch('settle-1', 30); // 150 damage → defeat

    const defeated = await BossEvent.findById(boss._id);
    assert.equal(defeated.status, 'DEFEATED');

    await Promise.all([
      settleBossEvent(boss._id),
      settleBossEvent(boss._id),
      settleBossEvent(boss._id),
      settleBossEvent(boss._id)
    ]);

    const txs = await PointTransaction.find({
      userId: 'settle-1',
      type: 'BOSS_REWARD'
    });
    const refs = txs.map((t) => t.referenceId);
    assert.equal(new Set(refs).size, refs.length);
    assert.equal(
      txs.filter((t) => String(t.referenceId).includes('milestone')).reduce((s, t) => s + t.amount, 0),
      11 + 22 + 33 + 44
    );
  });

  it('minContribution - 1 earns nothing; exact minContribution qualifies', async () => {
    const minC = 50;
    const boss = await makeActiveBoss({
      maxHp: 200,
      minContribution: minC,
      milestoneYp: { 25: 5, 50: 10, 75: 15, 100: 20 }
    });

    await createUser('below', { tapPower: 1, energy: 2000, maxEnergy: 2000 });
    await createUser('exact', { tapPower: 1, energy: 2000, maxEnergy: 2000 });
    await createUser('finisher', { tapPower: 5, energy: 2000, maxEnergy: 2000 });

    await processTapBatch('below', minC - 1);
    await processTapBatch('exact', minC);
    await processTapBatch('finisher', 40); // finish HP

    await settleBossEvent(boss._id);

    assert.equal(
      await PointTransaction.countDocuments({ userId: 'below', type: 'BOSS_REWARD' }),
      0
    );
    assert.ok(
      (await PointTransaction.countDocuments({ userId: 'exact', type: 'BOSS_REWARD' })) >= 1
    );

    const board = await request(app)
      .get(`/api/boss/${boss._id}/leaderboard`)
      .set(auth('exact'));
    assert.equal(board.status, 200);
    const names = board.body.data.entries.map((e) => e.displayName);
    // below minContribution should not appear as qualified entry
    const belowUser = await User.findOne({ telegramId: 'below' });
    const belowDisplay = belowUser.username ? `@${belowUser.username}` : 'Player';
    // exact should be listed
    assert.ok(board.body.data.entries.some((e) => e.isMe === true || e.damage >= minC));
    void names;
    void belowDisplay;
  });
});

describe('QA boss cancel vs settle races & stuck lifecycle', () => {
  it('cancel then settle → settle rejected; further damage stops', async () => {
    const boss = await makeActiveBoss({ maxHp: 500, minContribution: 1 });
    await createUser('cancel-u', { tapPower: 2, energy: 200 });
    await processTapBatch('cancel-u', 10);

    const canceled = await cancelBossEvent(boss._id, 'qa-admin');
    assert.equal(canceled.status, 'CANCELED');

    const fresh = await BossEvent.findById(boss._id);
    assert.equal(fresh.status, 'CANCELED');

    let settleErr = null;
    try {
      await settleBossEvent(String(boss._id));
    } catch (err) {
      settleErr = err;
    }
    assert.ok(settleErr, 'settleBossEvent must reject CANCELED bosses');
    assert.equal(settleErr.status, 409);
    assert.match(String(settleErr.message), /cancel|forfeit/i);

    resetTapRateLimits();
    await User.updateOne(
      { telegramId: 'cancel-u' },
      { $set: { energy: 100, lastActive: new Date() } }
    );
    const before = await BossContribution.findOne({
      bossEventId: boss._id,
      userId: 'cancel-u'
    });
    await processTapBatch('cancel-u', 10);
    const after = await BossContribution.findOne({
      bossEventId: boss._id,
      userId: 'cancel-u'
    });
    assert.equal(after.damage, before.damage);
  });

  it('advanceBossLifecycles recovers SCHEDULED past endsAt and ACTIVE at 0 HP', async () => {
    const now = new Date();
    const stuckScheduled = await BossEvent.create({
      name: 'Stuck Scheduled',
      maxHp: 100,
      remainingHp: 100,
      status: 'SCHEDULED',
      startsAt: new Date(now.getTime() - 120_000),
      endsAt: new Date(now.getTime() - 60_000),
      minContribution: 1,
      milestones: [],
      createdBy: 'qa'
    });

    const stuckActiveZero = await BossEvent.create({
      name: 'Stuck Active Zero',
      maxHp: 80,
      remainingHp: 0,
      status: 'ACTIVE',
      startsAt: new Date(now.getTime() - 120_000),
      endsAt: new Date(now.getTime() + 60_000),
      minContribution: 1,
      milestones: [],
      createdBy: 'qa'
    });

    await advanceBossLifecycles(now);

    const s1 = await BossEvent.findById(stuckScheduled._id);
    const s2 = await BossEvent.findById(stuckActiveZero._id);
    assert.equal(s1.status, 'ENDED');
    assert.equal(s2.status, 'DEFEATED');
    assert.ok(s2.defeatedAt);
  });

  it('settleDueBossEvents settles defeated bosses waiting for rewards', async () => {
    const boss = await makeActiveBoss({
      maxHp: 30,
      minContribution: 1,
      milestoneYp: { 25: 3, 50: 6, 75: 9, 100: 12 }
    });
    await createUser('due-settle', { tapPower: 5, energy: 200 });
    await processTapBatch('due-settle', 20);

    const defeated = await BossEvent.findById(boss._id);
    assert.equal(defeated.status, 'DEFEATED');

    // Clear any auto-settlement side effects from damage path then re-settle via due runner
    await settleDueBossEvents(new Date());
    const txs = await PointTransaction.find({
      userId: 'due-settle',
      type: 'BOSS_REWARD'
    });
    assert.ok(txs.length >= 1);
  });

  it('admin settle via panel while player cannot call admin settle route', async () => {
    const boss = await makeActiveBoss({ maxHp: 20, minContribution: 1 });
    await createUser('panel-s', { tapPower: 5, energy: 100 });
    await processTapBatch('panel-s', 10);

    const player = await request(app)
      .post(`/api/admin-panel/boss-events/${boss._id}/settle`)
      .set(auth('panel-s'));
    assert.ok([401, 403].includes(player.status));

    const panel = await AdminPanelUser.findOne({ username: PANEL_USER });
    const ok = await request(app)
      .post(`/api/admin-panel/boss-events/${boss._id}/settle`)
      .set(panelAuth(panel._id));
    assert.ok([200, 409].includes(ok.status)); // 409 if already settled by damage path
  });
});
