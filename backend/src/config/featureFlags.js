/**
 * Phase 0 feature flags. Unset env vars fall back to the documented defaults.
 * Values must be the string "true" or "false" (also accepts "1" / "0").
 */

function parseBool(raw, defaultValue) {
  if (raw === undefined || raw === null || raw === '') return defaultValue;
  const v = String(raw).trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return defaultValue;
}

/** Defaults match backend/env.example Phase 0 / Phase 1 / Phase 2 / Phase 3 sections. */
export const FEATURE_FLAG_DEFAULTS = {
  FEATURE_STARS_AUTO_RENEW: false,
  FEATURE_STARS_REFUND: true,
  FEATURE_REFERRAL_MILESTONES: true,
  FEATURE_REFERRAL_VELOCITY_LIMIT: true,
  FEATURE_DISABLE_VIDEO_EARN: true,
  FEATURE_WEEKLY_LEAGUES: true,
  FEATURE_BOSS_EVENTS: true,
  FEATURE_CLANS: true
};

export function isFeatureEnabled(name) {
  const defaultValue = Object.prototype.hasOwnProperty.call(FEATURE_FLAG_DEFAULTS, name)
    ? FEATURE_FLAG_DEFAULTS[name]
    : false;
  return parseBool(process.env[name], defaultValue);
}

export function referralVelocityLimits() {
  const perHour = Number(process.env.REFERRAL_VELOCITY_PER_HOUR);
  const perDay = Number(process.env.REFERRAL_VELOCITY_PER_DAY);
  return {
    perHour: Number.isFinite(perHour) && perHour > 0 ? Math.floor(perHour) : 3,
    perDay: Number.isFinite(perDay) && perDay > 0 ? Math.floor(perDay) : 10
  };
}
