import mongoose from 'mongoose';
import { BOSS_STATUSES, BOSS_MILESTONE_PERCENTS } from '../constants/bossEvents.js';

const milestoneSchema = new mongoose.Schema(
  {
    percent: {
      type: Number,
      required: true,
      enum: BOSS_MILESTONE_PERCENTS
    },
    ypReward: { type: Number, required: true, min: 0 },
    reachedAt: { type: Date, default: null },
    /** Set when milestone YP settlement for this percent has completed. */
    settledAt: { type: Date, default: null }
  },
  { _id: false }
);

const topRewardSchema = new mongoose.Schema(
  {
    band: { type: String, required: true },
    badge: { type: String, default: null },
    frame: { type: String, default: null }
  },
  { _id: false }
);

const bossEventSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '', trim: true },
  maxHp: { type: Number, required: true, min: 1 },
  remainingHp: { type: Number, required: true, min: 0 },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  minContribution: { type: Number, default: 100, min: 0 },
  milestones: { type: [milestoneSchema], default: [] },
  topContributorRewards: { type: [topRewardSchema], default: [] },
  status: {
    type: String,
    enum: BOSS_STATUSES,
    default: 'SCHEDULED',
    index: true
  },
  defeatedAt: { type: Date, default: null },
  /** End-of-boss (top contributor) settlement completed. */
  settledAt: { type: Date, default: null },
  /** Crash-safe claim timestamp for end-of-boss settlement. */
  settlementClaimedAt: { type: Date, default: null },
  createdBy: { type: String, default: null },
  canceledBy: { type: String, default: null },
  canceledAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

bossEventSchema.index({ status: 1, startsAt: 1, endsAt: 1 });
bossEventSchema.index({ startsAt: 1, endsAt: 1 });

bossEventSchema.pre('save', function markUpdated(next) {
  this.updatedAt = new Date();
  next();
});

const BossEvent = mongoose.model('BossEvent', bossEventSchema);

export default BossEvent;
