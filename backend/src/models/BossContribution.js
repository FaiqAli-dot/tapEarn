import mongoose from 'mongoose';

const bossContributionSchema = new mongoose.Schema({
  bossEventId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'BossEvent',
    required: true,
    index: true
  },
  userId: { type: String, required: true, index: true },
  damage: { type: Number, default: 0, min: 0 },
  tapCount: { type: Number, default: 0, min: 0 },
  lastTapAt: { type: Date, default: null },
  /** Milestone percents for which YP was already granted (e.g. [25, 50]). */
  milestoneRewardsGranted: { type: [Number], default: [] },
  topRewardGranted: { type: Boolean, default: false },
  rewardBadge: { type: String, default: null },
  rewardFrame: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

bossContributionSchema.index(
  { bossEventId: 1, userId: 1 },
  { unique: true }
);

bossContributionSchema.index({ bossEventId: 1, damage: -1, lastTapAt: 1, userId: 1 });

bossContributionSchema.pre('save', function markUpdated(next) {
  this.updatedAt = new Date();
  next();
});

const BossContribution = mongoose.model('BossContribution', bossContributionSchema);

export default BossContribution;
