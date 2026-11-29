import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { starsPrice, STARS_SUBSCRIPTION_DAYS } from './subscriptionPerk.js';

const DURATION_MS = STARS_SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000;

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export async function createStarsInvoice(telegramId) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || token === 'your_bot_token_here') {
    throw httpError('Stars checkout is not configured on this server', 503);
  }

  const user = await User.findOne({ telegramId: String(telegramId) });
  if (!user) throw httpError('User not found', 404);

  const amount = starsPrice();
  const payment = await Payment.create({
    userId: String(telegramId),
    externalPaymentId: `stars-${telegramId}-${Date.now()}`,
    paymentKind: 'STARS_SUBSCRIPTION',
    status: 'PENDING',
    amount,
    currency: 'XTR',
    network: 'stars',
    starsAmount: amount
  });

  const response = await fetch(`https://api.telegram.org/bot${token}/createInvoiceLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'YORZA Monthly',
      description: '30 days: 2× tap power, 2,000 energy, and a subscriber badge',
      payload: String(payment._id),
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: 'YORZA Monthly', amount }]
    })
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
  return {
    invoiceLink: data.result,
    paymentId: String(payment._id),
    stars: amount
  };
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
    subscriptionExpiresAt: payment.subscriptionExpiresAt || null
  };
}

/**
 * pre_checkout_query. Amount and payer must match the pending invoice.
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
 * Activate only from Telegram successful_payment. Idempotent on charge id.
 */
export async function confirmStarsPayment(successfulPayment, fromId) {
  if (!successfulPayment || successfulPayment.currency !== 'XTR') return null;

  const payment = await Payment.findById(successfulPayment.invoice_payload).catch(() => null);
  if (!payment || payment.paymentKind !== 'STARS_SUBSCRIPTION') return null;
  if (String(payment.userId) !== String(fromId)) return null;
  if (Number(successfulPayment.total_amount) !== Number(payment.starsAmount || payment.amount)) {
    return null;
  }

  const chargeId = successfulPayment.telegram_payment_charge_id;
  if (payment.status === 'CONFIRMED' && payment.telegramPaymentChargeId === chargeId) {
    return payment;
  }
  if (payment.status === 'CONFIRMED') return payment;

  const user = await User.findOne({ telegramId: String(fromId) });
  if (!user) return null;

  const now = new Date();
  const currentExpiry = user.tonSubscriptionExpiresAt ? new Date(user.tonSubscriptionExpiresAt) : null;
  const base = currentExpiry && currentExpiry > now ? currentExpiry : now;
  const expires = new Date(base.getTime() + DURATION_MS);

  user.tonSubscriptionActive = true;
  user.tonSubscriptionExpiresAt = expires;
  if (!user.tonSubscriptionActivatedAt) user.tonSubscriptionActivatedAt = now;
  user.tonSubscriptionLastPaymentId = payment._id;

  payment.referrerShareStars = 0;
  payment.referrerShareStatus = 'NONE';
  if (!user.tonFirstCommissionConsumed && user.referrerId) {
    const referrer = await User.findOne({ telegramId: user.referrerId });
    user.tonFirstCommissionConsumed = true;
    if (referrer?.walletVerified && referrer.walletAddress) {
      payment.referrerShareStars = Math.floor(Number(payment.starsAmount || payment.amount) / 2);
      payment.referrerShareStatus = 'PENDING';
      payment.referrerId = referrer.telegramId;
    }
  }

  payment.status = 'CONFIRMED';
  payment.telegramPaymentChargeId = chargeId;
  payment.confirmedAt = now;
  payment.subscriptionStartsAt = now;
  payment.subscriptionExpiresAt = expires;
  payment.isFirstPayment = payment.referrerShareStars > 0;

  await user.save();
  await payment.save();
  return payment;
}
