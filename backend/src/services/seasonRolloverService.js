import Season from '../models/Season.js';
import SeasonEntry from '../models/SeasonEntry.js';
import User from '../models/User.js';
import {
  applyMemberCosmetic,
  computeZoneSizes,
  nextTierDown,
  nextTierUp,
  rewardForRank
} from '../constants/leagues.js';
import { POINT_SOURCES } from '../constants/leagues.js';
import { getSeasonBounds } from '../utils/seasonTime.js';
import { awardPoints } from './pointsService.js';
import { isSubscriptionActive } from './subscriptionPerk.js';
import {
  ensureCurrentSeason,
  ensureSeasonFor,
  rolloverStaleMs,
  sortEntriesForRanking,
  weeklyLeaguesEnabled
} from './seasonService.js';

/**
 * Finalize ranks + outcomes for one cohort without granting rewards.
 * Pure helper — safe for unit tests.
 */
export function finalizeCohortOutcomes(entries, tier) {
  const sorted = sortEntriesForRanking(entries);
  const size = sorted.length;
  const { promoteCount, relegateCount } = computeZoneSizes(size, tier);

  return sorted.map((entry, index) => {
    const rank = index + 1;
    let outcome = 'STAYED';
    let nextTier = tier;

    if (promoteCount > 0 && rank <= promoteCount) {
      outcome = 'PROMOTED';
      nextTier = nextTierUp(tier);
    } else if (relegateCount > 0 && rank > size - relegateCount) {
      outcome = 'RELEGATED';
      nextTier = nextTierDown(tier);
    }

    return {
      entry,
      rank,
      outcome,
      nextTier
    };
  });
}

async function claimSeasonForRollover(season, now = new Date()) {
  const staleMs = rolloverStaleMs();
  const staleCutoff = new Date(now.getTime() - staleMs);

  // Fresh claim: ACTIVE → ROLLING_OVER
  let claimed = await Season.findOneAndUpdate(
    { _id: season._id, status: 'ACTIVE' },
    {
      $set: {
        status: 'ROLLING_OVER',
        rolloverClaimedAt: now,
        updatedAt: now
      }
    },
    { new: true }
  );

  if (claimed) {
    return { season: claimed, claimed: true, recoveredStale: false };
  }

  // Stale ROLLING_OVER reclaim (crash mid-rollover)
  claimed = await Season.findOneAndUpdate(
    {
      _id: season._id,
      status: 'ROLLING_OVER',
      $or: [
        { rolloverClaimedAt: { $lte: staleCutoff } },
        { rolloverClaimedAt: null }
      ]
    },
    {
      $set: {
        rolloverClaimedAt: now,
        updatedAt: now
      }
    },
    { new: true }
  );

  if (claimed) {
    return { season: claimed, claimed: true, recoveredStale: true };
  }

  const current = await Season.findById(season._id);
  return { season: current, claimed: false, recoveredStale: false };
}

/**
 * Grant season reward YP + cosmetics idempotently for one entry.
 * awardPoints() unique referenceId is the YP idempotency key; SeasonEntry.rewardGranted
 * is set only after a successful (or duplicate) grant so a crash mid-grant can resume.
 */
export async function grantSeasonReward(entry, rank, now = new Date()) {
  if (entry.rewardGranted && entry.rewardTransactionId) {
    return { duplicate: true, entry };
  }

  const user = await User.findOne({ telegramId: String(entry.userId) });
  if (!user) {
    return { duplicate: false, skipped: true, reason: 'user_missing' };
  }

  const baseReward = rewardForRank(entry.tier, rank);
  const isMember = isSubscriptionActive(user, now);
  const reward = applyMemberCosmetic(baseReward, isMember);
  const referenceId = `season-reward-${entry.seasonKey}-${entry.userId}`;

  let pointsResult = null;
  if (reward.yp > 0) {
    pointsResult = await awardPoints(
      entry.userId,
      reward.yp,
      'SEASON_REWARD',
      {
        referenceId,
        description: `Season ${entry.seasonKey} ${entry.tier} rank #${rank}`,
        source: POINT_SOURCES.SEASON_REWARD
      }
    );
  }

  const txId = pointsResult?.transaction?._id || null;
  const cosmeticUpdate = { $addToSet: {} };
  if (reward.badge) cosmeticUpdate.$addToSet.earnedBadges = reward.badge;
  if (reward.frame) cosmeticUpdate.$addToSet.earnedFrames = reward.frame;
  if (Object.keys(cosmeticUpdate.$addToSet).length > 0) {
    await User.updateOne({ telegramId: String(entry.userId) }, cosmeticUpdate);
  }

  const finalized = await SeasonEntry.findOneAndUpdate(
    {
      _id: entry._id,
      $or: [{ rewardGranted: false }, { rewardGranted: true, rewardTransactionId: null }]
    },
    {
      $set: {
        rewardGranted: true,
        rewardYp: reward.yp,
        rewardBadge: reward.badge,
        rewardFrame: reward.frame,
        isMemberCosmetic: reward.isMemberCosmetic,
        rewardTransactionId: txId,
        updatedAt: now
      }
    },
    { new: true }
  );

  if (!finalized) {
    const existing = await SeasonEntry.findById(entry._id);
    return { duplicate: true, entry: existing, reward, pointsResult };
  }

  return {
    duplicate: Boolean(pointsResult?.duplicate),
    entry: finalized,
    reward,
    pointsResult
  };
}

/**
 * Process all cohorts for a season that is already claimed as ROLLING_OVER.
 */
export async function processSeasonRollover(season, now = new Date()) {
  const groups = await SeasonEntry.aggregate([
    { $match: { seasonId: season._id } },
    {
      $group: {
        _id: { tier: '$tier', cohortIndex: '$cohortIndex' },
        ids: { $push: '$_id' }
      }
    }
  ]);

  let processed = 0;
  let rewardsGranted = 0;

  for (const group of groups) {
    const tier = group._id.tier;
    const entries = await SeasonEntry.find({ _id: { $in: group.ids } });
    const finalized = finalizeCohortOutcomes(entries, tier);

    for (const row of finalized) {
      await SeasonEntry.updateOne(
        { _id: row.entry._id },
        {
          $set: {
            rank: row.rank,
            outcome: row.outcome,
            updatedAt: now
          }
        }
      );

      const rewardResult = await grantSeasonReward(
        { ...row.entry.toObject(), rank: row.rank },
        row.rank,
        now
      );
      if (rewardResult && !rewardResult.duplicate && !rewardResult.skipped) {
        rewardsGranted += 1;
      }

      await User.updateOne(
        { telegramId: String(row.entry.userId) },
        { $set: { currentLeagueTier: row.nextTier } }
      );

      processed += 1;
    }
  }

  // Ensure the next (current) season exists for joiners after rollover.
  await ensureSeasonFor(now);

  const completed = await Season.findOneAndUpdate(
    { _id: season._id, status: 'ROLLING_OVER' },
    {
      $set: {
        status: 'COMPLETED',
        rolledOverAt: now,
        updatedAt: now
      }
    },
    { new: true }
  );

  return {
    season: completed || (await Season.findById(season._id)),
    processed,
    rewardsGranted
  };
}

/**
 * Roll over a single ended season (by id or key). Idempotent.
 */
export async function rolloverSeason(seasonOrId, now = new Date()) {
  if (!weeklyLeaguesEnabled()) {
    return { skipped: true, reason: 'feature_disabled' };
  }

  let season =
    typeof seasonOrId === 'object' && seasonOrId?._id
      ? seasonOrId
      : await Season.findById(seasonOrId);

  if (!season && typeof seasonOrId === 'string') {
    season = await Season.findOne({ seasonKey: seasonOrId });
  }
  if (!season) {
    return { skipped: true, reason: 'not_found' };
  }

  if (season.status === 'COMPLETED') {
    return { skipped: true, reason: 'already_completed', season };
  }

  if (new Date(season.endsAt).getTime() > now.getTime() && season.status === 'ACTIVE') {
    return { skipped: true, reason: 'season_not_ended', season };
  }

  const claim = await claimSeasonForRollover(season, now);
  if (!claim.claimed) {
    if (claim.season?.status === 'COMPLETED') {
      return { skipped: true, reason: 'already_completed', season: claim.season };
    }
    return { skipped: true, reason: 'claim_held', season: claim.season };
  }

  const result = await processSeasonRollover(claim.season, now);
  return {
    skipped: false,
    recoveredStale: claim.recoveredStale,
    ...result
  };
}

/**
 * Find ACTIVE seasons whose endsAt has passed and roll them over.
 * Also ensures the current week season exists.
 */
export async function runDueSeasonRollovers(now = new Date()) {
  if (!weeklyLeaguesEnabled()) {
    return { enabled: false, rolled: [] };
  }

  await ensureCurrentSeason(now);

  const due = await Season.find({
    status: { $in: ['ACTIVE', 'ROLLING_OVER'] },
    endsAt: { $lte: now }
  }).sort({ endsAt: 1 });

  const rolled = [];
  for (const season of due) {
    const result = await rolloverSeason(season, now);
    rolled.push({
      seasonKey: season.seasonKey,
      ...result
    });
  }

  return { enabled: true, rolled };
}

let rolloverIntervalHandle = null;

/**
 * Start a lightweight interval that checks for due season rollovers.
 * No-op when FEATURE_WEEKLY_LEAGUES is off.
 */
export function startSeasonRolloverScheduler(options = {}) {
  if (!weeklyLeaguesEnabled()) {
    return { started: false, reason: 'feature_disabled' };
  }
  if (rolloverIntervalHandle) {
    return { started: false, reason: 'already_running' };
  }

  const intervalMs = Number(options.intervalMs) > 0
    ? Number(options.intervalMs)
    : Number(process.env.SEASON_ROLLOVER_INTERVAL_MS) > 0
      ? Number(process.env.SEASON_ROLLOVER_INTERVAL_MS)
      : 60 * 1000;

  const tick = () => {
    runDueSeasonRollovers().catch((err) => {
      console.error('Season rollover tick failed:', err?.message || err);
    });
  };

  // Kick once shortly after boot, then on interval.
  setTimeout(tick, 5_000);
  rolloverIntervalHandle = setInterval(tick, intervalMs);
  if (typeof rolloverIntervalHandle.unref === 'function') {
    rolloverIntervalHandle.unref();
  }

  return { started: true, intervalMs };
}

export function stopSeasonRolloverScheduler() {
  if (rolloverIntervalHandle) {
    clearInterval(rolloverIntervalHandle);
    rolloverIntervalHandle = null;
  }
}

/** Test helper: force-end a season's endsAt without waiting for Monday. */
export async function forceEndSeasonForTests(seasonId, endedAt = new Date()) {
  return Season.findByIdAndUpdate(
    seasonId,
    { $set: { endsAt: endedAt, updatedAt: new Date() } },
    { new: true }
  );
}

export { getSeasonBounds };
