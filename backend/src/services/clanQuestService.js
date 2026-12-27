import Clan from '../models/Clan.js';
import ClanMember from '../models/ClanMember.js';
import ClanQuest from '../models/ClanQuest.js';
import User from '../models/User.js';
import PointTransaction from '../models/PointTransaction.js';
import { POINT_SOURCES } from '../constants/leagues.js';
import { getSeasonBounds } from '../utils/seasonTime.js';
import { awardPoints } from './pointsService.js';
import {
  CLAN_QUEST_DEFS,
  minPersonalContribution
} from './clanConstants.js';
import { getActiveMembership } from './clanService.js';

function httpError(message, status = 400, code = null) {
  const err = new Error(message);
  err.status = status;
  if (code) err.code = code;
  return err;
}

export function currentWeekKey(now = new Date()) {
  return getSeasonBounds(now).seasonKey;
}

function metricField(metric) {
  if (metric === 'TAPS') return 'weekTaps';
  if (metric === 'BOSS_DAMAGE') return 'weekBossDamage';
  if (metric === 'QUESTS_COMPLETED') return 'weekQuestsCompleted';
  return null;
}

export function clanQuestRewardReferenceId(weekKey, questId, userId) {
  // Once per user / quest / week — clanId intentionally omitted so clan-hopping
  // cannot re-claim the same weekly quest reward.
  return `clan-quest-${weekKey}-${questId}-${userId}`;
}

/**
 * Atomically align ClanMember weekly counters to weekKey (safe under rollover races).
 */
export async function ensureMemberWeek(membership, weekKey = currentWeekKey()) {
  if (!membership?._id) return null;
  if (membership.weekKey === weekKey) return membership;

  const reset = await ClanMember.findOneAndUpdate(
    {
      _id: membership._id,
      status: 'ACTIVE',
      $or: [
        { weekKey: { $ne: weekKey } },
        { weekKey: null },
        { weekKey: { $exists: false } }
      ]
    },
    {
      $set: {
        weekKey,
        weekTaps: 0,
        weekBossDamage: 0,
        weekQuestsCompleted: 0,
        updatedAt: new Date()
      }
    },
    { new: true }
  );

  if (reset) return reset;

  // Another concurrent writer already moved this membership onto weekKey.
  return ClanMember.findById(membership._id);
}

/**
 * Minimal additive observer — increments member week counters.
 * Does NOT refresh ClanQuest docs (lazy refresh on get/claim) to keep tap path light.
 */
export async function recordClanActivity(userId, deltas = {}) {
  if (!userId) return { recorded: false, reason: 'no_user' };

  const membership = await ClanMember.findOne({
    userId: String(userId),
    status: 'ACTIVE'
  });
  if (!membership) return { recorded: false, reason: 'not_in_clan' };

  const weekKey = currentWeekKey();
  const taps = Math.max(0, Number(deltas.taps) || 0);
  const bossDamage = Math.max(0, Number(deltas.bossDamage) || 0);
  const quests = Math.max(0, Number(deltas.questsCompleted) || 0);

  if (taps === 0 && bossDamage === 0 && quests === 0) {
    return { recorded: false, reason: 'empty' };
  }

  // Fast path: already on current week
  let updated = await ClanMember.findOneAndUpdate(
    { _id: membership._id, status: 'ACTIVE', weekKey },
    {
      $inc: {
        weekTaps: taps,
        weekBossDamage: bossDamage,
        weekQuestsCompleted: quests
      },
      $set: { updatedAt: new Date() }
    },
    { new: true }
  );

  if (!updated) {
    // Week rollover race: reset then set first contribution for the new week
    updated = await ClanMember.findOneAndUpdate(
      {
        _id: membership._id,
        status: 'ACTIVE',
        $or: [
          { weekKey: { $ne: weekKey } },
          { weekKey: null },
          { weekKey: { $exists: false } }
        ]
      },
      {
        $set: {
          weekKey,
          weekTaps: taps,
          weekBossDamage: bossDamage,
          weekQuestsCompleted: quests,
          updatedAt: new Date()
        }
      },
      { new: true }
    );
  }

  if (!updated) {
    // Lost race to another writer who set weekKey — retry increment
    updated = await ClanMember.findOneAndUpdate(
      { _id: membership._id, status: 'ACTIVE', weekKey },
      {
        $inc: {
          weekTaps: taps,
          weekBossDamage: bossDamage,
          weekQuestsCompleted: quests
        },
        $set: { updatedAt: new Date() }
      },
      { new: true }
    );
  }

  return { recorded: Boolean(updated), membership: updated };
}

/**
 * Weekly clan progress includes ACTIVE members and same-week departed
 * (LEFT/KICKED) so a leaver cannot erase contributions that already landed.
 */
async function aggregateClanProgress(clanId, weekKey) {
  const members = await ClanMember.find({
    clanId,
    weekKey,
    status: { $in: ['ACTIVE', 'LEFT', 'KICKED'] }
  })
    .select('weekTaps weekBossDamage weekQuestsCompleted')
    .lean();

  return {
    TAPS: members.reduce((s, m) => s + (m.weekTaps || 0), 0),
    BOSS_DAMAGE: members.reduce((s, m) => s + (m.weekBossDamage || 0), 0),
    QUESTS_COMPLETED: members.reduce((s, m) => s + (m.weekQuestsCompleted || 0), 0)
  };
}

export async function ensureClanQuests(clanId, weekKey = currentWeekKey()) {
  const existing = await ClanQuest.find({ clanId, weekKey }).lean();
  const byId = new Map(existing.map((q) => [q.questId, q]));
  const docs = [];

  for (const def of CLAN_QUEST_DEFS) {
    if (byId.has(def.questId)) {
      docs.push(byId.get(def.questId));
      continue;
    }
    try {
      const created = await ClanQuest.create({
        clanId,
        weekKey,
        questId: def.questId,
        metric: def.metric,
        target: def.target,
        progress: 0,
        claimedBy: []
      });
      docs.push(created.toObject ? created.toObject() : created);
    } catch (err) {
      if (err?.code === 11000) {
        const again = await ClanQuest.findOne({ clanId, weekKey, questId: def.questId }).lean();
        if (again) docs.push(again);
      } else {
        throw err;
      }
    }
  }

  return docs;
}

export async function refreshClanQuestProgress(clanId, weekKey = currentWeekKey()) {
  await ensureClanQuests(clanId, weekKey);
  const totals = await aggregateClanProgress(clanId, weekKey);
  const now = new Date();

  for (const def of CLAN_QUEST_DEFS) {
    const liveProgress = totals[def.metric] || 0;
    const existing = await ClanQuest.findOne({ clanId, weekKey, questId: def.questId })
      .select('completedAt progress')
      .lean();
    const alreadyLatched = existing?.completedAt != null;
    const nowComplete = liveProgress >= def.target;
    const flooredProgress = alreadyLatched || nowComplete
      ? Math.max(liveProgress, def.target, Number(existing?.progress) || 0)
      : liveProgress;

    if (alreadyLatched) {
      // Latched: bump progress floor only — never touch completedAt.
      await ClanQuest.updateOne(
        {
          clanId,
          weekKey,
          questId: def.questId,
          completedAt: { $ne: null }
        },
        {
          $set: {
            progress: flooredProgress,
            updatedAt: now
          }
        }
      );
    } else if (nowComplete) {
      // First completion: set latch only while completedAt is still null
      // (stale concurrent refresh cannot overwrite a latch that already landed).
      await ClanQuest.updateOne(
        {
          clanId,
          weekKey,
          questId: def.questId,
          $or: [{ completedAt: null }, { completedAt: { $exists: false } }]
        },
        {
          $set: {
            progress: flooredProgress,
            completedAt: now,
            updatedAt: now
          }
        }
      );
    } else {
      // Incomplete: progress-only write, gated on completedAt still null so a
      // stale refresh cannot null out or clobber an already-latched quest.
      await ClanQuest.updateOne(
        {
          clanId,
          weekKey,
          questId: def.questId,
          $or: [{ completedAt: null }, { completedAt: { $exists: false } }]
        },
        {
          $set: {
            progress: flooredProgress,
            updatedAt: now
          }
        }
      );
    }
  }

  return ClanQuest.find({ clanId, weekKey }).lean();
}

function personalContribution(membership, metric) {
  const field = metricField(metric);
  if (!field || !membership) return 0;
  return Math.max(0, Number(membership[field]) || 0);
}

function canClaimWithContribution(membership, def) {
  if (!membership) return { ok: false, reason: 'NOT_IN_CLAN' };
  const minRequired = minPersonalContribution(def.metric);
  const contrib = personalContribution(membership, def.metric);
  if (contrib < minRequired) {
    return { ok: false, reason: 'NO_CONTRIBUTION', minRequired, contrib };
  }
  return { ok: true, contrib, minRequired };
}

function isQuestComplete(doc, target) {
  if (doc?.completedAt) return true;
  return (Number(doc?.progress) || 0) >= target;
}

function questPublicView(doc, def, userId, membership = null) {
  const target = def?.target || doc.target;
  const progress = Number(doc.progress) || 0;
  const claimedBy = doc.claimedBy || [];
  const complete = isQuestComplete(doc, target);
  const claimed = userId ? claimedBy.includes(String(userId)) : false;
  const eligibility = membership
    ? canClaimWithContribution(membership, def || doc)
    : { ok: false };
  const claimable = Boolean(
    complete && userId && !claimed && eligibility.ok
  );

  return {
    questId: doc.questId,
    title: def?.title || doc.questId,
    description: def?.description || '',
    metric: doc.metric,
    target,
    progress: Math.min(Math.max(progress, complete ? target : 0), target),
    rawProgress: progress,
    complete,
    claimed,
    claimable,
    ypReward: def?.ypReward || 0,
    cosmeticId: def?.cosmeticId || null,
    weekKey: doc.weekKey
  };
}

/**
 * Members only — non-members cannot read another clan's quest progress.
 */
export async function getClanQuests(clanId, userId = null) {
  const clan = await Clan.findById(clanId);
  if (!clan || clan.status !== 'ACTIVE') {
    throw httpError('Clan not found', 404);
  }

  if (!userId) {
    throw httpError('Authentication required', 401);
  }

  const membership = await getActiveMembership(userId);
  if (!membership || String(membership.clanId) !== String(clanId)) {
    throw httpError('You are not in this clan', 403, 'NOT_IN_CLAN');
  }

  const weekKey = currentWeekKey();
  await ensureMemberWeek(membership, weekKey);
  const refreshedMembership = await ClanMember.findById(membership._id);
  const docs = await refreshClanQuestProgress(clan._id, weekKey);
  const defById = new Map(CLAN_QUEST_DEFS.map((d) => [d.questId, d]));

  return {
    weekKey,
    quests: docs.map((d) =>
      questPublicView(d, defById.get(d.questId), userId, refreshedMembership)
    )
  };
}

/**
 * Claim weekly clan quest reward for the calling member.
 *
 * Idempotency key (once per user / quest / week — no clanId):
 *   clan-quest-{weekKey}-{questId}-{userId}
 *
 * Award-first then stamp claimedBy. If claimedBy was stranded without a ledger
 * entry, retry recovers via awardPoints referenceId.
 */
export async function claimClanQuest(userId, clanId, questId) {
  const membership = await getActiveMembership(userId);
  if (!membership || String(membership.clanId) !== String(clanId)) {
    throw httpError('You are not in this clan', 403, 'NOT_IN_CLAN');
  }

  const def = CLAN_QUEST_DEFS.find((d) => d.questId === questId);
  if (!def) throw httpError('Unknown quest', 404);

  const weekKey = currentWeekKey();
  await ensureMemberWeek(membership, weekKey);
  const liveMembership = await ClanMember.findById(membership._id);
  await refreshClanQuestProgress(clanId, weekKey);

  const quest = await ClanQuest.findOne({ clanId, weekKey, questId });
  if (!quest) throw httpError('Quest not found', 404);

  if (!isQuestComplete(quest, def.target)) {
    throw httpError('Quest not complete yet', 400, 'NOT_COMPLETE');
  }

  const eligibility = canClaimWithContribution(liveMembership, def);
  if (!eligibility.ok) {
    throw httpError(
      `Personal contribution required to claim this clan quest (min ${eligibility.minRequired ?? minPersonalContribution(def.metric)})`,
      403,
      eligibility.reason || 'NO_CONTRIBUTION'
    );
  }

  const referenceId = clanQuestRewardReferenceId(weekKey, questId, userId);
  const alreadyTx = await PointTransaction.findOne({
    userId: String(userId),
    type: 'CLAN_QUEST_REWARD',
    referenceId
  });

  if (alreadyTx) {
    await ClanQuest.updateOne(
      { _id: quest._id },
      { $addToSet: { claimedBy: String(userId) }, $set: { updatedAt: new Date() } }
    );
    const user = await User.findOne({ telegramId: String(userId) }).select('points');
    const refreshed = await ClanQuest.findById(quest._id);
    return {
      duplicate: true,
      ypReward: def.ypReward,
      points: user?.points ?? null,
      quest: questPublicView(refreshed.toObject(), def, userId, liveMembership),
      transactionId: String(alreadyTx._id)
    };
  }

  // Award first (idempotent). claimedBy is stamped only after a successful grant
  // attempt so a failed award is never stranded without recovery.
  let result;
  try {
    result = await awardPoints(String(userId), def.ypReward, 'CLAN_QUEST_REWARD', {
      referenceId,
      description: `Clan quest: ${def.title}`,
      source: POINT_SOURCES.CLAN_QUEST || 'CLAN_QUEST'
    });
  } catch (err) {
    // Do not stamp claimedBy — retry can re-attempt award.
    throw err;
  }

  await ClanQuest.updateOne(
    { _id: quest._id },
    { $addToSet: { claimedBy: String(userId) }, $set: { updatedAt: new Date() } }
  );

  if (def.cosmeticId) {
    await User.updateOne(
      { telegramId: String(userId) },
      { $addToSet: { earnedBadges: def.cosmeticId } }
    );
  }

  const refreshed = await ClanQuest.findById(quest._id);
  return {
    duplicate: Boolean(result.duplicate),
    ypReward: def.ypReward,
    points: result.points,
    quest: questPublicView(refreshed.toObject(), def, userId, liveMembership),
    transactionId: result.transaction?._id ? String(result.transaction._id) : null
  };
}

export {
  CLAN_QUEST_DEFS,
  metricField,
  minPersonalContribution,
  isQuestComplete
};
