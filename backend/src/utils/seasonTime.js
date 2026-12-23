/**
 * Weekly seasons: Monday 00:00:00.000 UTC → following Monday 00:00:00.000 UTC.
 * Season key is the Monday date (YYYY-MM-DD) for deterministic uniqueness.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/**
 * @param {Date|number|string} [at]
 * @returns {{ seasonKey: string, startsAt: Date, endsAt: Date }}
 */
export function getSeasonBounds(at = new Date()) {
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid date for season bounds');
  }

  const day = d.getUTCDay(); // 0=Sun … 6=Sat
  const daysFromMonday = (day + 6) % 7; // Mon=0 … Sun=6
  const startsAt = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysFromMonday, 0, 0, 0, 0)
  );
  const endsAt = new Date(startsAt.getTime() + WEEK_MS);
  const seasonKey = startsAt.toISOString().slice(0, 10);

  return { seasonKey, startsAt, endsAt };
}

/**
 * Previous week's Monday key relative to `at` (or to a known season start).
 */
export function getPreviousSeasonKey(at = new Date()) {
  const { startsAt } = getSeasonBounds(at);
  const prev = new Date(startsAt.getTime() - WEEK_MS);
  return getSeasonBounds(prev).seasonKey;
}

export function remainingMsUntil(endsAt, now = new Date()) {
  return Math.max(0, new Date(endsAt).getTime() - now.getTime());
}

export { DAY_MS, WEEK_MS };
