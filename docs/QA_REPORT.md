# YORZA QA Report — Agent E (Wave 1 Adversarial Hardening)

**Scope:** Tests & report only. No production code changes.  
**Base:** `main` @ `81cbc2c` (Phase 0 #23, Phase 1 #24, Phase 2 #25)  
**Branch:** `cursor/qa-adversarial-hardening-8ea4`  
**Verification:** `cd backend && npm test` (all existing + new `qa.*.test.js`)

---

## Summary

Adversarial suites exercise tap/energy/season abuse, referral farming, boss concurrency, Stars refunds, exhaustive admin auth, feature-flag-off paths, and privacy/copy compliance scans.

**Top concerns for owning agents:**

| Sev (label) | Practical sev | ID | Finding | Status |
|-------------|---------------|-----|---------|--------|
| **P1\*** | **≈P2** | QA-FINDING-P1-LEADERBOARD-TELEGRAM-ID | Auth-gated `/api/users/leaderboard` exposes raw Telegram `userId` | **Resolved** — `formatUserEntry` omits `telegramId` |
| **P1\*** | **≈P2** | QA-FINDING-P1-TAPCOUNT-VALIDATION | `/api/users/sync-taps` accepts non-integer `tapCount` (e.g. boolean `true` → 1 tap); bounded by energy + rate caps | **Resolved** — `Number.isInteger` at route + `processTapBatch` / `validateTapRate` |
| **P2** | P2 | QA-FINDING-P2-TAPCOUNT-FLOAT | Float `tapCount` (e.g. `3.9`) not rejected at HTTP boundary | **Resolved** (same integer guard) |
| **P2** | P2 | QA-FINDING-P2-OPERATOR-PLACEHOLDERS | Legal terms still contain `[OPERATOR LEGAL NAME]` / `[JURISDICTION]` | Open (owner) |
| **P3** | P3 | QA-FINDING-P3-MIN-TAP-INTERVAL | `MIN_TAP_INTERVAL_MS` exported but never enforced | **Resolved** — dead constant deleted; per-request/per-minute budgets remain |
| **P3** | P3 | QA-FINDING-P3-REFERRAL-CASE | Referral codes are case-sensitive; lowercase start params silently fail to bind | **Resolved** — `normalizeReferralCode` uppercases |

\*Severity calibration (owner review): the two “P1” labels remain useful tracking IDs, but impact is closer to **P2** — the leaderboard is JWT-gated (not a fully public scrape), and `tapCount` coercion cannot exceed energy / per-minute rate caps. Still worth fixing before public launch for defense-in-depth and API contract clarity.

League standings, boss leaderboards, and public payout feeds correctly omit raw Telegram IDs. Admin routes under `admin-panel`, `video-codes`, and `admin/campaigns` return **401** unauthenticated and **403** for non-admin player JWTs (enumerated in tests — **26 routes hardcoded for current `main` / Phase 2**; extend when Phase 3 Clans admin routes merge).

---

## P0 — Critical

*None confirmed in this pass.* Concurrent boss HP, season-score `referenceId` replay, referral active-credit races, Stars charge-id replay, and refund approve races behave as designed under adversarial load.

---

## P1 — High (practically ≈ P2 — fix before public launch)

### QA-FINDING-P1-LEADERBOARD-TELEGRAM-ID — **Resolved**

- **Fix:** `formatUserEntry` no longer includes `telegramId`; client `LeaderboardUser` type + list keys updated. Assertions flipped to expect no leak.
- **Test:** `backend/tests/qa.compliance-and-flags.test.js` — leaderboard omits `telegramId`.

### QA-FINDING-P1-TAPCOUNT-VALIDATION — **Resolved**

- **Fix:** `Number.isInteger(tapCount) && tapCount >= 0` at `POST /api/users/sync-taps`, `processTapBatch`, and `validateTapRate`. Non-integers (`true`, `"50"`, `[50]`, `3.9`, `null`, `{}`) → HTTP **400**.
- **Test:** `backend/tests/qa.taps-and-leagues.test.js` — strict 400 for all six invalid payloads.

---

## P2 — Medium

### QA-FINDING-P2-TAPCOUNT-FLOAT — **Resolved**

- Covered by the same integer guard as QA-FINDING-P1-TAPCOUNT-VALIDATION (`3.9` → 400).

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

### QA-FINDING-P3-MIN-TAP-INTERVAL — **Resolved**

- **Choice:** Deleted unused `MIN_TAP_INTERVAL_MS` (was never enforced). Rate limiting remains `MAX_TAPS_PER_REQUEST` (100) + `MAX_TAPS_PER_MINUTE` (600).

### QA-FINDING-P3-REFERRAL-CASE — **Resolved**

- **Fix:** `normalizeReferralCode` uppercases codes so signup/start-param binding is case-insensitive.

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

1. ~~**≈P2 (labeled P1)** Sanitize `/api/users/leaderboard`~~ — done.
2. ~~**≈P2 (labeled P1)** Harden `POST /api/users/sync-taps`~~ — done.
3. ~~**P2** Same integer guard covers floats~~ — done.
4. **P2** Owner replaces Legal placeholders (`[OPERATOR LEGAL NAME]` / `[JURISDICTION]`) before launch marketing.
5. ~~**P3** Enforce or delete `MIN_TAP_INTERVAL_MS`; uppercase referral codes on normalize~~ — done.
