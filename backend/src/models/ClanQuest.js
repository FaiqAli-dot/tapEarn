import mongoose from 'mongoose';

/**
 * Per-clan weekly quest progress + claim tracking.
 * Progress is aggregated from ClanMember week counters (server-side).
 * Rewards are granted idempotently via awardPoints referenceId.
 */
const clanQuestSchema = new mongoose.Schema({
  clanId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Clan',
    required: true,
    index: true
  },
  weekKey: { type: String, required: true, index: true },
  questId: { type: String, required: true },
  metric: {
    type: String,
    enum: ['TAPS', 'BOSS_DAMAGE', 'QUESTS_COMPLETED'],
    required: true
  },
  target: { type: Number, required: true, min: 1 },
  progress: { type: Number, default: 0, min: 0 },
  /** userIds that already claimed this week's quest reward. */
  claimedBy: { type: [String], default: [] },
  completedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

clanQuestSchema.pre('save', function markUpdated(next) {
  this.updatedAt = new Date();
  next();
});

clanQuestSchema.index(
  { clanId: 1, weekKey: 1, questId: 1 },
  { unique: true }
);

const ClanQuest = mongoose.model('ClanQuest', clanQuestSchema);

export default ClanQuest;
