import mongoose from 'mongoose';
import { CLAN_MEMBER_STATUSES, CLAN_ROLES } from '../services/clanConstants.js';

const clanMemberSchema = new mongoose.Schema({
  clanId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Clan',
    required: true,
    index: true
  },
  userId: { type: String, required: true, index: true },
  role: {
    type: String,
    enum: CLAN_ROLES,
    default: 'MEMBER'
  },
  status: {
    type: String,
    enum: CLAN_MEMBER_STATUSES,
    default: 'ACTIVE',
    index: true
  },
  joinedAt: { type: Date, default: Date.now },
  leftAt: { type: Date, default: null },
  /** Weekly activity counters keyed by Monday-UTC week (server-tracked). */
  weekKey: { type: String, default: null },
  weekTaps: { type: Number, default: 0, min: 0 },
  weekBossDamage: { type: Number, default: 0, min: 0 },
  weekQuestsCompleted: { type: Number, default: 0, min: 0 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

clanMemberSchema.pre('save', function markUpdated(next) {
  this.updatedAt = new Date();
  next();
});

/** One active clan membership per user. */
clanMemberSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'ACTIVE' },
    name: 'clan_member_active_user_unique'
  }
);

clanMemberSchema.index({ clanId: 1, status: 1, joinedAt: 1 });
clanMemberSchema.index({ clanId: 1, userId: 1 });

const ClanMember = mongoose.model('ClanMember', clanMemberSchema);

export default ClanMember;
