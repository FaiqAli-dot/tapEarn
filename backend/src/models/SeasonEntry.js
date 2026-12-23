import mongoose from 'mongoose';
import { LEAGUE_TIERS, SEASON_OUTCOMES } from '../constants/leagues.js';

const seasonEntrySchema = new mongoose.Schema({
  seasonId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Season',
    required: true,
    index: true
  },
  seasonKey: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  tier: {
    type: String,
    enum: LEAGUE_TIERS,
    required: true,
    default: 'BRONZE'
  },
  /** Zero-based cohort index within (seasonId, tier). */
  cohortIndex: { type: Number, required: true, default: 0 },
  score: { type: Number, default: 0 },
  /** First time season-eligible YP was credited this season (tie-break). */
  firstScoreAt: { type: Date, default: null },
  joinedAt: { type: Date, default: Date.now },
  /** Finalized on rollover (1-based within cohort). */
  rank: { type: Number, default: null },
  outcome: {
    type: String,
    enum: SEASON_OUTCOMES,
    default: undefined
  },
  rewardGranted: { type: Boolean, default: false },
  rewardTransactionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PointTransaction',
    default: null
  },
  rewardBadge: { type: String, default: null },
  rewardFrame: { type: String, default: null },
  rewardYp: { type: Number, default: 0 },
  /** True when member cosmetic variant was applied (no YP/score advantage). */
  isMemberCosmetic: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

seasonEntrySchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

seasonEntrySchema.index({ seasonId: 1, userId: 1 }, { unique: true });
seasonEntrySchema.index({ seasonId: 1, tier: 1, cohortIndex: 1, score: -1 });
seasonEntrySchema.index({ userId: 1, seasonKey: -1 });

const SeasonEntry = mongoose.model('SeasonEntry', seasonEntrySchema);

export default SeasonEntry;
