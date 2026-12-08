import Payment from '../models/Payment.js';
import User from '../models/User.js';

const DEFAULT_LIMIT = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 20;

/**
 * Public treasury wallet for affiliate trust / legal disclosure.
 * Prefer PUBLIC_TON_TREASURY_ADDRESS so testnet tooling addresses stay private.
 */
export function getPublicTreasuryAddress() {
  const raw =
    process.env.PUBLIC_TON_TREASURY_ADDRESS ||
    process.env.YORZA_PUBLIC_TREASURY_ADDRESS ||
    '';
  const addr = typeof raw === 'string' ? raw.trim() : '';
  return addr || null;
}

/**
 * Tonviewer explorer URLs for public settlement proof (mainnet by default).
 * Override with PUBLIC_TONVIEWER_BASE (e.g. https://testnet.tonviewer.com).
 */
export function getPublicTonviewerBase() {
  const raw = process.env.PUBLIC_TONVIEWER_BASE || 'https://tonviewer.com';
  return String(raw).replace(/\/+$/, '');
}

export function tonviewerTxUrl(txHash, base = getPublicTonviewerBase()) {
  if (!txHash) return null;
  return `${base}/transaction/${encodeURIComponent(String(txHash).trim())}`;
}

export function tonviewerAddressUrl(address, base = getPublicTonviewerBase()) {
  if (!address) return null;
  return `${base}/${encodeURIComponent(String(address).trim())}`;
}

/** Mask a TON wallet for public display: EQAb…wxyz */
export function maskWalletAddress(address) {
  if (!address || typeof address !== 'string') return null;
  const trimmed = address.trim();
  if (trimmed.length < 10) return `${trimmed.slice(0, 2)}…`;
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

export function parseSettledPayoutsLimit(raw) {
  const n = Number.parseInt(String(raw ?? DEFAULT_LIMIT), 10);
  if (!Number.isFinite(n)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, n));
}

/**
 * Last N settled Stars→TON referral payouts for the public verified feed.
 * Omits telegram ids, usernames, and referred-user ids.
 */
export async function listPublicSettledReferralPayouts(limit = DEFAULT_LIMIT) {
  const safeLimit = parseSettledPayoutsLimit(limit);

  const payments = await Payment.find({
    paymentKind: 'STARS_SUBSCRIPTION',
    referrerShareStatus: 'SETTLED',
    settlementTxHash: { $nin: [null, ''] },
    referrerShareStars: { $gt: 0 }
  })
    .sort({ settledAt: -1, confirmedAt: -1, createdAt: -1 })
    .limit(safeLimit)
    .lean();

  const referrerIds = [
    ...new Set(payments.map((p) => p.referrerId).filter(Boolean).map(String))
  ];
  const referrers = referrerIds.length
    ? await User.find({ telegramId: { $in: referrerIds } })
        .select('telegramId walletAddress walletVerified')
        .lean()
    : [];
  const byId = new Map(referrers.map((u) => [String(u.telegramId), u]));

  return payments.map((payment) => {
    const referrer = payment.referrerId ? byId.get(String(payment.referrerId)) : null;
    const wallet =
      referrer?.walletVerified && referrer?.walletAddress
        ? referrer.walletAddress
        : null;
    const txHash = String(payment.settlementTxHash).trim();
    const stars = Number(payment.referrerShareStars) || 50;

    return {
      maskedWallet: maskWalletAddress(wallet) || 'Wallet…****',
      referrerShareStars: stars,
      amountLabel: `${stars} Stars in TON`,
      settlementTxHash: txHash,
      explorerUrl: tonviewerTxUrl(txHash),
      settledAt: payment.settledAt || payment.confirmedAt || null
    };
  });
}

export async function getPublicAffiliateTrustPayload(limit = DEFAULT_LIMIT) {
  const treasuryAddress = getPublicTreasuryAddress();
  const settledPayouts = await listPublicSettledReferralPayouts(limit);

  return {
    treasuryAddress,
    treasuryExplorerUrl: treasuryAddress
      ? tonviewerAddressUrl(treasuryAddress)
      : null,
    settledPayouts,
    settledPayoutsLimit: parseSettledPayoutsLimit(limit)
  };
}
