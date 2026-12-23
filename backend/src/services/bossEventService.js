import BossEvent from '../models/BossEvent.js';
import BossContribution from '../models/BossContribution.js';
import User from '../models/User.js';
import { isFeatureEnabled } from '../config/featureFlags.js';
import {
  DEFAULT_MIN_CONTRIBUTION,
  defaultMilestones,
  defaultTopContributorRewards,
  progressPercent,
  dealtHp,
  TOP_CONTRIBUTOR_BANDS
} from '../constants/bossEvents.js';
import { remainingMsUntil } from '../utils/seasonTime.js';

const DEFAULT_SETTLEMENT_STALE_MS = 10 * 60 * 1000;

export function bossEventsEnabled() {
  return isFeatureEnabled('FEATURE_BOSS_EVENTS');
}

export function bossSettlementStaleMs() {
  const raw = Number(process.env.BOSS_SETTLEMENT_STALE_MS);
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return DEFAULT_SETTLEMENT_STALE_MS;
}

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function sanitizeDisplayName(user) {
  if (!user) return 'Player';
  if (user.username) return `@${user.username}`;
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || 'Player';
}

/**
 * Deterministic boss ranking:
 * damage DESC, lastTapAt ASC (earlier last tap wins ties), userId ASC.
 */
export function sortContributionsForRanking(entries) {
  return [...entries].sort((a, b) => {
    const dmgDiff = (Number(b.damage) || 0) - (Number(a.damage) || 0);
    if (dmgDiff !== 0) return dmgDiff;

    const aLast = a.lastTapAt ? new Date(a.lastTapAt).getTime() : Number.POSITIVE_INFINITY;
    const bLast = b.lastTapAt ? new Date(b.lastTapAt).getTime() : Number.POSITIVE_INFINITY;
    if (aLast !== bLast) return aLast - bLast;

    return String(a.userId).localeCompare(String(b.userId));
  });
}

export function liveRankOf(sorted, userId) {
  const idx = sorted.findIndex((e) => String(e.userId) === String(userId));
  return idx >= 0 ? idx + 1 : null;
}

/**
 * Activate / end / defeat stuck bosses.
 * Safe to call frequently (idempotent).
 *
 * Recovery paths:
 * - SCHEDULED with endsAt <= now → ENDED (window fully missed while backend was down)
 * - SCHEDULED with startsAt <= now < endsAt → ACTIVE
 * - ACTIVE with remainingHp <= 0 → DEFEATED (missed defeat stamp)
 * - ACTIVE with endsAt <= now && remainingHp > 0 → ENDED
 */
export async function advanceBossLifecycles(now = new Date()) {
  if (!bossEventsEnabled()) {
    return { enabled: false, activated: 0, ended: 0, defeated: 0, expiredScheduled: 0 };
  }

  const expiredScheduled = await BossEvent.updateMany(
    {
      status: 'SCHEDULED',
      endsAt: { $lte: now }
    },
    { $set: { status: 'ENDED', updatedAt: now } }
  );

  const activated = await BossEvent.updateMany(
    {
      status: 'SCHEDULED',
      startsAt: { $lte: now },
      endsAt: { $gt: now }
    },
    { $set: { status: 'ACTIVE', updatedAt: now } }
  );

  // Atomic: ACTIVE + HP<=0 → DEFEATED, preserving an existing defeatedAt stamp.
  const defeated = await BossEvent.updateMany(
    {
      status: 'ACTIVE',
      remainingHp: { $lte: 0 }
    },
    [
      {
        $set: {
          status: 'DEFEATED',
          defeatedAt: { $ifNull: ['$defeatedAt', now] },
          updatedAt: now
        }
      }
    ]
  );
  await BossEvent.updateMany(
    {
      status: 'DEFEATED',
      $or: [{ defeatedAt: null }, { defeatedAt: { $exists: false } }]
    },
    { $set: { defeatedAt: now, updatedAt: now } }
  );

  const ended = await BossEvent.updateMany(
    {
      status: 'ACTIVE',
      endsAt: { $lte: now },
      remainingHp: { $gt: 0 }
    },
    { $set: { status: 'ENDED', updatedAt: now } }
  );

  return {
    enabled: true,
    activated: activated.modifiedCount || 0,
    ended: ended.modifiedCount || 0,
    defeated: defeated.modifiedCount || 0,
    expiredScheduled: expiredScheduled.modifiedCount || 0
  };
}

/**
 * Find the single playable boss (ACTIVE in window), else upcoming SCHEDULED,
 * else most recent DEFEATED/ENDED for end-screen summary.
 */
export async function findCurrentBossEvent(now = new Date()) {
  await advanceBossLifecycles(now);

  const active = await BossEvent.findOne({
    status: 'ACTIVE',
    startsAt: { $lte: now },
    endsAt: { $gt: now }
  }).sort({ startsAt: 1 });

  if (active) return active;

  const upcoming = await BossEvent.findOne({
    status: 'SCHEDULED',
    startsAt: { $gt: now }
  }).sort({ startsAt: 1 });

  if (upcoming) return upcoming;

  const recent = await BossEvent.findOne({
    status: { $in: ['DEFEATED', 'ENDED'] }
  }).sort({ updatedAt: -1, endsAt: -1 });

  return recent || null;
}

/**
 * Boss that can currently receive damage (ACTIVE + in window + HP left).
 */
export async function findDamageableBoss(now = new Date()) {
  if (!bossEventsEnabled()) return null;
  await advanceBossLifecycles(now);
  return BossEvent.findOne({
    status: 'ACTIVE',
    remainingHp: { $gt: 0 },
    startsAt: { $lte: now },
    endsAt: { $gt: now }
  }).sort({ startsAt: 1 });
}

function windowsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Reject overlapping SCHEDULED/ACTIVE windows with 409.
 */
export async function assertNoOverlappingBoss(startsAt, endsAt, excludeId = null) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (!(end > start)) {
    throw httpError('endsAt must be after startsAt', 400);
  }

  const candidates = await BossEvent.find({
    status: { $in: ['SCHEDULED', 'ACTIVE'] },
    ...(excludeId ? { _id: { $ne: excludeId } } : {})
  });

  for (const other of candidates) {
    if (windowsOverlap(start, end, new Date(other.startsAt), new Date(other.endsAt))) {
      throw httpError(
        `Boss schedule overlaps with existing event "${other.name}" (${other.status})`,
        409
      );
    }
  }
}

export async function createBossEvent(payload, actorId = null) {
  if (!bossEventsEnabled()) {
    throw httpError('Cooperative boss events are disabled', 503);
  }

  const name = String(payload.name || '').trim();
  if (!name) throw httpError('name is required', 400);

  const maxHp = Number(payload.maxHp);
  // Require an integer >= 1 (reject fractions like 0.5 before flooring to 0).
  if (!Number.isFinite(maxHp) || maxHp < 1 || !Number.isInteger(maxHp)) {
    throw httpError('maxHp must be an integer >= 1', 400);
  }

  const startsAt = new Date(payload.startsAt);
  const endsAt = new Date(payload.endsAt);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    throw httpError('startsAt and endsAt must be valid dates', 400);
  }
  if (!(endsAt > startsAt)) {
    throw httpError('endsAt must be after startsAt', 400);
  }

  await assertNoOverlappingBoss(startsAt, endsAt);

  const minContribution =
    payload.minContribution != null && Number.isFinite(Number(payload.minContribution))
      ? Math.max(0, Math.floor(Number(payload.minContribution)))
      : DEFAULT_MIN_CONTRIBUTION;

  const ypOverrides = {};
  if (payload.milestoneYp && typeof payload.milestoneYp === 'object') {
    for (const key of [25, 50, 75, 100]) {
      if (payload.milestoneYp[key] != null) ypOverrides[key] = payload.milestoneYp[key];
    }
  }

  const now = new Date();
  let status = 'SCHEDULED';
  if (startsAt <= now && now < endsAt) {
    status = 'ACTIVE';
  } else if (now >= endsAt) {
    throw httpError('Cannot create a boss that has already ended', 400);
  }

  const boss = await BossEvent.create({
    name,
    description: String(payload.description || '').trim(),
    maxHp,
    remainingHp: maxHp,
    startsAt,
    endsAt,
    minContribution,
    milestones: defaultMilestones(ypOverrides),
    topContributorRewards: defaultTopContributorRewards(payload.topContributorRewards),
    status,
    createdBy: actorId ? String(actorId) : null,
    createdAt: now,
    updatedAt: now
  });

  return boss;
}

export async function listBossEvents({ limit = 50 } = {}) {
  const capped = Math.min(Math.max(Number(limit) || 50, 1), 100);
  return BossEvent.find({}).sort({ startsAt: -1 }).limit(capped);
}

export async function cancelBossEvent(bossId, actorId = null) {
  if (!bossEventsEnabled()) {
    throw httpError('Cooperative boss events are disabled', 503);
  }

  const now = new Date();
  const canceled = await BossEvent.findOneAndUpdate(
    {
      _id: bossId,
      status: { $in: ['SCHEDULED', 'ACTIVE'] }
    },
    {
      $set: {
        status: 'CANCELED',
        canceledBy: actorId ? String(actorId) : null,
        canceledAt: now,
        updatedAt: now
      }
    },
    { new: true }
  );

  if (!canceled) {
    const existing = await BossEvent.findById(bossId);
    if (!existing) throw httpError('Boss event not found', 404);
    throw httpError(`Cannot cancel boss in status ${existing.status}`, 400);
  }

  return canceled;
}

function serializeMilestones(boss) {
  return (boss.milestones || []).map((m) => ({
    percent: m.percent,
    ypReward: m.ypReward,
    reached: Boolean(m.reachedAt),
    reachedAt: m.reachedAt || null,
    settled: Boolean(m.settledAt),
    settledAt: m.settledAt || null
  }));
}

/**
 * Compact boss payload for tap-sync responses (and Home banner).
 * Does NOT create a BossContribution row when myContribution is missing.
 */
export function buildCompactBossPayload(boss, contribution = null, now = new Date()) {
  if (!boss) return null;
  const myDamage = contribution ? Number(contribution.damage) || 0 : 0;
  const minContribution = Number(boss.minContribution) || 0;
  return {
    id: String(boss._id),
    name: boss.name,
    status: boss.status,
    maxHp: boss.maxHp,
    remainingHp: boss.remainingHp,
    dealtHp: dealtHp(boss.maxHp, boss.remainingHp),
    progressPercent: progressPercent(boss.maxHp, boss.remainingHp),
    myContribution: myDamage,
    minContribution,
    qualifiesForRewards: myDamage >= minContribution,
    startsAt: boss.startsAt,
    endsAt: boss.endsAt,
    remainingMs: remainingMsUntil(boss.endsAt, now),
    milestones: serializeMilestones(boss)
  };
}

export async function getContribution(bossEventId, userId) {
  if (!userId) return null;
  return BossContribution.findOne({
    bossEventId,
    userId: String(userId)
  });
}

/**
 * Full GET /api/boss/current view. Read-only — never inserts a 0-damage contribution
 * and does not run settlement (scheduler + tap path + admin/CLI settle cover that).
 */
export async function getCurrentBossView(userId, now = new Date()) {
  if (!bossEventsEnabled()) {
    return { enabled: false, feature: 'FEATURE_BOSS_EVENTS', boss: null };
  }

  // Lifecycle advance only (no reward writes).
  await advanceBossLifecycles(now);

  const boss = await findCurrentBossEvent(now);
  if (!boss) {
    return { enabled: true, boss: null };
  }

  const contribution = userId ? await getContribution(boss._id, userId) : null;
  const compact = buildCompactBossPayload(boss, contribution, now);

  let myRank = null;
  let myRewardsEarned = {
    milestonePercents: contribution?.milestoneRewardsGranted || [],
    topRewardGranted: Boolean(contribution?.topRewardGranted),
    rewardBadge: contribution?.rewardBadge || null,
    rewardFrame: contribution?.rewardFrame || null
  };

  if (contribution && (Number(contribution.damage) || 0) > 0) {
    const all = await BossContribution.find({
      bossEventId: boss._id,
      damage: { $gte: Number(boss.minContribution) || 0 }
    });
    const sorted = sortContributionsForRanking(all);
    myRank = liveRankOf(sorted, userId);
  }

  return {
    enabled: true,
    boss: {
      ...compact,
      description: boss.description || '',
      myRank,
      myRewardsEarned,
      topContributorRewards: (boss.topContributorRewards?.length
        ? boss.topContributorRewards
        : defaultTopContributorRewards()
      ).map((r) => ({
        band: r.band,
        badge: r.badge || null,
        frame: r.frame ?? null
      })),
      defeatedAt: boss.defeatedAt || null,
      settledAt: boss.settledAt || null
    }
  };
}

/**
 * Sanitized leaderboard — never exposes raw Telegram userId.
 */
export async function getBossLeaderboard(bossEventId, userId, { limit = 20 } = {}) {
  if (!bossEventsEnabled()) {
    throw httpError('Cooperative boss events are disabled', 503);
  }

  const boss = await BossEvent.findById(bossEventId);
  if (!boss) throw httpError('Boss event not found', 404);

  const capped = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const minContribution = Number(boss.minContribution) || 0;

  const all = await BossContribution.find({
    bossEventId: boss._id,
    damage: { $gte: minContribution }
  });
  const sorted = sortContributionsForRanking(all);

  const page = sorted.slice(0, capped);
  const userIds = page.map((e) => e.userId);
  if (userId && !userIds.includes(String(userId))) {
    userIds.push(String(userId));
  }

  const users = await User.find({ telegramId: { $in: userIds } }).select(
    'telegramId username firstName lastName earnedBadges earnedFrames'
  );
  const userMap = new Map(users.map((u) => [String(u.telegramId), u]));

  const entries = page.map((e, index) => {
    const u = userMap.get(String(e.userId));
    return {
      rank: index + 1,
      displayName: sanitizeDisplayName(u),
      damage: e.damage || 0,
      isMe: String(e.userId) === String(userId),
      badge: e.rewardBadge || (u?.earnedBadges || []).slice(-1)[0] || null,
      frame: e.rewardFrame || (u?.earnedFrames || []).slice(-1)[0] || null
    };
  });

  let me = null;
  if (userId) {
    const myRank = liveRankOf(sorted, userId);
    const mine = sorted.find((e) => String(e.userId) === String(userId));
    if (mine && myRank != null) {
      const u = userMap.get(String(userId));
      me = {
        rank: myRank,
        displayName: sanitizeDisplayName(u),
        damage: mine.damage || 0,
        isMe: true,
        badge: mine.rewardBadge || (u?.earnedBadges || []).slice(-1)[0] || null,
        frame: mine.rewardFrame || (u?.earnedFrames || []).slice(-1)[0] || null
      };
    }
  }

  return {
    bossEventId: String(boss._id),
    name: boss.name,
    status: boss.status,
    minContribution,
    totalQualified: sorted.length,
    entries,
    me
  };
}

export { TOP_CONTRIBUTOR_BANDS, httpError };
