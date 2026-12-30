import mongoose from 'mongoose';

export const POINT_TYPES = [
  'CLICK',
  'VIDEO',
  'SPONSORED_TASK',
  'DAILY_STREAK',
  'REFERRAL',
  'REFERRAL_MILESTONE',
  'LEADERBOARD_REWARD',
  'QUEST_REWARD',
  'QUEST_BONUS',
  'LEVEL_REWARD',
  'STREAK_MILESTONE',
  'LIFETIME_MILESTONE',
  'SEASON_REWARD',
  'BOSS_REWARD',
  'CLAN_QUEST_REWARD',
  'CLAN_CREATE_COST',
  'CLAN_CREATE_REFUND'
];

const pointTransactionSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  amount: { type: Number, required: true },
  type: { type: String, enum: POINT_TYPES, required: true },
  referenceId: { type: String, default: null },
  description: { type: String, default: '' },
  /**
   * Weekly-league season score bookkeeping (optional / backward-compatible).
   * seasonScoreApplied is set true only after a successful season score increment
   * (or after determining the tx is not season-eligible / zero score).
   */
  seasonScoreApplied: { type: Boolean, default: false },
  seasonScoreAmount: { type: Number, default: null },
  createdAt: { type: Date, default: Date.now }
});

// Prevent duplicate rewards for the same activity
pointTransactionSchema.index(
  { userId: 1, type: 1, referenceId: 1 },
  {
    unique: true,
    partialFilterExpression: { referenceId: { $type: 'string' } }
  }
);

const PointTransaction = mongoose.model('PointTransaction', pointTransactionSchema);

export default PointTransaction;
