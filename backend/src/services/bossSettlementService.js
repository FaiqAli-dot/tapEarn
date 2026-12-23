import BossEvent from '../models/BossEvent.js';
import BossContribution from '../models/BossContribution.js';
import User from '../models/User.js';
import { POINT_SOURCES } from '../constants/leagues.js';
import { topRewardForRank, BOSS_MILESTONE_PERCENTS } from '../constants/bossEvents.js';
import { awardPoints } from './pointsService.js';
import {
  bossEventsEnabled,
  bossSettlementStaleMs,
  sortContributionsForRanking,
  advanceBossLifecycles
} from './bossEventService.js';

/**
 * Grant milestone YP to one contributor for one percent — exactly once.
 * Uses PointTransaction.referenceId + BossContribution.milestoneRewardsGranted.
 */
export async function grantMilestoneReward(boss, contribution, percent, now = new Date()) {
  const milestone = (boss.milestones || []).find((m) => m.percent === percent);
  if (!milestone || !milestone.reachedAt) {
    return { skipped: true, reason: 'milestone_not_reached' };
  }

  const damage = Number(contribution.damage) || 0;
  const minContribution = Number(boss.minContribution) || 0;
  if (damage < minContribution) {
    return { skipped: true, reason: 'below_min_contribution' };
  }

  const granted = contribution.milestoneRewardsGranted || [];
  if (granted.includes(percent)) {
    return { duplicate: true, skipped: false };
  }

  const ypReward = Math.max(0, Math.floor(Number(milestone.ypReward) || 0));
  const referenceId = `boss-milestone-${boss._id}-${percent}-${contribution.userId}`;

  let pointsResult = null;
  if (ypReward > 0) {
    pointsResult = await awardPoints(contribution.userId, ypReward, 'BOSS_REWARD', {
      referenceId,
      description: `Boss "${boss.name}" ${percent}% milestone`,
      source: POINT_SOURCES.BOSS_EVENT
    });
  }

  // Atomic claim of this percent on the contribution (prevents double badge bookkeeping).
  const updated = await BossContribution.findOneAndUpdate(
    {
      _id: contribution._id,
      milestoneRewardsGranted: { $ne: percent }
    },
    {
      $addToSet: { milestoneRewardsGranted: percent },
      $set: { updatedAt: now }
    },
    { new: true }
  );

  return {
    duplicate: Boolean(pointsResult?.duplicate) || !updated,
    skipped: false,
    pointsResult,
    contribution: updated || contribution,
    ypReward
  };
}

/**
 * Settle all reached milestones for every qualifying contributor.
 * Idempotent under concurrent / repeated calls.
 */
export async function settleMilestonesForBoss(boss, now = new Date()) {
  const reached = (boss.milestones || []).filter((m) => m.reachedAt);
  if (reached.length === 0) {
    return { granted: 0, skipped: 0 };
  }

  const minContribution = Number(boss.minContribution) || 0;
  const contributors = await BossContribution.find({
    bossEventId: boss._id,
    damage: { $gte: minContribution }
  });

  let granted = 0;
  let skipped = 0;

  for (const milestone of reached) {
    for (const contribution of contributors) {
      const result = await grantMilestoneReward(boss, contribution, milestone.percent, now);
      if (result.skipped || result.duplicate) skipped += 1;
      else if (result.ypReward > 0 || result.pointsResult) granted += 1;
      else skipped += 1;
    }

    await BossEvent.updateOne(
      {
        _id: boss._id,
        milestones: {
          $elemMatch: { percent: milestone.percent, settledAt: null }
        }
      },
      {
        $set: {
          'milestones.$.settledAt': now,
          updatedAt: now
        }
      }
    );
  }

  return { granted, skipped };
}

/**
 * Grant top-contributor badge/frame exactly once for one ranked contribution.
 */
export async function grantTopContributorReward(boss, contribution, rank, now = new Date()) {
  if (contribution.topRewardGranted) {
    return { duplicate: true };
  }

  const damage = Number(contribution.damage) || 0;
  const minContribution = Number(boss.minContribution) || 0;
  if (damage < minContribution) {
    return { skipped: true, reason: 'below_min_contribution' };
  }

  const reward = topRewardForRank(rank, boss.topContributorRewards);
  if (!reward || (!reward.badge && !reward.frame)) {
    return { skipped: true, reason: 'no_band' };
  }

  const claimed = await BossContribution.findOneAndUpdate(
    {
      _id: contribution._id,
      topRewardGranted: { $ne: true }
    },
    {
      $set: {
        topRewardGranted: true,
        rewardBadge: reward.badge || null,
        rewardFrame: reward.frame || null,
        updatedAt: now
      }
    },
    { new: true }
  );

  if (!claimed) {
    return { duplicate: true };
  }

  const cosmeticUpdate = { $addToSet: {} };
  if (reward.badge) cosmeticUpdate.$addToSet.earnedBadges = reward.badge;
  if (reward.frame) cosmeticUpdate.$addToSet.earnedFrames = reward.frame;
  if (Object.keys(cosmeticUpdate.$addToSet).length > 0) {
    await User.updateOne({ telegramId: String(contribution.userId) }, cosmeticUpdate);
  }

  return { duplicate: false, reward, contribution: claimed };
}

/**
 * Claim end-of-boss settlement with stale-claim recovery (like season rollover).
 */
async function claimBossForEndSettlement(boss, now = new Date()) {
  if (boss.settledAt) {
    return { claimed: false, reason: 'already_settled', boss };
  }

  if (!['DEFEATED', 'ENDED'].includes(boss.status)) {
    return { claimed: false, reason: 'not_terminal', boss };
  }

  const staleMs = bossSettlementStaleMs();
  const staleCutoff = new Date(now.getTime() - staleMs);

  // Fresh claim when never claimed.
  let claimed = await BossEvent.findOneAndUpdate(
    {
      _id: boss._id,
      status: { $in: ['DEFEATED', 'ENDED'] },
      settledAt: null,
      settlementClaimedAt: null
    },
    {
      $set: {
        settlementClaimedAt: now,
        updatedAt: now
      }
    },
    { new: true }
  );

  if (claimed) {
    return { claimed: true, recoveredStale: false, boss: claimed };
  }

  // Stale claim recovery.
  claimed = await BossEvent.findOneAndUpdate(
    {
      _id: boss._id,
      status: { $in: ['DEFEATED', 'ENDED'] },
      settledAt: null,
      settlementClaimedAt: { $lte: staleCutoff }
    },
    {
      $set: {
        settlementClaimedAt: now,
        updatedAt: now
      }
    },
    { new: true }
  );

  if (claimed) {
    return { claimed: true, recoveredStale: true, boss: claimed };
  }

  const current = await BossEvent.findById(boss._id);
  return { claimed: false, reason: 'claim_held', boss: current };
}

/**
 * Full settlement for one boss: milestones (always for reached) + top cosmetics when terminal.
 * CANCELED bosses forfeit all unsettled milestone YP and top-contributor rewards.
 */
export async function settleBossEvent(bossOrId, now = new Date()) {
  if (!bossEventsEnabled()) {
    return { skipped: true, reason: 'feature_disabled' };
  }

  let boss =
    typeof bossOrId === 'object' && bossOrId?._id
      ? bossOrId
      : await BossEvent.findById(bossOrId);

  if (!boss) {
    return { skipped: true, reason: 'not_found' };
  }

  if (boss.status === 'CANCELED') {
    const err = new Error(
      'Canceled bosses forfeit unsettled milestone YP and top-contributor rewards'
    );
    err.status = 409;
    err.code = 'BOSS_CANCELED';
    throw err;
  }

  // Always settle reached milestones (even while ACTIVE).
  const milestoneResult = await settleMilestonesForBoss(boss, now);
  boss = await BossEvent.findById(boss._id);

  if (!['DEFEATED', 'ENDED'].includes(boss.status)) {
    return {
      skipped: false,
      terminal: false,
      milestones: milestoneResult,
      topRewards: null
    };
  }

  if (boss.settledAt) {
    return {
      skipped: true,
      reason: 'already_settled',
      milestones: milestoneResult,
      boss
    };
  }

  const claim = await claimBossForEndSettlement(boss, now);
  if (!claim.claimed) {
    return {
      skipped: true,
      reason: claim.reason,
      milestones: milestoneResult,
      boss: claim.boss
    };
  }

  boss = claim.boss;
  const minContribution = Number(boss.minContribution) || 0;
  const contributors = await BossContribution.find({
    bossEventId: boss._id,
    damage: { $gte: minContribution }
  });
  const sorted = sortContributionsForRanking(contributors);

  let topGranted = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    const rank = i + 1;
    if (rank > 10) break;
    const result = await grantTopContributorReward(boss, sorted[i], rank, now);
    if (!result.duplicate && !result.skipped) topGranted += 1;
  }

  // Re-settle milestones once more in case new contributors raced in.
  const milestonesFinal = await settleMilestonesForBoss(boss, now);

  const finalized = await BossEvent.findOneAndUpdate(
    {
      _id: boss._id,
      settledAt: null
    },
    {
      $set: {
        settledAt: now,
        updatedAt: now
      }
    },
    { new: true }
  );

  return {
    skipped: false,
    terminal: true,
    recoveredStale: claim.recoveredStale,
    milestones: milestonesFinal,
    topGranted,
    boss: finalized || (await BossEvent.findById(boss._id))
  };
}

/**
 * Advance lifecycles and settle any DEFEATED/ENDED bosses that need rewards.
 */
export async function settleDueBossEvents(now = new Date()) {
  if (!bossEventsEnabled()) {
    return { enabled: false, settled: [] };
  }

  await advanceBossLifecycles(now);

  // Only non-canceled bosses with unsettled work. Fully settled historical bosses
  // (milestone settledAt + terminal settledAt stamped) are never re-selected.
  const due = await BossEvent.find({
    status: { $in: ['ACTIVE', 'DEFEATED', 'ENDED'] },
    $or: [
      {
        milestones: {
          $elemMatch: {
            percent: { $in: BOSS_MILESTONE_PERCENTS },
            reachedAt: { $ne: null },
            settledAt: null
          }
        }
      },
      {
        status: { $in: ['DEFEATED', 'ENDED'] },
        settledAt: null
      }
    ]
  }).sort({ endsAt: 1 });

  const settled = [];
  for (const boss of due) {
    // Defense in depth: never grant rewards to canceled bosses.
    if (boss.status === 'CANCELED') continue;
    try {
      const result = await settleBossEvent(boss, now);
      settled.push({ bossEventId: String(boss._id), ...result });
    } catch (err) {
      if (err?.status === 409 || err?.code === 'BOSS_CANCELED') {
        settled.push({
          bossEventId: String(boss._id),
          skipped: true,
          reason: 'canceled_forfeit'
        });
        continue;
      }
      throw err;
    }
  }

  return { enabled: true, settled };
}

let settlementIntervalHandle = null;

export function startBossSettlementScheduler(options = {}) {
  if (!bossEventsEnabled()) {
    return { started: false, reason: 'feature_disabled' };
  }
  if (settlementIntervalHandle) {
    return { started: false, reason: 'already_running' };
  }

  const intervalMs =
    Number(options.intervalMs) > 0
      ? Number(options.intervalMs)
      : Number(process.env.BOSS_SETTLEMENT_INTERVAL_MS) > 0
        ? Number(process.env.BOSS_SETTLEMENT_INTERVAL_MS)
        : 60 * 1000;

  const tick = () => {
    settleDueBossEvents().catch((err) => {
      console.error('Boss settlement tick failed:', err?.message || err);
    });
  };

  setTimeout(tick, 8_000);
  settlementIntervalHandle = setInterval(tick, intervalMs);
  if (typeof settlementIntervalHandle.unref === 'function') {
    settlementIntervalHandle.unref();
  }

  return { started: true, intervalMs };
}

export function stopBossSettlementScheduler() {
  if (settlementIntervalHandle) {
    clearInterval(settlementIntervalHandle);
    settlementIntervalHandle = null;
  }
}
