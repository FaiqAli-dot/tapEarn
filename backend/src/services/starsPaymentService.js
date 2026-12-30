import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { isFeatureEnabled } from '../config/featureFlags.js';
import { isSubscriptionActive, starsPrice, STARS_SUBSCRIPTION_DAYS } from './subscriptionPerk.js';

const DURATION_MS = STARS_SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000;
/** Telegram Bot API: only allowed Stars subscription period (30 days). */
export const STARS_SUBSCRIPTION_PERIOD_SECONDS = 2592000;

/**
 * Abandoned PENDING Stars invoices older than this are marked EXPIRED and may be
 * superseded by a new invoice. Fresh pendings are reused (same invoice link).
 */
export const PENDING_STARS_INVOICE_TTL_MS = 60 * 60 * 1000; // 1 hour

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function serializeStarsInvoice(payment, autoRenewFlag) {
  return {
    invoiceLink: payment.invoiceLink,
    paymentId: String(payment._id),
    stars: payment.starsAmount,
    autoRenew: Boolean(
      autoRenewFlag !== undefined ? autoRenewFlag : payment.isAutoRenewInvoice
    ),
    reused: Boolean(payment._reused)
  };
}

/**
 * True when the user has a CONFIRMED (non-refunded) auto-renew charge whose
 * telegramSubscriptionExpirationAt is still in the future.
 * Stale PENDING / expired / refunded rows do not block a new invoice.
 */
export async function hasActiveAutoRenewSubscription(telegramId, now = new Date()) {
  const activeAuto = await Payment.findOne({
    userId: String(telegramId),
    paymentKind: 'STARS_SUBSCRIPTION',
    isAutoRenewInvoice: true,
    status: 'CONFIRMED',
    telegramSubscriptionExpirationAt: { $gt: now }
  }).sort({ telegramSubscriptionExpirationAt: -1, confirmedAt: -1 });

  return Boolean(activeAuto);
}

function pendingFreshCutoff(now = new Date()) {
  return new Date(now.getTime() - PENDING_STARS_INVOICE_TTL_MS);
}

/**
 * Fresh PENDING Stars invoice that already has a Telegram invoice link.
 */
export async function findReusablePendingStarsInvoice(telegramId, now = new Date()) {
  const pending = await Payment.findOne({
    userId: String(telegramId),
    paymentKind: 'STARS_SUBSCRIPTION',
    status: 'PENDING',
    createdAt: { $gte: pendingFreshCutoff(now) },
    invoiceLink: { $type: 'string', $gt: '' }
  }).sort({ createdAt: -1 });

  if (!pending) return null;
  pending._reused = true;
  return pending;
}

/**
 * Mark abandoned PENDING Stars invoices as EXPIRED so the per-user unique
 * partial index can accept a new PENDING row.
 */
export async function expireStalePendingStarsInvoices(telegramId, now = new Date()) {
  const cutoff = pendingFreshCutoff(now);
  const result = await Payment.updateMany(
    {
      userId: String(telegramId),
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      createdAt: { $lt: cutoff }
    },
    {
      $set: {
        status: 'EXPIRED',
        failureReason: `Superseded: pending Stars invoice older than ${PENDING_STARS_INVOICE_TTL_MS}ms`,
        updatedAt: now
      }
    }
  );
  return result.modifiedCount || 0;
}

async function waitForPendingStarsInvoiceLink(telegramId, now = new Date(), attempts = 40) {
  for (let i = 0; i < attempts; i += 1) {
    const pending = await findReusablePendingStarsInvoice(telegramId, now);
    if (pending) return pending;
    await new Promise((resolve) => setImmediate(resolve));
  }
  return null;
}

async function assertNotAlreadySubscribed(user, telegramId, autoRenew, now) {
  const paymentAutoRenewActive =
    autoRenew && (await hasActiveAutoRenewSubscription(telegramId, now));
  const autoRenewing = Boolean(user.starsAutoRenewActive) || paymentAutoRenewActive;
  const membershipActive = isSubscriptionActive(user, now);

  if (!membershipActive && !paymentAutoRenewActive) return;

  throw httpError(
    autoRenewing
      ? 'You already have an active auto-renewing membership. Cancel it in Telegram Stars settings or wait until it expires before starting a new one.'
      : 'You already have an active membership. Wait until it expires before starting a new one.',
    409
  );
}

export async function createStarsInvoice(telegramId) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || token === 'your_bot_token_here') {
    throw httpError('Stars checkout is not configured on this server', 503);
  }

  const user = await User.findOne({ telegramId: String(telegramId) });
  if (!user) throw httpError('User not found', 404);

  const autoRenew = isFeatureEnabled('FEATURE_STARS_AUTO_RENEW');
  const now = new Date();

  await assertNotAlreadySubscribed(user, telegramId, autoRenew, now);

  const reusable = await findReusablePendingStarsInvoice(telegramId, now);
  if (reusable) {
    return serializeStarsInvoice(reusable, reusable.isAutoRenewInvoice);
  }

  await expireStalePendingStarsInvoices(telegramId, now);

  const amount = starsPrice();
  let payment;
  try {
    payment = await Payment.create({
      userId: String(telegramId),
      externalPaymentId: `stars-${telegramId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'PENDING',
      amount,
      currency: 'XTR',
      network: 'stars',
      starsAmount: amount,
      isAutoRenewInvoice: autoRenew,
      expiresAt: new Date(now.getTime() + PENDING_STARS_INVOICE_TTL_MS)
    });
  } catch (error) {
    if (error?.code === 11000) {
      const raced = await findReusablePendingStarsInvoice(telegramId, now);
      if (raced) return serializeStarsInvoice(raced, raced.isAutoRenewInvoice);
      const inFlight = await waitForPendingStarsInvoiceLink(telegramId, now);
      if (inFlight) return serializeStarsInvoice(inFlight, inFlight.isAutoRenewInvoice);
      throw httpError(
        'A Stars checkout is already in progress for your account. Try again in a moment.',
        409
      );
    }
    throw error;
  }

  const invoiceBody = {
    title: 'YORZA Monthly',
    description: '30 days: 2× tap power, 2,000 energy, and a subscriber badge',
    payload: String(payment._id),
    provider_token: '',
    currency: 'XTR',
    prices: [{ label: 'YORZA Monthly', amount }]
  };
  if (autoRenew) {
    invoiceBody.subscription_period = STARS_SUBSCRIPTION_PERIOD_SECONDS;
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/createInvoiceLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(invoiceBody)
  });
  const data = await response.json();
  if (!data.ok || !data.result) {
    payment.status = 'FAILED';
    payment.failureReason = data.description || 'createInvoiceLink failed';
    await payment.save();
    throw httpError(payment.failureReason, 502);
  }

  payment.invoiceLink = data.result;
  await payment.save();
  return serializeStarsInvoice(payment, autoRenew);
}

export async function getStarsInvoice(telegramId, paymentId) {
  const payment = await Payment.findOne({
    _id: paymentId,
    userId: String(telegramId),
    paymentKind: 'STARS_SUBSCRIPTION'
  });
  if (!payment) return null;
  return {
    paymentId: String(payment._id),
    status: payment.status,
    stars: payment.starsAmount,
    referrerShareStars: payment.referrerShareStars || 0,
    referrerShareStatus: payment.referrerShareStatus || 'NONE',
    subscriptionExpiresAt: payment.subscriptionExpiresAt || null,
    autoRenew: Boolean(payment.isAutoRenewInvoice)
  };
}

/**
 * pre_checkout_query. Amount and payer must match the pending invoice.
 * Auto-renew renewals typically skip pre_checkout; this only validates first checkout.
 * @returns {{ ok: boolean, errorMessage?: string }}
 */
export async function reviewStarsPreCheckout(query) {
  const payment = await Payment.findById(query.invoice_payload).catch(() => null);
  const amountOk = payment && Number(query.total_amount) === Number(payment.starsAmount);
  const userOk = payment && String(query.from?.id) === String(payment.userId);
  const open = payment && payment.status === 'PENDING' && payment.currency === 'XTR';
  if (amountOk && userOk && open) return { ok: true };
  return { ok: false, errorMessage: 'This invoice is no longer valid' };
}

/**
 * Per-charge entitlement window + cumulative user expiry.
 * start = max(now, previous user expiry);
 * end = telegramSubscriptionExpirationAt when present, else start + 30d.
 */
export function resolveEntitlementWindow(user, successfulPayment, now = new Date()) {
  const previousExpiry = user?.tonSubscriptionExpiresAt
    ? new Date(user.tonSubscriptionExpiresAt)
    : null;
  const entitlementStartsAt =
    previousExpiry && previousExpiry.getTime() > now.getTime() ? previousExpiry : now;

  const telegramExp = successfulPayment?.subscription_expiration_date
    ? new Date(Number(successfulPayment.subscription_expiration_date) * 1000)
    : null;

  let entitlementEndsAt;
  if (telegramExp && !Number.isNaN(telegramExp.getTime())) {
    entitlementEndsAt = telegramExp;
  } else {
    entitlementEndsAt = new Date(entitlementStartsAt.getTime() + DURATION_MS);
  }

  // Cumulative user expiry is the later of previous expiry and this charge's end.
  const userExpiresAt =
    previousExpiry && previousExpiry.getTime() > entitlementEndsAt.getTime()
      ? previousExpiry
      : entitlementEndsAt;

  return { entitlementStartsAt, entitlementEndsAt, userExpiresAt, telegramExp };
}

async function applyFirstMonthReferralShare(user, payment) {
  payment.referrerShareStars = 0;
  payment.referrerShareStatus = 'NONE';
  if (!user.tonFirstCommissionConsumed && user.referrerId) {
    const referrer = await User.findOne({ telegramId: user.referrerId });
    user.tonFirstCommissionConsumed = true;
    // 50% of gross Stars charged (e.g. 50 of 100) — not net-of-Fragment.
    if (referrer?.walletVerified && referrer.walletAddress) {
      payment.referrerShareStars = Math.floor(Number(payment.starsAmount || payment.amount) / 2);
      payment.referrerShareStatus = 'PENDING';
      payment.referrerId = referrer.telegramId;
    }
  }
  payment.isFirstPayment = payment.referrerShareStars > 0;
}

/**
 * Activate only from Telegram successful_payment.
 * Idempotent on telegram_payment_charge_id across first charges and renewals.
 */
export async function confirmStarsPayment(successfulPayment, fromId) {
  if (!successfulPayment || successfulPayment.currency !== 'XTR') return null;

  const chargeId = successfulPayment.telegram_payment_charge_id;
  if (!chargeId) return null;

  const existingByCharge = await Payment.findOne({ telegramPaymentChargeId: chargeId });
  if (existingByCharge) {
    return existingByCharge;
  }

  const invoicePayment = await Payment.findById(successfulPayment.invoice_payload).catch(
    () => null
  );
  if (!invoicePayment || invoicePayment.paymentKind !== 'STARS_SUBSCRIPTION') return null;
  if (String(invoicePayment.userId) !== String(fromId)) return null;
  if (
    Number(successfulPayment.total_amount) !==
    Number(invoicePayment.starsAmount || invoicePayment.amount)
  ) {
    return null;
  }

  const user = await User.findOne({ telegramId: String(fromId) });
  if (!user) return null;

  const now = new Date();
  const isRecurring = Boolean(successfulPayment.is_recurring);
  const isFirstRecurring = Boolean(successfulPayment.is_first_recurring);
  const { entitlementStartsAt, entitlementEndsAt, userExpiresAt, telegramExp } =
    resolveEntitlementWindow(user, successfulPayment, now);

  // For auto-renew 409 checks, always persist an expiration timestamp.
  const telegramSubscriptionExpirationAt = telegramExp || entitlementEndsAt;

  // Renewal: original invoice row already CONFIRMED — create a new ledger row.
  const isRenewalCharge =
    invoicePayment.status === 'CONFIRMED' ||
    (isRecurring && !isFirstRecurring && invoicePayment.telegramPaymentChargeId);

  let payment = invoicePayment;

  if (isRenewalCharge) {
    payment = await Payment.create({
      userId: String(fromId),
      externalPaymentId: `stars-renewal-${fromId}-${chargeId}`,
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: invoicePayment.amount,
      currency: 'XTR',
      network: 'stars',
      starsAmount: invoicePayment.starsAmount,
      isAutoRenewInvoice: true,
      isRecurring: true,
      isFirstRecurring: false,
      parentInvoicePaymentId: invoicePayment._id,
      telegramPaymentChargeId: chargeId,
      confirmedAt: now,
      subscriptionStartsAt: now,
      subscriptionExpiresAt: userExpiresAt,
      entitlementStartsAt,
      entitlementEndsAt,
      telegramSubscriptionExpirationAt,
      referrerShareStars: 0,
      referrerShareStatus: 'NONE',
      isFirstPayment: false
    });
  } else {
    if (invoicePayment.status === 'REFUNDED') return invoicePayment;

    await applyFirstMonthReferralShare(user, payment);

    payment.status = 'CONFIRMED';
    payment.telegramPaymentChargeId = chargeId;
    payment.confirmedAt = now;
    payment.subscriptionStartsAt = now;
    payment.subscriptionExpiresAt = userExpiresAt;
    payment.entitlementStartsAt = entitlementStartsAt;
    payment.entitlementEndsAt = entitlementEndsAt;
    payment.telegramSubscriptionExpirationAt = telegramSubscriptionExpirationAt;
    payment.isRecurring = isRecurring || Boolean(payment.isAutoRenewInvoice);
    payment.isFirstRecurring =
      isFirstRecurring || (Boolean(payment.isAutoRenewInvoice) && !isRecurring);
  }

  user.tonSubscriptionActive = true;
  user.tonSubscriptionExpiresAt = userExpiresAt;
  if (!user.tonSubscriptionActivatedAt) user.tonSubscriptionActivatedAt = now;
  user.tonSubscriptionLastPaymentId = payment._id;
  if (payment.isAutoRenewInvoice || payment.isRecurring) {
    user.starsAutoRenewActive = true;
    user.starsLastTelegramChargeId = chargeId;
  }

  try {
    await user.save();
    await payment.save();
  } catch (error) {
    if (error.code === 11000 && chargeId) {
      const raced = await Payment.findOne({ telegramPaymentChargeId: chargeId });
      if (raced) return raced;
    }
    throw error;
  }

  return payment;
}
