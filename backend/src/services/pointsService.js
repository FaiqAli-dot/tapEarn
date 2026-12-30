import User from '../models/User.js';
import PointTransaction from '../models/PointTransaction.js';
import { checkLifetimeMilestones } from './milestoneService.js';
import { addSeasonScore, isSeasonScoreSource } from './seasonService.js';

/**
 * Atomically claim + apply season score for a PointTransaction.
 * Marks seasonScoreApplied=true only after a successful increment (or when
 * the tx is not season-eligible / has a non-positive score amount).
 * Concurrent callers: only one claim wins; losers no-op.
 */
async function applySeasonScoreForTransaction(transaction, userId, source, scoreDelta) {
  if (!transaction?._id) return { applied: false, reason: 'missing_tx' };

  if (!source || !isSeasonScoreSource(source)) {
    await PointTransaction.updateOne(
      { _id: transaction._id, seasonScoreApplied: { $ne: true } },
      { $set: { seasonScoreApplied: true, seasonScoreAmount: 0 } }
    );
    return { applied: false, reason: 'not_eligible' };
  }

  const delta = Number(scoreDelta);
  if (!Number.isFinite(delta) || delta <= 0) {
    await PointTransaction.updateOne(
      { _id: transaction._id, seasonScoreApplied: { $ne: true } },
      { $set: { seasonScoreApplied: true, seasonScoreAmount: 0 } }
    );
    return { applied: false, reason: 'zero_score' };
  }

  // Atomic claim: only one concurrent replay proceeds. On failure we roll the
  // flag back so a later referenceId replay can retry exactly once successfully.
  const claimed = await PointTransaction.findOneAndUpdate(
    { _id: transaction._id, seasonScoreApplied: { $ne: true } },
    { $set: { seasonScoreApplied: true, seasonScoreAmount: delta } },
    { new: false }
  );

  if (!claimed || claimed.seasonScoreApplied === true) {
    return { applied: false, reason: 'already_applied_or_racing' };
  }

  try {
    await addSeasonScore(userId, delta, source);
    return { applied: true, amount: delta };
  } catch (err) {
    await PointTransaction.updateOne(
      { _id: transaction._id },
      { $set: { seasonScoreApplied: false } }
    );
    console.error('Season score update failed:', err?.message || err);
    throw err;
  }
}

/**
 * Centralized, auditable points awarding.
 * Idempotent when referenceId is provided.
 *
 * options.source — explicit season attribution tag (see POINT_SOURCES).
 * options.scoreAmount — optional league score delta (defaults to `amount`).
 *   Tap callers pass base tap power excluding the member 2× multiplier.
 * Only TAP and QUEST increment weekly league season score when the feature is on.
 */
export async function awardPoints(userId, amount, type, options = {}) {
  const {
    referenceId = null,
    description = '',
    source = null,
    scoreAmount = null
  } = options;

  if (!amount || amount <= 0) {
    throw new Error('Points amount must be positive');
  }

  const resolvedScoreAmount =
    scoreAmount != null && Number.isFinite(Number(scoreAmount))
      ? Number(scoreAmount)
      : Number(amount);

  if (referenceId) {
    const existing = await PointTransaction.findOne({ userId, type, referenceId });
    if (existing) {
      if (existing.seasonScoreApplied !== true) {
        try {
          await applySeasonScoreForTransaction(
            existing,
            userId,
            source,
            existing.seasonScoreAmount != null
              ? existing.seasonScoreAmount
              : resolvedScoreAmount
          );
        } catch {
          // YP already granted; season retry left for a later replay.
        }
      }
      const user = await User.findOne({ telegramId: userId });
      return {
        duplicate: true,
        points: user?.points ?? 0,
        transaction: await PointTransaction.findById(existing._id)
      };
    }
  }

  const userExists = await User.exists({ telegramId: userId });
  if (!userExists) {
    throw new Error('User not found');
  }

  let transaction;
  try {
    transaction = await PointTransaction.create({
      userId,
      amount,
      type,
      referenceId,
      description,
      seasonScoreApplied: false,
      seasonScoreAmount: isSeasonScoreSource(source) ? resolvedScoreAmount : 0
    });
  } catch (error) {
    if (error.code === 11000 && referenceId) {
      const existing = await PointTransaction.findOne({ userId, type, referenceId });
      if (existing && existing.seasonScoreApplied !== true) {
        try {
          await applySeasonScoreForTransaction(
            existing,
            userId,
            source,
            existing.seasonScoreAmount != null
              ? existing.seasonScoreAmount
              : resolvedScoreAmount
          );
        } catch {
          // leave for later replay
        }
      }
      const fresh = await User.findOne({ telegramId: userId }).select('points');
      return {
        duplicate: true,
        points: fresh?.points ?? 0,
        transaction: existing ? await PointTransaction.findById(existing._id) : existing
      };
    }
    throw error;
  }

  // Atomic balance write — never read-modify-write/save. Concurrent $inc
  // deductions (e.g. CLAN_CREATE_COST) must not be overwritten by a stale save.
  const inc = {
    points: amount,
    totalPointsEarned: amount
  };
  if (type === 'REFERRAL') {
    inc.referralEarnings = amount;
  }

  const updated = await User.findOneAndUpdate(
    { telegramId: userId },
    { $inc: inc },
    { new: true }
  );
  if (!updated) {
    throw new Error('User not found');
  }

  try {
    await applySeasonScoreForTransaction(
      transaction,
      userId,
      source,
      resolvedScoreAmount
    );
  } catch {
    // Failures must not roll back the YP grant — replay can retry via referenceId.
  }

  let milestones = [];
  if (type !== 'LIFETIME_MILESTONE') {
    milestones = await checkLifetimeMilestones(userId);
  }

  return {
    duplicate: false,
    points: updated.points,
    transaction: await PointTransaction.findById(transaction._id),
    milestones
  };
}

export async function getPointHistory(userId, limit = 50) {
  return PointTransaction.find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit);
}
