/**
 * Agent E — Adversarial QA: feature flags, privacy scans, compliance copy/placeholders.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { signSessionToken } from '../src/middleware/auth.js';
import {
  FEATURE_FLAG_DEFAULTS,
  isFeatureEnabled
} from '../src/config/featureFlags.js';
import { requestStarsRefund } from '../src/services/starsRefundService.js';
import { createStarsInvoice } from '../src/services/starsPaymentService.js';
import { maybeCreditActiveReferral } from '../src/services/referralMilestoneService.js';
import { applyReferralOnSignup, checkReferralVelocity } from '../src/services/referralService.js';
import { processTapBatch, resetTapRateLimits } from '../src/services/clickService.js';
import { createBossEvent } from '../src/services/bossEventService.js';
import { bootstrapAdminPanelUser } from '../src/services/adminPanelService.js';
import { ADMIN_PANEL_TOKEN_TYPE } from '../src/constants/adminPanel.js';
import User from '../src/models/User.js';
import Payment from '../src/models/Payment.js';
import Campaign from '../src/models/Campaign.js';
import Season from '../src/models/Season.js';
import SeasonEntry from '../src/models/SeasonEntry.js';
import BossEvent from '../src/models/BossEvent.js';
import BossContribution from '../src/models/BossContribution.js';
import PointTransaction from '../src/models/PointTransaction.js';
import AdminPanelUser from '../src/models/AdminPanelUser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const BACKEND_ROOT = path.resolve(__dirname, '..');

const PANEL_USER = 'qa-comp-admin';
const PANEL_PASS = 'qa-comp-admin-pass-9';

let memoryServer;
let app;
let originalFetch;
const savedFlagEnv = {};

function auth(telegramId) {
  return {
    Authorization: `Bearer ${signSessionToken({ telegramId: String(telegramId) })}`
  };
}

function panelAuth(panelUserId) {
  return {
    Authorization: `Bearer ${signSessionToken({
      type: ADMIN_PANEL_TOKEN_TYPE,
      panelUserId: String(panelUserId),
      username: PANEL_USER
    })}`
  };
}

async function createUser(telegramId, overrides = {}) {
  const user = new User({
    telegramId: String(telegramId),
    username: overrides.username || `u${telegramId}`,
    firstName: 'QAComp',
    energy: overrides.energy ?? 500,
    maxEnergy: overrides.maxEnergy ?? 500,
    ...overrides
  });
  await user.save();
  return user;
}

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === '.git') continue;
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walkFiles(full, exts, out);
    else if (exts.some((e) => name.endsWith(e))) out.push(full);
  }
  return out;
}

function scanPayloadForRawTelegramIds(payload, knownIds) {
  const json = JSON.stringify(payload);
  const leaks = [];
  for (const id of knownIds) {
    // Match as JSON string value (not substring of display names accidentally equal)
    const re = new RegExp(`"${id}"`);
    if (re.test(json)) leaks.push(id);
  }
  // Field-name leaks
  if (/"telegramId"\s*:/.test(json)) leaks.push('field:telegramId');
  if (/"userId"\s*:/.test(json)) {
    // myContribution payloads shouldn't include userId; allow bossEventId only
    // Flag userId keys in standings/leaderboard/public shapes.
    leaks.push('field:userId');
  }
  return leaks;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'qa-compliance-jwt';
  process.env.ALLOW_DEV_AUTH = 'true';
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.TAP_RATE_LIMIT_MAX = '1000';
  process.env.STARS_SUBSCRIPTION_AMOUNT = '100';
  process.env.TELEGRAM_BOT_TOKEN = '123456:QA-COMP-BOT';
  process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = PANEL_USER;
  process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = PANEL_PASS;

  for (const flag of Object.keys(FEATURE_FLAG_DEFAULTS)) {
    savedFlagEnv[flag] = process.env[flag];
  }

  // Enable surfaces needed for privacy scans by default
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  process.env.FEATURE_BOSS_EVENTS = 'true';
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';
  process.env.FEATURE_STARS_REFUND = 'true';
  process.env.FEATURE_REFERRAL_MILESTONES = 'true';
  process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'true';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';

  originalFetch = globalThis.fetch;
  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('qa-compliance'));
  app = createApp();
});

after(async () => {
  globalThis.fetch = originalFetch;
  for (const [k, v] of Object.entries(savedFlagEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  process.env.FEATURE_WEEKLY_LEAGUES = 'true';
  process.env.FEATURE_BOSS_EVENTS = 'true';
  process.env.FEATURE_STARS_AUTO_RENEW = 'false';
  process.env.FEATURE_STARS_REFUND = 'true';
  process.env.FEATURE_REFERRAL_MILESTONES = 'true';
  process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'true';
  process.env.FEATURE_DISABLE_VIDEO_EARN = 'true';
  globalThis.fetch = originalFetch;
  resetTapRateLimits();

  await Promise.all([
    User.deleteMany({}),
    Payment.deleteMany({}),
    Campaign.deleteMany({}),
    Season.deleteMany({}),
    SeasonEntry.deleteMany({}),
    BossEvent.deleteMany({}),
    BossContribution.deleteMany({}),
    PointTransaction.deleteMany({}),
    AdminPanelUser.deleteMany({})
  ]);
  await bootstrapAdminPanelUser();
});

describe('QA feature flags — env.example parity & flag-off behavior', () => {
  it('every FEATURE_* in featureFlags.js appears in backend/env.example with matching default', () => {
    const envExample = fs.readFileSync(path.join(BACKEND_ROOT, 'env.example'), 'utf8');
    for (const [name, defaultValue] of Object.entries(FEATURE_FLAG_DEFAULTS)) {
      assert.ok(
        envExample.includes(name),
        `${name} missing from backend/env.example`
      );
      const line = envExample
        .split('\n')
        .find((l) => l.startsWith(`${name}=`) || l.startsWith(`#${name}=`));
      assert.ok(line, `${name} assignment line missing in env.example`);
      const expected = `${name}=${defaultValue ? 'true' : 'false'}`;
      assert.ok(
        line.includes(expected) || line.replace(/^#/, '') === expected,
        `${name} default mismatch: env.example has "${line}", code default is ${defaultValue}`
      );
    }
  });

  it('FEATURE_WEEKLY_LEAGUES=false → leagues 503 / no season writes', async () => {
    process.env.FEATURE_WEEKLY_LEAGUES = 'false';
    assert.equal(isFeatureEnabled('FEATURE_WEEKLY_LEAGUES'), false);
    await createUser('flag-league');
    const res = await request(app).get('/api/leagues/current').set(auth('flag-league'));
    assert.equal(res.status, 503);
    assert.equal(res.body.feature, 'FEATURE_WEEKLY_LEAGUES');
    assert.equal(await Season.countDocuments({}), 0);
  });

  it('FEATURE_BOSS_EVENTS=false → boss 503 and tap boss:null', async () => {
    process.env.FEATURE_BOSS_EVENTS = 'false';
    await createUser('flag-boss');
    const res = await request(app).get('/api/boss/current').set(auth('flag-boss'));
    assert.equal(res.status, 503);
    const sync = await request(app)
      .post('/api/users/sync-taps')
      .set(auth('flag-boss'))
      .send({ tapCount: 3 });
    assert.equal(sync.status, 200);
    assert.equal(sync.body.boss, null);
  });

  it('FEATURE_DISABLE_VIDEO_EARN=true hides VIDEO campaigns and blocks complete', async () => {
    await createUser('flag-video');
    const video = await Campaign.create({
      type: 'VIDEO',
      title: 'Hidden',
      rewardPoints: 10,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 1000)
    });
    const list = await request(app).get('/api/campaigns').set(auth('flag-video'));
    assert.equal(list.status, 200);
    assert.equal(
      list.body.data.some((c) => String(c._id) === String(video._id)),
      false
    );
    const complete = await request(app)
      .post(`/api/campaigns/${video._id}/complete`)
      .set(auth('flag-video'));
    assert.equal(complete.status, 403);
  });

  it('FEATURE_STARS_REFUND=false rejects refund request', async () => {
    process.env.FEATURE_STARS_REFUND = 'false';
    assert.equal(isFeatureEnabled('FEATURE_STARS_REFUND'), false);
    await createUser('flag-refund');
    const pay = await Payment.create({
      userId: 'flag-refund',
      externalPaymentId: 'stars-flag-refund',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-flag-refund',
      confirmedAt: new Date()
    });
    await assert.rejects(
      () => requestStarsRefund(pay._id, 'ops'),
      (err) => err.status === 503 || /disabled|disabled/i.test(err.message)
    );
  });

  it('FEATURE_STARS_AUTO_RENEW=false creates non-recurring invoice', async () => {
    process.env.FEATURE_STARS_AUTO_RENEW = 'false';
    await createUser('flag-renew');
    globalThis.fetch = async () => ({
      json: async () => ({ ok: true, result: 'https://t.me/$manual' })
    });
    const created = await createStarsInvoice('flag-renew');
    assert.equal(created.autoRenew, false);
  });

  it('FEATURE_REFERRAL_MILESTONES=false skips active credit', async () => {
    process.env.FEATURE_REFERRAL_MILESTONES = 'false';
    await createUser('flag-ms-ref');
    await createUser('flag-ms-inv', {
      referrerId: 'flag-ms-ref',
      totalTaps: 200,
      level: 5
    });
    const r = await maybeCreditActiveReferral('flag-ms-inv');
    assert.equal(r.credited, false);
  });

  it('FEATURE_REFERRAL_VELOCITY_LIMIT=false skips velocity check', async () => {
    process.env.FEATURE_REFERRAL_VELOCITY_LIMIT = 'false';
    const referrer = await createUser('flag-vel', { referralCode: 'FLAGVEL1' });
    referrer.referrals = Array.from({ length: 20 }, (_, i) => ({
      userId: `x${i}`,
      username: `x${i}`,
      joinedAt: new Date()
    }));
    await referrer.save();
    const check = checkReferralVelocity(referrer);
    assert.equal(check.ok, true);
    const newbie = await createUser('flag-vel-new');
    const applied = await applyReferralOnSignup(newbie, 'FLAGVEL1');
    assert.equal(applied.applied, true);
  });
});

describe('QA privacy — no raw Telegram userId on public/leaderboard surfaces', () => {
  it('league standings sanitize userId/telegramId', async () => {
    const known = ['priv-a', 'priv-b', 'priv-c'];
    for (const id of known) {
      await createUser(id, { energy: 200, tapPower: 2 });
      await processTapBatch(id, 15);
    }

    const res = await request(app).get('/api/leagues/current').set(auth('priv-a'));
    assert.equal(res.status, 200);
    const standings = res.body.data?.standings || [];
    assert.ok(standings.length >= 1);
    for (const row of standings) {
      assert.equal(row.userId, undefined);
      assert.equal(row.telegramId, undefined);
      assert.ok(row.displayName);
    }
    const leaks = scanPayloadForRawTelegramIds(res.body.data.standings, known);
    assert.equal(
      leaks.filter((l) => !String(l).startsWith('field:')).length,
      0,
      `league standings leaked ids: ${leaks}`
    );
    assert.ok(!/"telegramId"\s*:/.test(JSON.stringify(standings)));
    assert.ok(!/"userId"\s*:/.test(JSON.stringify(standings)));
  });

  it('boss leaderboard / current hide raw userId', async () => {
    const now = new Date();
    const boss = await createBossEvent(
      {
        name: 'Privacy Boss',
        maxHp: 5000,
        startsAt: new Date(now.getTime() - 60_000),
        endsAt: new Date(now.getTime() + 3600_000),
        minContribution: 1
      },
      'qa'
    );
    await createUser('boss-priv-1', { tapPower: 3, energy: 100 });
    await createUser('boss-priv-2', { tapPower: 2, energy: 100 });
    await processTapBatch('boss-priv-1', 10);
    await processTapBatch('boss-priv-2', 5);

    const current = await request(app).get('/api/boss/current').set(auth('boss-priv-2'));
    assert.equal(current.status, 200);
    assert.ok(!/"telegramId"\s*:/.test(JSON.stringify(current.body.data)));
    assert.ok(!/"userId"\s*:/.test(JSON.stringify(current.body.data)));

    const board = await request(app)
      .get(`/api/boss/${boss._id}/leaderboard`)
      .set(auth('boss-priv-2'));
    assert.equal(board.status, 200);
    const payload = JSON.stringify(board.body.data);
    assert.ok(!/"telegramId"\s*:/.test(payload));
    assert.ok(!/"userId"\s*:/.test(payload));
    for (const id of ['boss-priv-1', 'boss-priv-2']) {
      assert.ok(!payload.includes(`"${id}"`));
    }
  });

  it('public settled payouts / affiliate-trust omit telegram ids', async () => {
    await createUser('pub-ref', {
      walletVerified: true,
      walletAddress: 'EQPublicPrivacyWalletAAA'
    });
    await createUser('pub-buyer');
    await Payment.create({
      userId: 'pub-buyer',
      externalPaymentId: 'stars-pub-1',
      paymentKind: 'STARS_SUBSCRIPTION',
      status: 'CONFIRMED',
      amount: 100,
      currency: 'XTR',
      starsAmount: 100,
      telegramPaymentChargeId: 'c-pub-1',
      confirmedAt: new Date(),
      referrerId: 'pub-ref',
      referrerShareStars: 50,
      referrerShareStatus: 'SETTLED',
      settlementTxHash: 'settledhashprivacy1',
      settledAt: new Date()
    });

    const settled = await request(app).get('/api/public/settled-referral-payouts');
    assert.equal(settled.status, 200);
    const settledJson = JSON.stringify(settled.body);
    assert.ok(!settledJson.includes('"pub-ref"'));
    assert.ok(!settledJson.includes('"pub-buyer"'));
    assert.ok(!/"telegramId"\s*:/.test(settledJson));

    const trust = await request(app).get('/api/public/affiliate-trust');
    assert.equal(trust.status, 200);
    const trustJson = JSON.stringify(trust.body);
    assert.ok(!trustJson.includes('"pub-ref"'));
    assert.ok(!/"telegramId"\s*:/.test(trustJson));
  });

  it('TODO(QA-FINDING-P1-LEADERBOARD-TELEGRAM-ID): /api/users/leaderboard currently exposes telegramId', async () => {
    await createUser('lb-1', { points: 500, totalTaps: 100 });
    await createUser('lb-2', { points: 400, totalTaps: 80 });

    const res = await request(app)
      .get('/api/users/leaderboard?type=points&limit=10')
      .set(auth('lb-1'));
    assert.equal(res.status, 200);

    // CURRENT (buggy): formatUserEntry includes user.telegramId
    // EXPECTED: sanitize like leagues/boss (displayName only, no raw Telegram id).
    const list = res.body.data;
    assert.ok(Array.isArray(list) && list.length >= 1);

    const hasTelegramId = list.some(
      (e) => e.user?.telegramId != null || e.telegramId != null
    );
    assert.equal(
      hasTelegramId,
      true,
      'Documenting current leak — when fixed, flip this assertion to false and clear the TODO'
    );
  });
});

describe('QA compliance scans — placeholders & forbidden marketing copy', () => {
  it('lists remaining [OPERATOR LEGAL NAME]/[JURISDICTION] placeholders (owner launch items)', () => {
    // Scan product UI/source only — docs/QA_REPORT.md intentionally cites these tokens.
    // Match the exact LegalPage tokens (not a bare `[OPERATOR]` substring).
    const PLACEHOLDER_TOKENS = ['[OPERATOR LEGAL NAME]', '[JURISDICTION]'];
    const files = walkFiles(path.join(REPO_ROOT, 'src'), ['.tsx', '.ts', '.jsx', '.js']);

    const hits = [];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      const lines = text.split('\n');
      lines.forEach((line, idx) => {
        if (PLACEHOLDER_TOKENS.some((token) => line.includes(token))) {
          hits.push({
            file: path.relative(REPO_ROOT, file),
            line: idx + 1,
            text: line.trim()
          });
        }
      });
    }

    // Known remaining placeholders on LegalPage — owner launch checklist.
    assert.ok(hits.length >= 1, 'expected LegalPage placeholders');
    assert.ok(
      hits.some((h) => h.text.includes('[OPERATOR LEGAL NAME]')),
      'expected exact [OPERATOR LEGAL NAME] token'
    );
    assert.ok(
      hits.some((h) => h.text.includes('[JURISDICTION]')),
      'expected exact [JURISDICTION] token'
    );
    assert.ok(
      hits.every((h) => h.file.includes('LegalPage')),
      `unexpected placeholder locations: ${JSON.stringify(hits)}`
    );
  });

  it('scans src/ for forbidden marketing strings and records hits', () => {
    const patterns = [
      { name: 'airdrop', re: /\bairdrop\b/i },
      { name: 'guaranteed', re: /\bguaranteed\b/i },
      { name: 'passive income', re: /passive[\s-]?income/i },
      { name: 'sponsored', re: /\bsponsored\b/i },
      { name: 'watch & earn', re: /watch\s*&\s*earn/i },
      { name: 'net proceeds', re: /net\s+proceeds/i }
    ];

    const files = walkFiles(path.join(REPO_ROOT, 'src'), ['.tsx', '.ts', '.jsx', '.js']);
    const hits = [];

    for (const file of files) {
      const rel = path.relative(REPO_ROOT, file);
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        for (const p of patterns) {
          if (p.re.test(line)) {
            hits.push({ pattern: p.name, file: rel, line: idx + 1, text: line.trim() });
          }
        }
      });
    }

    // Persist scan artifact for QA_REPORT consumers (stdout assertion trail).
    assert.ok(Array.isArray(hits));

    // Hard-fail only on clear promotional promises outside denial/legal/enum contexts.
    const promotional = hits.filter((h) => {
      const t = h.text.toLowerCase();
      if (h.file.includes('LegalPage') && /there is no|not a|not cash|not redeemable/.test(t)) {
        return false; // explicit denial copy
      }
      if (
        h.pattern === 'sponsored' &&
        (/SPONSORED_POST|SPONSORED_TASK|Sponsored post|type: 'SPONSORED/.test(h.text) ||
          /CampaignType|editingAd\.type/.test(h.text))
      ) {
        return false; // internal campaign enum / admin UI label
      }
      if (h.pattern === 'sponsored' && /handleSponsoredPost/.test(h.text)) {
        return false;
      }
      return true;
    });

    assert.deepEqual(
      promotional,
      [],
      `Forbidden promotional copy hits:\n${promotional
        .map((h) => `${h.pattern} @ ${h.file}:${h.line} — ${h.text}`)
        .join('\n')}`
    );

    // Informational: LegalPage denial + Sponsored enum hits are expected and listed for the report.
    assert.ok(
      hits.some((h) => h.file.includes('LegalPage') && h.pattern === 'airdrop'),
      'expected LegalPage denial mentioning airdrop'
    );
  });

  it('token promise scan: no earn/airdrop/sale promises outside Legal denial', () => {
    const files = walkFiles(path.join(REPO_ROOT, 'src'), ['.tsx', '.ts']);
    const bad = [];
    const re =
      /\b(token\s+sale|token\s+airdrop|earn\s+tokens?|guaranteed\s+(earnings?|income|payouts?)|passive\s+income)\b/i;

    for (const file of files) {
      const rel = path.relative(REPO_ROOT, file);
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (!re.test(line)) return;
        if (rel.includes('LegalPage') && /there is no/i.test(line)) return;
        bad.push(`${rel}:${idx + 1}:${line.trim()}`);
      });
    }
    assert.deepEqual(bad, []);
  });
});

void panelAuth;
