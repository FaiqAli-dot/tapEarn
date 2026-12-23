import mongoose from 'mongoose';

const clanReportSchema = new mongoose.Schema({
  clanId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Clan',
    required: true,
    index: true
  },
  reporterUserId: { type: String, required: true, index: true },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  detail: { type: String, default: '', trim: true, maxlength: 1000 },
  status: {
    type: String,
    enum: ['OPEN', 'REVIEWED', 'DISMISSED'],
    default: 'OPEN',
    index: true
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

clanReportSchema.pre('save', function markUpdated(next) {
  this.updatedAt = new Date();
  next();
});

/** One open report per reporter per clan (spam / dedupe). */
clanReportSchema.index(
  { clanId: 1, reporterUserId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'OPEN' },
    name: 'clan_report_open_unique'
  }
);

const ClanReport = mongoose.model('ClanReport', clanReportSchema);

export default ClanReport;
