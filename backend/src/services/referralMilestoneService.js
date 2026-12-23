import User from '../models/User.js';
import { isFeatureEnabled } from '../config/featureFlags.js';
import { POINT_SOURCES } from '../constants/leagues.js';
import {
  REFERRAL_ACTIVE_MILESTONES,
  REFERRAL_ACTIVE_MIN_LEVEL,
  REFERRAL_ACTIVE_MIN_TAPS
} from '../constants/referralMilestones.js';
import { awardPoints } from './pointsService.js';

export function isInviteeActive(user) {
  const taps = Number(user?.totalTaps) || 0;
  const level = Number(user?.level) || 1;
  return taps >= REFERRAL_ACTIVE_MIN_TAPS || level >= REFERRAL_ACTIVE_MIN_LEVEL;
}

/**
 * Grant one-time milestone YP when activeReferralCount crosses 1/5/10.
 * Idempotent via awardPoints referenceId `referral-milestone-${count}`.
 */
export async function maybeGrantReferralMilestones(referrerId) {
  if (!isFeatureEnabled('FEATURE_REFERRAL_MILESTONES')) {
    return { granted: [] };
  }

  const referrer = await User.findOne({ telegramId: String(referrerId) });
  if (!referrer) return { granted: [] };

  const count = Number(referrer.activeReferralCount) || 0;
  const claimed = new Set(
    (referrer.referralMilestonesClaimed || []).map((n) => Number(n))
  );
  const granted = [];

  for (const milestone of REFERRAL_ACTIVE_MILESTONES) {
    if (count < milestone.count || claimed.has(milestone.count)) continue;

    const ypResult = await awardPoints(
      referrer.telegramId,
      milestone.ypReward,
      'REFERRAL_MILESTONE',
      {
        referenceId: `referral-milestone-${milestone.count}`,
        description: `Active referral milestone: ${milestone.count}`,
        source: POINT_SOURCES.REFERRAL_MILESTONE
      }
    );

    // Atomic claim update avoids VersionError after awardPoints() saves the user.
    await User.updateOne(
      { telegramId: String(referrerId) },
      { $addToSet: { referralMilestonesClaimed: milestone.count } }
    );
    claimed.add(milestone.count);
    granted.push({
      count: milestone.count,
      ypReward: milestone.ypReward,
      duplicate: Boolean(ypResult.duplicate)
    });
  }

  return { granted, activeReferralCount: count };
}

/**
 * Credit the inviter once when an invitee becomes active (>=100 taps or level >=2).
 * Safe to call after every tap sync / level-up.
 */
export async function maybeCreditActiveReferral(inviteeTelegramId) {
  if (!isFeatureEnabled('FEATURE_REFERRAL_MILESTONES')) {
    return { credited: false };
  }

  const invitee = await User.findOne({ telegramId: String(inviteeTelegramId) });
  if (!invitee?.referrerId) {
    return { credited: false, reason: 'no_referrer' };
  }
  if (invitee.referralActiveCredited) {
    return { credited: false, reason: 'already_credited' };
  }
  if (!isInviteeActive(invitee)) {
    return { credited: false, reason: 'not_active_yet' };
  }

  // Atomic claim so concurrent tap/level paths cannot double-count.
  const claimed = await User.findOneAndUpdate(
    {
      telegramId: String(inviteeTelegramId),
      referralActiveCredited: { $ne: true },
      referrerId: { $ne: null }
    },
    { $set: { referralActiveCredited: true, referralActiveCreditedAt: new Date() } },
    { new: true }
  );

  if (!claimed) {
    return { credited: false, reason: 'already_credited' };
  }

  const referrer = await User.findOneAndUpdate(
    { telegramId: String(claimed.referrerId) },
    { $inc: { activeReferralCount: 1 } },
    { new: true }
  );

  if (!referrer) {
    return { credited: false, reason: 'referrer_missing' };
  }

  const milestones = await maybeGrantReferralMilestones(referrer.telegramId);

  return {
    credited: true,
    referrerId: referrer.telegramId,
    activeReferralCount: referrer.activeReferralCount,
    milestones
  };
}
