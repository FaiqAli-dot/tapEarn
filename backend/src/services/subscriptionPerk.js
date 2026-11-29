/** Gameplay perk for an active subscription. Stored tapPower and maxEnergy stay the free-user values. */

export const SUBSCRIBER_MAX_ENERGY = 2000;
export const SUBSCRIBER_TAP_MULTIPLIER = 2;
export const STARS_SUBSCRIPTION_AMOUNT = 100;
export const STARS_SUBSCRIPTION_DAYS = 30;

export function isSubscriptionActive(user, now = new Date()) {
  if (!user?.tonSubscriptionActive || !user.tonSubscriptionExpiresAt) return false;
  return new Date(user.tonSubscriptionExpiresAt).getTime() > now.getTime();
}

export function effectiveTapPower(user, now = new Date()) {
  const base = Number(user?.tapPower) || 1;
  return isSubscriptionActive(user, now) ? base * SUBSCRIBER_TAP_MULTIPLIER : base;
}

export function effectiveMaxEnergy(user, now = new Date()) {
  const base = Number(user?.maxEnergy) || 1000;
  return isSubscriptionActive(user, now) ? SUBSCRIBER_MAX_ENERGY : base;
}

export function starsPrice() {
  const raw = Number(process.env.STARS_SUBSCRIPTION_AMOUNT || STARS_SUBSCRIPTION_AMOUNT);
  if (!Number.isFinite(raw) || raw <= 0) return STARS_SUBSCRIPTION_AMOUNT;
  return Math.round(raw);
}
