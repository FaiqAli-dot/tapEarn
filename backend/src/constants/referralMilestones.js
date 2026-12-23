/** One-time YP milestones for active invitees (not raw signups). YP-only. */
export const REFERRAL_ACTIVE_MILESTONES = [
  { count: 1, ypReward: 500 },
  { count: 5, ypReward: 1500 },
  { count: 10, ypReward: 3000 }
];

/** Invitee becomes "active" for the referrer when either threshold is met. */
export const REFERRAL_ACTIVE_MIN_TAPS = 100;
export const REFERRAL_ACTIVE_MIN_LEVEL = 2;
