import User from '../models/User.js';
import { POINT_SOURCES } from '../constants/leagues.js';
import { awardPoints } from './pointsService.js';
import { onTaps, onPointsEarned } from './questService.js';
import { maybeCreditActiveReferral } from './referralMilestoneService.js';
import { attachBossToTapResult } from './bossDamageService.js';
import { bossEventsEnabled } from './bossEventService.js';
import { recordClanActivity } from './clanQuestService.js';
import { clansEnabled } from './clanService.js';

const MAX_TAPS_PER_REQUEST = 100;
// Per-request (100) and per-minute (600) budgets are the enforced rate limits.
// MIN_TAP_INTERVAL_MS was previously exported but never enforced — deleted (QA-FINDING-P3-MIN-TAP-INTERVAL).
const MAX_TAPS_PER_MINUTE = 600;

const recentTapTimestamps = new Map();

function getTapHistory(telegramId) {
  if (!recentTapTimestamps.has(telegramId)) {
    recentTapTimestamps.set(telegramId, []);
  }
  return recentTapTimestamps.get(telegramId);
}

function pruneTapHistory(history, now) {
  const oneMinuteAgo = now - 60_000;
  while (history.length && history[0] < oneMinuteAgo) {
    history.shift();
  }
}

export function validateTapRate(telegramId, tapCount) {
  if (!Number.isInteger(tapCount) || tapCount < 0) {
    return {
      ok: false,
      error: 'Valid tap count is required',
      allowedTaps: 0
    };
  }

  const now = Date.now();
  const history = getTapHistory(telegramId);
  pruneTapHistory(history, now);

  if (tapCount > MAX_TAPS_PER_REQUEST) {
    return {
      ok: false,
      error: `Maximum ${MAX_TAPS_PER_REQUEST} taps per request`,
      allowedTaps: 0
    };
  }

  const tapsInLastMinute = history.length;
  const remainingMinuteBudget = Math.max(0, MAX_TAPS_PER_MINUTE - tapsInLastMinute);

  if (remainingMinuteBudget <= 0) {
    return {
      ok: false,
      error: 'Tap rate limit exceeded',
      allowedTaps: 0
    };
  }

  const allowedTaps = Math.min(tapCount, remainingMinuteBudget);
  return { ok: true, allowedTaps };
}

export function recordTapActivity(telegramId, tapCount) {
  const now = Date.now();
  const history = getTapHistory(telegramId);
  for (let i = 0; i < tapCount; i += 1) {
    history.push(now);
  }
  pruneTapHistory(history, now);
}

export async function processSingleTap(telegramId) {
  const rateCheck = validateTapRate(telegramId, 1);
  if (!rateCheck.ok) {
    throw new Error(rateCheck.error);
  }

  const user = await User.findOne({ telegramId });
  if (!user) throw new Error('User not found');

  if (!user.useEnergy(1)) {
    throw new Error('Not enough energy');
  }

  const baseTapPower = Number(user.tapPower) || 1;
  const pointsEarned = user.effectiveTapPower();
  user.totalTaps += 1;
  await user.save();

  recordTapActivity(telegramId, 1);

  const result = await awardPoints(telegramId, pointsEarned, 'CLICK', {
    referenceId: `tap-${user.totalTaps}`,
    description: 'Single tap',
    source: POINT_SOURCES.TAP,
    // League score excludes member 2× tap multiplier (cosmetic-only advantage).
    scoreAmount: baseTapPower
  });

  await onTaps(telegramId, 1);
  await onPointsEarned(telegramId, pointsEarned);
  await maybeCreditActiveReferral(telegramId);
  if (clansEnabled()) {
    // Fire-and-forget — do not block tap latency on clan quest bookkeeping.
    void recordClanActivity(telegramId, { taps: 1 }).catch((err) => {
      console.error('Clan tap activity failed:', err?.message || err);
    });
  }

  // Member 2× tap power applies to boss damage; energy already gated above.
  const boss = bossEventsEnabled()
    ? await attachBossToTapResult(telegramId, pointsEarned, 1)
    : null;

  const refreshed = await User.findOne({ telegramId });

  return {
    points: result.points,
    energy: refreshed.energy,
    totalTaps: refreshed.totalTaps,
    pointsEarned,
    duplicate: result.duplicate,
    boss
  };
}

export async function processTapBatch(telegramId, requestedTapCount) {
  if (!Number.isInteger(requestedTapCount) || requestedTapCount < 0) {
    throw new Error('Invalid tap count');
  }
  if (requestedTapCount === 0) {
    const user = await User.findOne({ telegramId });
    if (!user) throw new Error('User not found');
    const boss = bossEventsEnabled()
      ? await attachBossToTapResult(telegramId, 0, 0)
      : null;
    return {
      points: user.points,
      energy: user.calculateCurrentEnergy(),
      totalTaps: user.totalTaps,
      pointsEarned: 0,
      syncedTaps: 0,
      boss
    };
  }

  const rateCheck = validateTapRate(telegramId, requestedTapCount);
  if (!rateCheck.ok && rateCheck.allowedTaps === 0) {
    throw new Error(rateCheck.error);
  }

  let tapCount = rateCheck.allowedTaps;

  const user = await User.findOne({ telegramId });
  if (!user) throw new Error('User not found');

  const energyCap = user.effectiveMaxEnergy();
  if (tapCount > energyCap) {
    tapCount = energyCap;
  }

  const currentEnergy = user.calculateCurrentEnergy();
  if (tapCount > currentEnergy) {
    tapCount = currentEnergy;
  }

  if (tapCount <= 0) {
    throw new Error('Not enough energy');
  }

  if (!user.useEnergy(tapCount)) {
    throw new Error('Not enough energy');
  }

  const baseTapPower = Number(user.tapPower) || 1;
  const pointsEarned = tapCount * user.effectiveTapPower();
  const startTaps = user.totalTaps;
  user.totalTaps += tapCount;
  await user.save();

  recordTapActivity(telegramId, tapCount);

  await awardPoints(telegramId, pointsEarned, 'CLICK', {
    referenceId: `sync-${startTaps + 1}-${tapCount}`,
    description: `Synced ${tapCount} taps`,
    source: POINT_SOURCES.TAP,
    // League score excludes member 2× tap multiplier (cosmetic-only advantage).
    scoreAmount: tapCount * baseTapPower
  });

  await onTaps(telegramId, tapCount);
  await onPointsEarned(telegramId, pointsEarned);
  await maybeCreditActiveReferral(telegramId);
  if (clansEnabled()) {
    // Fire-and-forget — do not block tap latency on clan quest bookkeeping.
    void recordClanActivity(telegramId, { taps: tapCount }).catch((err) => {
      console.error('Clan tap activity failed:', err?.message || err);
    });
  }

  // Damage = effectiveTapPower (member 2×) × validated taps; energy already gated.
  const perTapDamage = user.effectiveTapPower();
  const boss = bossEventsEnabled()
    ? await attachBossToTapResult(telegramId, perTapDamage, tapCount)
    : null;

  const refreshed = await User.findOne({ telegramId });

  return {
    points: refreshed.points,
    energy: refreshed.energy,
    totalTaps: refreshed.totalTaps,
    pointsEarned,
    syncedTaps: tapCount,
    boss
  };
}

export function resetTapRateLimits() {
  recentTapTimestamps.clear();
}

export { MAX_TAPS_PER_REQUEST, MAX_TAPS_PER_MINUTE };
