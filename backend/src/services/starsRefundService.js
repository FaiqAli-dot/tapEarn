import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { isFeatureEnabled } from '../config/featureFlags.js';
import { STARS_SUBSCRIPTION_DAYS } from './subscriptionPerk.js';

export const SUBSCRIPTION_DURATION_MS = STARS_SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000;
const DEFAULT_PROCESSING_STALE_MS = 10 * 60 * 1000;
/** Tolerance when detecting contiguous stacked entitlement windows. */
const CONTIGUOUS_GAP_MS = 60 * 1000;

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function pushLog(payment, action, actor, detail = '') {
  if (!Array.isArray(payment.refundLog)) payment.refundLog = [];
  payment.refundLog.push({
    action,
    actor: actor ? String(actor) : null,
    detail: detail || '',
    at: new Date()
  });
}

export function refundProcessingStaleMs() {
  const raw = Number(process.env.STARS_REFUND_PROCESSING_STALE_MS);
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return DEFAULT_PROCESSING_STALE_MS;
}

export function isAlreadyRefundedTelegramError(error) {
  const msg = String(error?.message || error?.description || error || '').toLowerCase();
  return (
    msg.includes('already refunded') ||
    msg.includes('charge_already_refunded') ||
    msg.includes('payment_already_refunded')
  );
}

/**
 * Per-charge paid window for clamp math.
 * Prefer entitlementStartsAt/EndsAt. Legacy rows use confirmedAt/createdAt + plan
 * duration — never cumulative subscriptionExpiresAt.
 */
export function resolveChargePaidWindow(payment) {
  if (payment?.entitlementStartsAt && payment?.entitlementEndsAt) {
    const start = new Date(payment.entitlementStartsAt);
    const end = new Date(payment.entitlementEndsAt);
    const durationMs = Math.max(0, end.getTime() - start.getTime());
    return { start, end, durationMs };
  }

  const start = payment?.confirmedAt
    ? new Date(payment.confirmedAt)
    : payment?.createdAt
      ? new Date(payment.createdAt)
      : payment?.subscriptionStartsAt
        ? new Date(payment.subscriptionStartsAt)
        : null;
  if (!start || Number.isNaN(start.getTime())) {
    return { start: null, end: null, durationMs: 0 };
  }

  // Telegram-only end without stored entitlement start: still use plan duration
  // from confirmedAt (do not treat cumulative subscriptionExpiresAt as duration).
  const durationMs = SUBSCRIPTION_DURATION_MS;
  return {
    start,
    end: new Date(start.getTime() + durationMs),
    durationMs
  };
}

/** @deprecated prefer resolveChargePaidWindow */
export function resolveChargeEntitlementEnd(payment) {
  return resolveChargePaidWindow(payment).end;
}

function sameId(a, b) {
  return String(a) === String(b);
}

/**
 * Build contiguous entitlement streaks sorted by start.
 * A gap larger than CONTIGUOUS_GAP_MS starts a new window.
 */
export function buildContiguousWindows(charges) {
  const normalized = charges
    .map((p) => {
      const window = resolveChargePaidWindow(p);
      return {
        id: String(p._id),
        payment: p,
        start: window.start,
        end: window.end,
        durationMs: window.durationMs
      };
    })
    .filter((c) => c.start && c.durationMs > 0)
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const windows = [];
  for (const charge of normalized) {
    const last = windows[windows.length - 1];
    if (
      last &&
      charge.start.getTime() <= last.windowEnd.getTime() + CONTIGUOUS_GAP_MS
    ) {
      last.charges.push(charge);
      last.windowEnd = new Date(
        Math.max(last.windowEnd.getTime(), charge.start.getTime() + charge.durationMs)
      );
    } else {
      windows.push({
        windowStart: charge.start,
        windowEnd: new Date(charge.start.getTime() + charge.durationMs),
        charges: [charge]
      });
    }
  }
  return windows;
}

/**
 * Recompute user membership from remaining paid duration across ALL contiguous
 * entitlement windows. Per window: windowStart + sum(non-refunded durations).
 * Overall expiry = max of those window expiries (floored at now when none remain
 * in the future). Zero/negative-duration refunded charges fall out of every
 * window and must not wipe unrelated active windows.
 */
export async function clampSubscriptionAfterRefund(user, payment, now = new Date()) {
  const previousExpiry = user?.tonSubscriptionExpiresAt
    ? new Date(user.tonSubscriptionExpiresAt)
    : null;

  const charges = await Payment.find({
    userId: String(user.telegramId),
    paymentKind: 'STARS_SUBSCRIPTION',
    status: 'CONFIRMED'
  }).select(
    'entitlementStartsAt entitlementEndsAt subscriptionStartsAt subscriptionExpiresAt telegramSubscriptionExpirationAt confirmedAt createdAt'
  );

  // Include the refunded payment if it was already flipped off CONFIRMED.
  const list = charges.slice();
  if (!list.some((c) => sameId(c._id, payment._id))) {
    list.push(payment);
  }

  const windows = buildContiguousWindows(list);
  const refundedId = String(payment._id);

  let newExpiry = null;
  for (const window of windows) {
    const remainingDurationMs = window.charges
      .filter((c) => c.id !== refundedId)
      .reduce((sum, c) => sum + c.durationMs, 0);
    if (remainingDurationMs <= 0) continue;
    const windowExpiry = new Date(window.windowStart.getTime() + remainingDurationMs);
    if (!newExpiry || windowExpiry.getTime() > newExpiry.getTime()) {
      newExpiry = windowExpiry;
    }
  }

  if (!newExpiry || newExpiry.getTime() <= now.getTime()) {
    user.tonSubscriptionActive = false;
    user.starsAutoRenewActive = false;
    user.tonSubscriptionExpiresAt = now;
    const clampedMs = previousExpiry
      ? Math.max(0, previousExpiry.getTime() - now.getTime())
      : 0;
    return {
      clampedMs,
      expiresAt: user.tonSubscriptionExpiresAt,
      preservedFromOtherCharges: false
    };
  }

  user.tonSubscriptionExpiresAt = newExpiry;
  user.tonSubscriptionActive = true;
  const clampedMs = previousExpiry
    ? Math.max(0, previousExpiry.getTime() - newExpiry.getTime())
    : 0;
  return {
    clampedMs,
    expiresAt: user.tonSubscriptionExpiresAt,
    preservedFromOtherCharges: true
  };
}

/**
 * Void PENDING referral share. SETTLED shares are left intact with a warning log.
 * @returns {{ voided: boolean, settledWarning: boolean }}
 */
export function handleReferralShareOnRefund(payment, actor) {
  if (payment.referrerShareStatus === 'PENDING' && Number(payment.referrerShareStars) > 0) {
    payment.referrerShareStatus = 'VOIDED';
    pushLog(
      payment,
      'void_referral_share',
      actor,
      `Voided PENDING ${payment.referrerShareStars} Stars referral share`
    );
    return { voided: true, settledWarning: false };
  }

  if (payment.referrerShareStatus === 'SETTLED' && Number(payment.referrerShareStars) > 0) {
    pushLog(
      payment,
      'settled_referral_share_warning',
      actor,
      `Referral share already SETTLED (${payment.referrerShareStars} Stars` +
        `${payment.settlementTxHash ? `; tx=${payment.settlementTxHash}` : ''}` +
        '). TON was already paid out — do not void; handle clawback offline if needed.'
    );
    return { voided: false, settledWarning: true };
  }

  return { voided: false, settledWarning: false };
}

/** @deprecated use handleReferralShareOnRefund */
export function voidPendingReferralShare(payment, actor) {
  return handleReferralShareOnRefund(payment, actor).voided;
}

export function isRefundProcessingStale(payment, now = new Date(), staleMs = refundProcessingStaleMs()) {
  if (!payment || payment.refundStatus !== 'PROCESSING') return false;
  const claimAt = payment.refundProcessingStartedAt
    ? new Date(payment.refundProcessingStartedAt)
    : payment.updatedAt
      ? new Date(payment.updatedAt)
      : null;
  if (!claimAt || Number.isNaN(claimAt.getTime())) return true;
  return now.getTime() - claimAt.getTime() >= staleMs;
}

export async function requestStarsRefund(paymentId, actor) {
  if (!isFeatureEnabled('FEATURE_STARS_REFUND')) {
    throw httpError('Stars refunds are disabled', 503);
  }

  const payment = await Payment.findById(paymentId);
  if (!payment || payment.paymentKind !== 'STARS_SUBSCRIPTION') {
    throw httpError('Payment not found', 404);
  }
  if (payment.status !== 'CONFIRMED') {
    throw httpError('Only confirmed Stars payments can be refunded', 400);
  }
  if (!payment.telegramPaymentChargeId) {
    throw httpError('Payment has no Telegram charge id', 400);
  }
  if (payment.refundStatus === 'EXECUTED' || payment.status === 'REFUNDED') {
    throw httpError('Payment already refunded', 409);
  }
  if (
    payment.refundStatus === 'REQUESTED' ||
    payment.refundStatus === 'PROCESSING' ||
    payment.refundStatus === 'APPROVED'
  ) {
    return serializeRefund(payment);
  }

  payment.refundStatus = 'REQUESTED';
  payment.refundRequestedAt = new Date();
  payment.refundRequestedBy = actor ? String(actor) : null;
  pushLog(payment, 'request', actor, 'Refund requested');
  await payment.save();
  return serializeRefund(payment);
}

export async function rejectStarsRefund(paymentId, actor, reason = '') {
  if (!isFeatureEnabled('FEATURE_STARS_REFUND')) {
    throw httpError('Stars refunds are disabled', 503);
  }

  const payment = await Payment.findById(paymentId);
  if (!payment || payment.paymentKind !== 'STARS_SUBSCRIPTION') {
    throw httpError('Payment not found', 404);
  }
  if (payment.refundStatus !== 'REQUESTED') {
    throw httpError('No pending refund request', 400);
  }

  payment.refundStatus = 'REJECTED';
  pushLog(payment, 'reject', actor, reason || 'Rejected by admin');
  await payment.save();
  return serializeRefund(payment);
}

/**
 * Admin-approved refund: atomic REQUESTED (or stale PROCESSING) → PROCESSING claim,
 * Telegram refundStarPayment (already-refunded treated as success), clamp entitlement,
 * void PENDING / warn on SETTLED referral share.
 */
export async function approveAndExecuteStarsRefund(paymentId, actor, options = {}) {
  if (!isFeatureEnabled('FEATURE_STARS_REFUND')) {
    throw httpError('Stars refunds are disabled', 503);
  }

  const now = options.now ? new Date(options.now) : new Date();
  const staleMs = options.staleMs != null ? Number(options.staleMs) : refundProcessingStaleMs();
  const staleCutoff = new Date(now.getTime() - staleMs);

  const existing = await Payment.findById(paymentId);
  if (!existing || existing.paymentKind !== 'STARS_SUBSCRIPTION') {
    throw httpError('Payment not found', 404);
  }
  if (existing.status === 'REFUNDED' || existing.refundStatus === 'EXECUTED') {
    return serializeRefund(existing);
  }
  if (existing.status !== 'CONFIRMED') {
    throw httpError('Only confirmed Stars payments can be refunded', 400);
  }
  if (!existing.telegramPaymentChargeId) {
    throw httpError('Payment has no Telegram charge id', 400);
  }
  if (existing.refundStatus === 'REQUESTED') {
    // ok
  } else if (existing.refundStatus === 'PROCESSING') {
    if (!isRefundProcessingStale(existing, now, staleMs)) {
      throw httpError('Refund approval already in progress', 409);
    }
  } else {
    throw httpError('Refund must be REQUESTED before approval', 400);
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || token === 'your_bot_token_here') {
    throw httpError('Telegram bot token not configured', 503);
  }

  const recoveringStale = existing.refundStatus === 'PROCESSING';

  // Atomic claim: REQUESTED, or stale PROCESSING (crash recovery).
  const payment = await Payment.findOneAndUpdate(
    {
      _id: paymentId,
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      $or: [
        { refundStatus: 'REQUESTED' },
        {
          refundStatus: 'PROCESSING',
          $or: [
            { refundProcessingStartedAt: { $lte: staleCutoff } },
            { refundProcessingStartedAt: null, updatedAt: { $lte: staleCutoff } },
            {
              refundProcessingStartedAt: { $exists: false },
              updatedAt: { $lte: staleCutoff }
            }
          ]
        }
      ]
    },
    {
      $set: {
        refundStatus: 'PROCESSING',
        refundProcessingStartedAt: now,
        refundApprovedBy: actor ? String(actor) : null,
        updatedAt: now
      },
      $push: {
        refundLog: {
          action: recoveringStale ? 'stale_processing_recovery' : 'approve_claim',
          actor: actor ? String(actor) : null,
          detail: recoveringStale
            ? `Recovered stale PROCESSING claim (older than ${staleMs}ms); calling Telegram`
            : 'Atomic claim PROCESSING; calling Telegram',
          at: now
        }
      }
    },
    { new: true }
  );

  if (!payment) {
    const raced = await Payment.findById(paymentId);
    if (raced && (raced.status === 'REFUNDED' || raced.refundStatus === 'EXECUTED')) {
      return serializeRefund(raced);
    }
    if (raced && raced.refundStatus === 'PROCESSING') {
      throw httpError('Refund approval already in progress', 409);
    }
    throw httpError('Refund must be REQUESTED before approval', 400);
  }

  const refundFn =
    options.refundStarPaymentFn ||
    (async () => {
      const response = await fetch(`https://api.telegram.org/bot${token}/refundStarPayment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: Number(payment.userId),
          telegram_payment_charge_id: payment.telegramPaymentChargeId
        })
      });
      const data = await response.json();
      if (!data.ok) {
        const err = httpError(data.description || 'refundStarPayment failed', 502);
        err.telegramDescription = data.description;
        err.telegramErrorCode = data.error_code;
        throw err;
      }
      return data;
    });

  let telegramAlreadyRefunded = false;
  try {
    await refundFn({
      userId: payment.userId,
      telegramPaymentChargeId: payment.telegramPaymentChargeId
    });
  } catch (error) {
    if (isAlreadyRefundedTelegramError(error)) {
      telegramAlreadyRefunded = true;
      pushLog(
        payment,
        'telegram_already_refunded',
        actor,
        error.message || 'Telegram reported charge already refunded'
      );
    } else {
      pushLog(payment, 'telegram_refund_failed', actor, error.message || 'refund failed');
      payment.refundStatus = 'REQUESTED';
      payment.refundProcessingStartedAt = null;
      await payment.save();
      throw error;
    }
  }

  const user = await User.findOne({ telegramId: String(payment.userId) });
  if (user) {
    const clampResult = await clampSubscriptionAfterRefund(user, payment, now);
    pushLog(
      payment,
      'clamp_subscription',
      actor,
      `Clamped ${clampResult.clampedMs}ms; expiresAt=${
        clampResult.expiresAt ? clampResult.expiresAt.toISOString() : 'null'
      }${clampResult.preservedFromOtherCharges ? '; other charges preserved' : ''}`
    );
    await user.save();
  }

  const shareResult = handleReferralShareOnRefund(payment, actor);

  payment.status = 'REFUNDED';
  payment.refundStatus = 'EXECUTED';
  payment.refundExecutedAt = now;
  payment.refundProcessingStartedAt = null;
  pushLog(
    payment,
    'execute',
    actor,
    `${telegramAlreadyRefunded ? 'Telegram already refunded; ' : ''}Refund executed` +
      `${shareResult.voided ? '; referral share voided' : ''}` +
      `${shareResult.settledWarning ? '; SETTLED referral share warning' : ''}`
  );
  await payment.save();

  return serializeRefund(payment);
}

export async function listStarsRefundCandidates() {
  const payments = await Payment.find({
    paymentKind: 'STARS_SUBSCRIPTION',
    status: { $in: ['CONFIRMED', 'REFUNDED'] },
    telegramPaymentChargeId: { $ne: null }
  })
    .sort({ confirmedAt: -1, createdAt: -1 })
    .limit(100)
    .lean();

  return payments.map(serializeRefund);
}

export function serializeRefund(payment) {
  const p = payment.toObject ? payment.toObject() : payment;
  const refundLog = p.refundLog || [];
  const settledReferralWarning = refundLog.some(
    (e) => e.action === 'settled_referral_share_warning'
  );
  const processingStale =
    p.refundStatus === 'PROCESSING' ? isRefundProcessingStale(p) : false;
  return {
    paymentId: String(p._id),
    userId: p.userId,
    status: p.status,
    starsAmount: p.starsAmount,
    telegramPaymentChargeId: p.telegramPaymentChargeId,
    confirmedAt: p.confirmedAt || null,
    subscriptionStartsAt: p.subscriptionStartsAt || null,
    subscriptionExpiresAt: p.subscriptionExpiresAt || null,
    entitlementStartsAt: p.entitlementStartsAt || null,
    entitlementEndsAt: p.entitlementEndsAt || null,
    referrerShareStars: p.referrerShareStars || 0,
    referrerShareStatus: p.referrerShareStatus || 'NONE',
    refundStatus: p.refundStatus || 'NONE',
    refundRequestedAt: p.refundRequestedAt || null,
    refundRequestedBy: p.refundRequestedBy || null,
    refundApprovedBy: p.refundApprovedBy || null,
    refundExecutedAt: p.refundExecutedAt || null,
    refundProcessingStartedAt: p.refundProcessingStartedAt || null,
    refundProcessingStale: processingStale,
    refundLog,
    settledReferralWarning,
    isAutoRenewInvoice: Boolean(p.isAutoRenewInvoice),
    isRecurring: Boolean(p.isRecurring)
  };
}
