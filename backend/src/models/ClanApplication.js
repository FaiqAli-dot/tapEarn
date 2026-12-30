import mongoose from 'mongoose';
import { CLAN_APPLICATION_STATUSES } from '../services/clanConstants.js';

const clanApplicationSchema = new mongoose.Schema({
  clanId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Clan',
    required: true,
    index: true
  },
  userId: { type: String, required: true, index: true },
  message: { type: String, default: '', trim: true, maxlength: 200 },
  status: {
    type: String,
    enum: CLAN_APPLICATION_STATUSES,
    default: 'PENDING',
    index: true
  },
  reviewedBy: { type: String, default: null },
  reviewedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

clanApplicationSchema.pre('save', function markUpdated(next) {
  this.updatedAt = new Date();
  next();
});

/** One pending application per user per clan. */
clanApplicationSchema.index(
  { clanId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'PENDING' },
    name: 'clan_application_pending_unique'
  }
);

const ClanApplication = mongoose.model('ClanApplication', clanApplicationSchema);

export default ClanApplication;
