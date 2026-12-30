import crypto from 'crypto';
import Clan from '../models/Clan.js';
import ClanMember from '../models/ClanMember.js';
import ClanApplication from '../models/ClanApplication.js';
import ClanReport from '../models/ClanReport.js';
import User from '../models/User.js';
import SeasonEntry from '../models/SeasonEntry.js';
import PointTransaction from '../models/PointTransaction.js';
import { isFeatureEnabled } from '../config/featureFlags.js';
import { isSubscriptionActive } from './subscriptionPerk.js';
import { ensureCurrentSeason } from './seasonService.js';
import { assertCleanText } from './clanProfanity.js';
import {
  CLAN_COLORS,
  CLAN_CREATE_YP_COST,
  CLAN_EMBLEMS,
  CLAN_JOIN_MODES,
  CLAN_LEAVE_COOLDOWN_MS,
  CLAN_MEMBER_CAP,
  CLAN_ROLE_RANK,
  DESCRIPTION_MAX_LEN,
  NAME_MAX_LEN,
  NAME_MIN_LEN,
  TAG_MAX_LEN,
  TAG_MIN_LEN
} from './clanConstants.js';

export function clansEnabled() {
  return isFeatureEnabled('FEATURE_CLANS');
}

export function featureDisabledPayload() {
  return {
    success: false,
    enabled: false,
    feature: 'FEATURE_CLANS',
    error: 'Clans are disabled'
  };
}

function httpError(message, status = 400, code = null) {
  const err = new Error(message);
  err.status = status;
  if (code) err.code = code;
  return err;
}

export function sanitizeDisplayName(user) {
  if (!user) return 'Player';
  if (user.username) return `@${user.username}`;
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || 'Player';
}

function colorPayload(colorId) {
  const found = CLAN_COLORS.find((c) => c.id === colorId) || CLAN_COLORS[0];
  return {
    id: found.id,
    primary: found.primary,
    secondary: found.secondary
  };
}

/**
 * Public clan summary. inviteCode is omitted unless includeInviteCode=true
 * (active members / admin only — never for arbitrary authenticated viewers).
 */
export function publicClanSummary(clan, { includeInviteCode = false } = {}) {
  if (!clan) return null;
  const summary = {
    id: String(clan._id),
    name: clan.name,
    tag: clan.tag,
    emblem: clan.emblem,
    colors: colorPayload(clan.colorId),
    description: clan.description || '',
    joinMode: clan.joinMode,
    memberCount: clan.memberCount,
    memberCap: clan.memberCap || CLAN_MEMBER_CAP,
    status: clan.status,
    createdAt: clan.createdAt
  };
  if (includeInviteCode && clan.inviteCode) {
    summary.inviteCode = clan.inviteCode;
  }
  return summary;
}

function generateInviteCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function normalizeTag(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function normalizeName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ');
}

function assertLeaveCooldownClear(user, now = new Date()) {
  const until = user?.clanLeaveCooldownUntil ? new Date(user.clanLeaveCooldownUntil) : null;
  if (until && until.getTime() > now.getTime()) {
    throw httpError(
      'Leave cooldown active — wait 24 hours before joining or creating a clan',
      429,
      'LEAVE_COOLDOWN'
    );
  }
}

async function requireUser(userId) {
  const user = await User.findOne({ telegramId: String(userId) });
  if (!user) throw httpError('User not found', 404);
  return user;
}

export async function getActiveMembership(userId) {
  return ClanMember.findOne({ userId: String(userId), status: 'ACTIVE' });
}

async function requireActiveMembership(userId) {
  const membership = await getActiveMembership(userId);
  if (!membership) throw httpError('You are not in a clan', 404, 'NOT_IN_CLAN');
  return membership;
}

function roleAtLeast(role, minimum) {
  return (CLAN_ROLE_RANK[role] || 0) >= (CLAN_ROLE_RANK[minimum] || 0);
}

function canManageTarget(actorRole, targetRole) {
  return (CLAN_ROLE_RANK[actorRole] || 0) > (CLAN_ROLE_RANK[targetRole] || 0);
}

/**
 * Sum of current members' current-season SeasonEntry.score (Phase 1 read-only).
 * Optional `season` / `scoreByUser` avoid N+1 when batching leaderboards.
 */
export async function computeClanSeasonScore(
  clanId,
  now = new Date(),
  { season: providedSeason = null, scoreByUser: providedScores = null, memberUserIds = null } = {}
) {
  let userIds = memberUserIds;
  if (!userIds) {
    const members = await ClanMember.find({ clanId, status: 'ACTIVE' })
      .select('userId')
      .lean();
    userIds = members.map((m) => String(m.userId));
  }
  if (!userIds.length) {
    return {
      seasonScore: 0,
      seasonKey: providedSeason?.seasonKey || null,
      memberScores: []
    };
  }

  let season = providedSeason;
  if (!season) {
    try {
      season = await ensureCurrentSeason(now);
    } catch {
      return { seasonScore: 0, seasonKey: null, memberScores: [] };
    }
  }

  let scoreByUser = providedScores;
  if (!scoreByUser) {
    const entries = await SeasonEntry.find({
      seasonId: season._id,
      userId: { $in: userIds }
    })
      .select('userId score')
      .lean();
    scoreByUser = new Map(entries.map((e) => [String(e.userId), Number(e.score) || 0]));
  }

  const memberScores = userIds.map((uid) => ({
    // Internal only — never expose userId in public payloads.
    _userId: uid,
    score: scoreByUser.get(uid) || 0
  }));
  const seasonScore = memberScores.reduce((sum, row) => sum + row.score, 0);

  return {
    seasonScore,
    seasonKey: season.seasonKey,
    seasonId: season._id,
    memberScores
  };
}

async function buildMemberList(clanId, viewerUserId = null) {
  const members = await ClanMember.find({ clanId, status: 'ACTIVE' })
    .sort({ joinedAt: 1 })
    .lean();
  const users = await User.find({
    telegramId: { $in: members.map((m) => m.userId) }
  })
    .select('telegramId username firstName lastName tonSubscriptionActive tonSubscriptionExpiresAt earnedBadges')
    .lean();
  const byId = new Map(users.map((u) => [String(u.telegramId), u]));
  const now = new Date();

  return members.map((m) => {
    const u = byId.get(String(m.userId));
    return {
      memberKey: String(m._id),
      displayName: sanitizeDisplayName(u),
      role: m.role,
      joinedAt: m.joinedAt,
      isMe: viewerUserId != null && String(m.userId) === String(viewerUserId),
      isMember: u ? isSubscriptionActive(u, now) : false
      // Never include telegramId / userId
    };
  });
}

export async function getClanDetail(clanId, viewerUserId = null) {
  const clan = await Clan.findById(clanId);
  if (!clan || clan.status !== 'ACTIVE') {
    throw httpError('Clan not found', 404);
  }

  const [members, season] = await Promise.all([
    buildMemberList(clan._id, viewerUserId),
    computeClanSeasonScore(clan._id)
  ]);

  const myMembership = viewerUserId
    ? await ClanMember.findOne({
        clanId: clan._id,
        userId: String(viewerUserId),
        status: 'ACTIVE'
      })
    : null;

  return {
    ...publicClanSummary(clan, { includeInviteCode: Boolean(myMembership) }),
    members,
    seasonScore: season.seasonScore,
    seasonKey: season.seasonKey,
    myRole: myMembership?.role || null
  };
}

export async function getMyClan(userId) {
  const membership = await getActiveMembership(userId);
  if (!membership) {
    return { clan: null, membership: null };
  }
  const detail = await getClanDetail(membership.clanId, userId);
  return {
    clan: detail,
    membership: {
      role: membership.role,
      joinedAt: membership.joinedAt
    }
  };
}

export async function browseClans({ q = '', limit = 20 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const filter = { status: 'ACTIVE' };
  const query = String(q || '').trim();
  if (query) {
    const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: re }, { tag: re }];
  }

  const clans = await Clan.find(filter)
    .sort({ memberCount: -1, createdAt: -1 })
    .limit(safeLimit)
    .lean();

  return clans.map((c) => ({
    id: String(c._id),
    name: c.name,
    tag: c.tag,
    emblem: c.emblem,
    colors: colorPayload(c.colorId),
    description: c.description || '',
    joinMode: c.joinMode,
    memberCount: c.memberCount,
    memberCap: c.memberCap || CLAN_MEMBER_CAP
    // inviteCode omitted from browse for privacy
  }));
}

export async function createClan(userId, payload = {}) {
  const user = await requireUser(userId);
  assertLeaveCooldownClear(user);

  const existing = await getActiveMembership(userId);
  if (existing) throw httpError('Already in a clan', 409, 'ALREADY_IN_CLAN');

  const name = normalizeName(payload.name);
  const tag = normalizeTag(payload.tag);
  const description = String(payload.description || '').trim().slice(0, DESCRIPTION_MAX_LEN);
  const joinMode = CLAN_JOIN_MODES.includes(payload.joinMode)
    ? payload.joinMode
    : 'INVITE_ONLY';
  const emblem = CLAN_EMBLEMS.includes(payload.emblem) ? payload.emblem : 'shield';
  const colorId = CLAN_COLORS.some((c) => c.id === payload.colorId)
    ? payload.colorId
    : CLAN_COLORS[0].id;

  if (name.length < NAME_MIN_LEN || name.length > NAME_MAX_LEN) {
    throw httpError(`Name must be ${NAME_MIN_LEN}–${NAME_MAX_LEN} characters`);
  }
  if (tag.length < TAG_MIN_LEN || tag.length > TAG_MAX_LEN) {
    throw httpError(`Tag must be ${TAG_MIN_LEN}–${TAG_MAX_LEN} alphanumeric characters`);
  }

  assertCleanText(name, 'name');
  assertCleanText(tag, 'tag');
  assertCleanText(description, 'description');

  const isMember = isSubscriptionActive(user);
  const creationCost = isMember ? 0 : CLAN_CREATE_YP_COST;

  // Charge attempt id — used for idempotent pre-clan refunds if create fails
  // before a clan _id exists. Deduction itself is a conditional atomic $inc.
  const chargeAttemptId = crypto.randomUUID();

  let charged = null;
  if (creationCost > 0) {
    charged = await User.findOneAndUpdate(
      {
        telegramId: String(userId),
        points: { $gte: creationCost },
        $or: [
          { clanLeaveCooldownUntil: null },
          { clanLeaveCooldownUntil: { $exists: false } },
          { clanLeaveCooldownUntil: { $lte: new Date() } }
        ]
      },
      { $inc: { points: -creationCost } },
      { new: true }
    );
    if (!charged) {
      // No clan / membership / ledger charge — deduction lost the race or insufficient.
      const fresh = await User.findOne({ telegramId: String(userId) });
      assertLeaveCooldownClear(fresh);
      throw httpError(
        `Insufficient YP — creating a clan costs ${CLAN_CREATE_YP_COST} YP for non-members`,
        402,
        'INSUFFICIENT_YP'
      );
    }
  }

  let inviteCode = generateInviteCode();
  for (let i = 0; i < 5; i += 1) {
    const clash = await Clan.findOne({ inviteCode });
    if (!clash) break;
    inviteCode = generateInviteCode();
  }

  /**
   * Refund exactly once after a failed create. Ledger row claims the refund
   * (unique referenceId); concurrent/retry callers no-op on duplicate key.
   */
  async function refundCreationCost(refundReferenceId) {
    if (creationCost <= 0) return;
    const referenceId = String(refundReferenceId || `clan-create-refund-${chargeAttemptId}`);
    try {
      await PointTransaction.create({
        userId: String(userId),
        amount: creationCost,
        type: 'CLAN_CREATE_REFUND',
        referenceId,
        description: `Clan creation cost refund ([${tag}])`,
        seasonScoreApplied: true,
        seasonScoreAmount: 0
      });
    } catch (err) {
      if (err?.code === 11000) {
        return; // already refunded
      }
      throw err;
    }
    await User.updateOne(
      { telegramId: String(userId) },
      { $inc: { points: creationCost } }
    );
  }

  let clan;
  try {
    clan = await Clan.create({
      name,
      tag,
      emblem,
      colorId,
      description,
      joinMode,
      inviteCode,
      memberCount: 1,
      memberCap: CLAN_MEMBER_CAP,
      status: 'ACTIVE',
      createdBy: String(userId),
      leaderUserId: String(userId)
    });
  } catch (err) {
    await refundCreationCost(`clan-create-refund-${chargeAttemptId}`);
    if (err?.code === 11000) {
      throw httpError('Clan tag already taken', 409, 'TAG_TAKEN');
    }
    throw err;
  }

  try {
    await ClanMember.create({
      clanId: clan._id,
      userId: String(userId),
      role: 'LEADER',
      status: 'ACTIVE',
      joinedAt: new Date()
    });
  } catch (err) {
    await Clan.deleteOne({ _id: clan._id });
    await refundCreationCost(`clan-create-refund-${clan._id}`);
    if (err?.code === 11000) {
      throw httpError('Already in a clan', 409, 'ALREADY_IN_CLAN');
    }
    throw err;
  }

  if (creationCost > 0) {
    try {
      await PointTransaction.create({
        userId: String(userId),
        amount: -creationCost,
        type: 'CLAN_CREATE_COST',
        referenceId: `clan-create-${clan._id}`,
        description: `Clan creation cost ([${tag}])`,
        seasonScoreApplied: true,
        seasonScoreAmount: 0
      });
    } catch (err) {
      // Non-fatal ledger failure — balance already deducted; log for ops.
      console.error('Clan create cost ledger failed:', err?.message || err);
    }
  }

  const refreshed = await User.findOne({ telegramId: String(userId) }).select('points');
  return {
    clan: await getClanDetail(clan._id, userId),
    creationCost,
    points: refreshed?.points ?? charged?.points ?? null
  };
}

/**
 * Atomically reserve a member slot then insert membership.
 * Rolls back the counter on unique/cap failures (concurrency-safe).
 */
async function reserveAndJoin(clanId, userId, role = 'MEMBER') {
  const reserved = await Clan.findOneAndUpdate(
    {
      _id: clanId,
      status: 'ACTIVE',
      memberCount: { $lt: CLAN_MEMBER_CAP }
    },
    { $inc: { memberCount: 1 } },
    { new: true }
  );

  if (!reserved) {
    const clan = await Clan.findById(clanId);
    if (!clan || clan.status !== 'ACTIVE') {
      throw httpError('Clan not found', 404);
    }
    throw httpError('Clan is full (30 members)', 409, 'CLAN_FULL');
  }

  try {
    const membership = await ClanMember.create({
      clanId: reserved._id,
      userId: String(userId),
      role,
      status: 'ACTIVE',
      joinedAt: new Date()
    });
    return { clan: reserved, membership };
  } catch (err) {
    await Clan.updateOne({ _id: reserved._id }, { $inc: { memberCount: -1 } });
    if (err?.code === 11000) {
      throw httpError('Already in a clan', 409, 'ALREADY_IN_CLAN');
    }
    throw err;
  }
}

export async function joinClanByCode(userId, inviteCode) {
  const user = await requireUser(userId);
  assertLeaveCooldownClear(user);

  const existing = await getActiveMembership(userId);
  if (existing) throw httpError('Already in a clan', 409, 'ALREADY_IN_CLAN');

  const code = String(inviteCode || '').trim().toUpperCase();
  if (!code) throw httpError('Invite code required');

  const clan = await Clan.findOne({ inviteCode: code, status: 'ACTIVE' });
  if (!clan) throw httpError('Invalid invite code', 404, 'INVALID_CODE');

  await reserveAndJoin(clan._id, userId, 'MEMBER');
  await ClanApplication.updateMany(
    { userId: String(userId), status: 'PENDING' },
    { $set: { status: 'CANCELLED', updatedAt: new Date() } }
  );

  return getClanDetail(clan._id, userId);
}

export async function applyToClan(userId, clanId, message = '') {
  const user = await requireUser(userId);
  assertLeaveCooldownClear(user);

  const existing = await getActiveMembership(userId);
  if (existing) throw httpError('Already in a clan', 409, 'ALREADY_IN_CLAN');

  const clan = await Clan.findById(clanId);
  if (!clan || clan.status !== 'ACTIVE') throw httpError('Clan not found', 404);
  if (clan.joinMode !== 'OPEN_APPLICATION') {
    throw httpError('This clan is invite-only', 403, 'INVITE_ONLY');
  }
  if (clan.memberCount >= CLAN_MEMBER_CAP) {
    throw httpError('Clan is full (30 members)', 409, 'CLAN_FULL');
  }

  const cleanMessage = String(message || '').trim().slice(0, 200);
  assertCleanText(cleanMessage, 'message');

  try {
    const application = await ClanApplication.create({
      clanId: clan._id,
      userId: String(userId),
      message: cleanMessage,
      status: 'PENDING'
    });
    return {
      id: String(application._id),
      status: application.status,
      clanId: String(clan._id),
      clanTag: clan.tag
    };
  } catch (err) {
    if (err?.code === 11000) {
      throw httpError('Application already pending', 409, 'ALREADY_APPLIED');
    }
    throw err;
  }
}

export async function listPendingApplications(actorUserId, clanId) {
  const membership = await requireActiveMembership(actorUserId);
  if (String(membership.clanId) !== String(clanId)) {
    throw httpError('Not your clan', 403);
  }
  if (!roleAtLeast(membership.role, 'OFFICER')) {
    throw httpError('Officers and leaders only', 403, 'FORBIDDEN');
  }

  const apps = await ClanApplication.find({
    clanId: membership.clanId,
    status: 'PENDING'
  })
    .sort({ createdAt: 1 })
    .lean();

  const users = await User.find({
    telegramId: { $in: apps.map((a) => a.userId) }
  })
    .select('telegramId username firstName lastName')
    .lean();
  const byId = new Map(users.map((u) => [String(u.telegramId), u]));

  return apps.map((a) => ({
    id: String(a._id),
    displayName: sanitizeDisplayName(byId.get(String(a.userId))),
    message: a.message || '',
    createdAt: a.createdAt
    // No raw telegram userId
  }));
}

export async function reviewApplication(actorUserId, applicationId, decision) {
  const membership = await requireActiveMembership(actorUserId);
  if (!roleAtLeast(membership.role, 'OFFICER')) {
    throw httpError('Officers and leaders only', 403, 'FORBIDDEN');
  }

  const approve = decision === 'approve' || decision === 'APPROVED';
  const reject = decision === 'reject' || decision === 'REJECTED';
  if (!approve && !reject) throw httpError('decision must be approve or reject');

  const application = await ClanApplication.findById(applicationId);
  if (!application || application.status !== 'PENDING') {
    throw httpError('Application not found', 404);
  }
  if (String(application.clanId) !== String(membership.clanId)) {
    throw httpError('Not your clan', 403);
  }

  if (reject) {
    application.status = 'REJECTED';
    application.reviewedBy = String(actorUserId);
    application.reviewedAt = new Date();
    await application.save();
    return { status: 'REJECTED' };
  }

  const applicant = await requireUser(application.userId);
  assertLeaveCooldownClear(applicant);

  const alreadyIn = await getActiveMembership(application.userId);
  if (alreadyIn) {
    application.status = 'CANCELLED';
    application.reviewedBy = String(actorUserId);
    application.reviewedAt = new Date();
    await application.save();
    throw httpError('Applicant already joined another clan', 409, 'ALREADY_IN_CLAN');
  }

  await reserveAndJoin(membership.clanId, application.userId, 'MEMBER');

  application.status = 'APPROVED';
  application.reviewedBy = String(actorUserId);
  application.reviewedAt = new Date();
  await application.save();

  await ClanApplication.updateMany(
    {
      userId: String(application.userId),
      status: 'PENDING',
      _id: { $ne: application._id }
    },
    { $set: { status: 'CANCELLED', updatedAt: new Date() } }
  );

  return {
    status: 'APPROVED',
    clan: await getClanDetail(membership.clanId, actorUserId)
  };
}

/**
 * Transfer leadership to longest-tenured officer, else longest-tenured member.
 * Atomic: promotes one candidate and demotes any other LEADER rows in the clan.
 */
async function autoTransferLeadership(clanId, excludingUserId) {
  const candidates = await ClanMember.find({
    clanId,
    status: 'ACTIVE',
    userId: { $ne: String(excludingUserId) }
  })
    .sort({ joinedAt: 1 })
    .lean();

  if (!candidates.length) return null;

  const officers = candidates.filter((c) => c.role === 'OFFICER');
  const pool = officers.length ? officers : candidates;
  const next = pool[0];

  const promoted = await ClanMember.findOneAndUpdate(
    { _id: next._id, status: 'ACTIVE' },
    { $set: { role: 'LEADER', updatedAt: new Date() } },
    { new: true }
  );
  if (!promoted) return null;

  await ClanMember.updateMany(
    {
      clanId,
      status: 'ACTIVE',
      _id: { $ne: promoted._id },
      role: 'LEADER'
    },
    { $set: { role: 'OFFICER', updatedAt: new Date() } }
  );
  await Clan.updateOne(
    { _id: clanId },
    { $set: { leaderUserId: String(promoted.userId), updatedAt: new Date() } }
  );
  return promoted;
}

async function disbandClanInternal(clan, reason, actor) {
  await ClanMember.updateMany(
    { clanId: clan._id, status: 'ACTIVE' },
    { $set: { status: 'LEFT', leftAt: new Date(), updatedAt: new Date() } }
  );
  clan.status = 'DISBANDED';
  clan.memberCount = 0;
  clan.disbandedAt = new Date();
  clan.disbandedBy = actor || null;
  clan.disbandReason = reason || null;
  clan.auditLog = clan.auditLog || [];
  clan.auditLog.push({
    action: 'DISBAND',
    actor: String(actor || 'system'),
    at: new Date(),
    detail: reason || ''
  });
  await clan.save();
}

/**
 * Latch weekly quest completion while the departing member still counts as
 * ACTIVE. Dynamic import avoids a static circular dependency with
 * clanQuestService (which imports getActiveMembership from this module).
 */
async function latchQuestsBeforeDeparture(clanId) {
  if (!clanId) return;
  try {
    const { refreshClanQuestProgress } = await import('./clanQuestService.js');
    await refreshClanQuestProgress(clanId);
  } catch {
    // Best-effort: aggregate still counts same-week LEFT/KICKED contributions.
  }
}

export async function leaveClan(userId) {
  const preview = await ClanMember.findOne({
    userId: String(userId),
    status: 'ACTIVE'
  }).select('_id clanId');
  if (!preview) {
    throw httpError('You are not in a clan', 404, 'NOT_IN_CLAN');
  }

  // Latch completion BEFORE flipping membership status so a leave without an
  // intervening quest view/refresh cannot un-complete an already-reached quest.
  await latchQuestsBeforeDeparture(preview.clanId);

  const now = new Date();
  // Atomic leave claim — concurrent leave/kick cannot double-decrement.
  const leftMembership = await ClanMember.findOneAndUpdate(
    { userId: String(userId), status: 'ACTIVE' },
    { $set: { status: 'LEFT', leftAt: now, updatedAt: now } },
    { new: false }
  );
  if (!leftMembership) {
    throw httpError('You are not in a clan', 404, 'NOT_IN_CLAN');
  }

  const clan = await Clan.findById(leftMembership.clanId);
  if (!clan || clan.status !== 'ACTIVE') {
    await User.updateOne(
      { telegramId: String(userId) },
      {
        $set: {
          clanLeaveCooldownUntil: new Date(now.getTime() + CLAN_LEAVE_COOLDOWN_MS)
        }
      }
    );
    throw httpError('Clan not found', 404);
  }

  await Clan.updateOne(
    { _id: clan._id, memberCount: { $gt: 0 } },
    { $inc: { memberCount: -1 }, $set: { updatedAt: now } }
  );

  await User.updateOne(
    { telegramId: String(userId) },
    {
      $set: {
        clanLeaveCooldownUntil: new Date(now.getTime() + CLAN_LEAVE_COOLDOWN_MS)
      }
    }
  );

  const remaining = await ClanMember.countDocuments({
    clanId: clan._id,
    status: 'ACTIVE'
  });

  let transferredTo = null;
  if (leftMembership.role === 'LEADER') {
    if (remaining === 0) {
      await disbandClanInternal(clan, 'Last member left', userId);
    } else {
      transferredTo = await autoTransferLeadership(clan._id, userId);
    }
  } else if (remaining === 0) {
    await disbandClanInternal(clan, 'Last member left', userId);
  }

  return {
    left: true,
    cooldownUntil: new Date(now.getTime() + CLAN_LEAVE_COOLDOWN_MS),
    disbanded: remaining === 0,
    leadershipTransferred: Boolean(transferredTo),
    newLeaderDisplayName: transferredTo
      ? sanitizeDisplayName(
          await User.findOne({ telegramId: transferredTo.userId }).select(
            'username firstName lastName'
          )
        )
      : null
  };
}

export async function kickMemberByMembershipId(actorUserId, membershipId) {
  const actor = await requireActiveMembership(actorUserId);
  if (!roleAtLeast(actor.role, 'OFFICER')) {
    throw httpError('Officers and leaders only', 403, 'FORBIDDEN');
  }

  const preview = await ClanMember.findById(membershipId);
  if (
    !preview ||
    preview.status !== 'ACTIVE' ||
    String(preview.clanId) !== String(actor.clanId)
  ) {
    throw httpError('Member not found', 404);
  }
  if (String(preview.userId) === String(actorUserId)) {
    throw httpError('Cannot kick yourself — leave instead', 400);
  }
  if (!canManageTarget(actor.role, preview.role)) {
    throw httpError('Cannot kick equal or higher rank', 403, 'FORBIDDEN');
  }

  // Latch completion before kicking so the member's contribution still counts
  // toward first-time completedAt (same race as leave without a prior refresh).
  await latchQuestsBeforeDeparture(actor.clanId);

  const now = new Date();
  const target = await ClanMember.findOneAndUpdate(
    {
      _id: membershipId,
      clanId: actor.clanId,
      status: 'ACTIVE'
    },
    { $set: { status: 'KICKED', leftAt: now, updatedAt: now } },
    { new: false }
  );
  if (!target) {
    throw httpError('Member not found', 404);
  }

  await Clan.updateOne(
    { _id: actor.clanId, memberCount: { $gt: 0 } },
    { $inc: { memberCount: -1 }, $set: { updatedAt: now } }
  );

  await User.updateOne(
    { telegramId: String(target.userId) },
    {
      $set: {
        clanLeaveCooldownUntil: new Date(now.getTime() + CLAN_LEAVE_COOLDOWN_MS)
      }
    }
  );

  return { kicked: true };
}

/**
 * Kick by target telegram id (server-side / tests). Never returned in public payloads.
 */
export async function kickMemberByUserId(actorUserId, targetUserId) {
  const actor = await requireActiveMembership(actorUserId);
  const target = await ClanMember.findOne({
    clanId: actor.clanId,
    userId: String(targetUserId),
    status: 'ACTIVE'
  });
  if (!target) throw httpError('Member not found', 404);
  return kickMemberByMembershipId(actorUserId, target._id);
}

async function findTargetMember(actor, membershipIdOrUserId) {
  const key = String(membershipIdOrUserId || '');
  let target = null;
  if (/^[a-fA-F0-9]{24}$/.test(key)) {
    target = await ClanMember.findOne({
      _id: key,
      clanId: actor.clanId,
      status: 'ACTIVE'
    });
  }
  if (!target) {
    target = await ClanMember.findOne({
      clanId: actor.clanId,
      userId: key,
      status: 'ACTIVE'
    });
  }
  return target;
}

export async function promoteMember(actorUserId, membershipIdOrUserId) {
  const actor = await requireActiveMembership(actorUserId);
  if (actor.role !== 'LEADER') {
    throw httpError('Only the leader can promote', 403, 'FORBIDDEN');
  }

  const target = await findTargetMember(actor, membershipIdOrUserId);
  if (!target) throw httpError('Member not found', 404);
  if (target.role === 'LEADER') throw httpError('Already leader', 400);
  if (target.role === 'OFFICER') throw httpError('Already an officer', 400);

  target.role = 'OFFICER';
  await target.save();
  return { role: 'OFFICER' };
}

export async function demoteMember(actorUserId, membershipIdOrUserId) {
  const actor = await requireActiveMembership(actorUserId);
  if (actor.role !== 'LEADER') {
    throw httpError('Only the leader can demote', 403, 'FORBIDDEN');
  }

  const target = await findTargetMember(actor, membershipIdOrUserId);
  if (!target) throw httpError('Member not found', 404);
  if (target.role !== 'OFFICER') throw httpError('Can only demote officers', 400);

  target.role = 'MEMBER';
  await target.save();
  return { role: 'MEMBER' };
}

export async function transferLeadership(actorUserId, membershipIdOrUserId) {
  const actor = await requireActiveMembership(actorUserId);
  if (actor.role !== 'LEADER') {
    throw httpError('Only the leader can transfer leadership', 403, 'FORBIDDEN');
  }

  const target = await findTargetMember(actor, membershipIdOrUserId);
  if (!target) throw httpError('Member not found', 404);
  if (String(target.userId) === String(actorUserId)) {
    throw httpError('Already leader', 400);
  }

  // Atomic claim: only the current LEADER row can demote itself.
  const demoted = await ClanMember.findOneAndUpdate(
    { _id: actor._id, status: 'ACTIVE', role: 'LEADER' },
    { $set: { role: 'OFFICER', updatedAt: new Date() } },
    { new: true }
  );
  if (!demoted) {
    throw httpError('Only the leader can transfer leadership', 403, 'FORBIDDEN');
  }

  const promoted = await ClanMember.findOneAndUpdate(
    { _id: target._id, clanId: actor.clanId, status: 'ACTIVE' },
    { $set: { role: 'LEADER', updatedAt: new Date() } },
    { new: true }
  );
  if (!promoted) {
    // Roll back actor to LEADER if target vanished mid-transfer.
    await ClanMember.updateOne(
      { _id: actor._id, status: 'ACTIVE' },
      { $set: { role: 'LEADER', updatedAt: new Date() } }
    );
    throw httpError('Member not found', 404);
  }

  await ClanMember.updateMany(
    {
      clanId: actor.clanId,
      status: 'ACTIVE',
      _id: { $nin: [promoted._id, demoted._id] },
      role: 'LEADER'
    },
    { $set: { role: 'OFFICER', updatedAt: new Date() } }
  );

  await Clan.updateOne(
    { _id: actor.clanId },
    { $set: { leaderUserId: String(promoted.userId), updatedAt: new Date() } }
  );

  return { transferred: true };
}

/**
 * Clan season leaderboard — ranked by sum of members' SeasonEntry.score.
 * Batched (no per-clan N+1). No raw Telegram IDs in the response.
 */
export async function getClanLeaderboard({ limit = 20 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const clans = await Clan.find({ status: 'ACTIVE' }).lean();
  if (!clans.length) {
    return { seasonKey: null, entries: [] };
  }

  let season = null;
  try {
    season = await ensureCurrentSeason();
  } catch {
    return { seasonKey: null, entries: [] };
  }

  const clanIds = clans.map((c) => c._id);
  const members = await ClanMember.find({
    clanId: { $in: clanIds },
    status: 'ACTIVE'
  })
    .select('clanId userId')
    .lean();

  const membersByClan = new Map();
  const allUserIds = new Set();
  for (const m of members) {
    const cid = String(m.clanId);
    if (!membersByClan.has(cid)) membersByClan.set(cid, []);
    membersByClan.get(cid).push(String(m.userId));
    allUserIds.add(String(m.userId));
  }

  const entries = await SeasonEntry.find({
    seasonId: season._id,
    userId: { $in: [...allUserIds] }
  })
    .select('userId score')
    .lean();
  const scoreByUser = new Map(
    entries.map((e) => [String(e.userId), Number(e.score) || 0])
  );

  const scored = clans.map((clan) => {
    const userIds = membersByClan.get(String(clan._id)) || [];
    const seasonScore = userIds.reduce(
      (sum, uid) => sum + (scoreByUser.get(uid) || 0),
      0
    );
    return { clan, seasonScore };
  });

  scored.sort((a, b) => {
    if (b.seasonScore !== a.seasonScore) return b.seasonScore - a.seasonScore;
    return String(a.clan.tag).localeCompare(String(b.clan.tag));
  });

  return {
    seasonKey: season.seasonKey,
    entries: scored.slice(0, safeLimit).map((row, index) => ({
      rank: index + 1,
      name: row.clan.name,
      tag: row.clan.tag,
      emblem: row.clan.emblem,
      colors: colorPayload(row.clan.colorId),
      memberCount: row.clan.memberCount,
      seasonScore: row.seasonScore
    }))
  };
}

export async function reportClan(reporterUserId, clanId, reason, detail = '') {
  await requireUser(reporterUserId);
  const clan = await Clan.findById(clanId);
  if (!clan) throw httpError('Clan not found', 404);

  const cleanReason = String(reason || '').trim().slice(0, 500);
  if (!cleanReason) throw httpError('Reason is required');
  const cleanDetail = String(detail || '').trim().slice(0, 1000);

  const existingOpen = await ClanReport.findOne({
    clanId: clan._id,
    reporterUserId: String(reporterUserId),
    status: 'OPEN'
  });
  if (existingOpen) {
    throw httpError('You already have an open report for this clan', 409, 'REPORT_EXISTS');
  }

  try {
    const report = await ClanReport.create({
      clanId: clan._id,
      reporterUserId: String(reporterUserId),
      reason: cleanReason,
      detail: cleanDetail,
      status: 'OPEN'
    });

    return {
      id: String(report._id),
      status: report.status,
      createdAt: report.createdAt
    };
  } catch (err) {
    if (err?.code === 11000) {
      throw httpError('You already have an open report for this clan', 409, 'REPORT_EXISTS');
    }
    throw err;
  }
}

export async function adminRenameClan(actor, clanId, newName) {
  const clan = await Clan.findById(clanId);
  if (!clan || clan.status !== 'ACTIVE') throw httpError('Clan not found', 404);

  const name = normalizeName(newName);
  if (name.length < NAME_MIN_LEN || name.length > NAME_MAX_LEN) {
    throw httpError(`Name must be ${NAME_MIN_LEN}–${NAME_MAX_LEN} characters`);
  }
  assertCleanText(name, 'name');

  const previous = clan.name;
  clan.name = name;
  clan.auditLog = clan.auditLog || [];
  clan.auditLog.push({
    action: 'RENAME',
    actor: String(actor),
    at: new Date(),
    detail: `${previous} → ${name}`
  });
  await clan.save();

  return publicClanSummary(clan, { includeInviteCode: true });
}

export async function adminDisbandClan(actor, clanId, reason = 'Admin disband') {
  const clan = await Clan.findById(clanId);
  if (!clan || clan.status !== 'ACTIVE') throw httpError('Clan not found', 404);

  await disbandClanInternal(clan, reason, actor);
  return {
    id: String(clan._id),
    status: 'DISBANDED',
    disbandedAt: clan.disbandedAt,
    disbandedBy: String(actor)
  };
}

export async function adminListClans({ limit = 50, status = 'ACTIVE' } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const filter = {};
  if (status) filter.status = status;
  const clans = await Clan.find(filter)
    .sort({ updatedAt: -1 })
    .limit(safeLimit)
    .lean();
  return clans.map((c) => ({
    ...publicClanSummary(c, { includeInviteCode: true }),
    leaderUserId: c.leaderUserId,
    auditLog: c.auditLog || []
  }));
}

export { CLAN_CREATE_YP_COST, CLAN_MEMBER_CAP, CLAN_LEAVE_COOLDOWN_MS };
