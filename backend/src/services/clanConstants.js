/**
 * Phase 3 — Clans (shared constants).
 * YP costs/rewards are closed-loop gameplay points (not cash/token/redeemable).
 */

export const CLAN_MEMBER_CAP = 30;

/**
 * YP cost for non-Stars members creating a clan (Stars members create free).
 * Owner-confirmed: 10,000 YP (was 50,000).
 */
export const CLAN_CREATE_YP_COST = 10_000;

/** 24-hour leave cooldown before re-join / create. */
export const CLAN_LEAVE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * Minimum personal contribution (~1% of each quest target) required to claim.
 * Blocks zero-contribution / late-joiner farming of already-complete clan quests.
 */
export const CLAN_QUEST_MIN_PERSONAL_BY_METRIC = {
  TAPS: 50,
  BOSS_DAMAGE: 25,
  QUESTS_COMPLETED: 1
};

export function minPersonalContribution(metric) {
  return CLAN_QUEST_MIN_PERSONAL_BY_METRIC[metric] ?? 1;
}

export const CLAN_ROLES = ['LEADER', 'OFFICER', 'MEMBER'];

export const CLAN_ROLE_RANK = {
  LEADER: 3,
  OFFICER: 2,
  MEMBER: 1
};

export const CLAN_JOIN_MODES = ['INVITE_ONLY', 'OPEN_APPLICATION'];

export const CLAN_STATUSES = ['ACTIVE', 'DISBANDED'];

export const CLAN_MEMBER_STATUSES = ['ACTIVE', 'LEFT', 'KICKED'];

export const CLAN_APPLICATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

/** Preset emblems (client picks an id; no custom uploads). */
export const CLAN_EMBLEMS = [
  'shield',
  'sword',
  'crown',
  'flame',
  'star',
  'wolf',
  'eagle',
  'dragon'
];

/** Preset color pairs [primary, secondary] hex. */
export const CLAN_COLORS = [
  { id: 'gold-night', primary: '#e8c547', secondary: '#1a1a1a' },
  { id: 'crimson-ink', primary: '#c23b3b', secondary: '#0f0f0f' },
  { id: 'azure-depth', primary: '#3b82f6', secondary: '#0b1220' },
  { id: 'emerald-grove', primary: '#22c55e', secondary: '#0a1610' },
  { id: 'violet-dusk', primary: '#a78bfa', secondary: '#140f1f' },
  { id: 'amber-forge', primary: '#f59e0b', secondary: '#1a1208' }
];

export const TAG_MIN_LEN = 2;
export const TAG_MAX_LEN = 5;
export const NAME_MIN_LEN = 3;
export const NAME_MAX_LEN = 24;
export const DESCRIPTION_MAX_LEN = 160;

/**
 * Weekly clan quest definitions (collective targets, Monday-UTC week key).
 * Progress is server-tracked only — never client-asserted.
 */
export const CLAN_QUEST_DEFS = [
  {
    questId: 'weekly-taps',
    title: 'Clan Tap Surge',
    description: 'Clan members combine for 5,000 taps this week.',
    metric: 'TAPS',
    target: 5000,
    ypReward: 200,
    cosmeticId: 'clan-quest-taps'
  },
  {
    questId: 'weekly-boss',
    title: 'Boss Assault',
    description: 'Deal 2,500 boss damage across the clan this week.',
    metric: 'BOSS_DAMAGE',
    target: 2500,
    ypReward: 250,
    cosmeticId: 'clan-quest-boss'
  },
  {
    questId: 'weekly-quests',
    title: 'Quest Collective',
    description: 'Complete 40 daily quests as a clan this week.',
    metric: 'QUESTS_COMPLETED',
    target: 40,
    ypReward: 150,
    cosmeticId: 'clan-quest-daily'
  }
];

/** Lightweight in-repo profanity denylist (name / tag / description). */
export const CLAN_PROFANITY_TERMS = [
  'fuck',
  'fck',
  'fuk',
  'shit',
  'sht',
  'asshole',
  'bitch',
  'cunt',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'whore',
  'slut',
  'dick',
  'cock',
  'pussy',
  'bastard',
  'motherfucker',
  'bullshit'
];
