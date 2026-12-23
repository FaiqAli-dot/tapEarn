import BossEvent from '../models/BossEvent.js';
import BossContribution from '../models/BossContribution.js';
import {
  bossEventsEnabled,
  findDamageableBoss,
  buildCompactBossPayload,
  getContribution
} from './bossEventService.js';
import { BOSS_MILESTONE_PERCENTS, dealtHp } from '../constants/bossEvents.js';
import { recordClanActivity } from './clanQuestService.js';
import { clansEnabled } from './clanService.js';

/**
 * Stamp newly crossed milestone reachedAt values on the boss document.
 * Idempotent: only sets reachedAt when null.
 * Uses atomic updates so nested milestone fields persist reliably under concurrency.
 */
export async function stampCrossedMilestones(bossId, now = new Date()) {
  const boss = await BossEvent.findById(bossId);
  if (!boss) return null;

  const progress = dealtHp(boss.maxHp, boss.remainingHp);
  const percentDealt = boss.maxHp > 0 ? (progress / boss.maxHp) * 100 : 0;

  for (const percent of BOSS_MILESTONE_PERCENTS) {
    if (percentDealt + 1e-9 < percent) continue;
    await BossEvent.updateOne(
      {
        _id: bossId,
        milestones: {
          $elemMatch: { percent, reachedAt: null }
        }
      },
      {
        $set: {
          'milestones.$.reachedAt': now,
          updatedAt: now
        }
      }
    );
  }

  if ((Number(boss.remainingHp) || 0) <= 0) {
    await BossEvent.updateOne(
      {
        _id: bossId,
        remainingHp: { $lte: 0 },
        status: { $in: ['ACTIVE', 'DEFEATED'] }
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
  }

  return BossEvent.findById(bossId);
}

/**
 * Atomically apply validated tap damage to the active boss.
 *
 * HP floor: remainingHp is updated with
 *   $max: [0, $subtract: ['$remainingHp', damage]]
 * so concurrent taps can never drive HP negative.
 *
 * Actual damage credited to the contributor is min(requested, pre-update remainingHp)
 * so total credited damage never exceeds maxHp under Promise.all races.
 *
 * @returns {{ appliedDamage, boss, contribution, compact }} or null when no boss / flag off / zero damage
 */
export async function applyBossDamage(userId, tapPower, validatedTapCount, now = new Date()) {
  if (!bossEventsEnabled()) {
    return { boss: null, compact: null, appliedDamage: 0, reason: 'feature_disabled' };
  }

  const taps = Math.max(0, Math.floor(Number(validatedTapCount) || 0));
  const power = Math.max(0, Number(tapPower) || 0);
  const requestedDamage = Math.floor(power * taps);

  if (requestedDamage <= 0 || taps <= 0) {
    const active = await findDamageableBoss(now);
    if (!active) {
      // Still surface recently active/ended boss for UI when possible.
      const { findCurrentBossEvent } = await import('./bossEventService.js');
      const current = await findCurrentBossEvent(now);
      const contribution = current ? await getContribution(current._id, userId) : null;
      return {
        boss: current,
        compact: buildCompactBossPayload(current, contribution, now),
        appliedDamage: 0,
        contribution,
        reason: 'zero_damage'
      };
    }
    const contribution = await getContribution(active._id, userId);
    return {
      boss: active,
      compact: buildCompactBossPayload(active, contribution, now),
      appliedDamage: 0,
      contribution,
      reason: 'zero_damage'
    };
  }

  const damageable = await findDamageableBoss(now);
  if (!damageable) {
    const { findCurrentBossEvent } = await import('./bossEventService.js');
    const current = await findCurrentBossEvent(now);
    const contribution = current ? await getContribution(current._id, userId) : null;
    return {
      boss: current,
      compact: buildCompactBossPayload(current, contribution, now),
      appliedDamage: 0,
      contribution,
      reason: 'no_active_boss'
    };
  }

  // Atomic HP decrement — never goes below 0 under concurrency.
  const before = await BossEvent.findOneAndUpdate(
    {
      _id: damageable._id,
      status: 'ACTIVE',
      remainingHp: { $gt: 0 },
      startsAt: { $lte: now },
      endsAt: { $gt: now }
    },
    [
      {
        $set: {
          remainingHp: {
            $max: [0, { $subtract: ['$remainingHp', requestedDamage] }]
          },
          updatedAt: now
        }
      }
    ],
    { new: false }
  );

  if (!before) {
    const refreshed = await BossEvent.findById(damageable._id);
    const contribution = await getContribution(damageable._id, userId);
    return {
      boss: refreshed,
      compact: buildCompactBossPayload(refreshed, contribution, now),
      appliedDamage: 0,
      contribution,
      reason: 'race_missed'
    };
  }

  const appliedDamage = Math.min(requestedDamage, Math.max(0, Number(before.remainingHp) || 0));

  let after = await BossEvent.findById(damageable._id);

  if (appliedDamage > 0) {
    // Upsert contribution with only the HP that was actually removed.
    // Concurrent first taps from the same user can race on the unique
    // { bossEventId, userId } index (E11000) after HP was already decremented —
    // retry as a plain $inc so credited damage is never lost.
    const contribFilter = { bossEventId: damageable._id, userId: String(userId) };
    const contribInc = {
      $inc: { damage: appliedDamage, tapCount: taps },
      $set: { lastTapAt: now, updatedAt: now }
    };
    try {
      await BossContribution.findOneAndUpdate(
        contribFilter,
        {
          ...contribInc,
          $setOnInsert: {
            milestoneRewardsGranted: [],
            topRewardGranted: false,
            createdAt: now
          }
        },
        { upsert: true, new: true }
      );
    } catch (err) {
      if (err?.code !== 11000) throw err;
      await BossContribution.findOneAndUpdate(contribFilter, contribInc, {
        upsert: false,
        new: true
      });
    }
  }

  after = await stampCrossedMilestones(damageable._id, now);

  if (appliedDamage > 0 && clansEnabled()) {
    void recordClanActivity(userId, { bossDamage: appliedDamage }).catch((err) => {
      console.error('Clan boss activity failed:', err?.message || err);
    });
  }

  // Per-user milestone grants for already-reached percents (covers late qualifiers
  // after a milestone's settledAt was stamped). Then bulk-settle when there is
  // unsettled milestone bookkeeping or a terminal defeat.
  if (after) {
    try {
      const { grantMilestoneReward, settleBossEvent } = await import(
        './bossSettlementService.js'
      );
      let contributionForGrants = await getContribution(damageable._id, userId);
      if (contributionForGrants) {
        for (const m of after.milestones || []) {
          if (!m.reachedAt) continue;
          const grant = await grantMilestoneReward(
            after,
            contributionForGrants,
            m.percent,
            now
          );
          if (grant?.contribution) contributionForGrants = grant.contribution;
        }
      }

      const needsSettle =
        after.status === 'DEFEATED' ||
        (after.milestones || []).some((m) => m.reachedAt && !m.settledAt);
      if (needsSettle) {
        await settleBossEvent(after._id, now);
        after = await BossEvent.findById(damageable._id);
      }
    } catch (err) {
      console.error('Boss settlement after damage failed:', err?.message || err);
    }
  }

  const contribution = await getContribution(damageable._id, userId);
  return {
    boss: after,
    compact: buildCompactBossPayload(after, contribution, now),
    appliedDamage,
    contribution,
    reason: 'ok'
  };
}

/**
 * Attach boss compact state for tap responses when feature is on.
 * Never throws into the tap path — failures yield boss: null.
 */
export async function attachBossToTapResult(userId, tapPower, validatedTapCount, now = new Date()) {
  try {
    if (!bossEventsEnabled()) {
      return null;
    }
    const result = await applyBossDamage(userId, tapPower, validatedTapCount, now);
    return result?.compact ?? null;
  } catch (err) {
    console.error('Boss damage attach failed:', err?.message || err);
    return null;
  }
}
