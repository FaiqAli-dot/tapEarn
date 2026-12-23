import mongoose from 'mongoose';
import { LEAGUE_TIERS, SEASON_STATUSES } from '../constants/leagues.js';

const cohortFillSchema = new mongoose.Schema(
  {
    index: { type: Number, default: 0 },
    count: { type: Number, default: 0 }
  },
  { _id: false }
);

export function defaultCohortFill() {
  return Object.fromEntries(LEAGUE_TIERS.map((tier) => [tier, { index: 0, count: 0 }]));
}

const seasonSchema = new mongoose.Schema({
  /** Deterministic Monday-UTC date key, e.g. 2026-03-23 */
  seasonKey: { type: String, required: true, unique: true, index: true },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true, index: true },
  status: {
    type: String,
    enum: SEASON_STATUSES,
    default: 'ACTIVE',
    index: true
  },
  /** Per-tier open cohort fill counters for atomic assignment. */
  cohortFill: {
    BRONZE: { type: cohortFillSchema, default: () => ({ index: 0, count: 0 }) },
    SILVER: { type: cohortFillSchema, default: () => ({ index: 0, count: 0 }) },
    GOLD: { type: cohortFillSchema, default: () => ({ index: 0, count: 0 }) },
    PLATINUM: { type: cohortFillSchema, default: () => ({ index: 0, count: 0 }) },
    DIAMOND: { type: cohortFillSchema, default: () => ({ index: 0, count: 0 }) }
  },
  rolledOverAt: { type: Date, default: null },
  /** When ROLLING_OVER was claimed; used for stale-reclaim safety. */
  rolloverClaimedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

seasonSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  if (!this.cohortFill || typeof this.cohortFill !== 'object') {
    this.cohortFill = defaultCohortFill();
  }
  next();
});

seasonSchema.index({ status: 1, endsAt: 1 });

const Season = mongoose.model('Season', seasonSchema);

export default Season;
