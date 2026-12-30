import { CLAN_PROFANITY_TERMS } from './clanConstants.js';

function normalizeForFilter(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Returns true when text contains a blocked term (substring match on normalized form).
 */
export function containsProfanity(text) {
  const normalized = normalizeForFilter(text);
  if (!normalized) return false;
  return CLAN_PROFANITY_TERMS.some((term) => normalized.includes(term));
}

export function assertCleanText(text, fieldName = 'text') {
  if (containsProfanity(text)) {
    const err = new Error(`${fieldName} contains prohibited language`);
    err.status = 400;
    err.code = 'PROFANITY';
    throw err;
  }
}
