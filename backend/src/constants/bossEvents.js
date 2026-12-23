/**
 * Cooperative Boss Events — shared constants.
 * Milestone YP is closed-loop gameplay points (not cash/token/redeemable).
 */

export const BOSS_STATUSES = [
  'SCHEDULED',
  'ACTIVE',
  'DEFEATED',
  'ENDED',
  'CANCELED'
];

/** Milestone percents of total HP dealt (maxHp - remainingHp) / maxHp. */
export const BOSS_MILESTONE_PERCENTS = [25, 50, 75, 100];

/** Default closed-loop YP per milestone (modest; admin-overridable on create). */
export const DEFAULT_MILESTONE_YP = {
  25: 50,
  50: 100,
  75: 150,
  100: 250
};

/** Minimum damage required to qualify for milestone YP / top cosmetics. */
export const DEFAULT_MIN_CONTRIBUTION = 100;

/** Top contributor cosmetic bands (deterministic ranking). */
export const TOP_CONTRIBUTOR_BANDS = [
  {
    band: '1',
    minRank: 1,
    maxRank: 1,
    badge: 'boss-champion',
    frame: 'boss-champion-frame'
  },
  {
    band: '2-3',
    minRank: 2,
    maxRank: 3,
    badge: 'boss-top3',
    frame: 'boss-podium-frame'
  },
  {
    band: '4-10',
    minRank: 4,
    maxRank: 10,
    badge: 'boss-top10',
    frame: null
  }
];

export function defaultMilestones(overrides = {}) {
  return BOSS_MILESTONE_PERCENTS.map((percent) => ({
    percent,
    ypReward:
      overrides[percent] != null && Number.isFinite(Number(overrides[percent]))
        ? Math.max(0, Math.floor(Number(overrides[percent])))
        : DEFAULT_MILESTONE_YP[percent],
    reachedAt: null,
    settledAt: null
  }));
}

export function defaultTopContributorRewards(overrides = []) {
  if (Array.isArray(overrides) && overrides.length > 0) {
    return overrides.map((row) => ({
      band: String(row.band),
      badge: row.badge || null,
      frame: row.frame ?? null
    }));
  }
  return TOP_CONTRIBUTOR_BANDS.map((row) => ({
    band: row.band,
    badge: row.badge,
    frame: row.frame
  }));
}

export function topRewardForRank(rank, rewards = TOP_CONTRIBUTOR_BANDS) {
  const r = Number(rank) || 0;
  const bands = Array.isArray(rewards) && rewards.length ? rewards : TOP_CONTRIBUTOR_BANDS;
  for (const band of TOP_CONTRIBUTOR_BANDS) {
    if (r >= band.minRank && r <= band.maxRank) {
      const override = bands.find((b) => String(b.band) === band.band);
      return {
        band: band.band,
        badge: override?.badge ?? band.badge,
        frame: override?.frame !== undefined ? override.frame : band.frame
      };
    }
  }
  return null;
}

export function progressPercent(maxHp, remainingHp) {
  const max = Math.max(0, Number(maxHp) || 0);
  if (max <= 0) return 0;
  const remaining = Math.max(0, Number(remainingHp) || 0);
  const dealt = Math.max(0, max - remaining);
  return Math.min(100, Math.floor((dealt / max) * 10000) / 100);
}

export function dealtHp(maxHp, remainingHp) {
  return Math.max(0, (Number(maxHp) || 0) - Math.max(0, Number(remainingHp) || 0));
}
