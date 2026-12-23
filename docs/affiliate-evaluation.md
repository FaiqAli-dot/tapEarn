# YORZA Native Telegram Stars Affiliate Evaluation

**Status:** Evaluation only — **no implementation** without explicit owner approval after reading this document.  
**Branch base:** `main` @ `81cbc2c` (Phase 0 #23, Phase 1 #24, Phase 2 #25).  
**Scope of this PR:** this file only (`docs/affiliate-evaluation.md`).  
**Revision:** Owner review of PR #28 — attribution gap, dual-link architecture, cutover invariants, complete `PENDING` drain inventory, and **20% × 3 months vs 15% × 1 month**.

---

## 1. Executive Summary & Clear Recommendation

### Recommendation

**Yes — replace YORZA’s manual TON referral settlement with Telegram’s native Stars Affiliate Program for Mini Apps**, after draining owed `PENDING` TON shares and updating Terms/Privacy/UI. Keep closed-loop **YP invite milestones** and decide explicitly how they reconcile with StarRef links (Section 2.2). Do **not** run TON first-month shares and StarRef commissions on the same conversion.

### Exact starting commission (raise-only lock-in) — revised for owner lean

| Option | Rate | Duration | Verdict |
| --- | ---: | ---: | --- |
| A (prior doc default) | **15%** | **1 month** | Max raise-only optionality; affiliate EV far below today’s 50★ first-month promise |
| B (owner lean) | **20%** | **3 months** | Near parity with current ~50★ EV by M3 under modeled retention (~45★); locks a higher floor |
| C (step path) | **20%** | **1 month** | Middle ground: competitive first-month rate, duration still raisable to 3 |

**Clear recommendation for YORZA now:** start at **20% × 1 month**, then **raise duration to 3 months** after 1–2 billing cycles of refund/attribution data — **unless** creator recruitment is already blocked without a 3-month story, in which case lock **20% × 3 months** on day one.

Why not jump straight to the owner’s lean of **20% × 3 months** by default:

- Raise-only means a 3-month floor cannot be shortened without terminating the program (~24h link death + cooldown).
- Auto-renew (when enabled) makes a 3-month window tax **renewals**, not just first purchase — the long-run cost on the ~356 renewing target is materially higher than 15% × 1 or 20% × 1 (Section 3.7).
- Affiliate motivation: **20% × 3** is the honest match to “about as good as today’s 50★” under modeled retention; **20% × 1** is still better than **15% × 1** for creators and leaves the duration lever unused.

**Do not** start at 25–30% or a 6-month window. Those floors are hard to unwind.

Full side-by-side numbers: **Section 3.7**.

### Why replace (product + ops)

Verified on `main` today: first Stars month → `floor(stars/2)` = **50 Stars** share → `Payment.referrerShareStatus = PENDING` → admin pastes a TON tx hash → public “verified payouts” feed. That path requires a **verified TON wallet**, a **public treasury**, and **manual settlement** after a display-only ~21-day Fragment hold (`adminReferralPayoutService.js`). Native Stars affiliate moves attribution, hold, and payout into Telegram Stars — removing operator treasury payout ops and most virtual-asset payout surface.

### Hard problems this revision surfaces (must resolve before implementation)

1. **First-start attribution gap** — StarRef only attributes users who have **not previously started** the Mini App via that referral flow; YORZA’s `ref_` binding is also first-touch-at-signup but differs in edge cases (Section 2.1).
2. **Dual-link split** — StarRef links bypass YORZA YP milestones and velocity caps unless architecture reconciles them (Section 2.2).
3. **Cutover / rollback invariants** — zero-pay and double-pay guards need explicit state tags (Section 4.3).

### Owner-only decisions (not made here)

- Dubai licence / **VARA vs non-virtual-asset** positioning once TON payouts stop.
- Legal operator name + jurisdiction placeholders on `/terms` and `/privacy`.
- Final lock-in of **commission % and duration** (raise-only after activation) — choose among A / B / C above.
- Dual-link architecture option (Section 2.2 Options 1–4).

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
   - **`commission_permille`** — Stars to the affiliate per 1000 Stars the bot receives from referred users’ in-app Stars purchases (e.g. 200 = 20%).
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

There is **no** `startapp` / clan deep-link format in this repo (grep-empty on `main`). Bot `/start ref_CODE` opens the Mini App with `?start=` (`telegramBot.js`, `useTelegram.ts`, `userRoutes.js`).

### Caveats relevant to YORZA

1. **Raise-only** makes conservative starts mandatory (but “conservative” ≠ always 15% × 1 — see Section 3.7).
2. Native **21-day hold** is on the **affiliate’s Stars**, not on YORZA’s treasury TON send.
3. YORZA’s current “21-day Fragment hold” is **display-only** in admin UI; `settleStarsReferralPayout` does **not** enforce it server-side **[CODE]**.
4. Refunds today void `PENDING` shares in-app (`starsRefundService.js`); under native, Telegram may claw back affiliate Stars — YORZA should still clamp entitlements as today.
5. Program may be unavailable by region/user/config without notice (ToS §4) **[VERIFIED]**.
6. **First-start attribution** and **dual links** are the two largest product gaps vs today’s `ref_` system (Sections 2.1–2.2).

---

### 2.1 First-start attribution gap (StarRef vs YORZA `ref_`)

#### What Telegram StarRef attributes **[VERIFIED]**

Official wording (blog + MTProto referrals docs):

> Any Telegram user who **starts the mini app for the first time** after following a referral link will be considered a successful referral — and any purchases they make with Telegram Stars will earn commissions for the respective affiliate.

Commission period then runs `duration_months` from that **import / first-start-via-link** moment (ToS §2.1).

**Implication:** if a user has **already started** the bot / Mini App (organic, friend `ref_`, ads, prior `/start`), a later click on a StarRef link generally **does not** re-attribute them. StarRef is a **cold first-start** system, not a last-click retargeting system.

Exact edge cases (already opened Mini App via WebApp button without `/start`, deleted chat and returned, etc.) are **Telegram-platform behavior** — treat as **[MODELED]** until proven in a live test bot. Do not promise retargeting attribution in marketing copy.

#### What YORZA `ref_` attributes today **[CODE]**

| Rule | Behavior | Source |
| --- | --- | --- |
| When binding runs | On **first user create** via `applyReferralOnSignup` | `referralService.js`, `userController.js` |
| Already referred | Rejected (`already_referred`) — `referrerId` / `referredBy` locked permanently | `referralService.js` |
| Self-referral | Rejected | same |
| Velocity | 3/hr, 10/day on referrer’s `referrals[].joinedAt` | `checkReferralVelocity` |
| Late `ref_` after account exists | **No rebind** — signup path only | `applyReferralOnSignup` early return |
| Stars share eligibility | Uses locked `user.referrerId` at first Stars confirm; needs referrer `walletVerified` | `applyFirstMonthReferralShare` |
| Consumed without pay | `tonFirstCommissionConsumed = true` even if wallet missing → share stays `NONE` | `starsPaymentService.js` |

So YORZA is also **first-touch-at-account-creation**, not last-click. The systems look similar at first glance but **fail different users**.

#### Gap matrix (who earns / who doesn’t)

| User journey | YORZA `ref_` today | StarRef native | Revenue / UX implication |
| --- | --- | --- | --- |
| Never used bot → clicks StarRef → first start → pays | No YORZA `referrerId` unless StarRef URL also carries `ref_` (it won’t by default) | **Affiliate earns Stars** for duration | Creator paid; **YP milestones not credited** unless dual-link reconciled (2.2) |
| Never used bot → clicks YORZA `ref_` → signup → pays | **Referrer locked**; 50★ PENDING if wallet OK | **No StarRef commission** (wrong link type) | After cutover with TON path off: referrer gets **YP only** unless they used StarRef |
| Already started bot organically → later clicks StarRef → pays | No `referrerId` (too late) | **Typically no commission** (not first start) | **Zero affiliate pay** — both systems miss |
| Already started via `ref_A` → later clicks StarRef of B → pays | Stays with A; A gets first-month TON share today | B typically **cannot** steal attribution | Good anti-hijack; after cutover A gets **no StarRef Stars** either (wrong rail) unless A also had StarRef on first start |
| Starts via StarRef → later also has YORZA `ref_` in storage | If account already created without `ref_`, `ref_` never binds | StarRef already attributed | YP milestones miss; Stars still pay via Telegram |
| Starts bot with `/start` (no ref) → opens Mini App → friend sends `ref_` before first API create | Race: whichever hits `getOrCreateUser` first wins | N/A | Existing race; StarRef doesn’t fix it |

#### Revenue implications **[MODELED]**

1. **Existing YORZA user base is largely ineligible for StarRef re-attribution.** Friends who already opened the Mini App cannot be “re-referred” into StarRef for Stars commission. Creators promoting into an already-warm audience earn **less** than a greenfield Mini App.
2. **Cutover kills TON shares for `ref_`-only first starts.** If Invite UI keeps sharing only `?start=ref_CODE` after TON path is flagged off, converting referrals produce **zero Stars commission** (Telegram never saw a StarRef import) and **zero PENDING TON** — a **zero-pay** failure mode unless dual-link or mandatory StarRef share is enforced.
3. **Warm → pay journeys** (try free → subscribe later) are fine for StarRef **only if** the **first** Mini App start was via the StarRef link. If they tried the app first, then subscribed after a creator link, creator gets **$0**.
4. **Auto-renew** does not fix attribution: renewals only pay StarRef if the user was attributed at first start and is still inside `duration_months`.

#### UX implications

- Invite copy must stop promising “share this link → earn on their first month” for the **old** `ref_` URL once TON settlement is retired.
- Creators need a **StarRef join** step (Telegram UI / Settings → My Stars / affiliate connect) to obtain the commission link — higher friction than copying `ref_` today, but unlocks channel/creator marketplace discovery.
- Players need clear messaging: “Already opened YORZA? A new invite link won’t re-assign your referrer.”
- Support load: “I shared my link but got nothing” will spike unless first-start rules are explained in Invite + Terms.

#### Mitigation options (product — owner picks)

| Mitigation | Effect | Cost |
| --- | --- | --- |
| **Mandatory StarRef as only share URL** after cutover | Aligns commission attribution with share CTA | Loses automatic YP binding unless reconciled (2.2) |
| **Composite onboarding** — StarRef link landing that also deep-links `ref_` into Mini App start param | Attempt both rails on first start | Engineering + uncertain Telegram URL composition; must be proven on a test bot |
| **Keep `ref_` for YP only**; Stars via StarRef only | Honest split | Two links / two CTAs; creator confusion |
| **Grandfather warm users** with a temporary YORZA TON/Stars commute | Pays edge cases | Reintroduces operator payout complexity — fights the point of native |

**Owner decision:** which mitigation is acceptable before enabling StarRef in production.

---

### 2.2 Dual-link split: StarRef vs YORZA `ref_` — conflict & architecture options

#### Concrete conflict **[CODE] + [VERIFIED]**

| Concern | YORZA `ref_` link `t.me/<bot>?start=ref_<CODE>` | Telegram StarRef `connectedBotStarRef.url` |
| --- | --- | --- |
| Who generates URL | YORZA backend / Invite UI from `User.referralCode` | Telegram when affiliate **joins** the program |
| What it sets | `User.referredBy`, `User.referrerId`, `referrals[]` | Telegram-side StarRef participant record (not in YORZA DB today) |
| YP milestones 1/5/10 | **Yes** — via `referrerId` → `maybeCreditActiveReferral` → `awardPoints` | **No** — bypasses YORZA entirely |
| Velocity 3/hr 10/day | **Yes** — `checkReferralVelocity` on signup | **No** — Telegram does not enforce YORZA caps |
| Stars money today | First-month 50★ → TON PENDING | N/A (not implemented) |
| Stars money after native | Must be **off** to avoid double-pay | Automatic % for `duration_months` |
| Wallet / ton_proof | Required for TON share | Not required |

**If creators share only StarRef:** velocity caps and YP milestones **do not run** → invite farms can inflate StarRef participants without hitting YORZA’s 3/hr 10/day gate; inviters get **Stars but no YP milestones**.

**If creators share only `ref_` after TON path off:** YP milestones work; **Stars commission is $0** (attribution gap / wrong rail).

**If both links circulate without reconciliation:** unpredictable mix — some users grant YP only, some Stars only, some both (if composite), some neither.

#### Architectural options

##### Option 1 — StarRef-only for money; retire `ref_` share CTA (YP milestones become optional / sunset)

- Invite primary CTA: “Join YORZA affiliate program in Telegram → copy your StarRef link.”
- Stop promoting `ref_` in UI (may keep internally for legacy users).
- **Pros:** Single money rail; no double-pay; matches Telegram marketplace.  
- **Cons:** Loses YP milestone engagement loop unless rebuilt on another signal; velocity caps no longer protect signup attribution (only Telegram’s own abuse tools); existing `referrerId` graph freezes for new users.

##### Option 2 — Dual independent rails (StarRef = Stars, `ref_` = YP only) **[recommended default if milestones stay]**

- Two explicit CTAs or one screen with “Earn Stars (Telegram link)” + “Earn YP milestones (YORZA link).”
- Prefer teaching creators to share **StarRef** for paid traffic; keep `ref_` for friends who should count toward 500/1,500/3,000 YP.
- Feature-flag: `applyFirstMonthReferralShare` **always off** when native live.
- **Pros:** Preserves YP economy; clear separation; velocity still applies to YP path.  
- **Cons:** Two links confuse users; StarRef-only traffic skips velocity + milestones; support burden.

##### Option 3 — Composite / bridged first-start (one link attempts both)

- Ideal end state: one URL that (a) imports StarRef for Telegram and (b) passes `ref_<CODE>` into Mini App `start_param` so `applyReferralOnSignup` still runs.
- **Pros:** One share button; Stars + YP + velocity on the same first start.  
- **Cons:** **Not verified** that StarRef URLs can carry YORZA `ref_` payloads; requires live Bot API / client experiments before promising. If impossible, do not market as one-link.
- Implementation gate: spike PR on a test bot **before** product copy claims “one link does both.”

##### Option 4 — Server-side StarRef observation → synthetic `ref_` bind

- On Stars `successful_payment` / star transaction with `AffiliateInfo`, map Telegram affiliate identity → YORZA user and set `referrerId` if empty.
- **Pros:** Could restore milestones for StarRef-attributed payers.  
- **Cons:** AffiliateInfo may identify channel/bot peers, not always a YORZA user; binding **after** payment breaks “signup-only” invariants; velocity bypass risk; high engineering complexity; easy to get wrong on cutover.

#### Trade-off summary

| Option | Creator UX | YP milestones | Velocity caps | Double-pay risk | Eng cost |
| --- | --- | --- | --- | --- | --- |
| 1 StarRef-only | Simple money | Weak / gone | Weak for invites | Low if TON off | Low |
| 2 Dual rails | Two links | Kept on `ref_` | Kept on `ref_` | Low if TON off | Low–med |
| 3 Composite | Best if possible | Kept | Kept | Low if TON off | Med + spike risk |
| 4 Observe→bind | One money link | Maybe | Bypass risk | Med | High |

**Evaluation recommendation:** ship cutover plan assuming **Option 2**, spike **Option 3** in parallel; do not bet the launch on Option 3 or 4 without a passing live test. Owner must pick before Invite UI rewrite.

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

| Use of Stars | Assumed USD / Star |
| --- | --- |
| Cash-out (Fragment-like) | **$0.013** |
| Telegram Ads reinvestment | **$0.02** |

### 3.3 Retention curve **[MODELED — not measured from YORZA production]**

Assumes monthly charges while retained, and that the first purchase falls inside the StarRef window (first-start gap already discussed — this table is **conditional on successful StarRef attribution**).

| Month since first payment | Still paying | Cumulative expected payments |
| --- | ---: | ---: |
| 1 | 100% | 1.00 |
| 2 | 70% | 1.70 |
| 3 | 55% | 2.25 |
| 4 | 45% | 2.70 |
| 5 | 40% | 3.10 |
| 6 | 35% | 3.45 |

### 3.4 Affiliate earnings per referred converting subscriber

**Formula (native):**  
`expected_affiliate_Stars = commission_rate × 100 × Σ retention_m` for months `m = 1 .. min(horizon, duration)`.

**Current model:** always **50** Stars total (first month only), if wallet verified at confirm.

USD shown as `cash-out @ $0.013` / `Ads @ $0.02`.

| Model | M1 Stars | M1 USD | M3 Stars | M3 USD | M6 Stars | M6 USD |
| --- | ---: | --- | ---: | --- | ---: | --- |
| **Current (50% first month → TON)** | **50** | $0.65 / $1.00 | **50** | $0.65 / $1.00 | **50** | $0.65 / $1.00 |
| Native **15% × 1 mo** | 15 | $0.20 / $0.30 | 15 | $0.20 / $0.30 | 15 | $0.20 / $0.30 |
| Native **15% × 3 mo** | 15 | $0.20 / $0.30 | 33.75 | $0.44 / $0.68 | 33.75 | $0.44 / $0.68 |
| Native **15% × 6 mo** | 15 | $0.20 / $0.30 | 33.75 | $0.44 / $0.68 | 51.75 | $0.67 / $1.04 |
| Native **20% × 1 mo** | 20 | $0.26 / $0.40 | 20 | $0.26 / $0.40 | 20 | $0.26 / $0.40 |
| Native **20% × 3 mo** | 20 | $0.26 / $0.40 | **45** | $0.59 / $0.90 | **45** | $0.59 / $0.90 |
| Native **20% × 6 mo** | 20 | $0.26 / $0.40 | 45 | $0.59 / $0.90 | 69 | $0.90 / $1.38 |
| Native **25% × 1 mo** | 25 | $0.33 / $0.50 | 25 | $0.33 / $0.50 | 25 | $0.33 / $0.50 |
| Native **25% × 3 mo** | 25 | $0.33 / $0.50 | 56.25 | $0.73 / $1.13 | 56.25 | $0.73 / $1.13 |
| Native **25% × 6 mo** | 25 | $0.33 / $0.50 | 56.25 | $0.73 / $1.13 | 86.25 | $1.12 / $1.73 |
| Native **30% × 1 mo** | 30 | $0.39 / $0.60 | 30 | $0.39 / $0.60 | 30 | $0.39 / $0.60 |
| Native **30% × 3 mo** | 30 | $0.39 / $0.60 | 67.5 | $0.88 / $1.35 | 67.5 | $0.88 / $1.35 |
| Native **30% × 6 mo** | 30 | $0.39 / $0.60 | 67.5 | $0.88 / $1.35 | 103.5 | $1.35 / $2.07 |

### 3.5 Operator net Stars (per attributed referred converter)

| Model | Operator expected Stars by M1 / M3 / M6 |
| --- | --- |
| Current | **50 / 175 / 295** (50 kept on first + 100% of modeled later renewals) |
| Native 15% × 1 | **85 / 210 / 330** |
| Native 20% × 1 | **80 / 205 / 325** |
| Native 15% × 3 | **85 / 191.25 / 311.25** |
| Native 20% × 3 | **80 / 180 / 300** |
| Native 25% × 6 | **75 / 168.75 / 258.75** |
| Native 30% × 6 | **70 / 157.5 / 241.5** |

**Steady-state insight:** today’s mature renewing base is **nearly commission-free**. Native duration keeps taxing referred renewals for 1–3+ months — the real long-run cost driver, especially once `FEATURE_STARS_AUTO_RENEW` is enabled.

### 3.6 Impact on ~356 renewing-subscribers / month revenue target **[MODELED]**

Gross Stars if all organic: `356 × 100 = 35,600 Stars/month`  
USD: `× $0.013 ≈ $463` cash-out-eq / `× $0.02 ≈ $712` Ads-eq.

Let `r` = commission rate, `f` = fraction of that month’s renewing charges still inside a StarRef window.  
Operator net ≈ `35600 × (1 − f × r)`.

#### A) Hold volume at 356 — net Stars

| Mix | 15% | 20% | 25% | 30% |
| --- | --- | --- | --- | --- |
| **All organic** `f=0` | 35,600 | same | same | same |
| **25% in-window** | 34,265 | 33,820 | 33,375 | 32,930 |
| **50% in-window** | 32,930 | 32,040 | 31,150 | 30,260 |
| **100% in-window** | 30,260 | 28,480 | 26,700 | 24,920 |

#### B) Renewing N needed for 35,600 **net** if `f=1`

| Rate | Required N | vs 356 |
| ---: | ---: | ---: |
| 15% | **419** | +63 |
| 20% | **445** | +89 |
| 25% | **475** | +119 |
| 30% | **509** | +153 |

#### C) Duration’s effect on steady-state `f` **[MODELED]**

Approximate share of renewals still in-window if every new referred sub is StarRef-attributed and cohorts age out:

| Duration | Rough steady-state `f` if referred_fraction of new subs = `g`, churn ~monthly | Notes |
| --- | --- | --- |
| 1 month | ≈ `g × (new referred first-month / all renewals)` — often **small** | Only first charge taxed |
| 3 months | ≈ larger — on the order of **~2–3×** the 1-month `f` for the same `g` | Renewals M2–M3 taxed |
| 6 months | still larger | Avoid at launch |

Exact `f` needs production cohort math; use the table directionally when comparing 15%×1 vs 20%×3.

---

### 3.7 Owner lean: **20% × 3 months** vs **15% × 1 month** (and step-up paths)

#### Side-by-side (same modeled retention)

| Metric | **15% × 1 mo** | **20% × 1 mo** | **20% × 3 mo** (owner lean) | Current 50% M1→TON |
| --- | ---: | ---: | ---: | ---: |
| Affiliate Stars by M1 | 15 | 20 | 20 | **50** |
| Affiliate Stars by M3 | 15 | 20 | **45** | 50 |
| Affiliate Stars by M6 | 15 | 20 | **45** | 50 |
| Affiliate USD M3 @ $0.013 / $0.02 | $0.20 / $0.30 | $0.26 / $0.40 | **$0.59 / $0.90** | $0.65 / $1.00 |
| Operator Stars by M3 (per attributed ref) | 210 | 205 | **180** | 175 |
| Raise-only floor locked | 15% / 1 mo | 20% / 1 mo | **20% / 3 mo** | N/A (YORZA-controlled) |
| Can raise rate later without terminate? | Yes | Yes | Yes | Yes (app-side) |
| Can **shorten** duration later without terminate? | N/A (already 1) | N/A (already 1) | **No** | Yes |
| Can **lower** rate later without terminate? | **No** | **No** | **No** | Yes |

#### Impact on ~356 renewing target

Assume a mid-growth mix where referred-in-window share `f` differs by duration:

| Scenario | Assumed `f` | Net Stars @ 15% | Net Stars @ 20% | Gap vs 35,600 |
| --- | ---: | ---: | ---: | --- |
| Organic-heavy, 1-mo window | 0.10 | 35,060 | 34,880 | −540 / −720 |
| Balanced, 1-mo window | 0.20 | 34,520 | 34,240 | −1,080 / −1,360 |
| Balanced, 3-mo window | **0.40** | 33,440 | **32,768** | −2,160 / **−2,832** |
| Creator-heavy, 3-mo window | **0.60** | 32,360 | **31,328** | −3,240 / **−4,272** |

**Read:** moving from 15%×1 (`f≈0.2`) to 20%×3 (`f≈0.4`) is not “+5 points of rate” — it is roughly **~2× the in-window mass × higher rate**. On a 356 base that is ~**1.8k–2.8k Stars/month** extra affiliate cost in the balanced case (**~$23–$36** @ $0.013, or **~$36–$56** @ $0.02) — small in absolute USD at current Star assumptions, but **structurally permanent** until terminate-and-recreate.

#### Manual renew vs auto-renew

| Mode | `FEATURE_STARS_AUTO_RENEW` today | Effect on 20% × 3 |
| --- | --- | --- |
| **Manual** (default **false** **[CODE]**) | User must re-buy | Many referred users may **not** produce M2–M3 charges → realized affiliate EV **below** the 45★ model; operator margin better than table |
| **Auto-renew on** | Telegram charges every 30d until cancel | Model’s 45★ EV becomes **much more likely**; 3-month window **fully loads** renewals; margin pressure rises |

**Honest implication:** locking **20% × 3** before auto-renew is on is a milder commitment than locking it **after** auto-renew is on. If the owner plans to enable auto-renew soon, treat 20%×3 as a **renewal tax decision**, not just a first-month marketing decision.

#### Creator / affiliate motivation

| Audience | 15% × 1 | 20% × 1 | 20% × 3 |
| --- | --- | --- | --- |
| vs today’s “50 Stars first month” promise | **Severe cut** (−70% M1) | Still −60% M1 | M1 still −60%, but **M3 EV ≈ 45 ≈ near parity** |
| Channel / marketplace listing competitiveness | Weak | OK if duration story is “we’ll extend” | **Strong** without promising future raises |
| Wallet friction removed | Helps all native options equally | same | same |

Creators who produce **retained** subscribers prefer **20% × 3**. Creators who only drive one-off trials prefer higher **rate** more than duration — but Telegram’s raise-only rule means starting high on rate is the riskier lock.

#### Step-up paths (recommended decision tree)

```text
Need creators to join this week with a 3-month story?
  YES → lock 20% × 3 months (owner lean). Accept raise-only floor.
  NO  → start 20% × 1 month.
         After 1–2 cycles of refund + attribution data:
           if creator recruitment weak → RAISE duration to 3 (allowed).
           if refund abuse high → keep duration at 1; optionally RAISE rate only if needed.
         Avoid starting 15% × 1 unless margin panic: it undercuts Invite conversion vs current 50★ brand.
```

#### Final call on the lean

| Choice | When it is right |
| --- | --- |
| **Start 20% × 3 months** (owner lean) | Creator/channel launch is the bottleneck **now**; auto-renew not imminent **or** owner accepts renewal tax; willing to terminate-and-recreate if wrong |
| **Start 20% × 1 month** (doc recommendation) | Want near-competitive rate without locking renewal tax; plan to raise duration once data is clean |
| **Start 15% × 1 month** | Only if operator margin is existential and creators will tolerate a sharp cut from 50★ |

**Recommendation:** Prefer **20% × 1 month → raise to 3 months** over jumping straight to **20% × 3**, unless the owner explicitly prioritizes creator acquisition speed over optionality. If the owner’s lean is firm for go-to-market messaging (“earn for 3 months”), **20% × 3 is acceptable** — the absolute Star cost at $0.013 is still modest vs eliminating TON treasury ops and VARA-facing payout surface — but document the renewal-tax + raise-only irreversibility in Terms and ops runbooks.

---

## 4. Code Impact Inventory (exact paths on `main`)

> There is **no** model named `ReferralPayout`. Live Stars→TON shares live on **`Payment`** (`referrerShareStars`, `referrerShareStatus`, `settlementTxHash`, `settledAt`). Legacy testnet uses `ReferralTonPayout` (out of scope for Stars drain except note below).

### 4.1 What gets deleted / retired (if owner approves native cutover)

#### Manual Stars→TON settlement plumbing

| Path | Role |
| --- | --- |
| `backend/src/services/adminReferralPayoutService.js` | List/settle Stars referral TON payouts; 21-day hold helpers |
| `backend/src/controllers/adminPanelController.js` | `adminListReferralPayouts`, `adminSettleReferralPayout` |
| `backend/src/routes/adminPanelRoutes.js` | `GET /api/admin-panel/referral-payouts`, `POST /api/admin-panel/referral-payouts/:paymentId/settle` |
| `backend/tests/adminReferralPayouts.test.js` | Admin settle tests |

#### Public treasury / verified payouts feed

| Path | Role |
| --- | --- |
| `backend/src/services/publicAffiliateTrustService.js` | Masked settled feed + treasury address |
| `backend/src/routes/publicRoutes.js` | `GET /api/public/config`, `/settled-referral-payouts`, `/affiliate-trust` |
| `backend/tests/publicAffiliateTrust.test.js` | Public feed tests |

#### First-month Stars→TON share grant

| Path | Role |
| --- | --- |
| `backend/src/services/starsPaymentService.js` | `applyFirstMonthReferralShare` — retire behind flag |
| `backend/src/models/Payment.js` | Share fields remain for history; stop new `PENDING` |
| `backend/src/services/starsRefundService.js` | PENDING-void becomes legacy-only |

#### Frontend / copy

| Path | Role |
| --- | --- |
| `src/pages/AdminPanelPage.tsx` | `payouts` tab |
| `src/screens/InviteFriendsScreen.tsx` | 50★ / Fragment / verified feed / wallet warnings |
| `src/screens/ConnectWalletScreen.tsx` | Referral payout wallet UX |
| `src/screens/ProfileScreen.tsx` | Wallet / earnings referral copy |
| `src/pages/MarketingHomePage.tsx` | 21-day TON settle marketing |
| `src/pages/LegalPage.tsx` | Terms/Privacy referral + treasury |
| `src/services/api.ts` | affiliate-trust + admin payout clients |
| `src/config/ton.ts` | Public treasury helpers |

#### ton_proof (referral purpose)

| Path | Role |
| --- | --- |
| `backend/src/services/tonProofService.js` | Challenge + verify |
| `backend/src/controllers/tonProofController.js` | HTTP |
| `backend/src/routes/tonProofRoutes.js` | `/api/ton-proof/*` |
| `backend/src/models/TonProofNonce.js` | Nonce store |

Keep ton_proof modules only if testnet TON router tooling remains (`tonPaymentService.js`).

### 4.2 What stays

| Capability | Paths / constants |
| --- | --- |
| Signup attribution `ref_CODE` (if Option 2/3) | `referralService.js`, `telegramAuth.normalizeReferralCode`, `User.referralCode`, bot `/start ref_` |
| Velocity caps **3/hr, 10/day** | `featureFlags.referralVelocityLimits`, `FEATURE_REFERRAL_VELOCITY_LIMIT` |
| Active-invitee YP milestones **1/5/10 → 500/1,500/3,000 YP** | `referralMilestones.js`, `referralMilestoneService.js`, `FEATURE_REFERRAL_MILESTONES` |
| Closed-loop YP | `pointsService.awardPoints`, Terms, `PointTransaction` |
| Stars 100★ / 30d + perks | `subscriptionPerk.js`, `starsPaymentService.js` |
| Auto-renew flag + entitlement math | `FEATURE_STARS_AUTO_RENEW` (default **false**) |
| Admin Stars refunds + entitlement clamp | `FEATURE_STARS_REFUND`, `starsRefundService.js` |

---

### 4.3 Cutover zero-pay & rollback double-pay invariants

These invariants are **required** for any later implementation PR. They are specification, not shipped code.

#### State vocabulary (extend conceptually)

| Tag / field | Meaning |
| --- | --- |
| `Payment.referrerShareStatus` | Existing: `NONE \| PENDING \| SETTLED \| VOIDED` **[CODE]** |
| `Payment.telegramPaymentChargeId` | Idempotent Stars charge id **[CODE]** |
| `User.tonFirstCommissionConsumed` | First-month TON-share slot consumed **[CODE]** |
| **`CUTOVER_AT`** (ops timestamp) | Instant native program went live **and** app stopped creating new `PENDING` |
| **`Payment.affiliateRail`** (proposed) | `TON_MANUAL \| STARREF \| NONE` — stamp at confirm time |
| **`Payment.starrefCommissionObserved`** (proposed) | true if Bot API / books show `AffiliateInfo` commission for this charge |
| **`FEATURE_NATIVE_STARS_AFFILIATE`** | When true: never call `applyFirstMonthReferralShare` |
| **`FEATURE_LEGACY_TON_REFERRAL_SETTLE`** | When true: admin may still settle historical `PENDING` only |

#### A) Zero-pay invariant (no eligible referrer unpaid across the boundary)

An **eligible** conversion is one that, under the **active** program rules at confirm time, should pay either TON share or StarRef commission.

**Invariant Z1 — single rail per charge**

```text
For each CONFIRMED STARS_SUBSCRIPTION Payment P with chargeId C:
  exactly one of:
    (1) affiliateRail = TON_MANUAL  ∧  referrerShareStatus ∈ {PENDING, SETTLED, VOIDED}
    (2) affiliateRail = STARREF     ∧  referrerShareStatus = NONE  ∧  referrerShareStars = 0
    (3) affiliateRail = NONE        ∧  referrerShareStatus = NONE  ∧  (no StarRef attribution)
  never (1) and (2) together.
```

**Invariant Z2 — freeze-before-enable ordering**

```text
T0: Deploy code with FEATURE_NATIVE_STARS_AFFILIATE=false, FEATURE_LEGACY_TON_REFERRAL_SETTLE=true
T1: Drain all PENDING → SETTLED or VOIDED (Section 4.4)
T2: Set FEATURE_NATIVE_STARS_AFFILIATE=true   // stops new PENDING
T3: Record CUTOVER_AT = now()
T4: Enable Telegram StarRef program in client UI at chosen % / duration
T5: Only after T4, change Invite CTA to StarRef (or dual CTA per Option 2/3)
```

Violating order (**T4 before T2**) risks double-pay. Violating (**T5 before T4**) risks zero-pay on new shares of `ref_` only.

**Invariant Z3 — boundary charges**

```text
If P.confirmedAt < CUTOVER_AT:
  must use TON_MANUAL rules (or already terminal SETTLED/VOIDED/NONE)
  must NOT expect StarRef (Telegram will not retro-attribute)

If P.confirmedAt ≥ CUTOVER_AT:
  must NOT create PENDING
  if user was StarRef-attributed: expect Telegram commission (observe via AffiliateInfo when available)
  if user only has YORZA ref_ and Option 2: YP only — Stars money = 0 by design (disclose in Terms)
```

**Invariant Z4 — wallet-miss grandfather**

Users who already have `tonFirstCommissionConsumed=true` with `referrerShareStatus=NONE` (wallet missing at confirm) are **not** owed a commute unless owner explicitly approves goodwill credits. StarRef will not rewrite history.

**Invariant Z5 — Invite CTA consistency**

```text
After T5: primary share URL must be capable of producing the money rail you promise.
If money rail = STARREF → primary CTA = StarRef URL (or proven composite).
If primary CTA remains ref_ only → zero-pay for Stars is a product bug.
```

#### B) Rollback double-pay invariant

Rolling back `FEATURE_NATIVE_STARS_AFFILIATE` to `false` **must not** recreate TON `PENDING` for charges Telegram already commission-split.

**Invariant R1 — charge-level latch**

```text
applyFirstMonthReferralShare(P) MAY run only if ALL of:
  FEATURE_NATIVE_STARS_AFFILIATE == false
  P.affiliateRail != STARREF
  P.starrefCommissionObserved != true
  P.referrerShareStatus == NONE
  P.referrerShareStars == 0
  user.tonFirstCommissionConsumed == false   // existing gate
  // AND proposed latch:
  user.starrefAttributed != true             // if known from first-start bridge
  P.confirmedAt < CUTOVER_AT                 // hard wall: post-cutover charges never get TON share on rollback
```

**Invariant R2 — CUTOVER_AT hard wall (simplest safe rollback)**

```text
On rollback: restore TON first-month shares ONLY for users whose first Stars confirm
is still in the future AND who were never StarRef-attributed.
Any Payment with confirmedAt ≥ CUTOVER_AT is permanently ineligible for TON_MANUAL share,
even if the feature flag flips back.
```

This is the **safest** rule: rollback does not “re-open” the manual program for the native era; it only preserves drain tooling for pre-cutover rows.

**Invariant R3 — Telegram terminate ≠ app rollback**

Terminating StarRef (~24h) does not authorize YORZA to mint TON shares for the same referred users’ in-period purchases. Those users may still generate StarRef commission until **their** period ends **[VERIFIED]**. App rollback must still obey R1/R2.

**Invariant R4 — idempotency keys**

```text
Never settle TON against telegramPaymentChargeId C if starrefCommissionObserved(C)
Never create PENDING for C if SETTLED/VOIDED already exists for C
confirmStarsPayment remains idempotent on telegramPaymentChargeId [CODE]
```

#### Minimal state machine (share status × rail)

```text
                 confirm (pre-cutover, wallet OK)
  NONE --------------------------> PENDING --admin settle--> SETTLED
         \                            \
          \                            +--admin refund--> VOIDED
           \
            +-- confirm (pre-cutover, no wallet) --> NONE (consumed flag set)

  confirm (post-cutover, StarRef attributed):
  NONE (rail=STARREF, stars=0)  [Telegram pays outside Payment share fields]

  confirm (post-cutover, no StarRef):
  NONE (rail=NONE)  [YP path may still exist via ref_]

  Rollback cannot move STARREF/NONE(post-cutover) → PENDING.
```

---

### 4.4 Complete `PENDING` drain inventory

Drain target query (canonical):

```js
Payment.find({
  paymentKind: 'STARS_SUBSCRIPTION',
  referrerShareStars: { $gt: 0 },
  referrerShareStatus: 'PENDING'
})
```

Related terminal / audit queries:

```js
// Settled proof (public feed source)
{ paymentKind: 'STARS_SUBSCRIPTION', referrerShareStatus: 'SETTLED',
  settlementTxHash: { $nin: [null, ''] }, referrerShareStars: { $gt: 0 } }

// Voided by refund
{ paymentKind: 'STARS_SUBSCRIPTION', referrerShareStatus: 'VOIDED' }

// First-month slot consumed without PENDING (wallet miss)
User.find({ tonFirstCommissionConsumed: true, /* optional join to payments with NONE share */ })
```

#### A) Collection / fields (Mongo)

| Collection | Fields involved in drain |
| --- | --- |
| **`payments`** (`Payment`) | `paymentKind`, `status`, `userId`, `referrerId`, `referrerShareStars`, `referrerShareStatus`, `settlementTxHash`, `settledAt`, `confirmedAt`, `starsAmount` / `amount`, `telegramPaymentChargeId`, `refundStatus`, `isFirstPayment` |
| **`users`** (`User`) | `telegramId`, `username`, `walletAddress`, `walletVerified`, `walletVerifiedAt`, `tonFirstCommissionConsumed`, `referrerId`, `referredBy` |
| **`referraltonpayouts`** (`ReferralTonPayout`) | **Legacy testnet TON router ledger** — separate from Stars `PENDING`; do not confuse in drain counts. Inventory any open `PENDING` there only if testnet ops still matter. |
| **`referralrewards`** (`ReferralReward`) | Legacy YP first-payment ledger — **not** TON PENDING; leave alone |

Hold helpers (not stored): `fragmentHoldEndsAt = confirmedAt + 21d`, `isCleared21Days` computed in `adminReferralPayoutService.js`.

#### B) Code paths that **create** Stars `PENDING`

| Path | Function / trigger |
| --- | --- |
| `backend/src/services/starsPaymentService.js` → `applyFirstMonthReferralShare` | Sets `referrerShareStars = floor(amount/2)`, `referrerShareStatus = PENDING` when referrer wallet verified |
| `confirmStarsPayment` (same file) | Calls apply on first confirm (not renewal branch) |
| `backend/src/bot/telegramBot.js` | `successful_payment` → `confirmStarsPayment` |

Renewal branch **must not** create PENDING today (`referrerShareStars: 0`, `NONE`) **[CODE]**.

#### C) Code paths that **mutate** `PENDING` → other statuses

| Path | Transition |
| --- | --- |
| `adminReferralPayoutService.settleStarsReferralPayout` | `PENDING` → `SETTLED` + `settlementTxHash` + `settledAt` |
| `adminPanelController.adminSettleReferralPayout` | HTTP entry to settle |
| `starsRefundService` (approve/execute refund path) | `PENDING` → `VOIDED` when refund executes; warns if already `SETTLED` |

#### D) Code paths that **read** PENDING / SETTLED for ops or UX

| Path | Role |
| --- | --- |
| `adminReferralPayoutService.listStarsReferralPayouts` | Admin list `PENDING`+`SETTLED` |
| `adminReferralPayoutService.listStarsReferralPayoutsForReferrer` | Invite payment history |
| `adminReferralPayoutService.serializeStarsReferralPayout` | Hold labels |
| `tonPaymentService` (invite history aggregate) | Pulls `listStarsReferralPayoutsForReferrer` |
| `publicAffiliateTrustService.listPublicSettledReferralPayouts` | Public SETTLED feed only |
| `publicAffiliateTrustService.getPublicAffiliateTrustPayload` | Treasury + settled feed |
| `userController` subscription/referral payload | `referrerCanReceiveTon`, `firstCommissionConsumed` |

#### E) HTTP routes / admin actions

| Method | Route | Action |
| --- | --- | --- |
| `GET` | `/api/admin-panel/referral-payouts` | List PENDING+SETTLED for drain |
| `POST` | `/api/admin-panel/referral-payouts/:paymentId/settle` | Body `{ txHash }` → SETTLED |
| `GET` | `/api/admin-panel/stars-refunds` | Refund candidates (may void PENDING) |
| `POST` | `/api/admin-panel/stars-refunds/:paymentId/request` | Request refund |
| `POST` | `/api/admin-panel/stars-refunds/:paymentId/reject` | Reject |
| `POST` | `/api/admin-panel/stars-refunds/:paymentId/approve` | Approve/execute → may VOID PENDING |
| `GET` | `/api/public/config` | Treasury address disclosure |
| `GET` | `/api/public/settled-referral-payouts` | Public SETTLED rows |
| `GET` | `/api/public/affiliate-trust` | Treasury + SETTLED feed |

Admin UI: `src/pages/AdminPanelPage.tsx` tab **`payouts`** — labels Settled / Ready to Pay / 21-Day Hold; “Mark Settled” on PENDING (hold not server-enforced).

#### F) Public trust-feed readouts (must stay consistent during drain)

| Readout | Source fields |
| --- | --- |
| `maskedWallet` | Referrer `walletAddress` if `walletVerified` |
| `referrerShareStars` / `amountLabel` (`"N Stars in TON"`) | `referrerShareStars` |
| `settlementTxHash` / `explorerUrl` | `settlementTxHash` + Tonviewer base |
| `settledAt` | `settledAt` |
| Treasury address / explorer | `PUBLIC_TON_TREASURY_ADDRESS` or `YORZA_PUBLIC_TREASURY_ADDRESS` (+ `VITE_PUBLIC_TON_TREASURY_ADDRESS` frontend fallback) |

Invite UI: `InviteFriendsScreen.tsx` loads `getAffiliateTrust` / settled list and shows verified payouts + treasury.

#### G) Client API helpers

| Path | Helpers |
| --- | --- |
| `src/services/api.ts` | `getAffiliateTrust`, `getPublicConfig`, admin `listReferralPayouts`, `settleReferralPayout` |

#### H) Env keys involved in trust / settle story

| Env | Purpose |
| --- | --- |
| `PUBLIC_TON_TREASURY_ADDRESS` | Public treasury |
| `YORZA_PUBLIC_TREASURY_ADDRESS` | Alternate treasury env |
| `VITE_PUBLIC_TON_TREASURY_ADDRESS` | Frontend build-time fallback |
| `PUBLIC_TONVIEWER_BASE` | Explorer base (default `https://tonviewer.com`) |

#### I) Tests that encode PENDING behavior

| Path | What they assert |
| --- | --- |
| `backend/tests/adminReferralPayouts.test.js` | List/settle PENDING |
| `backend/tests/publicAffiliateTrust.test.js` | SETTLED feed + treasury masking |

#### J) Drain runbook (ops checklist)

1. Export CSV from canonical PENDING query (+ wallet, `fragmentHoldEndsAt`).
2. For each row: send TON from treasury → `POST .../settle` with tx hash **or** approve refund to VOID if charge refunded.
3. Re-run query → **count must be 0**.
4. Spot-check public `/affiliate-trust` only shows SETTLED.
5. Spot-check Invite history for a known referrer.
6. Freeze new PENDING (`FEATURE_NATIVE_STARS_AFFILIATE=true`) **before** StarRef enable.
7. Keep `FEATURE_LEGACY_TON_REFERRAL_SETTLE` only until step 3 is green; then retire UI.

**Nothing in this inventory authorizes deleting `SETTLED`/`VOIDED` historical rows.**

---

### 4.5 Terms / privacy / UI copy changes required

| Surface | Today **[CODE]** | After native |
| --- | --- | --- |
| `/terms` | 50% first month → TON after ~21d; renewals stay with YORZA; wallet required | StarRef % + period; Telegram pays Stars; first-start attribution caveat; dual-link rules; YP closed-loop |
| `/privacy` | TON payout address + public feed | Narrow/drop TON payout purpose; drop feed if removed |
| Invite | 50★ / Fragment / treasury / feed | StarRef join + (optional) `ref_` for YP; first-start warning |
| Marketing `/home` | 21-day TON settle | Native commission messaging |
| Admin payouts | Manual settle | Drain-only then remove |
| Operator placeholders | `[OPERATOR LEGAL NAME], [JURISDICTION]` | **Owner-only** fill-in |

### 4.6 Abuse & fraud differences

| Vector | Current manual TON **[CODE]** | Native Stars |
| --- | --- | --- |
| Self-referral | App rejects; velocity on `ref_` | StarRef first-start; multi-account still possible |
| StarRef-only bypass | N/A | **Bypasses YP velocity** unless Option 2/3 reconciles |
| Missing wallet | Share skipped; slot consumed | No wallet gate |
| Refund abuse | Void PENDING; SETTLED may already be paid in TON | Telegram may debit affiliate Stars |
| Warm-user zero-pay | Late `ref_` fails bind | Late StarRef fails attribute — support risk |
| Treasury / wrong tx | Human settle risk | Eliminated for referral money rail |

---

## 5. Legal & Platform Risk Notes (Dubai context)

> **Not legal advice.** Flagged items are for the owner and a Dubai-qualified adviser.

### Why native Stars settlement materially reduces risk vs manual TON

1. **No operator treasury referral payouts** — removes public TON treasury settlement surface (`PUBLIC_TON_TREASURY_ADDRESS` / Invite + Terms).
2. **Less MLM / “deposit to earn” appearance** — affiliates never deposit; retiring TON cash-out theater helps.
3. **YP stays closed-loop** — milestones remain off-chain score.

### Remaining owner-only questions

1. **VARA / virtual-asset positioning** after retiring TON referral payouts. *(Owner + counsel.)*
2. **Operator identity** placeholders on `/terms` and `/privacy`. *(Owner.)*
3. **Tax** on Stars affiliate income. *(Owner + counsel.)*
4. **Commission lock-in:** accept **20% × 1** step-up, or firm **20% × 3**, or **15% × 1** — raise-only. *(Owner.)*
5. **Dual-link option** (2.2) and first-start messaging (2.1). *(Owner / product.)*
6. **Region / availability** (`starref_*` config). *(Owner.)*

---

## 6. Ready-to-Execute Implementation Plan (gated on owner approval)

**Do not execute until the owner explicitly approves** this evaluation (commission %, duration, dual-link option, PENDING drain method, Terms operator fields).

### 6.1 Feature flags (proposed)

| Flag | Default | Role |
| --- | --- | --- |
| `FEATURE_NATIVE_STARS_AFFILIATE` | `false` | Skip `applyFirstMonthReferralShare`; stamp post-cutover rails |
| `FEATURE_LEGACY_TON_REFERRAL_SETTLE` | `true` until drain done | Admin settle for historical PENDING only |
| Existing milestone / velocity / refund / auto-renew flags | unchanged | Section 4.2 |

### 6.2 Suggested PR sequence (separate from this docs PR)

| PR | Contents |
| --- | --- |
| A | Flags + stop new PENDING + drain scripts + invariants Z/R tests |
| B | Terms/Privacy/Invite/Marketing; dual-link UX per chosen option |
| C | Retire settle routes/services/tests after PENDING = 0 |
| D | Ops: enable StarRef in Telegram at **approved** % / duration |

### 6.3 Migration scripts (outline)

```text
scripts/listPendingStarsReferralShares.js
  → CSV from Section 4.4 canonical query

scripts/assertNoPendingReferralShares.js
  → exit 1 if any PENDING remain

scripts/assertCutoverInvariants.js
  → no Payment with affiliateRail STARREF and PENDING/SETTLED TON share
  → no post-CUTOVER_AT PENDING rows
```

### 6.4 Tests

- Flag off → PENDING as today; flag on → no new PENDING.
- Rollback simulation: post-`CUTOVER_AT` charge never gains PENDING when flag flips off.
- Refund still voids legacy PENDING during drain.
- Milestones + velocity regression on `ref_` path.
- Manual StarRef purchase: `AffiliateInfo` present; no PENDING row; (Option 2) YP only if `ref_` also used.

### 6.5 Manual checklist (owner)

- [ ] Choose dual-link option (2.2) and first-start mitigation (2.1)
- [ ] Choose lock-in: **20%×1 step-up (recommended)** / **20%×3 (lean)** / **15%×1**
- [ ] Counsel: Dubai / VARA questions (Section 5)
- [ ] Fill operator legal placeholders
- [ ] Complete PENDING drain inventory (Section 4.4) → count 0
- [ ] Set native flag true → record `CUTOVER_AT` → enable StarRef
- [ ] Verify one live referred purchase: no double-pay, no zero-pay vs promised CTA
- [ ] Retire public treasury marketing when feed off

### 6.6 Rollback

- Obey invariants **R1–R4** (Section 4.3): flag off does **not** mint TON shares for StarRef-era charges.
- Telegram terminate ≠ permission to double-pay.
- Historical `SETTLED` TON and paid StarRef commissions stay.

---

## Appendix A — Grounding snapshot (`main` @ `81cbc2c`)

| Fact | Location |
| --- | --- |
| 50% first-month Stars share | `backend/src/services/starsPaymentService.js` (`applyFirstMonthReferralShare`) |
| Signup `ref_` lock + velocity | `backend/src/services/referralService.js` |
| Renewals pay 0 share | `starsPaymentService.js` renewal branch |
| 21-day hold constant | `adminReferralPayoutService.js` `FRAGMENT_HOLD_MS` |
| Admin settle routes | `adminPanelRoutes.js` |
| Public feed routes | `publicRoutes.js` / `publicAffiliateTrustService.js` |
| YP milestones 500/1500/3000 | `referralMilestones.js` |
| Velocity 3/hr 10/day | `featureFlags.js` |
| Terms referral paragraph | `src/pages/LegalPage.tsx` |
| Invite link `?start=ref_` | `InviteFriendsScreen.tsx`, `userRoutes.js`, `telegramBot.js` |
| No StarRef implementation in repo | no `updateStarRefProgram` / `AffiliateInfo` / `starref_` |

## Appendix B — Source links (Telegram)

- https://telegram.org/blog/affiliate-programs  
- https://telegram.org/tos/affiliate-program  
- https://core.telegram.org/api/bots/referrals  
- https://core.telegram.org/method/bots.updateStarRefProgram  
