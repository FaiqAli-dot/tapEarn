/**
 * Weekly Leagues & Seasons — shared constants.
 * YP rewards are closed-loop gameplay points (not cash/token/redeemable).
 */

export const LEAGUE_TIERS = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'];

export const COHORT_TARGET_SIZE = 50;

/** Promotion / relegation band size for cohorts with >= 40 scored players. */
export const ZONE_SIZE = 10;

export const SEASON_OUTCOMES = ['PROMOTED', 'STAYED', 'RELEGATED'];

export const SEASON_STATUSES = ['ACTIVE', 'ROLLING_OVER', 'COMPLETED'];

/** Sources that count toward season league score. */
export const SEASON_SCORE_SOURCES = new Set(['TAP', 'QUEST']);

/**
 * Explicit source tags for awardPoints(). Every caller must pass one.
 * Only TAP and QUEST increment season score when FEATURE_WEEKLY_LEAGUES is on.
 */
export const POINT_SOURCES = {
  TAP: 'TAP',
  QUEST: 'QUEST',
  REFERRAL: 'REFERRAL',
  REFERRAL_MILESTONE: 'REFERRAL_MILESTONE',
  CAMPAIGN: 'CAMPAIGN',
  SEASON_REWARD: 'SEASON_REWARD',
  LEVEL_REWARD: 'LEVEL_REWARD',
  STREAK_MILESTONE: 'STREAK_MILESTONE',
  LIFETIME_MILESTONE: 'LIFETIME_MILESTONE',
  LEADERBOARD_REWARD: 'LEADERBOARD_REWARD',
  /** Cooperative boss milestone YP — must NOT inflate weekly league season score. */
  BOSS_EVENT: 'BOSS_EVENT',
  /** Clan weekly quest YP — must NOT inflate weekly league season score. */
  CLAN_QUEST: 'CLAN_QUEST'
};

/**
 * Closed-loop YP + cosmetic ids by tier and rank band (~10× prior table).
 * Members receive the same YP; badge/frame use the *-member variant.
 */
export const SEASON_REWARD_TABLE = {
  BRONZE: {
    1: { yp: 500, badge: 'season-bronze-1', frame: 'season-bronze-champion' },
    '2-3': { yp: 300, badge: 'season-bronze-top3', frame: 'season-bronze-podium' },
    '4-10': { yp: 200, badge: 'season-bronze-promo', frame: 'season-bronze-frame' },
    '11-25': { yp: 100, badge: 'season-bronze-mid', frame: null },
    participation: { yp: 50, badge: 'season-bronze-play', frame: null }
  },
  SILVER: {
    1: { yp: 750, badge: 'season-silver-1', frame: 'season-silver-champion' },
    '2-3': { yp: 450, badge: 'season-silver-top3', frame: 'season-silver-podium' },
    '4-10': { yp: 300, badge: 'season-silver-promo', frame: 'season-silver-frame' },
    '11-25': { yp: 150, badge: 'season-silver-mid', frame: null },
    participation: { yp: 80, badge: 'season-silver-play', frame: null }
  },
  GOLD: {
    1: { yp: 1000, badge: 'season-gold-1', frame: 'season-gold-champion' },
    '2-3': { yp: 600, badge: 'season-gold-top3', frame: 'season-gold-podium' },
    '4-10': { yp: 400, badge: 'season-gold-promo', frame: 'season-gold-frame' },
    '11-25': { yp: 200, badge: 'season-gold-mid', frame: null },
    participation: { yp: 100, badge: 'season-gold-play', frame: null }
  },
  PLATINUM: {
    1: { yp: 1400, badge: 'season-platinum-1', frame: 'season-platinum-champion' },
    '2-3': { yp: 850, badge: 'season-platinum-top3', frame: 'season-platinum-podium' },
    '4-10': { yp: 550, badge: 'season-platinum-promo', frame: 'season-platinum-frame' },
    '11-25': { yp: 250, badge: 'season-platinum-mid', frame: null },
    participation: { yp: 120, badge: 'season-platinum-play', frame: null }
  },
  DIAMOND: {
    1: { yp: 2500, badge: 'season-diamond-1', frame: 'season-diamond-champion' },
    '2-3': { yp: 1200, badge: 'season-diamond-top3', frame: 'season-diamond-podium' },
    '4-10': { yp: 750, badge: 'season-diamond-top10', frame: 'season-diamond-frame' },
    '11-25': { yp: 350, badge: 'season-diamond-mid', frame: null },
    participation: { yp: 150, badge: 'season-diamond-play', frame: null }
  }
};

export function tierIndex(tier) {
  const idx = LEAGUE_TIERS.indexOf(tier);
  return idx >= 0 ? idx : 0;
}

export function nextTierUp(tier) {
  const idx = tierIndex(tier);
  if (idx >= LEAGUE_TIERS.length - 1) return LEAGUE_TIERS[LEAGUE_TIERS.length - 1];
  return LEAGUE_TIERS[idx + 1];
}

export function nextTierDown(tier) {
  const idx = tierIndex(tier);
  if (idx <= 0) return LEAGUE_TIERS[0];
  return LEAGUE_TIERS[idx - 1];
}

/**
 * Promotion / relegation zone sizes for a cohort of `size` scored players in `tier`.
 *
 * Exact formula:
 * - n <= 1 → base = 0 (no promote / relegate)
 * - 2 <= n < 40 → base = max(1, min(10, floor(n * 0.25)))
 * - n >= 40 → base = ZONE_SIZE (10)
 * - DIAMOND: promoteCount = 0
 * - BRONZE: relegateCount = 0
 * - If promoteCount + relegateCount > n, relegation shrinks first
 *   (promotion takes precedence). Zones never overlap.
 */
export function computeZoneSizes(size, tier) {
  const n = Math.max(0, Number(size) || 0);
  let base = 0;
  if (n <= 1) {
    base = 0;
  } else if (n < 40) {
    base = Math.max(1, Math.min(ZONE_SIZE, Math.floor(n * 0.25)));
  } else {
    base = ZONE_SIZE;
  }

  let promoteCount = tier === 'DIAMOND' ? 0 : base;
  let relegateCount = tier === 'BRONZE' ? 0 : base;
  if (promoteCount + relegateCount > n) {
    relegateCount = Math.max(0, n - promoteCount);
  }
  return { promoteCount, relegateCount };
}

/**
 * Resolve reward band config for a finalized rank within a tier.
 */
export function rewardForRank(tier, rank) {
  const table = SEASON_REWARD_TABLE[tier] || SEASON_REWARD_TABLE.BRONZE;
  const r = Number(rank) || 0;
  let band;
  if (r === 1) band = table[1];
  else if (r >= 2 && r <= 3) band = table['2-3'];
  else if (r >= 4 && r <= 10) band = table['4-10'];
  else if (r >= 11 && r <= 25) band = table['11-25'];
  else band = table.participation;

  return {
    yp: band.yp,
    badge: band.badge,
    frame: band.frame,
    band:
      r === 1
        ? '1'
        : r >= 2 && r <= 3
          ? '2-3'
          : r >= 4 && r <= 10
            ? '4-10'
            : r >= 11 && r <= 25
              ? '11-25'
              : 'participation'
  };
}

/** Member cosmetic variant: same YP, *-member badge/frame ids. */
export function applyMemberCosmetic(reward, isMember) {
  if (!isMember) {
    return {
      ...reward,
      badge: reward.badge,
      frame: reward.frame,
      isMemberCosmetic: false
    };
  }
  return {
    ...reward,
    badge: reward.badge ? `${reward.badge}-member` : null,
    frame: reward.frame ? `${reward.frame}-member` : null,
    isMemberCosmetic: true
  };
}
