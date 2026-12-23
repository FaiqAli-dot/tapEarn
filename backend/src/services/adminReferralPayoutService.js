import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { getTestnetExplorerTxUrl } from './tonChainService.js';

const FRAGMENT_HOLD_MS = 21 * 24 * 60 * 60 * 1000;

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function holdEndsAt(confirmedAt) {
  if (!confirmedAt) return null;
  return new Date(new Date(confirmedAt).getTime() + FRAGMENT_HOLD_MS);
}

function isCleared21Days(confirmedAt, now = new Date()) {
  const ends = holdEndsAt(confirmedAt);
  if (!ends) return false;
  return now.getTime() >= ends.getTime();
}

/**
 * Serialize a Stars referral payout row for admin panel / invite history.
 */
export function serializeStarsReferralPayout(payment, referrer = null, now = new Date()) {
  const confirmedAt = payment.confirmedAt || null;
  const fragmentHoldEndsAt = holdEndsAt(confirmedAt);
  const status = payment.referrerShareStatus || 'NONE';
  const txHash = payment.settlementTxHash || null;

  return {
    paymentId: String(payment._id),
    confirmedAt,
    fragmentHoldEndsAt,
    isCleared21Days: isCleared21Days(confirmedAt, now),
    referrerTelegramId: payment.referrerId || referrer?.telegramId || null,
    referrerUsername: referrer?.username || null,
    referrerWalletAddress:
      referrer?.walletVerified && referrer?.walletAddress ? referrer.walletAddress : null,
    referrerShareStars: Number(payment.referrerShareStars) || 0,
    referrerShareStatus: status,
    settlementTxHash: txHash,
    settledAt: payment.settledAt || null,
    explorerUrl: txHash ? getTestnetExplorerTxUrl(txHash) : null,
    referredUserId: payment.userId || null
  };
}

export async function listStarsReferralPayouts() {
  const payments = await Payment.find({
    paymentKind: 'STARS_SUBSCRIPTION',
    referrerShareStars: { $gt: 0 },
    referrerShareStatus: { $in: ['PENDING', 'SETTLED'] }
  })
    .sort({ confirmedAt: -1, createdAt: -1 })
    .lean();

  const referrerIds = [
    ...new Set(payments.map((p) => p.referrerId).filter(Boolean).map(String))
  ];
  const referrers = referrerIds.length
    ? await User.find({ telegramId: { $in: referrerIds } })
        .select('telegramId username walletAddress walletVerified')
        .lean()
    : [];
  const byId = new Map(referrers.map((u) => [String(u.telegramId), u]));
  const now = new Date();

  return payments.map((p) =>
    serializeStarsReferralPayout(p, p.referrerId ? byId.get(String(p.referrerId)) : null, now)
  );
}

export async function settleStarsReferralPayout(paymentId, txHashRaw) {
  const txHash = typeof txHashRaw === 'string' ? txHashRaw.trim() : '';
  if (!txHash) {
    throw httpError('txHash is required', 400);
  }

  const payment = await Payment.findById(paymentId);
  if (!payment || payment.paymentKind !== 'STARS_SUBSCRIPTION') {
    throw httpError('Referral payout not found', 404);
  }
  if (!(Number(payment.referrerShareStars) > 0)) {
    throw httpError('Payment has no Stars referral share', 400);
  }
  if (payment.referrerShareStatus === 'SETTLED') {
    throw httpError('Referral payout already settled', 409);
  }
  if (payment.referrerShareStatus === 'VOIDED') {
    throw httpError('Referral payout was voided and cannot be settled', 409);
  }
  if (payment.referrerShareStatus !== 'PENDING') {
    throw httpError('Referral payout is not pending', 400);
  }

  payment.referrerShareStatus = 'SETTLED';
  payment.settlementTxHash = txHash;
  payment.settledAt = new Date();
  await payment.save();

  const referrer = payment.referrerId
    ? await User.findOne({ telegramId: String(payment.referrerId) })
        .select('telegramId username walletAddress walletVerified')
        .lean()
    : null;

  return serializeStarsReferralPayout(payment, referrer);
}

/**
 * Stars referral shares owed to this referrer (for invite payment history).
 */
export async function listStarsReferralPayoutsForReferrer(telegramId) {
  const payments = await Payment.find({
    paymentKind: 'STARS_SUBSCRIPTION',
    referrerId: String(telegramId),
    referrerShareStars: { $gt: 0 }
  })
    .sort({ confirmedAt: -1, createdAt: -1 })
    .limit(50)
    .lean();

  const now = new Date();
  return payments.map((p) => {
    const row = serializeStarsReferralPayout(p, null, now);
    return {
      id: row.paymentId,
      kind: 'STARS_REFERRAL',
      amountStars: row.referrerShareStars,
      status: row.referrerShareStatus,
      confirmedAt: row.confirmedAt,
      fragmentHoldEndsAt: row.fragmentHoldEndsAt,
      isCleared21Days: row.isCleared21Days,
      settlementTxHash: row.settlementTxHash,
      settledAt: row.settledAt,
      explorerUrl: row.explorerUrl,
      referredUserId: row.referredUserId,
      label:
        row.referrerShareStatus === 'SETTLED'
          ? '50 Stars settled'
          : '50 Stars owed (pending settlement)'
    };
  });
}
