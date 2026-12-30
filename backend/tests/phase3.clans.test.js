/**
 * Phase 3 — Clans (backend + contracts).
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
import { awardPoints } from '../src/services/pointsService.js';
import { ensureCurrentSeason, ensureSeasonEntry } from '../src/services/seasonService.js';
import { applyReferralOnSignup } from '../src/services/referralService.js';
import { recordPayment } from '../src/services/referralService.js';
import {
  CLAN_CREATE_YP_COST,
  CLAN_MEMBER_CAP,
  createClan,
  joinClanByCode,
  leaveClan,
  promoteMember,
  demoteMember,
  kickMemberByUserId,
  computeClanSeasonScore,
  getClanLeaderboard
} from '../src/services/clanService.js';
import {
  recordClanActivity,
  claimClanQuest,
  getClanQuests,
  currentWeekKey,
  clanQuestRewardReferenceId,
  refreshClanQuestProgress
} from '../src/services/clanQuestService.js';
import {
  CLAN_QUEST_DEFS,
  CLAN_QUEST_MIN_PERSONAL_BY_METRIC,
  minPersonalContribution
} from '../src/services/clanConstants.js';
import User from '../src/models/User.js';
import Clan from '../src/models/Clan.js';
import ClanMember from '../src/models/ClanMember.js';
import ClanApplication from '../src/models/ClanApplication.js';
import ClanQuest from '../src/models/ClanQuest.js';
import ClanReport from '../src/models/ClanReport.js';
import Season from '../src/models/Season.js';
import SeasonEntry from '../src/models/SeasonEntry.js';
import PointTransaction from '../src/models/PointTransaction.js';
import ReferralReward from '../src/models/ReferralReward.js';
import AdminPanelUser from '../src/models/AdminPanelUser.js';

const PANEL_USER = 'clanadmin';
const PANEL_PASS = 'clan-admin-pass-1';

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

function assertNoRawTelegramIds(payload, knownIds = []) {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  assert.ok(!/"telegramId"\s*:/.test(raw), 'payload must not include telegramId keys');
  // Public clan payloads must not expose membership userId fields.
  assert.ok(!/"userId"\s*:/.test(raw), 'payload must not include userId keys');
  for (const id of knownIds) {
    // Avoid false positives from substrings inside ObjectIds / tokens.
    const re = new RegExp(`"${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`);
    assert.ok(!re.test(raw), `payload must not leak telegram id ${id}`);
  }
}

async function createUser(telegramId, overrides = {}) {
  const user = new User({
    telegramId: String(telegramId),
    username: overrides.username || `u${telegramId}`,
    firstName: 'P3',
    points: overrides.points ?? 100_000,
    energy: overrides.energy ?? 1000,
    maxEnergy: overrides.maxEnergy ?? 1000,
    tapPower: overrides.tapPower ?? 1,
    ...overrides
  });
  await user.save();
  return user;
}

async function makeStarsMember(telegramId) {
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await User.updateOne(
    { telegramId: String(telegramId) },
    {
      $set: {
        tonSubscriptionActive: true,
        tonSubscriptionExpiresAt: expires,
        tonSubscriptionActivatedAt: new Date()
      }
    }
  );
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'phase3-jwt-secret';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.FEATURE_CLANS = 'true';
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  process.env.FEATURE_BOSS_EVENTS = 'true';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('phase3'));
  app = createApp();
  await bootstrapAdminPanelUser();
});

after(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_CLANS = 'true';
  await Promise.all([
    User.deleteMany({}),
    Clan.deleteMany({}),
    ClanMember.deleteMany({}),
    ClanApplication.deleteMany({}),
    ClanQuest.deleteMany({}),
    ClanReport.deleteMany({}),
    Season.deleteMany({}),
    SeasonEntry.deleteMany({}),
    PointTransaction.deleteMany({}),
    ReferralReward.deleteMany({})
  ]);
});

describe('FEATURE_CLANS flag', () => {
  it('returns 503 across clan routes when FEATURE_CLANS=false', async () => {
    process.env.FEATURE_CLANS = 'false';
    await createUser('flag-1');

    const routes = [
      ['get', '/api/clans'],
      ['get', '/api/clans/me'],
      ['get', '/api/clans/leaderboard'],
      ['post', '/api/clans']
    ];

    for (const [method, path] of routes) {
      const res = await request(app)[method](path).set(auth('flag-1')).send({
        name: 'Nope',
        tag: 'NOPE'
      });
      assert.equal(res.status, 503, path);
      assert.equal(res.body.feature, 'FEATURE_CLANS');
      assert.equal(res.body.enabled, false);
    }
  });
});

describe('clan create / join / membership', () => {
  it('Stars members create free; non-members pay CLAN_CREATE_YP_COST atomically', async () => {
    await createUser('free-1', { points: 10 });
    await makeStarsMember('free-1');
    const free = await createClan('free-1', { name: 'Free Clan', tag: 'FREE' });
    assert.equal(free.creationCost, 0);
    const afterFree = await User.findOne({ telegramId: 'free-1' });
    assert.equal(afterFree.points, 10);

    await createUser('pay-1', { points: CLAN_CREATE_YP_COST });
    const paid = await createClan('pay-1', { name: 'Paid Clan', tag: 'PAID' });
    assert.equal(paid.creationCost, CLAN_CREATE_YP_COST);
    const afterPaid = await User.findOne({ telegramId: 'pay-1' });
    assert.equal(afterPaid.points, 0);

    await createUser('broke-1', { points: CLAN_CREATE_YP_COST - 1 });
    await assert.rejects(
      () => createClan('broke-1', { name: 'Broke', tag: 'BRK' }),
      (err) => err.code === 'INSUFFICIENT_YP' || err.status === 402
    );
  });

  it('enforces one clan per user and invite join', async () => {
    await createUser('leader-a', { points: CLAN_CREATE_YP_COST });
    await createUser('joiner-a', { points: 0 });
    const created = await createClan('leader-a', { name: 'Alpha', tag: 'ALP' });
    const code = created.clan.inviteCode;

    const joined = await joinClanByCode('joiner-a', code);
    assert.equal(joined.tag, 'ALP');
    assert.equal(joined.memberCount, 2);

    await assert.rejects(
      () => createClan('joiner-a', { name: 'Second', tag: 'SEC' }),
      (err) => err.code === 'ALREADY_IN_CLAN' || err.status === 409
    );
  });

  it('enforces 30-member cap including concurrent joins', async () => {
    await createUser('cap-leader', { points: CLAN_CREATE_YP_COST });
    const created = await createClan('cap-leader', { name: 'Full House', tag: 'FULL' });
    const clanId = created.clan.id;
    const code = created.clan.inviteCode;

    // Fill to 29 (leader + 28)
    for (let i = 0; i < CLAN_MEMBER_CAP - 2; i += 1) {
      const id = `cap-pre-${i}`;
      await createUser(id, { points: 0 });
      await joinClanByCode(id, code);
    }

    const clanBefore = await Clan.findById(clanId);
    assert.equal(clanBefore.memberCount, CLAN_MEMBER_CAP - 1);

    // One slot left — race many joiners
    const racers = [];
    for (let i = 0; i < 8; i += 1) {
      const id = `cap-race-${i}`;
      await createUser(id, { points: 0 });
      racers.push(id);
    }

    const results = await Promise.allSettled(
      racers.map((id) => joinClanByCode(id, code))
    );
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, racers.length - 1);

    const clanAfter = await Clan.findById(clanId);
    assert.equal(clanAfter.memberCount, CLAN_MEMBER_CAP);
    const active = await ClanMember.countDocuments({ clanId, status: 'ACTIVE' });
    assert.equal(active, CLAN_MEMBER_CAP);
  });

  it('enforces 24h leave cooldown on re-join/create', async () => {
    await createUser('cd-leader', { points: CLAN_CREATE_YP_COST * 2 });
    await createUser('cd-member', { points: CLAN_CREATE_YP_COST });
    const a = await createClan('cd-leader', { name: 'Cooldown A', tag: 'CDA' });
    await joinClanByCode('cd-member', a.clan.inviteCode);
    await leaveClan('cd-member');

    const member = await User.findOne({ telegramId: 'cd-member' });
    assert.ok(member.clanLeaveCooldownUntil);
    assert.ok(member.clanLeaveCooldownUntil.getTime() > Date.now());

    await assert.rejects(
      () => joinClanByCode('cd-member', a.clan.inviteCode),
      (err) => err.code === 'LEAVE_COOLDOWN' || err.status === 429
    );
    await assert.rejects(
      () => createClan('cd-member', { name: 'Blocked', tag: 'BLK' }),
      (err) => err.code === 'LEAVE_COOLDOWN' || err.status === 429
    );

    // Clear cooldown → allow rejoin
    await User.updateOne(
      { telegramId: 'cd-member' },
      { $set: { clanLeaveCooldownUntil: new Date(Date.now() - 1000) } }
    );
    const rejoined = await joinClanByCode('cd-member', a.clan.inviteCode);
    assert.equal(rejoined.tag, 'CDA');
  });
});

describe('roles, leadership transfer, permissions', () => {
  it('transfers leadership on leader leave and disbands when last member leaves', async () => {
    await createUser('lt-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('lt-off', { points: 0 });
    await createUser('lt-mem', { points: 0 });
    const created = await createClan('lt-lead', { name: 'Transfer', tag: 'XFR' });
    await joinClanByCode('lt-off', created.clan.inviteCode);
    await joinClanByCode('lt-mem', created.clan.inviteCode);
    await promoteMember('lt-lead', 'lt-off');

    const left = await leaveClan('lt-lead');
    assert.equal(left.leadershipTransferred, true);

    const newLeader = await ClanMember.findOne({
      clanId: created.clan.id,
      userId: 'lt-off',
      status: 'ACTIVE'
    });
    assert.equal(newLeader.role, 'LEADER');

    await leaveClan('lt-off');
    const last = await leaveClan('lt-mem');
    assert.equal(last.disbanded, true);
    const clan = await Clan.findById(created.clan.id);
    assert.equal(clan.status, 'DISBANDED');
    assert.equal(clan.memberCount, 0);
  });

  it('denies kick/promote/demote without proper roles', async () => {
    await createUser('perm-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('perm-off', { points: 0 });
    await createUser('perm-mem', { points: 0 });
    await createUser('perm-mem2', { points: 0 });
    const created = await createClan('perm-lead', { name: 'Perms', tag: 'PRM' });
    await joinClanByCode('perm-off', created.clan.inviteCode);
    await joinClanByCode('perm-mem', created.clan.inviteCode);
    await joinClanByCode('perm-mem2', created.clan.inviteCode);
    await promoteMember('perm-lead', 'perm-off');

    await assert.rejects(
      () => promoteMember('perm-off', 'perm-mem'),
      (err) => err.status === 403
    );
    await assert.rejects(
      () => demoteMember('perm-mem', 'perm-off'),
      (err) => err.status === 403
    );
    await assert.rejects(
      () => kickMemberByUserId('perm-mem', 'perm-mem2'),
      (err) => err.status === 403
    );
    await assert.rejects(
      () => kickMemberByUserId('perm-off', 'perm-lead'),
      (err) => err.status === 403
    );

    await kickMemberByUserId('perm-off', 'perm-mem2');
    const kicked = await ClanMember.findOne({ userId: 'perm-mem2' });
    assert.equal(kicked.status, 'KICKED');
  });
});

describe('profanity + admin moderation', () => {
  it('rejects profane name/tag and requires admin panel auth for rename/disband', async () => {
    await createUser('prof-1', { points: CLAN_CREATE_YP_COST });
    await assert.rejects(
      () => createClan('prof-1', { name: 'Nice Clan', tag: 'FUCK' }),
      (err) => err.code === 'PROFANITY' || err.status === 400
    );
    await assert.rejects(
      () => createClan('prof-1', { name: 'Nice Clan', tag: 'FCK' }),
      (err) => err.code === 'PROFANITY' || err.status === 400
    );
    await assert.rejects(
      () => createClan('prof-1', { name: 'Fuckers United', tag: 'OKAY' }),
      (err) => err.code === 'PROFANITY' || err.status === 400
    );

    const ok = await createClan('prof-1', { name: 'Clean Clan', tag: 'CLN' });

    const unauth = await request(app)
      .post(`/api/admin-panel/clans/${ok.clan.id}/rename`)
      .set(auth('prof-1'))
      .send({ name: 'Hacked' });
    assert.equal(unauth.status, 403);

    const panel = await AdminPanelUser.findOne({ username: PANEL_USER });
    const renamed = await request(app)
      .post(`/api/admin-panel/clans/${ok.clan.id}/rename`)
      .set(panelAuth(panel._id))
      .send({ name: 'Renamed Clan' });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.data.name, 'Renamed Clan');

    const disbanded = await request(app)
      .post(`/api/admin-panel/clans/${ok.clan.id}/disband`)
      .set(panelAuth(panel._id))
      .send({ reason: 'test' });
    assert.equal(disbanded.status, 200);
    assert.equal(disbanded.body.data.status, 'DISBANDED');

    const clan = await Clan.findById(ok.clan.id);
    assert.ok(clan.auditLog.some((a) => a.action === 'RENAME'));
    assert.ok(clan.auditLog.some((a) => a.action === 'DISBAND'));
  });
});

describe('clan season score + leaderboard privacy', () => {
  it('clan season score equals exact sum of members SeasonEntry.score', async () => {
    await createUser('sc-1', { points: CLAN_CREATE_YP_COST });
    await createUser('sc-2', { points: 0 });
    await createUser('sc-3', { points: 0 });
    const created = await createClan('sc-1', { name: 'Scorers', tag: 'SCR' });
    await joinClanByCode('sc-2', created.clan.inviteCode);
    await joinClanByCode('sc-3', created.clan.inviteCode);

    const season = await ensureCurrentSeason();
    const u1 = await User.findOne({ telegramId: 'sc-1' });
    const u2 = await User.findOne({ telegramId: 'sc-2' });
    const u3 = await User.findOne({ telegramId: 'sc-3' });
    await ensureSeasonEntry(season, u1);
    await ensureSeasonEntry(season, u2);
    await ensureSeasonEntry(season, u3);

    await awardPoints('sc-1', 100, 'CLICK', {
      referenceId: 'sc-tap-1',
      source: POINT_SOURCES.TAP
    });
    await awardPoints('sc-2', 250, 'CLICK', {
      referenceId: 'sc-tap-2',
      source: POINT_SOURCES.TAP
    });
    await awardPoints('sc-3', 40, 'QUEST_REWARD', {
      referenceId: 'sc-q-3',
      source: POINT_SOURCES.QUEST
    });
    // Non-league source must not affect season entry / clan season score
    await awardPoints('sc-1', 999, 'REFERRAL', {
      referenceId: 'sc-ref',
      source: POINT_SOURCES.REFERRAL
    });

    const entries = await SeasonEntry.find({
      seasonId: season._id,
      userId: { $in: ['sc-1', 'sc-2', 'sc-3'] }
    });
    const expected = entries.reduce((s, e) => s + (e.score || 0), 0);
    assert.equal(expected, 390);

    const { seasonScore } = await computeClanSeasonScore(created.clan.id);
    assert.equal(seasonScore, expected);

    const board = await getClanLeaderboard({ limit: 10 });
    assert.equal(board.entries[0].tag, 'SCR');
    assert.equal(board.entries[0].seasonScore, 390);
    assertNoRawTelegramIds(board, ['sc-1', 'sc-2', 'sc-3']);
  });

  it('GET /api/clans/leaderboard and clan detail never leak telegram ids', async () => {
    await createUser('priv-1', { points: CLAN_CREATE_YP_COST, username: 'privateone' });
    await createUser('priv-2', { points: 0, username: 'privatetwo' });
    const created = await createClan('priv-1', { name: 'Private', tag: 'PRV' });
    await joinClanByCode('priv-2', created.clan.inviteCode);

    const board = await request(app)
      .get('/api/clans/leaderboard')
      .set(auth('priv-1'));
    assert.equal(board.status, 200);
    assertNoRawTelegramIds(board.body, ['priv-1', 'priv-2']);

    const detail = await request(app)
      .get(`/api/clans/${created.clan.id}`)
      .set(auth('priv-1'));
    assert.equal(detail.status, 200);
    assertNoRawTelegramIds(detail.body, ['priv-1', 'priv-2']);
    assert.ok(detail.body.data.members.every((m) => m.displayName && m.memberKey));
  });
});

describe('weekly clan quests + league isolation', () => {
  it('tracks server progress and grants idempotent CLAN_QUEST rewards without league inflation', async () => {
    await createUser('q-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('q-mem', { points: 0 });
    const created = await createClan('q-lead', { name: 'Questers', tag: 'QST' });
    await joinClanByCode('q-mem', created.clan.inviteCode);

    const season = await ensureCurrentSeason();
    const qLeadUser = await User.findOne({ telegramId: 'q-lead' });
    await ensureSeasonEntry(season, qLeadUser);
    const beforeEntry = await SeasonEntry.findOne({
      seasonId: season._id,
      userId: 'q-lead'
    });
    const beforeScore = beforeEntry?.score || 0;

    const tapsDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-taps');
    await recordClanActivity('q-lead', { taps: tapsDef.target });
    await recordClanActivity('q-mem', { bossDamage: 100, questsCompleted: 2 });

    const view = await getClanQuests(created.clan.id, 'q-lead');
    const tapsQuest = view.quests.find((q) => q.questId === 'weekly-taps');
    assert.equal(tapsQuest.complete, true);
    assert.equal(tapsQuest.claimable, true);

    const claim1 = await claimClanQuest('q-lead', created.clan.id, 'weekly-taps');
    assert.equal(claim1.duplicate, false);
    assert.equal(claim1.ypReward, tapsDef.ypReward);

    const claim2 = await claimClanQuest('q-lead', created.clan.id, 'weekly-taps');
    assert.equal(claim2.duplicate, true);

    const txs = await PointTransaction.find({
      userId: 'q-lead',
      type: 'CLAN_QUEST_REWARD'
    });
    assert.equal(txs.length, 1);
    const weekKey = currentWeekKey();
    assert.equal(
      txs[0].referenceId,
      clanQuestRewardReferenceId(weekKey, 'weekly-taps', 'q-lead')
    );
    assert.ok(
      !txs[0].referenceId.includes(String(created.clan.id)),
      'reward referenceId must not include clanId'
    );

    const afterEntry = await SeasonEntry.findOne({
      seasonId: season._id,
      userId: 'q-lead'
    });
    assert.equal(afterEntry.score, beforeScore);

    // Explicit source tag check
    assert.equal(POINT_SOURCES.CLAN_QUEST, 'CLAN_QUEST');
  });

  it('denies zero-contribution / late-joiner claims on completed quests', async () => {
    await createUser('farm-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('farm-late', { points: 0 });
    const created = await createClan('farm-lead', { name: 'Farm Gate', tag: 'FRM' });
    const tapsDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-taps');

    await recordClanActivity('farm-lead', { taps: tapsDef.target });
    await refreshClanQuestProgress(created.clan.id);

    // Late joiner with zero personal contribution
    await joinClanByCode('farm-late', created.clan.inviteCode);

    await assert.rejects(
      () => claimClanQuest('farm-late', created.clan.id, 'weekly-taps'),
      (err) => err.code === 'NO_CONTRIBUTION' || err.status === 403
    );

    const outsiderQuests = await request(app)
      .get(`/api/clans/${created.clan.id}/quests`)
      .set(auth('farm-late'));
    // farm-late IS a member now — quests readable, but claimable=false
    assert.equal(outsiderQuests.status, 200);
    const q = outsiderQuests.body.data.quests.find((x) => x.questId === 'weekly-taps');
    assert.equal(q.complete, true);
    assert.equal(q.claimable, false);

    await createUser('farm-stranger', { points: 0 });
    const stranger = await request(app)
      .get(`/api/clans/${created.clan.id}/quests`)
      .set(auth('farm-stranger'));
    assert.equal(stranger.status, 403);
  });

  it('enforces ~1% personal minimums (50 taps / 25 boss / 1 quest)', async () => {
    assert.equal(minPersonalContribution('TAPS'), 50);
    assert.equal(minPersonalContribution('BOSS_DAMAGE'), 25);
    assert.equal(minPersonalContribution('QUESTS_COMPLETED'), 1);
    assert.equal(CLAN_QUEST_MIN_PERSONAL_BY_METRIC.TAPS, 50);

    await createUser('min-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('min-mem', { points: 0 });
    const created = await createClan('min-lead', { name: 'Min Gate', tag: 'MIN' });
    await joinClanByCode('min-mem', created.clan.inviteCode);

    const tapsDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-taps');
    const bossDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-boss');
    const questsDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-quests');

    // Leader completes all three quests; member contributes below thresholds
    await recordClanActivity('min-lead', {
      taps: tapsDef.target,
      bossDamage: bossDef.target,
      questsCompleted: questsDef.target
    });
    await recordClanActivity('min-mem', {
      taps: CLAN_QUEST_MIN_PERSONAL_BY_METRIC.TAPS - 1,
      bossDamage: CLAN_QUEST_MIN_PERSONAL_BY_METRIC.BOSS_DAMAGE - 1,
      questsCompleted: 0
    });
    await refreshClanQuestProgress(created.clan.id);

    await assert.rejects(
      () => claimClanQuest('min-mem', created.clan.id, 'weekly-taps'),
      (err) => err.code === 'NO_CONTRIBUTION' || err.status === 403
    );
    await assert.rejects(
      () => claimClanQuest('min-mem', created.clan.id, 'weekly-boss'),
      (err) => err.code === 'NO_CONTRIBUTION' || err.status === 403
    );
    await assert.rejects(
      () => claimClanQuest('min-mem', created.clan.id, 'weekly-quests'),
      (err) => err.code === 'NO_CONTRIBUTION' || err.status === 403
    );

    // Top up to exact thresholds — claims succeed
    await recordClanActivity('min-mem', {
      taps: 1,
      bossDamage: 1,
      questsCompleted: 1
    });

    const tapClaim = await claimClanQuest('min-mem', created.clan.id, 'weekly-taps');
    assert.equal(tapClaim.duplicate, false);
    const bossClaim = await claimClanQuest('min-mem', created.clan.id, 'weekly-boss');
    assert.equal(bossClaim.duplicate, false);
    const questClaim = await claimClanQuest('min-mem', created.clan.id, 'weekly-quests');
    assert.equal(questClaim.duplicate, false);
  });

  it('latches quest completion when a top contributor leaves', async () => {
    await createUser('latch-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('latch-stay', { points: 0 });
    const created = await createClan('latch-lead', { name: 'Latch Clan', tag: 'LCH' });
    await joinClanByCode('latch-stay', created.clan.inviteCode);

    const tapsDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-taps');
    // Top contributor does almost all taps; stayer meets personal minimum only
    await recordClanActivity('latch-lead', { taps: tapsDef.target });
    await recordClanActivity('latch-stay', {
      taps: CLAN_QUEST_MIN_PERSONAL_BY_METRIC.TAPS
    });
    await refreshClanQuestProgress(created.clan.id);

    const beforeLeave = await getClanQuests(created.clan.id, 'latch-stay');
    const beforeQuest = beforeLeave.quests.find((q) => q.questId === 'weekly-taps');
    assert.equal(beforeQuest.complete, true);
    assert.equal(beforeQuest.claimable, true);

    const weekKey = currentWeekKey();
    const docBefore = await ClanQuest.findOne({
      clanId: created.clan.id,
      weekKey,
      questId: 'weekly-taps'
    }).lean();
    assert.ok(docBefore.completedAt);

    // Top contributor leaves — live ACTIVE progress would drop without latch/departed counts
    await leaveClan('latch-lead');
    await refreshClanQuestProgress(created.clan.id);

    const docAfter = await ClanQuest.findOne({
      clanId: created.clan.id,
      weekKey,
      questId: 'weekly-taps'
    }).lean();
    assert.ok(docAfter.completedAt, 'completedAt must remain latched');
    assert.equal(
      String(docAfter.completedAt),
      String(docBefore.completedAt),
      'completedAt timestamp must not reset'
    );
    assert.ok(
      docAfter.progress >= tapsDef.target,
      'stored progress must stay at/above target after latch'
    );

    const afterLeave = await getClanQuests(created.clan.id, 'latch-stay');
    const afterQuest = afterLeave.quests.find((q) => q.questId === 'weekly-taps');
    assert.equal(afterQuest.complete, true);
    assert.equal(afterQuest.claimable, true);

    const claim = await claimClanQuest('latch-stay', created.clan.id, 'weekly-taps');
    assert.equal(claim.duplicate, false);
    assert.equal(claim.ypReward, tapsDef.ypReward);
  });

  it('keeps quest complete after leave with no intermediate quest refresh', async () => {
    // Regression: recordClanActivity does not refresh ClanQuest docs. Leaving
    // before any get/claim/refresh must still latch completion and leave the
    // quest claimable for remaining eligible members.
    await createUser('noref-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('noref-stay', { points: 0 });
    const created = await createClan('noref-lead', { name: 'No Refresh', tag: 'NRF' });
    await joinClanByCode('noref-stay', created.clan.inviteCode);

    const tapsDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-taps');
    await recordClanActivity('noref-lead', { taps: tapsDef.target });
    await recordClanActivity('noref-stay', {
      taps: CLAN_QUEST_MIN_PERSONAL_BY_METRIC.TAPS
    });

    const weekKey = currentWeekKey();
    const beforeLeave = await ClanQuest.findOne({
      clanId: created.clan.id,
      weekKey,
      questId: 'weekly-taps'
    }).lean();
    // Either no quest doc yet, or progress not latched — no intermediate refresh.
    assert.ok(!beforeLeave || !beforeLeave.completedAt);

    await leaveClan('noref-lead');

    const afterLeave = await getClanQuests(created.clan.id, 'noref-stay');
    const quest = afterLeave.quests.find((q) => q.questId === 'weekly-taps');
    assert.equal(quest.complete, true);
    assert.equal(quest.claimable, true);

    const doc = await ClanQuest.findOne({
      clanId: created.clan.id,
      weekKey,
      questId: 'weekly-taps'
    }).lean();
    assert.ok(doc?.completedAt);
    assert.ok(doc.progress >= tapsDef.target);

    const claim = await claimClanQuest('noref-stay', created.clan.id, 'weekly-taps');
    assert.equal(claim.duplicate, false);
    assert.equal(claim.ypReward, tapsDef.ypReward);
  });

  it('denies same-week re-claim after hopping clans (no clanId in referenceId)', async () => {
    await createUser('hop-a', { points: CLAN_CREATE_YP_COST * 2 });
    await createUser('hop-b', { points: CLAN_CREATE_YP_COST });
    await createUser('hop-helper', { points: 0 });

    const clanA = await createClan('hop-a', { name: 'Hop A', tag: 'HOPA' });
    const tapsDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-taps');
    await recordClanActivity('hop-a', { taps: tapsDef.target });
    const first = await claimClanQuest('hop-a', clanA.clan.id, 'weekly-taps');
    assert.equal(first.duplicate, false);

    await leaveClan('hop-a');
    await User.updateOne(
      { telegramId: 'hop-a' },
      { $set: { clanLeaveCooldownUntil: new Date(Date.now() - 1000) } }
    );

    const clanB = await createClan('hop-b', { name: 'Hop B', tag: 'HOPB' });
    await joinClanByCode('hop-helper', clanB.clan.inviteCode);
    await joinClanByCode('hop-a', clanB.clan.inviteCode);

    // Clan B completes the same weekly quest; hopper meets personal minimum
    await recordClanActivity('hop-helper', { taps: tapsDef.target });
    await recordClanActivity('hop-a', {
      taps: CLAN_QUEST_MIN_PERSONAL_BY_METRIC.TAPS
    });

    const again = await claimClanQuest('hop-a', clanB.clan.id, 'weekly-taps');
    assert.equal(again.duplicate, true);

    const txs = await PointTransaction.find({
      userId: 'hop-a',
      type: 'CLAN_QUEST_REWARD'
    });
    assert.equal(txs.length, 1);
  });

  it('recovers stranded claimedBy without YP on retry (award-first path)', async () => {
    await createUser('strand-1', { points: CLAN_CREATE_YP_COST });
    const created = await createClan('strand-1', { name: 'Strand', tag: 'STR' });
    const tapsDef = CLAN_QUEST_DEFS.find((d) => d.questId === 'weekly-taps');
    await recordClanActivity('strand-1', { taps: tapsDef.target });
    await refreshClanQuestProgress(created.clan.id);

    const weekKey = currentWeekKey();
    const quest = await ClanQuest.findOne({
      clanId: created.clan.id,
      weekKey,
      questId: 'weekly-taps'
    });
    // Simulate stranded claim stamp with no ledger grant
    quest.claimedBy = ['strand-1'];
    await quest.save();

    assert.equal(
      await PointTransaction.countDocuments({
        userId: 'strand-1',
        type: 'CLAN_QUEST_REWARD'
      }),
      0
    );

    const before = await User.findOne({ telegramId: 'strand-1' });
    const recovered = await claimClanQuest('strand-1', created.clan.id, 'weekly-taps');
    assert.equal(recovered.duplicate, false);
    const after = await User.findOne({ telegramId: 'strand-1' });
    assert.equal(after.points, before.points + tapsDef.ypReward);

    const txs = await PointTransaction.find({
      userId: 'strand-1',
      type: 'CLAN_QUEST_REWARD'
    });
    assert.equal(txs.length, 1);
    assert.equal(
      txs[0].referenceId,
      clanQuestRewardReferenceId(weekKey, 'weekly-taps', 'strand-1')
    );
  });
});

describe('invite → signup → clan join keeps referrals 1-level', () => {
  it('does not add extra clan commission levels', async () => {
    const referrer = await createUser('ref-root', {
      points: CLAN_CREATE_YP_COST,
      referralCode: 'ROOTCODE1'
    });
    const created = await createClan('ref-root', { name: 'Referral Clan', tag: 'REF' });

    // Invitee signs up with referral code (1-level)
    const invitee = await createUser('ref-invitee', {
      points: 0,
      referralCode: 'INVITEE01'
    });
    const applied = await applyReferralOnSignup(invitee, 'ROOTCODE1');
    assert.equal(applied.applied, true);
    await invitee.save();

    // Invitee joins clan — must NOT create extra referral edges
    await joinClanByCode('ref-invitee', created.clan.inviteCode);

    // Third user referred by invitee (still only one level from invitee)
    const third = await createUser('ref-third', { points: 0, referralCode: 'THIRD001' });
    await applyReferralOnSignup(third, 'INVITEE01');
    await third.save();

    // Simulate first payment by invitee → only direct referrer (root) earns commission
    process.env.PAYMENT_WEBHOOK_SECRET = 'phase3-pay-secret';
    const payment = await recordPayment('ref-invitee', 'pay-clan-1', 10, 'TON');
    assert.ok(payment);

    const rewards = await ReferralReward.find({});
    // At most one reward to the direct referrer; never to clan leadership as a second level
    for (const r of rewards) {
      assert.equal(String(r.referrerId || r.userId || ''), 'ref-root');
    }

    const root = await User.findOne({ telegramId: 'ref-root' });
    assert.equal(root.referrals.some((r) => r.userId === 'ref-invitee'), true);
    assert.equal(root.referrals.some((r) => r.userId === 'ref-third'), false);

    // Clan join via HTTP
    const me = await request(app).get('/api/clans/me').set(auth('ref-invitee'));
    assert.equal(me.status, 200);
    assert.equal(me.body.data.clan.tag, 'REF');
    assertNoRawTelegramIds(me.body, ['ref-root', 'ref-invitee', 'ref-third']);
  });
});

describe('HTTP surfaces', () => {
  it('supports report stub and open application flow', async () => {
    await createUser('http-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('http-app', { points: 0 });
    const created = await createClan('http-lead', {
      name: 'Open Clan',
      tag: 'OPN',
      joinMode: 'OPEN_APPLICATION'
    });

    const apply = await request(app)
      .post(`/api/clans/${created.clan.id}/apply`)
      .set(auth('http-app'))
      .send({ message: 'Please let me in' });
    assert.equal(apply.status, 201);

    const apps = await request(app)
      .get(`/api/clans/${created.clan.id}/applications`)
      .set(auth('http-lead'));
    assert.equal(apps.status, 200);
    assert.equal(apps.body.data.length, 1);
    assertNoRawTelegramIds(apps.body, ['http-app', 'http-lead']);

    const review = await request(app)
      .post(
        `/api/clans/${created.clan.id}/applications/${apps.body.data[0].id}/review`
      )
      .set(auth('http-lead'))
      .send({ decision: 'approve' });
    assert.equal(review.status, 200);

    const report = await request(app)
      .post(`/api/clans/${created.clan.id}/report`)
      .set(auth('http-app'))
      .send({ reason: 'spam name' });
    assert.equal(report.status, 201);
    assert.equal(await ClanReport.countDocuments({}), 1);

    const dupReport = await request(app)
      .post(`/api/clans/${created.clan.id}/report`)
      .set(auth('http-app'))
      .send({ reason: 'again' });
    assert.equal(dupReport.status, 409);
  });

  it('GET /api/clans/:id omits inviteCode for non-members', async () => {
    await createUser('inv-lead', { points: CLAN_CREATE_YP_COST });
    await createUser('inv-outsider', { points: 0 });
    const created = await createClan('inv-lead', {
      name: 'Invite Gate',
      tag: 'INV'
    });

    const memberView = await request(app)
      .get(`/api/clans/${created.clan.id}`)
      .set(auth('inv-lead'));
    assert.equal(memberView.status, 200);
    assert.ok(memberView.body.data.inviteCode);
    assert.equal(memberView.body.data.inviteCode, created.clan.inviteCode);

    const outsiderView = await request(app)
      .get(`/api/clans/${created.clan.id}`)
      .set(auth('inv-outsider'));
    assert.equal(outsiderView.status, 200);
    assert.equal(outsiderView.body.data.inviteCode, undefined);
    assert.ok(!('inviteCode' in outsiderView.body.data));
  });

  it('records CLAN_CREATE_COST ledger for non-member creation', async () => {
    await createUser('cost-1', { points: CLAN_CREATE_YP_COST });
    const created = await createClan('cost-1', { name: 'Costly', tag: 'COST' });
    assert.equal(created.creationCost, CLAN_CREATE_YP_COST);
    const tx = await PointTransaction.findOne({
      userId: 'cost-1',
      type: 'CLAN_CREATE_COST',
      referenceId: `clan-create-${created.clan.id}`
    });
    assert.ok(tx);
    assert.equal(tx.amount, -CLAN_CREATE_YP_COST);
  });

  it('refunds create cost exactly once when clan insert fails after debit', async () => {
    await createUser('refund-1', { points: CLAN_CREATE_YP_COST });
    await createUser('refund-holder', { points: CLAN_CREATE_YP_COST });
    await createClan('refund-holder', { name: 'Taken Tag', tag: 'TFAL' });

    await assert.rejects(
      () => createClan('refund-1', { name: 'Dup Tag', tag: 'TFAL' }),
      (err) => err.code === 'TAG_TAKEN' || err.status === 409
    );

    const after = await User.findOne({ telegramId: 'refund-1' });
    assert.equal(after.points, CLAN_CREATE_YP_COST);

    const refunds = await PointTransaction.find({
      userId: 'refund-1',
      type: 'CLAN_CREATE_REFUND'
    });
    assert.equal(refunds.length, 1);
    assert.equal(refunds[0].amount, CLAN_CREATE_YP_COST);

    const charges = await PointTransaction.find({
      userId: 'refund-1',
      type: 'CLAN_CREATE_COST'
    });
    assert.equal(charges.length, 0);

    assert.equal(await Clan.countDocuments({ tag: 'TFAL' }), 1);
    assert.equal(await ClanMember.countDocuments({ userId: 'refund-1' }), 0);
  });

  it('does not credit back CLAN_CREATE_COST when a tap award races create', async () => {
    // Reproduce: awardPoints loads user.points, createClan atomically deducts,
    // then a stale user.save() from awardPoints overwrites the deduction.
    // Gate after the tap ledger insert and before the balance write (no sleeps).
    const tapAmount = 50;
    const startPoints = CLAN_CREATE_YP_COST;
    await createUser('race-cost-1', { points: startPoints });

    let releaseAwardBalanceWrite;
    const awardBalanceGate = new Promise((resolve) => {
      releaseAwardBalanceWrite = resolve;
    });
    let signalTapLedgerWritten;
    const tapLedgerWritten = new Promise((resolve) => {
      signalTapLedgerWritten = resolve;
    });

    const originalCreate = PointTransaction.create.bind(PointTransaction);
    PointTransaction.create = async function patchedCreate(doc, ...rest) {
      const createdTx = await originalCreate(doc, ...rest);
      if (
        doc &&
        doc.type === 'CLICK' &&
        doc.referenceId === 'race-cost-tap-1' &&
        String(doc.userId) === 'race-cost-1'
      ) {
        signalTapLedgerWritten();
        await awardBalanceGate;
      }
      return createdTx;
    };

    try {
      const awardPromise = awardPoints('race-cost-1', tapAmount, 'CLICK', {
        referenceId: 'race-cost-tap-1',
        description: 'in-flight tap during clan create',
        source: POINT_SOURCES.TAP || 'TAP'
      });

      await tapLedgerWritten;

      const created = await createClan('race-cost-1', {
        name: 'Race Cost',
        tag: 'RACE'
      });
      assert.equal(created.creationCost, CLAN_CREATE_YP_COST);

      releaseAwardBalanceWrite();
      const awardResult = await awardPromise;
      assert.equal(awardResult.duplicate, false);

      const after = await User.findOne({ telegramId: 'race-cost-1' });
      // Expected: start - createCost + tap. Bug on b14ffd8: start + tap (cost wiped).
      assert.equal(
        after.points,
        startPoints - CLAN_CREATE_YP_COST + tapAmount,
        'clan create cost must survive concurrent awardPoints save'
      );

      const costTx = await PointTransaction.findOne({
        userId: 'race-cost-1',
        type: 'CLAN_CREATE_COST',
        referenceId: `clan-create-${created.clan.id}`
      });
      assert.ok(costTx);
      assert.equal(costTx.amount, -CLAN_CREATE_YP_COST);

      const tapTx = await PointTransaction.findOne({
        userId: 'race-cost-1',
        type: 'CLICK',
        referenceId: 'race-cost-tap-1'
      });
      assert.ok(tapTx);
      assert.equal(tapTx.amount, tapAmount);

      // Ledger must reconcile with final balance (start + sum(tx amounts)).
      const txs = await PointTransaction.find({ userId: 'race-cost-1' });
      const ledgerSum = txs.reduce((s, t) => s + (Number(t.amount) || 0), 0);
      assert.equal(after.points, startPoints + ledgerSum);
    } finally {
      PointTransaction.create = originalCreate;
    }
  });
});

