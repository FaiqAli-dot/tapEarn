# YORZA Native Telegram Stars Affiliate Evaluation

**Status:** Evaluation only — **no implementation** without explicit owner approval after reading this document.  
**Branch base:** `main` @ `81cbc2c` (Phase 0 #23, Phase 1 #24, Phase 2 #25).  
**Scope of this PR:** this file only (`docs/affiliate-evaluation.md`).

---

## 1. Executive Summary & Clear Recommendation

### Recommendation

**Yes — replace YORZA’s manual TON referral settlement with Telegram’s native Stars Affiliate Program for Mini Apps**, after draining owed `PENDING` TON shares and updating Terms/Privacy/UI. Keep the existing **YP invite milestones** and **signup velocity caps** on YORZA’s own `ref_CODE` path; do **not** delete closed-loop YP rules.

### Exact starting commission (raise-only lock-in)

| Parameter | Recommended start | Why |
| --- | --- | --- |
| **Commission** | **15%** (`commission_permille = 150`) | Telegram allows **raise only** after go-live; 15% is near the bottom of a usable creator rate while preserving headroom to 20–25%. |
| **Duration** | **1 month** (`duration_months = 1`) | Same raise-only rule on period; start short so renewals stay mostly with YORZA until abuse/refund data is known. Extend to 3 months later if channel/creator acquisition needs it. |

**Do not** start at 25–30% or a 6-month window. Those floors cannot be lowered without terminating the program (~24h link invalidation + cooldown) and recreating — which is operationally and reputationally costly.

### Why replace (product + ops)

Verified on `main` today: first Stars month → `floor(stars/2)` = **50 Stars** share → `Payment.referrerShareStatus = PENDING` → admin pastes a TON tx hash → public “verified payouts” feed. That path requires a **verified TON wallet**, a **public treasury**, and **manual settlement** after a display-only ~21-day Fragment hold (`adminReferralPayoutService.js`). Native Stars affiliate moves attribution, hold, and payout into Telegram Stars — removing operator treasury payout ops and most virtual-asset payout surface.

### Trade-off the owner must accept

Under modeled retention (Section 3), **15% × 1 month** pays the affiliate **~15 Stars** on a converting referral vs today’s **50 Stars** first-month promise. Competitiveness is recovered later by **raising** rate and/or duration (allowed), plus zero wallet friction and Telegram’s affiliate discovery UI — not by locking a high floor on day one.

### Owner-only decisions (not made here)

- Dubai licence / **VARA vs non-virtual-asset** positioning once TON payouts stop.
- Legal operator name + jurisdiction placeholders on `/terms` and `/privacy`.
- Final lock-in of **commission % and duration** (raise-only after activation).

---

## 2. How Telegram Native Stars Affiliate Works (Mini Apps)

### Legend

| Tag | Meaning |
| --- | --- |
| **[VERIFIED]** | From Telegram public docs (blog, Affiliate ToS, MTProto `bots` / referrals API). |
| **[MODELED]** | Assumption for YORZA economics or migration planning — not a Telegram guarantee. |
| **[CODE]** | Behavior verified in this repo on `main` @ `81cbc2c`. |

### Program mechanics **[VERIFIED]**

1. Mini App owner creates an affiliate program (Mini App profile → Edit → Affiliate Program, or MTProto `bots.updateStarRefProgram`).
2. Owner sets:
   - **`commission_permille`** — Stars to the affiliate per 1000 Stars the bot receives from referred users’ in-app Stars purchases (e.g. 150 = 15%).
   - **`duration_months`** (optional) — per-referral earning window starting when the referred user **joins / starts the Mini App via the affiliate link**. If omitted, docs describe no expiration (“eternal”).
3. Users, channels, and other mini-app owners **join** as affiliates (`payments.connectStarRefBot` / client UI), receive a **unique affiliate URL**, and earn automatically on qualifying Stars purchases (including renewals) **inside the commission period**.
4. Telegram credits commissions to the affiliate’s chosen **Star balance** (personal / owned channel / owned mini app). Stars **cannot** be moved between balances after link creation; a new link is needed for a different balance.
5. Intended for **digital goods/services paid in Stars**. Physical goods via third-party providers do **not** generate affiliate commissions.

Sources: [Affiliate Programs blog](https://telegram.org/blog/affiliate-programs), [Affiliate ToS](https://telegram.org/tos/affiliate-program), [MTProto referrals](https://core.telegram.org/api/bots/referrals), [`bots.updateStarRefProgram`](https://core.telegram.org/method/bots.updateStarRefProgram).

### Raise-only / terminate-to-lower **[VERIFIED]**

- After creation, **commission and duration may only be raised**.
- To lower either: terminate (`commission_permille = 0`), wait until `userFull.starref_program.end_date` (~**24 hours**), then create a new program (`STARREF_AWAITING_END` if too early).
- After termination: links invalidate; affiliates **keep** prior earnings; referred users **continue** generating commission until **their** original period ends.

### Hold, refunds, expiry **[VERIFIED]**

- Affiliate-earned Stars **cannot be used, converted, or withdrawn for 21 days** after receipt (Affiliate ToS §3.2).
- On refund (developer or Apple/Google), Telegram **may debit** the affiliate balance. Bot API `AffiliateInfo` amounts can be **negative** for refunds.
- Affiliate-earned Stars expire after **3 years** if unused (ToS §5.3).

### Rate bounds **[VERIFIED with live-config caveat]**

Client config documents defaults roughly **`starref_min_commission_permille = 1`** (0.1%) to **`starref_max_commission_permille = 800`** (80%). Live bounds come from `help.getAppConfig` and may differ by client/region. Availability also gated by `starref_program_allowed` / `starref_connect_allowed`.

### HTTP Bot API vs MTProto **[VERIFIED]**

- Creating/editing the program is **MTProto / Telegram client UI**, not an HTTP Bot API “setAffiliate” method.
- HTTP Bot API surfaces affiliate data on Star transactions (`AffiliateInfo`, `TransactionPartnerAffiliateProgram`) for ledger visibility — useful for ops dashboards, **not** required to run the program.

### Interaction with YORZA’s existing invite links **[CODE] + [MODELED]**

| System | Link shape | What it drives today |
| --- | --- | --- |
| **YORZA app referral** | `https://t.me/<BOT_USERNAME>?start=ref_<8-CHAR-CODE>` | Signup `referredBy` / `referrerId`, velocity caps, YP active-invitee milestones, first-month TON share eligibility |
| **Telegram StarRef** | Unique URL from `connectedBotStarRef.url` when an affiliate joins the program | Telegram-native attribution + Stars commission |

There is **no** `startapp` / clan deep-link format in this repo (grep-empty on `main`). Bot `/start ref_CODE` opens the Mini App with `?start=` (`telegramBot.js`, `useTelegram.ts`, `userRoutes.js`).

**[MODELED] cutover implication:** Native StarRef links and YORZA `ref_` links are **parallel systems**. After cutover:

- StarRef → Stars commission (Telegram).
- YORZA `ref_` → keep for **YP milestones / velocity / internal analytics** unless the owner later consolidates attribution.
- Running **both** Stars commission paths at once would **double-pay** on first month — implementation must feature-flag off `applyFirstMonthReferralShare` when native is live.

### Caveats relevant to YORZA

1. **Raise-only** makes conservative starts mandatory.
2. Native **21-day hold** is on the **affiliate’s Stars**, not on YORZA’s treasury TON send.
3. YORZA’s current “21-day Fragment hold” is **display-only** in admin UI; `settleStarsReferralPayout` does **not** enforce it server-side **[CODE]**.
4. Refunds today void `PENDING` shares in-app (`starsRefundService.js`); under native, Telegram may claw back affiliate Stars — YORZA should still clamp entitlements as today.
5. Program may be unavailable by region/user/config without notice (ToS §4) **[VERIFIED]**.

---

## 3. Economics Comparison

### 3.1 Current model (verified in code)

| Item | Value | Source |
| --- | --- | --- |
| Subscription | **100 Stars / 30 days** | `subscriptionPerk.js` (`STARS_SUBSCRIPTION_AMOUNT`) |
| Affiliate share | **50% of first month** → `floor(100/2) = 50` Stars | `starsPaymentService.applyFirstMonthReferralShare` |
| Renewals | **0%** (`referrerShareStars: 0`, `NONE`) | `starsPaymentService.js` renewal branch |
| Payout asset | Manual **TON** from operator treasury | `adminReferralPayoutService.js`, Invite / Terms copy |
| Wallet gate | Referrer must have `walletVerified` + `walletAddress` at confirm time or share stays `NONE` (first-month slot still consumed via `tonFirstCommissionConsumed`) | `starsPaymentService.js` |
| Hold | ~**21 days** Fragment clearance (UI label; settle API does not block early) | `FRAGMENT_HOLD_MS` |

### 3.2 Valuation assumptions **[MODELED — not market quotes]**

Per task brief (use consistently; do not treat as Telegram-published FX):

| Use of Stars | Assumed USD / Star |
| --- | --- |
| Cash-out (Fragment-like) | **$0.013** |
| Telegram Ads reinvestment | **$0.02** |

### 3.3 Retention curve **[MODELED — not measured from YORZA production]**

Used only to estimate expected commission Stars / referred converting subscriber. Assumes monthly auto-renew while retained, and that the first purchase falls inside the StarRef window.

| Month since first payment | Still paying (renewal rate) | Cumulative expected payments |
| --- | ---: | ---: |
| 1 | 100% | 1.00 |
| 2 | 70% | 1.70 |
| 3 | 55% | 2.25 |
| 4 | 45% | 2.70 |
| 5 | 40% | 3.10 |
| 6 | 35% | 3.45 |

Horizons requested: **Month 1 / 3 / 6** use cumulative expected payments of **1.00 / 2.25 / 3.45**, capped by native `duration_months`.

### 3.4 Affiliate earnings per referred converting subscriber

**Formula (native):**  
`expected_affiliate_Stars = commission_rate × 100 × Σ retention_m` for months `m = 1 .. min(horizon, duration)`.

**Current model:** always **50** Stars total (first month only), independent of retention after M1.

#### Expected affiliate Stars (and USD)

USD shown as `cash-out @ $0.013` / `Ads @ $0.02`.

| Model | M1 Stars | M1 USD | M3 Stars | M3 USD | M6 Stars | M6 USD |
| --- | ---: | --- | ---: | --- | ---: | --- |
| **Current (50% first month → TON)** | **50** | $0.65 / $1.00 | **50** | $0.65 / $1.00 | **50** | $0.65 / $1.00 |
| Native **15% × 1 mo** | 15 | $0.20 / $0.30 | 15 | $0.20 / $0.30 | 15 | $0.20 / $0.30 |
| Native **15% × 3 mo** | 15 | $0.20 / $0.30 | 33.75 | $0.44 / $0.68 | 33.75 | $0.44 / $0.68 |
| Native **15% × 6 mo** | 15 | $0.20 / $0.30 | 33.75 | $0.44 / $0.68 | 51.75 | $0.67 / $1.04 |
| Native **20% × 1 mo** | 20 | $0.26 / $0.40 | 20 | $0.26 / $0.40 | 20 | $0.26 / $0.40 |
| Native **20% × 3 mo** | 20 | $0.26 / $0.40 | 45 | $0.59 / $0.90 | 45 | $0.59 / $0.90 |
| Native **20% × 6 mo** | 20 | $0.26 / $0.40 | 45 | $0.59 / $0.90 | 69 | $0.90 / $1.38 |
| Native **25% × 1 mo** | 25 | $0.33 / $0.50 | 25 | $0.33 / $0.50 | 25 | $0.33 / $0.50 |
| Native **25% × 3 mo** | 25 | $0.33 / $0.50 | 56.25 | $0.73 / $1.13 | 56.25 | $0.73 / $1.13 |
| Native **25% × 6 mo** | 25 | $0.33 / $0.50 | 56.25 | $0.73 / $1.13 | 86.25 | $1.12 / $1.73 |
| Native **30% × 1 mo** | 30 | $0.39 / $0.60 | 30 | $0.39 / $0.60 | 30 | $0.39 / $0.60 |
| Native **30% × 3 mo** | 30 | $0.39 / $0.60 | 67.5 | $0.88 / $1.35 | 67.5 | $0.88 / $1.35 |
| Native **30% × 6 mo** | 30 | $0.39 / $0.60 | 67.5 | $0.88 / $1.35 | 103.5 | $1.35 / $2.07 |

**Reading the table**

- Current model is **front-loaded and wallet-gated**; native is **smaller per payment but can compound on renewals** if duration > 1.
- **15% × 1 mo** (recommended start) is deliberately **below** current affiliate EV — buy optionality under raise-only.
- **20% × 3 mo** is the first modeled cell that approaches current ~50 Stars EV by M3 (~45) without locking a 6-month floor.
- **30% × 6 mo** can exceed current EV substantially by M6 (~103.5) — attractive to affiliates, expensive and hard to unwind for the operator.

### 3.5 Operator net Stars (opposite of affiliate share)

Per referred converting subscriber, operator keeps `100 − affiliate_Stars` on each in-window payment (Telegram deducts the affiliate share from proceeds **[VERIFIED]**). Out-of-window / organic: operator keeps **100**.

| Model | Operator expected Stars from that referral by M1 / M3 / M6 |
| --- | --- |
| Current | 50 / (50 + 100×1.25) = **175** / (50 + 100×2.45) = **295**† |
| Native 15% × 1 | 85 / 85+100×1.25 = **210** / 85+100×2.45 = **330** |
| Native 15% × 3 | 85 / 100×2.25×0.85 = **191.25** / 191.25+100×1.20 = **311.25** |
| Native 20% × 3 | 80 / **180** / **300** |
| Native 25% × 6 | 75 / **168.75** / **258.75** |
| Native 30% × 6 | 70 / **157.5** / **241.5** |

† Current: 50 kept on first charge + 100% of modeled renewals after M1 (1.25 cumulative renewals by M3 beyond first payment → wait: cumulative payments 2.25 includes first; renewals after first = 1.25; by M6 renewals after first = 2.45). Yes.

**Steady-state insight:** today’s mature renewing base is **nearly commission-free**. Native duration keeps taxing referred renewals for 1–6 months — the real long-run cost driver.

### 3.6 Impact on ~356 renewing-subscribers / month revenue target **[MODELED]**

Interpret the brief’s **~356 renewing subscribers/month** as a **gross paying-renewal volume** target:

- Gross Stars if all organic: `356 × 100 = 35,600 Stars/month`.
- USD (modeled): `35,600 × $0.013 ≈ $463` cash-out-equivalent / `× $0.02 ≈ $712` Ads-equivalent.

Let:

- `r` = native commission rate  
- `f` = fraction of that month’s renewing charges still inside a StarRef window  
- Operator net Stars ≈ `35600 × (1 − f × r)`

#### A) Hold volume at 356 — net Stars (and USD @ $0.013 / $0.02)

| Mix | 15% | 20% | 25% | 30% |
| --- | --- | --- | --- | --- |
| **All organic** `f=0` | 35,600 ($463 / $712) | same | same | same |
| **25% in-window** `f=0.25` | 34,265 ($445 / $685) | 33,820 ($440 / $676) | 33,375 ($434 / $668) | 32,930 ($428 / $659) |
| **50% in-window** `f=0.50` | 32,930 ($428 / $659) | 32,040 ($417 / $641) | 31,150 ($405 / $623) | 30,260 ($393 / $605) |
| **100% in-window** `f=1` | 30,260 ($393 / $605) | 28,480 ($370 / $570) | 26,700 ($347 / $534) | 24,920 ($324 / $498) |

Under **current** model, mature renewals pay **0%** affiliate → at 356 renewals, net ≈ **35,600** Stars (first-month PENDING TON shares are a separate cohort cost, not a tax on the renewing base).

#### B) How many renewing subscribers to match 35,600 **net** Stars if **all** are in-window (`f=1`)

| Rate | Required renewing N | vs 356 |
| ---: | ---: | ---: |
| 15% | **419** | +63 |
| 20% | **445** | +89 |
| 25% | **475** | +119 |
| 30% | **509** | +153 |

#### C) Referred vs organic split to keep N = 356 and net ≥ 35,600

Impossible for any `r > 0` if any positive in-window fraction — net is strictly below 35,600 whenever `f × r > 0`. To keep **net** at the organic benchmark you must either grow N (table B) or keep `f` low (short duration + older cohorts aging out of window).

**Practical reading for the recommended 15% × 1 mo:** only the **first month** of each referred subscriber is taxed; at steady state with monthly churn, `f` stays much smaller than under a 6-month window — closer to “new referred cohort / total renewals,” not “all referred lifetime.”

---

## 4. Code Impact Inventory (exact paths on `main`)

> There is **no** model named `ReferralPayout`. Live Stars→TON shares live on **`Payment`** (`referrerShareStars`, `referrerShareStatus`, `settlementTxHash`, `settledAt`). Legacy testnet uses `ReferralTonPayout`.

### 4.1 What gets deleted / retired (if owner approves native cutover)

#### Manual Stars→TON settlement plumbing

| Path | Role |
| --- | --- |
| `backend/src/services/adminReferralPayoutService.js` | List/settle Stars referral TON payouts; 21-day hold helpers |
| `backend/src/controllers/adminPanelController.js` | `adminListReferralPayouts`, `adminSettleReferralPayout` (edit/remove those handlers) |
| `backend/src/routes/adminPanelRoutes.js` | `GET /api/admin-panel/referral-payouts`, `POST /api/admin-panel/referral-payouts/:paymentId/settle` |
| `backend/tests/adminReferralPayouts.test.js` | Admin settle tests |

#### Public treasury / verified payouts feed

| Path | Role |
| --- | --- |
| `backend/src/services/publicAffiliateTrustService.js` | Masked settled feed + treasury address |
| `backend/src/routes/publicRoutes.js` | `GET /api/public/config`, `/settled-referral-payouts`, `/affiliate-trust` (retire or strip payout/treasury fields) |
| `backend/tests/publicAffiliateTrust.test.js` | Public feed tests |

#### First-month Stars→TON share grant

| Path | Role |
| --- | --- |
| `backend/src/services/starsPaymentService.js` | `applyFirstMonthReferralShare` — retire behind flag; stop writing `PENDING` shares |
| `backend/src/models/Payment.js` | Referral share fields can remain for historical rows; stop new `PENDING` writes |
| `backend/src/services/starsRefundService.js` | PENDING-void path becomes legacy-only once no new PENDING shares |

#### Frontend / copy tied to TON referral payouts

| Path | Role |
| --- | --- |
| `src/pages/AdminPanelPage.tsx` | `payouts` tab (settle UI) |
| `src/screens/InviteFriendsScreen.tsx` | 50 Stars / Fragment / verified feed / wallet warnings |
| `src/screens/ConnectWalletScreen.tsx` | ton_proof payout wallet UX (retire **referral** purpose; see note below) |
| `src/screens/ProfileScreen.tsx` | Wallet / earnings referral copy |
| `src/pages/MarketingHomePage.tsx` | Marketing: Stars + 21-day TON settle |
| `src/pages/LegalPage.tsx` | Terms/Privacy referral + treasury paragraphs |
| `src/services/api.ts` | `getAffiliateTrust`, admin referral-payouts client helpers |
| `src/config/ton.ts` | `VITE_PUBLIC_TON_TREASURY_ADDRESS` public treasury helpers (if unused after cutover) |

#### ton_proof / wallet verify (referral payout purpose)

| Path | Role |
| --- | --- |
| `backend/src/services/tonProofService.js` | Challenge + verify |
| `backend/src/controllers/tonProofController.js` | HTTP |
| `backend/src/routes/tonProofRoutes.js` | `/api/ton-proof/*` |
| `backend/src/models/TonProofNonce.js` | Nonce store |

**Note:** ton_proof is also used by the **testnet TON payment** path (`tonPaymentService.js` / `requireVerifiedWallet`). Retire **referral-payout** UX and env (`PUBLIC_TON_TREASURY_ADDRESS`, `YORZA_PUBLIC_TREASURY_ADDRESS`, `VITE_PUBLIC_TON_TREASURY_ADDRESS`) when native ships; keep ton_proof modules only if testnet router tooling remains.

#### Env / docs surface (non-exhaustive)

- `backend/env.example` — treasury + related keys  
- `README.md`, `documents/MVP_STATUS.md`, `documents/UX_UI.md` — product copy for 50 Stars → TON  

### 4.2 What stays

| Capability | Paths / constants |
| --- | --- |
| Signup attribution `ref_CODE` | `referralService.js`, `telegramAuth.normalizeReferralCode`, `User.referralCode`, bot `/start ref_` |
| Velocity caps **3/hr, 10/day** | `featureFlags.referralVelocityLimits`, `FEATURE_REFERRAL_VELOCITY_LIMIT` |
| Active-invitee YP milestones **1/5/10 → 500/1,500/3,000 YP** via `awardPoints()` | `referralMilestones.js`, `referralMilestoneService.js`, `FEATURE_REFERRAL_MILESTONES` |
| Active definition ≥100 taps **or** level ≥2 | `REFERRAL_ACTIVE_MIN_TAPS`, `REFERRAL_ACTIVE_MIN_LEVEL` |
| Closed-loop YP (not cash, not TON/Stars redeemable) | `pointsService.awardPoints`, Terms copy, `PointTransaction` |
| Stars subscription 100★ / 30d + perks | `subscriptionPerk.js`, `starsPaymentService.js` |
| Stars auto-renew flag + entitlement math | `FEATURE_STARS_AUTO_RENEW` (default **false**) |
| Admin Stars refunds + entitlement clamp | `FEATURE_STARS_REFUND`, `starsRefundService.js` |
| Leaderboard referrals type | `LeaderboardScreen` / league sources |

### 4.3 Migration plan for existing `PENDING` payouts

**Invariant:** no owed `PENDING` TON share is dropped or double-paid.

1. **Freeze new obligations** — ship `FEATURE_NATIVE_STARS_AFFILIATE=true` (name TBD) that skips `applyFirstMonthReferralShare` **before** enabling Telegram’s program (or in the same release with flag default off until PENDING drain).
2. **Inventory** — admin `GET /api/admin-panel/referral-payouts`: export all `referrerShareStatus=PENDING` with `referrerShareStars > 0` (wallet, Stars owed, `confirmedAt`, `fragmentHoldEndsAt`).
3. **Settle or commute** each row:
   - **Preferred:** settle in TON as today (`POST .../settle` + tx hash) after hold policy.
   - **Alt (owner decision):** one-time Stars/credit commute — only with written owner approval and Terms update; not available via Telegram StarRef retroactively.
4. **Do not** enable StarRef commission for the same historical first-month charges (Telegram will not re-attribute past YORZA `ref_` signups into StarRef).
5. **Mark cutover date** in ops notes; after zero `PENDING`, hide admin payouts tab + public feed; retain `SETTLED`/`VOIDED` rows for audit.
6. **Double-pay guard:** assert no code path can both write `PENDING` and rely on StarRef for the same `telegram_payment_charge_id`.

### 4.4 Terms / privacy / UI copy changes required

| Surface | Today **[CODE]** | After native (draft direction) |
| --- | --- | --- |
| `/terms` (`LegalPage.tsx`) | 50% first month → TON after ~21d Fragment; renewals stay with YORZA; wallet required; operator placeholder | Describe Telegram StarRef % + period; payouts in **Stars by Telegram**; no operator TON treasury referral payout; keep YP closed-loop + 18+ + refunds |
| `/privacy` | Stores verified TON payout address; public masked feed | Drop or narrow TON address purpose; drop public TON payout feed disclosure if removed |
| Invite tab | 50 Stars / Fragment / treasury / verified feed | Point users to Telegram affiliate join + Star balance; keep YP milestone copy |
| Marketing `/home` | 21-day TON settle | Native Stars commission messaging |
| Admin payouts tab | Manual settle | Legacy drain UI then remove |
| Operator placeholders | `[OPERATOR LEGAL NAME], [JURISDICTION]` | **Owner-only** legal fill-in before public marketing |

### 4.5 Abuse & fraud differences

| Vector | Current manual TON **[CODE]** | Native Stars **[VERIFIED / MODELED]** |
| --- | --- | --- |
| Self-referral | App rejects self-code; velocity 3/hr 10/day on signup attribution | Telegram attributes first Mini App start via StarRef link; multi-account still possible — platform ToS + YORZA velocity on `ref_` remain relevant **[MODELED]** |
| Missing wallet / siphon | Share skipped if unverified wallet; first-month flag still consumed | No YORZA wallet gate; Telegram pays Stars to affiliate balance |
| Refund abuse | Admin refund voids `PENDING`; warns if already `SETTLED` (TON may already be sent) | Telegram may debit affiliate Stars; YORZA still clamps entitlement |
| Multi-account farming | Velocity + active-invitee thresholds for YP | StarRef may still pay on real Stars purchases from farm accounts — **economic** abuse shifts to paid Stars cost; monitor refund rates **[MODELED]** |
| Fake “verified payout” social proof | Public feed of SETTLED tx hashes | Feed retires; trust shifts to Telegram balances |
| Treasury drain / wrong tx hash | Human settle risk | Eliminated for referral path |

---

## 5. Legal & Platform Risk Notes (Dubai context)

> **Not legal advice.** Flagged items are for the owner and a Dubai-qualified adviser.

### Why native Stars settlement materially reduces risk vs manual TON

1. **No operator treasury referral payouts** — today YORZA discloses a public TON treasury and settles affiliate obligations in TON (`PUBLIC_TON_TREASURY_ADDRESS` / Invite + Terms). That is a **virtual-asset payout** surface. Native commissions settle as **Telegram Stars** on Telegram’s rails.
2. **Less MLM / “deposit to earn” appearance** — Terms already say affiliates never deposit; removing TON cash-out theater and the public payout feed further distances the product from investment-style marketing.
3. **YP stays closed-loop** — milestones remain off-chain score, not redeemable for TON/Stars (keep that bright line).

### Remaining owner-only questions (explicit)

1. **VARA / virtual-asset positioning:** After retiring TON referral payouts, does the product still touch virtual assets in a way that needs a Dubai VARA licence, or can it be positioned as a Stars-denominated digital entertainment Mini App with closed-loop YP? *(Owner + counsel.)*
2. **Operator identity:** Replace `[OPERATOR LEGAL NAME], [JURISDICTION]` on `/terms` and `/privacy` before relying on those pages publicly. *(Owner.)*
3. **Tax:** Who reports Stars affiliate income (end users / channels)? YORZA should not give tax advice; Terms should say so for Stars as they do for TON today. *(Owner + counsel.)*
4. **Commission lock-in:** Confirm acceptance that **15% / 1 month** can only go **up** without program termination. *(Owner.)*
5. **Region / availability:** Affiliate program may be unavailable in some regions (`starref_*` config). Fallback messaging? *(Owner.)*
6. **Dual links:** Keep YORZA `ref_` for YP while StarRef pays Stars — disclose both clearly to avoid “two programs” confusion. *(Owner / product.)*

---

## 6. Ready-to-Execute Implementation Plan (gated on owner approval)

**Do not execute until the owner explicitly approves** this evaluation (commission %, duration, PENDING drain method, Terms operator fields).

### 6.1 Feature flag

- Add `FEATURE_NATIVE_STARS_AFFILIATE` (default **`false`**).
- When `true`: skip `applyFirstMonthReferralShare`; hide TON payout CTA / public feed / admin settle (or admin settle remains for PENDING drain only via `FEATURE_LEGACY_TON_REFERRAL_SETTLE`).

### 6.2 Suggested PR sequence (separate from this docs PR)

| PR | Branch (example) | Contents |
| --- | --- | --- |
| A | `cursor/affiliate-flag-drain-…` | Flags + stop new PENDING + admin drain checklist script |
| B | `cursor/affiliate-native-copy-…` | Terms/Privacy/Invite/Marketing/Admin UI copy; treasury feed off |
| C | `cursor/affiliate-retire-ton-settle-…` | Remove settle routes/services/tests after PENDING = 0 |
| D | Ops (no code) | Owner enables StarRef in Telegram UI at **15% / 1 month** |

### 6.3 Files to edit/remove (implementation wave)

See Section 4.1–4.2. Minimal first merge: flag in `featureFlags.js` + `starsPaymentService.js` + Invite/Legal copy + admin tab gate.

### 6.4 Migration script (outline)

```text
scripts/listPendingStarsReferralShares.js
  → CSV: paymentId, referrerId, wallet, stars, confirmedAt, holdEndsAt, status

scripts/assertNoPendingReferralShares.js
  → exit 1 if any PENDING remain (CI gate before PR C)
```

### 6.5 Tests

- Unit: flag off → still creates PENDING as today; flag on → share `NONE` / 0.
- Refund: legacy PENDING void still works during drain.
- Public feed: empty/disabled when flag on.
- Regression: milestones + velocity + Stars confirm + auto-renew + refund clamp unchanged.
- Manual: enable StarRef in Telegram test bot; buy Stars via affiliate link; confirm Bot API transaction shows `AffiliateInfo`; confirm **no** new PENDING row.

### 6.6 Manual checklist (owner)

- [ ] Read this doc; choose final **%** and **duration** (recommended 15% / 1 mo).
- [ ] Counsel sign-off on Dubai / VARA positioning questions (Section 5).
- [ ] Fill operator legal placeholders on Terms/Privacy.
- [ ] Export + settle all `PENDING` shares.
- [ ] Set `FEATURE_NATIVE_STARS_AFFILIATE=true` in production.
- [ ] Create Telegram affiliate program at agreed % / period.
- [ ] Verify one live referred Stars purchase; confirm no double-pay.
- [ ] Update Invite share text to StarRef join instructions + keep `ref_` for YP if dual-path retained.
- [ ] Remove public treasury marketing once feed is off.

### 6.7 Rollback

- Feature flag back to `false` restores code-side TON share grants (only for **new** first months).
- Telegram program: terminate (24h) if needed; cannot “lower” in place.
- Already-settled TON and already-paid StarRef commissions are not clawed back by YORZA code.

---

## Appendix A — Grounding snapshot (`main` @ `81cbc2c`)

| Fact | Location |
| --- | --- |
| 50% first-month Stars share | `backend/src/services/starsPaymentService.js` (`applyFirstMonthReferralShare`) |
| Renewals pay 0 share | same file, renewal `Payment.create` branch |
| 21-day hold constant | `backend/src/services/adminReferralPayoutService.js` `FRAGMENT_HOLD_MS` |
| Admin settle routes | `backend/src/routes/adminPanelRoutes.js` |
| Public feed routes | `backend/src/routes/publicRoutes.js` |
| YP milestones 500/1500/3000 | `backend/src/constants/referralMilestones.js` |
| Velocity 3/hr 10/day | `backend/src/config/featureFlags.js` |
| Terms referral paragraph | `src/pages/LegalPage.tsx` |
| Invite link `?start=ref_` | `InviteFriendsScreen.tsx`, `userRoutes.js`, `telegramBot.js` |
| No StarRef implementation in repo | codebase search: no `updateStarRefProgram` / `AffiliateInfo` / `starref_` |

## Appendix B — Source links (Telegram)

- https://telegram.org/blog/affiliate-programs  
- https://telegram.org/tos/affiliate-program  
- https://core.telegram.org/api/bots/referrals  
- https://core.telegram.org/method/bots.updateStarRefProgram  
)
