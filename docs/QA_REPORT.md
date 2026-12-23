# YORZA QA Report — Agent E (Wave 1 Adversarial Hardening)

**Scope:** Tests & report only. No production code changes.  
**Base:** `main` @ `81cbc2c` (Phase 0 #23, Phase 1 #24, Phase 2 #25)  
**Branch:** `cursor/qa-adversarial-hardening-8ea4`  
**Verification:** `cd backend && npm test` (all existing + new `qa.*.test.js`)

---

## Summary

Adversarial suites exercise tap/energy/season abuse, referral farming, boss concurrency, Stars refunds, exhaustive admin auth, feature-flag-off paths, and privacy/copy compliance scans.

**Top concerns for owning agents:**

| Sev (label) | Practical sev | ID | Finding |
|-------------|---------------|-----|---------|
| **P1\*** | **≈P2** | QA-FINDING-P1-LEADERBOARD-TELEGRAM-ID | Auth-gated `/api/users/leaderboard` exposes raw Telegram `userId` |
| **P1\*** | **≈P2** | QA-FINDING-P1-TAPCOUNT-VALIDATION | `/api/users/sync-taps` accepts non-integer `tapCount` (e.g. boolean `true` → 1 tap); bounded by energy + rate caps |
| **P2** | P2 | QA-FINDING-P2-TAPCOUNT-FLOAT | Float `tapCount` (e.g. `3.9`) not rejected at HTTP boundary |
| **P2** | P2 | QA-FINDING-P2-OPERATOR-PLACEHOLDERS | Legal terms still contain `[OPERATOR LEGAL NAME]` / `[JURISDICTION]` |
| **P3** | P3 | QA-FINDING-P3-MIN-TAP-INTERVAL | `MIN_TAP_INTERVAL_MS` exported but never enforced |
| **P3** | P3 | QA-FINDING-P3-REFERRAL-CASE | Referral codes are case-sensitive; lowercase start params silently fail to bind |

\*Severity calibration (owner review): the two “P1” labels remain useful tracking IDs, but impact is closer to **P2** — the leaderboard is JWT-gated (not a fully public scrape), and `tapCount` coercion cannot exceed energy / per-minute rate caps. Still worth fixing before public launch for defense-in-depth and API contract clarity.

League standings, boss leaderboards, and public payout feeds correctly omit raw Telegram IDs. Admin routes under `admin-panel`, `video-codes`, and `admin/campaigns` return **401** unauthenticated and **403** for non-admin player JWTs (enumerated in tests — **26 routes hardcoded for current `main` / Phase 2**; extend when Phase 3 Clans admin routes merge).

---

## P0 — Critical

*None confirmed in this pass.* Concurrent boss HP, season-score `referenceId` replay, referral active-credit races, Stars charge-id replay, and refund approve races behave as designed under adversarial load.

---

## P1 — High (practically ≈ P2 — fix before public launch)

### QA-FINDING-P1-LEADERBOARD-TELEGRAM-ID

- **Practical severity:** **P2** (auth-gated endpoint; not anonymous public). Still fix before launch for parity with league/boss sanitization.
- **Where:** `backend/src/services/leaderboardService.js` lines 5–16 (`formatUserEntry` sets `user.telegramId`); exposed via `GET /api/users/leaderboard` (`backend/src/routes/userRoutes.js` ~196–202).
- **Issue:** Global points/clicks/referrals leaderboard returns raw Telegram IDs for every ranked user. League (`seasonService`) and boss (`bossEventService`) leaderboards correctly sanitize to `displayName` only.
- **Repro:**
  1. Create two users with known `telegramId` values and points.
  2. `GET /api/users/leaderboard?type=points` with any player JWT.
  3. Observe `data[].user.telegramId`.
- **Expected:** No raw Telegram id in competitive payloads (mirror league/boss sanitization).
- **Test:** `backend/tests/qa.compliance-and-flags.test.js` — `TODO(QA-FINDING-P1-LEADERBOARD-TELEGRAM-ID)`.
- **Owner:** Agent / backend privacy — patch `formatUserEntry` + any client types consuming it.

### QA-FINDING-P1-TAPCOUNT-VALIDATION

- **Practical severity:** **P2** (coercion is bounded by energy and `MAX_TAPS_PER_MINUTE`; cannot mint unbounded taps). Still fix for strict API validation.
- **Where:** `backend/src/routes/userRoutes.js` lines 64–74 (`tapCount === undefined || tapCount < 0` only); `processTapBatch` in `clickService.js`.
- **Issue:** Non-integer bodies are not rejected. Boolean `true` coerces through `Math.min(true, budget)` → **1 tap awarded** (HTTP 200). Strings like `"NaN"` / `null` / `{}` currently fail downstream (400) but should be rejected explicitly at the route.
- **Repro:**
  1. Auth as a user with energy.
  2. `POST /api/users/sync-taps` with `{ "tapCount": true }`.
  3. Observe `syncedTaps: 1` and incremented `totalTaps`.
- **Expected:** `400` unless `Number.isInteger(tapCount) && tapCount >= 0`.
- **Test:** `backend/tests/qa.taps-and-leagues.test.js` — `TODO(QA-FINDING-P1-TAPCOUNT-VALIDATION)`.
- **Owner:** Agent covering tap anti-cheat / `userRoutes`.

---

## P2 — Medium

### QA-FINDING-P2-TAPCOUNT-FLOAT

- **Where:** Same as above (`userRoutes.js` sync-taps).
- **Issue:** `{ "tapCount": 3.9 }` is accepted at the HTTP guard. Downstream energy math may partially absorb floats, but the API contract should require integers.
- **Repro:** `POST /api/users/sync-taps` `{ "tapCount": 3.9 }` → often 200 with 3–4 taps credited.
- **Expected:** `400 Valid tap count is required` (integer only).
- **Test:** `TODO(QA-FINDING-P2-TAPCOUNT-FLOAT)`.
- **Owner:** Same as tap validation finding above.

### QA-FINDING-P2-OPERATOR-PLACEHOLDERS

- **Where:**
  - `src/pages/LegalPage.tsx` line 12 — `[OPERATOR LEGAL NAME], [JURISDICTION]` (Terms)
  - `src/pages/LegalPage.tsx` line 26 — same placeholders (Privacy)
- **Issue:** Launch-blocking legal copy still uses placeholders.
- **Repro:** Open Legal / Privacy page; search `[OPERATOR LEGAL NAME]` / `[JURISDICTION]`.
- **Expected:** Real operator legal name + jurisdiction before public marketing.
- **Test:** `qa.compliance-and-flags.test.js` placeholder scan (exact tokens `[OPERATOR LEGAL NAME]` and `[JURISDICTION]` on LegalPage only).
- **Owner:** Product/owner (not a code-agent security fix).

---

## P3 — Low / Informational

### QA-FINDING-P3-MIN-TAP-INTERVAL

- **Where:** `backend/src/services/clickService.js` line 10 (`MIN_TAP_INTERVAL_MS = 50`), exported line 205; **zero call sites** enforce it.
- **Issue:** Dead constant; only per-request (100) and per-minute (600) budgets apply. Rapid single taps are allowed until the minute budget.
- **Expected:** Either enforce inter-tap spacing or remove the unused constant to avoid false confidence.
- **Test:** `TODO(QA-FINDING-P3-MIN-TAP-INTERVAL)`.

### QA-FINDING-P3-REFERRAL-CASE

- **Where:** `backend/src/utils/telegramAuth.js` `normalizeReferralCode` (no uppercasing); `referralService.applyReferralOnSignup` exact `referralCode` match; codes generated uppercase in `User.js` pre-save.
- **Issue:** Lowercase / mixed-case start params fail with `invalid_referrer` instead of binding. Self-referral via case-swap is safe (also fails). UX footgun for farming tooling / deep links.
- **Expected:** Normalize to uppercase (or case-insensitive lookup) consistently.
- **Test:** `qa.referrals.test.js` case-swapped start param case.

### Informational — Forbidden string scan (`src/`)

| Pattern | Hits | Notes |
|---------|------|-------|
| `airdrop` / `guaranteed` / `passive-income` / `token sale` | `LegalPage.tsx:13` | Explicit **denial** copy (“There is no airdrop…”) — OK |
| `sponsored` | `AdminPanelPage.tsx`, `DailyEarnUpgradesScreen.tsx`, `ProfileScreen.tsx`, `types/game.ts` | Internal `SPONSORED_POST` / `SPONSORED_TASK` enum + admin label — not marketing promise |
| `watch & earn` / `net proceeds` | none | Clean |
| Token earn/sale promises outside Legal denial | none | Clean |

### Informational — Controls verified healthy

- Season-score `referenceId` replay does not double-apply; member 2× YP does not inflate league score.
- Monday 00:00 UTC season boundary attribution correct.
- Stale `ROLLING_OVER` reclaim works; fresh claim is held.
- Cohort slot accounting under concurrency stays exact; promote/relegate zones never overlap.
- Boss concurrent damage: HP floor 0, credited damage ≤ maxHp, `DEFEATED` + `defeatedAt` atomic; settlement YP exactly-once; `minContribution - 1` earns 0.
- Stars: active auto-renew duplicate 409; PENDING/expired/refunded do not block; charge-id replay idempotent; stacked/gapped/zero-duration/legacy refund clamps; concurrent approve 409 + stale PROCESSING reclaim; PENDING share voided, SETTLED retained.
- Referral velocity 3/hr & 10/day boundaries; active-invitee concurrent credit once; wallet partial unique index.
- All `FEATURE_*` flags in `featureFlags.js` match `backend/env.example` defaults; flag-off behaviors covered.
- Admin route enumeration (**26 routes** on current Phase 2 `main`: panel + video-codes + admin campaigns + reset-daily-tasks): unauth **401**, non-admin **403**; Telegram admin JWT cannot access panel-only routes. **Must be extended when Phase 3 Clans admin routes merge** (`ADMIN_ROUTES` in `qa.payments-and-admin.test.js` is hardcoded).

---

## Test inventory

| File | Focus |
|------|--------|
| `backend/tests/qa.taps-and-leagues.test.js` | Tap abuse, energy/rate, season score, Monday boundary, rollover reclaim, zones, cohorts |
| `backend/tests/qa.referrals.test.js` | Velocity, milestones races, self-referral, case, wallet unique |
| `backend/tests/qa.boss-events.test.js` | Concurrent HP, settlement idempotency, minContribution, cancel/settle, lifecycle recovery |
| `backend/tests/qa.payments-and-admin.test.js` | Stars sub/refund edges + full admin auth matrix (26 routes; extend for Phase 3 Clans) |
| `backend/tests/qa.compliance-and-flags.test.js` | Flags, privacy, placeholders, forbidden copy |

---

## Recommended fix order (requests to other agents)

1. **≈P2 (labeled P1)** Sanitize `/api/users/leaderboard` (remove `telegramId` from `formatUserEntry`).
2. **≈P2 (labeled P1)** Harden `POST /api/users/sync-taps` with `Number.isInteger(tapCount) && tapCount >= 0`.
3. **P2** Same integer guard covers floats.
4. **P2** Owner replaces Legal placeholders (`[OPERATOR LEGAL NAME]` / `[JURISDICTION]`) before launch marketing.
5. **P3** Enforce or delete `MIN_TAP_INTERVAL_MS`; uppercase referral codes on normalize.
