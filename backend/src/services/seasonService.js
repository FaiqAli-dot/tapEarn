import Season, { defaultCohortFill } from '../models/Season.js';
import SeasonEntry from '../models/SeasonEntry.js';
import User from '../models/User.js';
import { isFeatureEnabled } from '../config/featureFlags.js';
import {
  COHORT_TARGET_SIZE,
  LEAGUE_TIERS,
  computeZoneSizes,
  SEASON_SCORE_SOURCES
} from '../constants/leagues.js';
import { getSeasonBounds, getPreviousSeasonKey, remainingMsUntil } from '../utils/seasonTime.js';
import { isSubscriptionActive } from './subscriptionPerk.js';

const DEFAULT_ROLLOVER_STALE_MS = 10 * 60 * 1000;

export function weeklyLeaguesEnabled() {
  return isFeatureEnabled('FEATURE_WEEKLY_LEAGUES');
}

export function rolloverStaleMs() {
  const raw = Number(process.env.SEASON_ROLLOVER_STALE_MS);
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return DEFAULT_ROLLOVER_STALE_MS;
}

export function isSeasonScoreSource(source) {
  return SEASON_SCORE_SOURCES.has(String(source || '').toUpperCase());
}

/**
 * Atomically ensure the Season doc for the Monday-UTC week containing `at`.
 * Unique seasonKey prevents duplicate active seasons under concurrency.
 */
export async function ensureSeasonFor(at = new Date()) {
  const { seasonKey, startsAt, endsAt } = getSeasonBounds(at);

  const existing = await Season.findOne({ seasonKey });
  if (existing) return existing;

  try {
    return await Season.create({
      seasonKey,
      startsAt,
      endsAt,
      status: 'ACTIVE',
      cohortFill: defaultCohortFill()
    });
  } catch (error) {
    if (error.code === 11000) {
      const raced = await Season.findOne({ seasonKey });
      if (raced) return raced;
    }
    throw error;
  }
}

export async function ensureCurrentSeason(now = new Date()) {
  return ensureSeasonFor(now);
}

function readCohortFill(season, tier) {
  const fill = season.cohortFill?.[tier];
  return {
    index: Number(fill?.index) || 0,
    count: Number(fill?.count) || 0
  };
}

/**
 * Atomically allocate a cohort slot for `tier` within `season`.
 * Opens a new cohort index once the open cohort reaches COHORT_TARGET_SIZE.
 */
export async function allocateCohortSlot(seasonId, tier) {
  if (!LEAGUE_TIERS.includes(tier)) {
    throw new Error(`Invalid league tier: ${tier}`);
  }

  for (let attempt = 0; attempt < 25; attempt += 1) {
    // Prefer joining an open cohort with room.
    let updated = await Season.findOneAndUpdate(
      {
        _id: seasonId,
        [`cohortFill.${tier}.count`]: { $lt: COHORT_TARGET_SIZE }
      },
      { $inc: { [`cohortFill.${tier}.count`]: 1 } },
      { new: true }
    );

    if (updated) {
      return readCohortFill(updated, tier).index;
    }

    // Open cohort is full (or missing) — try to advance with optimistic lock.
    const season = await Season.findById(seasonId);
    if (!season) throw new Error('Season not found');

    const fill = readCohortFill(season, tier);

    if (fill.count < COHORT_TARGET_SIZE) {
      // Race: count dropped or init race — retry join.
      continue;
    }

    updated = await Season.findOneAndUpdate(
      {
        _id: seasonId,
        [`cohortFill.${tier}.index`]: fill.index,
        [`cohortFill.${tier}.count`]: fill.count
      },
      {
        $set: {
          [`cohortFill.${tier}.index`]: fill.index + 1,
          [`cohortFill.${tier}.count`]: 1,
          updatedAt: new Date()
        }
      },
      { new: true }
    );

    if (updated) {
      return fill.index + 1;
    }
  }

  throw new Error('Failed to allocate league cohort slot');
}

/**
 * Resolve starting tier for a user joining a season.
 * Mid-season first-timers / missing tier → BRONZE.
 */
export function resolveJoinTier(user) {
  const tier = user?.currentLeagueTier;
  if (tier && LEAGUE_TIERS.includes(tier)) return tier;
  return 'BRONZE';
}

/**
 * Ensure a SeasonEntry exists for (season, user). Assigns cohort on first create.
 */
export async function ensureSeasonEntry(season, user) {
  const userId = String(user.telegramId);
  const existing = await SeasonEntry.findOne({ seasonId: season._id, userId });
  if (existing) return existing;

  const tier = resolveJoinTier(user);
  const cohortIndex = await allocateCohortSlot(season._id, tier);

  try {
    return await SeasonEntry.create({
      seasonId: season._id,
      seasonKey: season.seasonKey,
      userId,
      tier,
      cohortIndex,
      score: 0,
      firstScoreAt: null,
      joinedAt: new Date()
    });
  } catch (error) {
    if (error.code === 11000) {
      const raced = await SeasonEntry.findOne({ seasonId: season._id, userId });
      if (raced) return raced;
    }
    throw error;
  }
}

/**
 * Credit season-eligible YP into the user's current-season entry.
 * No-op when feature flag is off or source is not season-eligible.
 */
export async function addSeasonScore(userId, amount, source, now = new Date()) {
  if (!weeklyLeaguesEnabled()) return null;
  if (!isSeasonScoreSource(source)) return null;
  const delta = Number(amount);
  if (!Number.isFinite(delta) || delta <= 0) return null;

  const season = await ensureCurrentSeason(now);
  if (season.status !== 'ACTIVE') return null;

  const user = await User.findOne({ telegramId: String(userId) });
  if (!user) return null;

  let entry = await ensureSeasonEntry(season, user);
  const scoredAt = now instanceof Date ? now : new Date(now);
  const entryId = entry._id;

  // Prefer setting firstScoreAt on the first credit (null → date).
  entry = await SeasonEntry.findOneAndUpdate(
    { _id: entryId, firstScoreAt: null },
    {
      $inc: { score: delta },
      $set: { firstScoreAt: scoredAt, updatedAt: scoredAt }
    },
    { new: true }
  );

  if (!entry) {
    entry = await SeasonEntry.findOneAndUpdate(
      { _id: entryId },
      {
        $inc: { score: delta },
        $set: { updatedAt: scoredAt }
      },
      { new: true }
    );
  }

  return entry;
}

/**
 * Deterministic cohort ranking:
 * score DESC, firstScoreAt ASC (earlier score wins ties), userId ASC.
 */
export function sortEntriesForRanking(entries) {
  return [...entries].sort((a, b) => {
    const scoreDiff = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (scoreDiff !== 0) return scoreDiff;

    const aFirst = a.firstScoreAt ? new Date(a.firstScoreAt).getTime() : Number.POSITIVE_INFINITY;
    const bFirst = b.firstScoreAt ? new Date(b.firstScoreAt).getTime() : Number.POSITIVE_INFINITY;
    if (aFirst !== bFirst) return aFirst - bFirst;

    return String(a.userId).localeCompare(String(b.userId));
  });
}

export function liveRankOf(sortedEntries, userId) {
  const idx = sortedEntries.findIndex((e) => String(e.userId) === String(userId));
  return idx >= 0 ? idx + 1 : null;
}

function sanitizeDisplayName(user) {
  if (!user) return 'Player';
  if (user.username) return `@${user.username}`;
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || 'Player';
}

/**
 * Build GET /api/leagues/current payload for an authenticated user.
 */
export async function getCurrentLeagueView(userId, now = new Date()) {
  if (!weeklyLeaguesEnabled()) {
    return { enabled: false, feature: 'FEATURE_WEEKLY_LEAGUES' };
  }

  const season = await ensureCurrentSeason(now);
  const user = await User.findOne({ telegramId: String(userId) });
  if (!user) throw new Error('User not found');

  const entry = await ensureSeasonEntry(season, user);
  const cohortEntries = await SeasonEntry.find({
    seasonId: season._id,
    tier: entry.tier,
    cohortIndex: entry.cohortIndex
  });

  const sorted = sortEntriesForRanking(cohortEntries);
  const cohortSize = sorted.length;
  const { promoteCount, relegateCount } = computeZoneSizes(cohortSize, entry.tier);
  const myRank = liveRankOf(sorted, userId);

  const userIds = sorted.map((e) => e.userId);
  const users = await User.find({ telegramId: { $in: userIds } }).select(
    'telegramId username firstName lastName tonSubscriptionActive tonSubscriptionExpiresAt earnedBadges earnedFrames'
  );
  const userMap = new Map(users.map((u) => [String(u.telegramId), u]));

  const standings = sorted.map((e, index) => {
    const u = userMap.get(String(e.userId));
    const rank = index + 1;
    return {
      rank,
      userId: e.userId,
      displayName: sanitizeDisplayName(u),
      score: e.score || 0,
      isMe: String(e.userId) === String(userId),
      isMember: u ? isSubscriptionActive(u, now) : false,
      badge: (u?.earnedBadges || []).slice(-1)[0] || null,
      frame: (u?.earnedFrames || []).slice(-1)[0] || null,
      inPromotionZone: promoteCount > 0 && rank <= promoteCount,
      inRelegationZone:
        relegateCount > 0 && rank > cohortSize - relegateCount
    };
  });

  const lastSeasonResult = await getLastSeasonResult(userId, season.seasonKey);

  return {
    enabled: true,
    season: {
      id: String(season._id),
      seasonKey: season.seasonKey,
      startsAt: season.startsAt,
      endsAt: season.endsAt,
      remainingMs: remainingMsUntil(season.endsAt, now),
      status: season.status
    },
    me: {
      tier: entry.tier,
      cohortIndex: entry.cohortIndex,
      score: entry.score || 0,
      rank: myRank,
      currentLeagueTier: user.currentLeagueTier || 'BRONZE'
    },
    zones: {
      promoteCount,
      relegateCount,
      cohortSize,
      promotionHidden: entry.tier === 'DIAMOND',
      relegationHidden: entry.tier === 'BRONZE'
    },
    standings,
    lastSeasonResult
  };
}

export async function getLastSeasonResult(userId, currentSeasonKey) {
  const prevKey = getPreviousSeasonKey(
    // Derive from current season Monday so history is stable mid-week.
    currentSeasonKey ? new Date(`${currentSeasonKey}T00:00:00.000Z`) : new Date()
  );

  // Prefer the immediately previous season; fall back to newest completed entry.
  let entry = await SeasonEntry.findOne({
    userId: String(userId),
    seasonKey: prevKey,
    rank: { $ne: null }
  });

  if (!entry) {
    entry = await SeasonEntry.findOne({
      userId: String(userId),
      rank: { $ne: null },
      seasonKey: { $ne: currentSeasonKey }
    }).sort({ seasonKey: -1 });
  }

  if (!entry) return null;

  return {
    seasonKey: entry.seasonKey,
    tier: entry.tier,
    rank: entry.rank,
    score: entry.score || 0,
    outcome: entry.outcome,
    rewardYp: entry.rewardYp || 0,
    rewardBadge: entry.rewardBadge,
    rewardFrame: entry.rewardFrame,
    isMemberCosmetic: Boolean(entry.isMemberCosmetic)
  };
}

export async function getLeagueHistory(userId, limit = 20) {
  if (!weeklyLeaguesEnabled()) {
    return { enabled: false, feature: 'FEATURE_WEEKLY_LEAGUES', entries: [] };
  }

  const capped = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const entries = await SeasonEntry.find({
    userId: String(userId),
    rank: { $ne: null }
  })
    .sort({ seasonKey: -1 })
    .limit(capped);

  return {
    enabled: true,
    entries: entries.map((e) => ({
      seasonKey: e.seasonKey,
      seasonId: String(e.seasonId),
      tier: e.tier,
      cohortIndex: e.cohortIndex,
      rank: e.rank,
      score: e.score || 0,
      outcome: e.outcome,
      rewardYp: e.rewardYp || 0,
      rewardBadge: e.rewardBadge,
      rewardFrame: e.rewardFrame,
      isMemberCosmetic: Boolean(e.isMemberCosmetic)
    }))
  };
}
