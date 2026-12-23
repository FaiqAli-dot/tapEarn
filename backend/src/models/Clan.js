import mongoose from 'mongoose';
import {
  CLAN_COLORS,
  CLAN_EMBLEMS,
  CLAN_JOIN_MODES,
  CLAN_MEMBER_CAP,
  CLAN_STATUSES
} from '../services/clanConstants.js';

const colorIds = CLAN_COLORS.map((c) => c.id);

const clanSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  /** Short uppercase unique tag (e.g. YRZ). */
  tag: { type: String, required: true, uppercase: true, trim: true },
  emblem: {
    type: String,
    enum: CLAN_EMBLEMS,
    default: 'shield'
  },
  colorId: {
    type: String,
    enum: colorIds,
    default: colorIds[0]
  },
  description: { type: String, default: '', trim: true },
  joinMode: {
    type: String,
    enum: CLAN_JOIN_MODES,
    default: 'INVITE_ONLY'
  },
  /** Unique invite code for direct join / invite links. */
  inviteCode: { type: String, required: true, unique: true, index: true },
  memberCount: { type: Number, default: 1, min: 0, max: CLAN_MEMBER_CAP },
  memberCap: { type: Number, default: CLAN_MEMBER_CAP },
  status: {
    type: String,
    enum: CLAN_STATUSES,
    default: 'ACTIVE',
    index: true
  },
  createdBy: { type: String, required: true, index: true },
  leaderUserId: { type: String, required: true, index: true },
  disbandedAt: { type: Date, default: null },
  disbandedBy: { type: String, default: null },
  disbandReason: { type: String, default: null },
  /** Admin moderation audit trail (rename / disband). */
  auditLog: {
    type: [
      {
        action: { type: String, required: true },
        actor: { type: String, required: true },
        at: { type: Date, default: Date.now },
        detail: { type: String, default: '' }
      }
    ],
    default: []
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

clanSchema.pre('save', function markUpdated(next) {
  this.updatedAt = new Date();
  next();
});

clanSchema.index(
  { tag: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'ACTIVE' }
  }
);

clanSchema.index({ status: 1, memberCount: -1 });

const Clan = mongoose.model('Clan', clanSchema);

export default Clan;
