import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { isFeatureEnabled } from '../config/featureFlags.js';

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

/**
 * Clamp user membership by remaining time covered by the refunded charge.
 * Subtracts overlap between [now, user.expiresAt] and the payment period.
 */
export function clampSubscriptionAfterRefund(user, payment, now = new Date()) {
  if (!user?.tonSubscriptionExpiresAt) {
    user.tonSubscriptionActive = false;
    return { clampedMs: 0, expiresAt: null };
  }

  const periodStart = payment.subscriptionStartsAt
    ? new Date(payment.subscriptionStartsAt)
    : payment.confirmedAt
      ? new Date(payment.confirmedAt)
      : now;
  const periodEnd = payment.subscriptionExpiresAt
    ? new Date(payment.subscriptionExpiresAt)
    : new Date(periodStart.getTime() + 30 * 24 * 60 * 60 * 1000);

  const userExpiry = new Date(user.tonSubscriptionExpiresAt);
  const overlapStart = Math.max(now.getTime(), periodStart.getTime());
  const overlapEnd = Math.min(userExpiry.getTime(), periodEnd.getTime());
  const clampedMs = Math.max(0, overlapEnd - overlapStart);

  const nextExpiry = new Date(userExpiry.getTime() - clampedMs);
  user.tonSubscriptionExpiresAt = nextExpiry;
  if (nextExpiry.getTime() <= now.getTime()) {
    user.tonSubscriptionActive = false;
    user.starsAutoRenewActive = false;
  }

  return { clampedMs, expiresAt: user.tonSubscriptionExpiresAt };
}

export function voidPendingReferralShare(payment, actor) {
  if (payment.referrerShareStatus === 'PENDING' && Number(payment.referrerShareStars) > 0) {
    payment.referrerShareStatus = 'VOIDED';
    pushLog(
      payment,
      'void_referral_share',
      actor,
      `Voided PENDING ${payment.referrerShareStars} Stars referral share`
    );
    return true;
  }
  return false;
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
  if (payment.refundStatus === 'REQUESTED' || payment.refundStatus === 'APPROVED') {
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
 * Admin-approved refund: call Telegram refundStarPayment, clamp entitlement,
 * void PENDING referral share.
 */
export async function approveAndExecuteStarsRefund(paymentId, actor, options = {}) {
  if (!isFeatureEnabled('FEATURE_STARS_REFUND')) {
    throw httpError('Stars refunds are disabled', 503);
  }

  const payment = await Payment.findById(paymentId);
  if (!payment || payment.paymentKind !== 'STARS_SUBSCRIPTION') {
    throw httpError('Payment not found', 404);
  }
  if (payment.status === 'REFUNDED' || payment.refundStatus === 'EXECUTED') {
    return serializeRefund(payment);
  }
  if (payment.status !== 'CONFIRMED') {
    throw httpError('Only confirmed Stars payments can be refunded', 400);
  }
  if (!payment.telegramPaymentChargeId) {
    throw httpError('Payment has no Telegram charge id', 400);
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || token === 'your_bot_token_here') {
    throw httpError('Telegram bot token not configured', 503);
  }

  payment.refundStatus = 'APPROVED';
  payment.refundApprovedBy = actor ? String(actor) : null;
  pushLog(payment, 'approve', actor, 'Refund approved; calling Telegram');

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
        throw httpError(data.description || 'refundStarPayment failed', 502);
      }
      return data;
    });

  try {
    await refundFn({
      userId: payment.userId,
      telegramPaymentChargeId: payment.telegramPaymentChargeId
    });
  } catch (error) {
    pushLog(payment, 'telegram_refund_failed', actor, error.message || 'refund failed');
    await payment.save();
    throw error;
  }

  const user = await User.findOne({ telegramId: String(payment.userId) });
  let clampResult = null;
  if (user) {
    clampResult = clampSubscriptionAfterRefund(user, payment);
    pushLog(
      payment,
      'clamp_subscription',
      actor,
      `Clamped ${clampResult.clampedMs}ms; expiresAt=${
        clampResult.expiresAt ? clampResult.expiresAt.toISOString() : 'null'
      }`
    );
    await user.save();
  }

  const voided = voidPendingReferralShare(payment, actor);

  payment.status = 'REFUNDED';
  payment.refundStatus = 'EXECUTED';
  payment.refundExecutedAt = new Date();
  pushLog(
    payment,
    'execute',
    actor,
    `Telegram refund executed${voided ? '; referral share voided' : ''}`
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
  return {
    paymentId: String(p._id),
    userId: p.userId,
    status: p.status,
    starsAmount: p.starsAmount,
    telegramPaymentChargeId: p.telegramPaymentChargeId,
    confirmedAt: p.confirmedAt || null,
    subscriptionStartsAt: p.subscriptionStartsAt || null,
    subscriptionExpiresAt: p.subscriptionExpiresAt || null,
    referrerShareStars: p.referrerShareStars || 0,
    referrerShareStatus: p.referrerShareStatus || 'NONE',
    refundStatus: p.refundStatus || 'NONE',
    refundRequestedAt: p.refundRequestedAt || null,
    refundRequestedBy: p.refundRequestedBy || null,
    refundApprovedBy: p.refundApprovedBy || null,
    refundExecutedAt: p.refundExecutedAt || null,
    refundLog: p.refundLog || [],
    isAutoRenewInvoice: Boolean(p.isAutoRenewInvoice),
    isRecurring: Boolean(p.isRecurring)
  };
}
