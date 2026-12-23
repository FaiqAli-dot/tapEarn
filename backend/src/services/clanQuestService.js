import Clan from '../models/Clan.js';
import ClanMember from '../models/ClanMember.js';
import ClanQuest from '../models/ClanQuest.js';
import User from '../models/User.js';
import { POINT_SOURCES } from '../constants/leagues.js';
import { getSeasonBounds } from '../utils/seasonTime.js';
import { awardPoints } from './pointsService.js';
import { CLAN_QUEST_DEFS } from './clanConstants.js';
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

/**
 * Ensure ClanMember weekly counters are on the current weekKey (reset if rolled).
 */
export async function ensureMemberWeek(membership, weekKey = currentWeekKey()) {
  if (!membership) return null;
  if (membership.weekKey === weekKey) return membership;

  membership.weekKey = weekKey;
  membership.weekTaps = 0;
  membership.weekBossDamage = 0;
  membership.weekQuestsCompleted = 0;
  await membership.save();
  return membership;
}

/**
 * Minimal additive observer — called from tap / boss / quest paths.
 * No-ops when the user is not in an active clan.
 */
export async function recordClanActivity(userId, deltas = {}) {
  if (!userId) return { recorded: false, reason: 'no_user' };

  const membership = await ClanMember.findOne({
    userId: String(userId),
    status: 'ACTIVE'
  });
  if (!membership) return { recorded: false, reason: 'not_in_clan' };

  const weekKey = currentWeekKey();
  await ensureMemberWeek(membership, weekKey);

  const taps = Math.max(0, Number(deltas.taps) || 0);
  const bossDamage = Math.max(0, Number(deltas.bossDamage) || 0);
  const quests = Math.max(0, Number(deltas.questsCompleted) || 0);

  if (taps === 0 && bossDamage === 0 && quests === 0) {
    return { recorded: false, reason: 'empty' };
  }

  const updated = await ClanMember.findOneAndUpdate(
    { _id: membership._id, status: 'ACTIVE' },
    {
      $inc: {
        weekTaps: taps,
        weekBossDamage: bossDamage,
        weekQuestsCompleted: quests
      },
      $set: { weekKey, updatedAt: new Date() }
    },
    { new: true }
  );

  if (updated) {
    await refreshClanQuestProgress(updated.clanId, weekKey).catch(() => {});
  }

  return { recorded: true, membership: updated };
}

async function aggregateClanProgress(clanId, weekKey) {
  const members = await ClanMember.find({
    clanId,
    status: 'ACTIVE',
    weekKey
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

  for (const def of CLAN_QUEST_DEFS) {
    const progress = totals[def.metric] || 0;
    const update = {
      $set: {
        progress,
        updatedAt: new Date(),
        completedAt: progress >= def.target ? new Date() : null
      }
    };
    await ClanQuest.updateOne({ clanId, weekKey, questId: def.questId }, update);
  }

  return ClanQuest.find({ clanId, weekKey }).lean();
}

function questPublicView(doc, def, userId) {
  const progress = Number(doc.progress) || 0;
  const target = def?.target || doc.target;
  const claimedBy = doc.claimedBy || [];
  const complete = progress >= target;
  const claimed = userId ? claimedBy.includes(String(userId)) : false;

  return {
    questId: doc.questId,
    title: def?.title || doc.questId,
    description: def?.description || '',
    metric: doc.metric,
    target,
    progress: Math.min(progress, target),
    rawProgress: progress,
    complete,
    claimed,
    claimable: complete && userId && !claimed,
    ypReward: def?.ypReward || 0,
    cosmeticId: def?.cosmeticId || null,
    weekKey: doc.weekKey
  };
}

export async function getClanQuests(clanId, userId = null) {
  const clan = await Clan.findById(clanId);
  if (!clan || clan.status !== 'ACTIVE') {
    throw httpError('Clan not found', 404);
  }

  const weekKey = currentWeekKey();
  const docs = await refreshClanQuestProgress(clan._id, weekKey);
  const defById = new Map(CLAN_QUEST_DEFS.map((d) => [d.questId, d]));

  return {
    weekKey,
    quests: docs.map((d) => questPublicView(d, defById.get(d.questId), userId))
  };
}

/**
 * Claim weekly clan quest reward for the calling member.
 * Idempotent via awardPoints referenceId:
 *   clan-quest-{weekKey}-{clanId}-{questId}-{userId}
 * Source CLAN_QUEST must NOT inflate weekly league scores.
 */
export async function claimClanQuest(userId, clanId, questId) {
  const membership = await getActiveMembership(userId);
  if (!membership || String(membership.clanId) !== String(clanId)) {
    throw httpError('You are not in this clan', 403, 'NOT_IN_CLAN');
  }

  const def = CLAN_QUEST_DEFS.find((d) => d.questId === questId);
  if (!def) throw httpError('Unknown quest', 404);

  const weekKey = currentWeekKey();
  await refreshClanQuestProgress(clanId, weekKey);

  const quest = await ClanQuest.findOne({ clanId, weekKey, questId });
  if (!quest) throw httpError('Quest not found', 404);

  if ((quest.progress || 0) < def.target) {
    throw httpError('Quest not complete yet', 400, 'NOT_COMPLETE');
  }

  if ((quest.claimedBy || []).includes(String(userId))) {
    const user = await User.findOne({ telegramId: String(userId) }).select('points');
    return {
      duplicate: true,
      ypReward: def.ypReward,
      points: user?.points ?? null,
      quest: questPublicView(quest.toObject(), def, userId)
    };
  }

  // Atomic claim slot before awarding YP
  const claimed = await ClanQuest.findOneAndUpdate(
    {
      _id: quest._id,
      claimedBy: { $ne: String(userId) },
      progress: { $gte: def.target }
    },
    { $addToSet: { claimedBy: String(userId) }, $set: { updatedAt: new Date() } },
    { new: true }
  );

  if (!claimed) {
    const again = await ClanQuest.findById(quest._id);
    if (again && (again.claimedBy || []).includes(String(userId))) {
      const user = await User.findOne({ telegramId: String(userId) }).select('points');
      return {
        duplicate: true,
        ypReward: def.ypReward,
        points: user?.points ?? null,
        quest: questPublicView(again.toObject(), def, userId)
      };
    }
    throw httpError('Quest not complete yet', 400, 'NOT_COMPLETE');
  }

  const referenceId = `clan-quest-${weekKey}-${clanId}-${questId}-${userId}`;
  const result = await awardPoints(String(userId), def.ypReward, 'CLAN_QUEST_REWARD', {
    referenceId,
    description: `Clan quest: ${def.title}`,
    source: POINT_SOURCES.CLAN_QUEST || 'CLAN_QUEST'
  });

  if (def.cosmeticId) {
    await User.updateOne(
      { telegramId: String(userId) },
      { $addToSet: { earnedBadges: def.cosmeticId } }
    );
  }

  return {
    duplicate: Boolean(result.duplicate),
    ypReward: def.ypReward,
    points: result.points,
    quest: questPublicView(claimed.toObject(), def, userId),
    transactionId: result.transaction?._id ? String(result.transaction._id) : null
  };
}

export { CLAN_QUEST_DEFS, metricField };
