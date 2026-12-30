import mongoose from 'mongoose';
import { generateDailyQuests } from '../constants/quests.js';
import { effectiveMaxEnergy, effectiveTapPower } from '../services/subscriptionPerk.js';

const userSchema = new mongoose.Schema({
  // Telegram user info
  telegramId: { type: String, required: true, unique: true },
  username: String,
  firstName: String,
  lastName: String,
  
  // Game state
  points: { type: Number, default: 0 },
  energy: { type: Number, default: 1000 },
  maxEnergy: { type: Number, default: 1000 },
  energyRegenRate: { type: Number, default: 3 },
  
  // Upgrades
  tapPower: { type: Number, default: 1 },
  offlineEarningRate: { type: Number, default: 4 },
  offlineEarningMaxHours: { type: Number, default: 4 },
  
  // Statistics
  totalTaps: { type: Number, default: 0 },
  totalPointsEarned: { type: Number, default: 0 },
  offlineEarnings: { type: Number, default: 0 },
  referralEarnings: { type: Number, default: 0 },
  lastActive: { type: Date, default: Date.now },
  
  // Daily quests (upgraded from daily tasks)
  dailyTasks: [{
    id: String,
    title: String,
    description: String,
    points: Number,
    completed: { type: Boolean, default: false },
    type: { type: String, enum: ['login', 'youtube', 'streak', 'custom'], default: 'custom' },
    questType: {
      type: String,
      enum: ['CLICK_COUNT', 'CAMPAIGN_COMPLETION', 'POINT_EARNINGS', 'REFERRAL_SUCCESS', 'DAILY_ACTIVITY']
    },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard', 'bonus'] },
    isPrimary: { type: Boolean, default: true },
    requiredAmount: { type: Number, default: 1 },
    currentProgress: { type: Number, default: 0 },
    ypReward: Number,
    xpReward: Number,
    url: String,
    completedAt: Date
  }],
  lastDailyReset: { type: Date, default: Date.now },
  primaryQuestBonusClaimed: { type: Boolean, default: false },

  // Daily activity counters (UTC day)
  dailyStats: {
    date: String,
    taps: { type: Number, default: 0 },
    pointsEarned: { type: Number, default: 0 },
    campaignsCompleted: { type: Number, default: 0 },
    referralsToday: { type: Number, default: 0 },
    dailyCheckinAwarded: { type: Boolean, default: false }
  },

  // XP + Levels (progression only, not convertible to YP)
  xp: { type: Number, default: 0 },
  level: { type: Number, default: 1 },

  // Streak
  currentStreak: { type: Number, default: 0 },
  longestStreak: { type: Number, default: 0 },
  lastStreakActivityDate: String,
  streakMilestonesClaimed: [{ type: Number }],
  achievements: [String],

  // Lifetime milestones
  lifetimeMilestonesClaimed: [{ type: Number }],
  
  // Referral system
  referredBy: String,
  referrerId: { type: String, default: null, index: true },
  referrals: [{
    userId: String,
    username: String,
    joinedAt: { type: Date, default: Date.now }
  }],
  referralCode: { type: String, unique: true },
  hasCompletedFirstPayment: { type: Boolean, default: false },
  /** Invitee counted toward referrer milestones (once, when active). */
  referralActiveCredited: { type: Boolean, default: false },
  referralActiveCreditedAt: { type: Date, default: null },
  /** Referrer: number of invitees who became active (>=100 taps or level >=2). */
  activeReferralCount: { type: Number, default: 0 },
  referralMilestonesClaimed: [{ type: Number }],
  
  // Wallet integration
  walletAddress: String,
  walletConnected: { type: Boolean, default: false },
  walletVerified: { type: Boolean, default: false },
  walletVerifiedAt: { type: Date, default: null },
  tonSubscriptionReferralEarningsNanoton: { type: String, default: '0' },

  // TON subscription entitlement (activated only after verified on-chain settlement)
  tonSubscriptionActive: { type: Boolean, default: false },
  tonSubscriptionExpiresAt: { type: Date, default: null },
  tonSubscriptionActivatedAt: { type: Date, default: null },
  tonSubscriptionLastPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
  /** First-payment TON commission consumed (CONFIRMED with commission > 0). */
  tonFirstCommissionConsumed: { type: Boolean, default: false },
  /** Open intent holding first-commission eligibility (cleared on FAIL/EXPIRE or after confirm). */
  tonFirstCommissionLockPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
  tonFirstCommissionLockAt: { type: Date, default: null },
  /** Stars auto-renew membership tracking (Telegram subscription_period invoices). */
  starsAutoRenewActive: { type: Boolean, default: false },
  starsLastTelegramChargeId: { type: String, default: null },

  /** Weekly leagues: starting tier for the next/current season (optional, default Bronze). */
  currentLeagueTier: {
    type: String,
    enum: ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'],
    default: 'BRONZE'
  },
  /** Cosmetic rewards from seasons (optional arrays; safe defaults). */
  earnedBadges: { type: [String], default: [] },
  earnedFrames: { type: [String], default: [] },

  /**
   * Phase 3 clans: after leaving/being kicked, block re-join/create until this time.
   * Optional — safe default null for users who never left a clan.
   */
  clanLeaveCooldownUntil: { type: Date, default: null },
  
  // Timestamps
  lastDailyReward: Date,
  lastEnergyRefill: Date,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

// Partial unique: only non-empty string walletAddress values must be unique.
// null / missing / "" are not indexed. Run checkDuplicateWalletAddresses.js before deploy.
userSchema.index(
  { walletAddress: 1 },
  {
    name: 'walletAddress_partial_unique',
    unique: true,
    partialFilterExpression: { walletAddress: { $type: 'string', $gt: '' } }
  }
);

// Update timestamps on save
userSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Generate referral code and initialize daily tasks for new user
userSchema.pre('save', async function(next) {
  // Generate referral code if not already set (only for new users)
  if (this.isNew && !this.referralCode) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    
    // Check if code is unique
    let isUnique = false;
    while (!isUnique) {
      code = Array(8).fill('').map(() => chars.charAt(Math.floor(Math.random() * chars.length))).join('');
      const existingUser = await mongoose.model('User').findOne({ referralCode: code });
      if (!existingUser) isUnique = true;
    }
    
    this.referralCode = code;
  }
  
  // Initialize daily quests if empty (for both new and existing users)
  if (!this.dailyTasks || this.dailyTasks.length === 0) {
    this.dailyTasks = generateDailyQuests();
  }
  
  next();
});

// Method to calculate available energy based on last update
userSchema.methods.calculateCurrentEnergy = function() {
  if (!this.lastActive) return this.energy;
  
  const now = new Date();
  const diffInSeconds = (now - this.lastActive) / 1000;
  const energyRegenerated = Math.floor(diffInSeconds * this.energyRegenRate);
  
  return Math.min(this.energy + energyRegenerated, this.effectiveMaxEnergy());
};

userSchema.methods.effectiveTapPower = function effectiveTapPowerMethod() {
  return effectiveTapPower(this);
};

userSchema.methods.effectiveMaxEnergy = function effectiveMaxEnergyMethod() {
  return effectiveMaxEnergy(this);
};

// Method to use energy
userSchema.methods.useEnergy = function(amount = 1) {
  const currentEnergy = this.calculateCurrentEnergy();
  if (currentEnergy < amount) return false;
  
  this.energy = currentEnergy - amount;
  this.lastActive = new Date();
  return true;
};

// Method to add points
userSchema.methods.addPoints = function(amount) {
  this.points += amount;
  this.totalPointsEarned += amount;
  return this.points;
};

// Method to complete daily task
userSchema.methods.completeDailyTask = function(taskId) {
  const task = this.dailyTasks.find(t => t.id === taskId);
  if (task && !task.completed) {
    task.completed = true;
    task.completedAt = new Date();
    this.addPoints(task.points);
    return true;
  }
  return false;
};

// Method to purchase upgrade
userSchema.methods.purchaseUpgrade = function(upgradeId, cost) {
  if (upgradeId === 'offline_earning') return false;
  if (this.points < cost) return false;

  switch (upgradeId) {
    case 'tap_power':
      if (this.tapPower >= 5) return false;
      this.points -= cost;
      this.tapPower = Math.min(this.tapPower + 1, 5);
      break;
    case 'energy_regen':
      if (this.energyRegenRate >= 10) return false;
      this.points -= cost;
      this.energyRegenRate = Math.min(this.energyRegenRate + 1, 10);
      break;
    default:
      return false;
  }

  return true;
};

// Method to reset daily quests
userSchema.methods.resetDailyTasks = function() {
  this.dailyTasks = generateDailyQuests();
  this.lastDailyReset = new Date();
  this.primaryQuestBonusClaimed = false;
  this.dailyStats = {
    date: new Date().toISOString().slice(0, 10),
    taps: 0,
    pointsEarned: 0,
    campaignsCompleted: 0,
    referralsToday: 0,
    dailyCheckinAwarded: false
  };
  return this.dailyTasks;
};

// Method to get available upgrades
userSchema.methods.getAvailableUpgrades = function() {
  return [
    {
      id: 'tap_power',
      title: 'Tap Power',
      description: 'Increase points per tap',
      cost: 100,
      currentLevel: this.tapPower,
      maxLevel: 5,
      effect: `${this.tapPower} → ${Math.min(this.tapPower + 1, 5)} YP per tap`
    },
    {
      id: 'energy_regen',
      title: 'Energy Regeneration',
      description: 'Increase energy regeneration rate',
      cost: 150,
      currentLevel: this.energyRegenRate - 3, // Starting from 3
      maxLevel: 7,
      effect: `${this.energyRegenRate} → ${Math.min(this.energyRegenRate + 1, 10)} energy/second`
    }
  ];
};

const User = mongoose.model('User', userSchema);

export default User;
