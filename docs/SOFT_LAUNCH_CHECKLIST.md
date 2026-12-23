# YORZA Soft-Launch Checklist (5–10 friends)

Printable / checkable on-device QA script before inviting a wider audience.  
Run on **real Telegram clients** (iOS / Android). Desktop Telegram Web alone is not sufficient for Stars checkout.

**Prerequisites (from [`DEPLOYMENT.md`](./DEPLOYMENT.md)):**

- [ ] API `/health` → `status: ok`, `botTokenConfigured: true`, `devAuthEnabled: false`
- [ ] Mini App URL in BotFather = `https://faiqali-dot.github.io/tapEarn/`
- [ ] Env flags: `FEATURE_STARS_AUTO_RENEW=false`, `FEATURE_DISABLE_VIDEO_EARN=true`, leagues + boss + refunds + milestones on (see Flag table below)
- [ ] At least **two** tester Telegram accounts + one **admin** panel login
- [ ] ~100–200 Stars available on the payer account for one real checkout + refund drill
- [ ] Secrets rotated (BotFather token, JWT, Mongo) — **owner**

**Flag defaults for this soft-launch window**

| Flag | Soft-launch value |
| --- | --- |
| `FEATURE_STARS_AUTO_RENEW` | `false` until Go/No-Go |
| `FEATURE_STARS_REFUND` | `true` |
| `FEATURE_REFERRAL_MILESTONES` | `true` |
| `FEATURE_REFERRAL_VELOCITY_LIMIT` | `true` |
| `FEATURE_DISABLE_VIDEO_EARN` | `true` |
| `FEATURE_WEEKLY_LEAGUES` | `true` |
| `FEATURE_BOSS_EVENTS` | `true` |

---

## 0. Session setup

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 0.1 | Invite 5–10 friends with clear “soft launch / expect bugs” wording | ☐ | No public promo yet (**owner**) |
| 0.2 | Each tester opens `@YORZAEARNBOT` → `/start` → **Open YORZA** | ☐ | |
| 0.3 | Record device models + Telegram versions | ☐ | |

---

## 1. Viewport & bottom navigation (360–390px)

Test in Telegram’s Mini App WebView at phone widths ~360–390px (or a 360–390 CSS pixel wide device).

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 1.1 | Home / Earn / Invite / You (or equivalent bottom nav) all visible without horizontal scroll | ☐ | |
| 1.2 | Safe area: bottom nav not clipped by home indicator / Telegram chrome | ☐ | |
| 1.3 | Primary tap target reachable with one thumb; no critical CTA under Telegram’s close bar | ☐ | |
| 1.4 | Rotate to landscape once — app remains usable or locks portrait gracefully | ☐ | |

---

## 2. Tap / energy / upgrade / daily quest

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 2.1 | Tap earns YP; energy decreases; UI balance matches after refresh | ☐ | |
| 2.2 | Energy regenerates over time (or after wait); cannot tap at 0 energy | ☐ | |
| 2.3 | Buy/apply an upgrade (tap power or energy) — cost deducted; effect visible | ☐ | |
| 2.4 | Complete a **daily primary** quest; reward credited once; repeat attempt does not double-pay | ☐ | |
| 2.5 | VIDEO “Watch & Earn” hidden or blocked (`FEATURE_DISABLE_VIDEO_EARN=true`) | ☐ | |

---

## 3. Real 100-Star checkout + admin Stars refund

Use one willing payer. **Owner** covers Stars if needed.

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 3.1 | From You / top bar, start **100 Stars / 30 days** invoice | ☐ | `STARS_SUBSCRIPTION_AMOUNT=100` |
| 3.2 | Complete payment in Telegram; perks appear: **2× tap**, **2000 max energy**, member badge | ☐ | |
| 3.3 | Server status shows active subscription (persists after Mini App restart) | ☐ | |
| 3.4 | If payer had a referrer with verified wallet: referrer sees **pending** first-month share | ☐ | Else N/A |
| 3.5 | Admin panel → **Stars Refunds**: request → **Approve** `refundStarPayment` | ☐ | |
| 3.6 | After refund: membership days **clamped** correctly (not unbounded stack) | ☐ | |
| 3.7 | Referral share for that payment is **voided / not payable** (or settled-share warning if already settled) | ☐ | |
| 3.8 | Confirm `FEATURE_STARS_AUTO_RENEW` still **false** — no unexpected recurring charge | ☐ | |

---

## 4. `ton_proof` TON wallet verification

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 4.1 | Open Connect Wallet / payout wallet flow (not used to buy Stars) | ☐ | |
| 4.2 | Connect via TON Connect; complete **ton_proof** challenge | ☐ | |
| 4.3 | UI shows verified address; refresh keeps `walletVerified` | ☐ | |
| 4.4 | Second account cannot steal the same non-empty address (partial unique `walletAddress`) | ☐ | |

---

## 5. Invite second account + active-invitee milestone

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 5.1 | Account A copies invite / deep link `ref_CODE` | ☐ | |
| 5.2 | Account B `/start ref_CODE` (or open Mini App with start param) — referrer locked to A | ☐ | |
| 5.3 | Self-referral blocked if A tries own code | ☐ | |
| 5.4 | B becomes **active invitee**: **100 taps** *or* **level 2** (per product rule) | ☐ | |
| 5.5 | A receives milestone progress toward 1 / 5 / 10 (`FEATURE_REFERRAL_MILESTONES`) | ☐ | |
| 5.6 | Velocity limit: rapid extra invites eventually rejected (`3/hour`, `10/day`) | ☐ | Soft check OK |

---

## 6. Weekly leagues (Phase 1)

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 6.1 | Open Leagues — **read-only preview** before first score (no premature entry) | ☐ | |
| 6.2 | Perform first qualifying tap **or** quest — joined into cohort / standings | ☐ | |
| 6.3 | Standings update; season **countdown** visible and sane | ☐ | |
| 6.4 | After more taps, rank/score move without double-counting refresh | ☐ | |

---

## 7. Boss event (Phase 2)

Requires admin panel access.

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 7.1 | Admin → **Bosses**: create / schedule an event (near-term `startsAt`) | ☐ | |
| 7.2 | When ACTIVE: Home shows **boss banner** | ☐ | |
| 7.3 | Testers tap → banner / sync shows damage contribution | ☐ | |
| 7.4 | Wait for defeat or `endsAt`; settlement runs (scheduler or `npm run boss-settle`) | ☐ | |
| 7.5 | End screen / rewards (milestones / top cosmetics) appear; no duplicate grant on refresh | ☐ | |
| 7.6 | Kill-switch drill (optional): set `FEATURE_BOSS_EVENTS=false`, restart — banner/APIs disabled | ☐ | |

---

## 8. Admin panel — refunds & referral payouts

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 8.1 | Login at admin panel route with bootstrap/panel user (**env-only** credentials) | ☐ | Never share password in chat |
| 8.2 | **Stars Refunds** tab lists payments; approve/reject path works (see §3) | ☐ | |
| 8.3 | **Payouts** (referral) tab lists pending Stars→TON obligations | ☐ | |
| 8.4 | Mark/settle path behaves safely on a **test** pending row (or dry-run review if no TON settle this window) | ☐ | |
| 8.5 | Non-admin Telegram user cannot open privileged APIs | ☐ | |

---

## 9. Bot commands & legal web links

| # | Step | Pass? | Notes |
| --- | --- | --- | --- |
| 9.1 | `/help` lists commands | ☐ | |
| 9.2 | `/paysupport` replies with payment/refund help + terms pointer | ☐ | |
| 9.3 | `/terms` opens/resolves Mini App terms URL under `FRONTEND_URL` | ☐ | |
| 9.4 | `/privacy` opens/resolves privacy URL | ☐ | |
| 9.5 | In-app `/terms` and `/privacy` routes load cleanly in WebView | ☐ | |
| 9.6 | Terms name the **legal operator & jurisdiction** correctly | ☐ | **Owner / legal** |

---

## 10. Go / No-Go gates

### A. Soft-launch operational gates (required before expanding the friend cohort)

| Gate | Pass? | Notes |
| --- | --- | --- |
| **Stars returned to payer** on approved refund (Telegram balance / receipt shows Stars back; not only server clamp) | ☐ | §3 |
| **Duplicate checkout protection** — second invoice/confirm for the same charge does not double-grant membership or referral share | ☐ | Retry / double-tap pay |
| **Single-poller attestation** — only one host/service polls this bot token; local laptops and extra Render services confirmed off | ☐ | Operator sign-off |
| **Live backup → restore drill** — encrypted off-box backup verified by remote checksum; restore into `${DB_NAME}_restore_test` with **backup/restore** DB user succeeded | ☐ | See `DEPLOYMENT.md` |
| **Rollback drill** — API rolled back to recorded SHA *or* dry-run documented; `gh-pages` pre-deploy SHA recorded and restore path understood (`workflow_dispatch` cannot target arbitrary old SHAs alone) | ☐ | |

**Decision (ops):** ☐ GO soft-launch ☐ NO-GO fix blockers first

### B. Flip `FEATURE_STARS_AUTO_RENEW=true`?

Do **not** enable until every box below is checked (preflight hard-fails this flag unless `ALLOW_STARS_AUTO_RENEW=1`):

| Gate | Pass? |
| --- | --- |
| Manual 100-Star checkout + refund clamp + **Stars actually returned** (§3 / §10.A) | ☐ |
| On-device **renewal** path tested with a short test period *or* documented BotFather/Telegram recurring invoice dry-run signed off by owner | ☐ |
| Testers understand recurring Stars billing; support path `/paysupport` works | ☐ |
| Rollback plan: set flag back to `false` + restart API | ☐ |
| **Owner explicit approval** recorded (date / name) | ☐ |

**Decision:** ☐ GO enable ☐ NO-GO keep `false`

### C. Owner-only legal / licence checklist

| Item | Owner done? |
| --- | --- |
| Dubai trade licence / operating entity confirmed for public offering | ☐ |
| Terms & privacy: operator name, jurisdiction, Stars refund policy accurate | ☐ |
| BotFather + hosting + Atlas billing accounts under owner control + 2FA | ☐ |
| `PUBLIC_TON_TREASURY_ADDRESS` set or consciously left empty with UI placeholder OK | ☐ |
| Public launch announcement **withheld** until soft-launch issues closed | ☐ |

### D. Soft-launch overall

| Result | Mark |
| --- | --- |
| Soft-launch **GO** (friends may keep using; gather feedback) | ☐ |
| Soft-launch **NO-GO** (fix blockers listed below; do not expand audience) | ☐ |

**Blockers / bugs found:**

```
1.
2.
3.
```

**Requests to app-code agents (if any):**

```
-
```

---

## Sign-off

| Role | Name | Date (UTC) | Signature / ack |
| --- | --- | --- | --- |
| Deploy operator | | | |
| QA lead (friend cohort) | | | |
| Owner | | | |
