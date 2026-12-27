# YORZA Native Telegram Stars Affiliate Evaluation

**Status:** Evaluation only — **no implementation** without explicit owner approval after reading this document.  
**Branch base:** `main` @ `81cbc2c` (Phase 0 #23, Phase 1 #24, Phase 2 #25).  
**Scope of this PR:** this file only (`docs/affiliate-evaluation.md`).  
**Revision 4:** Late-webhook grace rule at `CUTOVER_AT` (§4.3 Z4) + reconciled §3.5 CAC arithmetic. Prior r3: cutover reorder, grandfathering, drain dispositions, `f` bounds, prospective duration raises, recommendation **20% × 3 months**.

---

## 1. Executive Summary & Clear Recommendation

### Recommendation

**Yes — replace YORZA’s manual TON referral settlement with Telegram’s native Stars Affiliate Program for Mini Apps**, using the **reordered cutover** in §4.3 (enable StarRef → atomic flag/CTA/Terms at `CUTOVER_AT` → drain pre-cutover snapshot). Keep closed-loop **YP invite milestones** under dual-link **Option 2** unless the owner picks otherwise (§2.2). Do **not** run TON first-month shares and StarRef commissions on the same conversion (Option 3/4 only create that risk).

### Exact starting commission (raise-only lock-in)

| Option | Rate | Duration | Role |
| --- | ---: | ---: | --- |
| A | **15%** | **1 month** | Max optionality; severe cut vs today’s 50★ promise |
| B **(owner lean = doc recommendation)** | **20%** | **3 months** | Near upper-bound parity with current EV by M3 (~45★ modeled); locks renewal-tax floor |
| C (exception path) | **20%** | **1 month** | Only if `FEATURE_STARS_AUTO_RENEW` will enable within **1–2 cycles** — keep duration short until renewal tax is understood |

**Clear recommendation:** **Start at the owner’s 20% × 3 months**, unless auto-renew is enabling within 1–2 billing cycles — then start **20% × 1 month**.

Why the prior “step up from 20%×1 → ×3” default is weakened:

1. **Duration raises are treated as prospective-only for planning** (§3.7.1): already-imported referrals keep their originally established window. Early creators under ×1 do **not** automatically get ×3 on their existing referred users when you later raise duration.
2. On the doc’s own corrected numbers, the **optionality premium** of starting ×1 instead of ×3 is only ~**1,590–1,780★/mo** (~**$21–$23** @ $0.013) in a realistic “balanced” mix — small vs launching with a **−60% Month-1** cut vs today’s 50★ brand (§3.7).
3. **20% × 3** is the honest creator story that approaches current M3 EV without waiting on an unproven raise.

**Do not** start at 25–30% or a 6-month window.

Full side-by-side: **§3.7**. Cutover must follow **§4.3 Z2** (not “drain-to-zero then freeze”).

### Why replace (product + ops)

Verified on `main` today: first Stars month → `floor(stars/2)` = **50 Stars** share → `Payment.referrerShareStatus = PENDING` → admin pastes a TON tx hash → public “verified payouts” feed. That path requires a **verified TON wallet**, a **public treasury**, and **manual settlement** after a display-only ~21-day Fragment hold. Native Stars affiliate moves attribution, hold, and payout into Telegram Stars — **reducing / shifting** (not eliminating) virtual-asset surface (§5).

### Hard problems (must resolve before implementation)

1. **First-start attribution gap** (§2.1).
2. **Dual-link split** (§2.2) — StarRef bypasses YP milestones + velocity unless reconciled.
3. **Cutover ordering + grandfathering** (§4.3) — drain-before-freeze never reaches 0; pre-cutover `ref_` → post-cutover first pay is a **policy** cohort, not a hidden “zero-pay invariant.”
4. **Economics honesty** (§3.6–3.7) — `f=1` is not a steady-state bound; 45★ is an upper bound given join→pay lag.

### Owner-only decisions

- Dubai licence / **VARA** positioning (reduced/shifted, not eliminated — §5).
- Legal operator name + jurisdiction on `/terms` and `/privacy`.
- Lock-in: **20% × 3** (recommended) vs **20% × 1** if auto-renew is imminent.
- Dual-link option (§2.2) and **grandfathering policy** for pre-cutover `ref_` / post-cutover first-pay (§4.3 G).

---

## 2. How Telegram Native Stars Affiliate Works (Mini Apps)

### Legend

| Tag | Meaning |
| --- | --- |
| **[VERIFIED]** | Telegram public docs (blog, Affiliate ToS, MTProto referrals API). |
| **[MODELED]** | YORZA planning assumption — not a Telegram guarantee. |
| **[CODE]** | Behavior on `main` @ `81cbc2c`. |
| **[BEST READING]** | Strong inference from docs; not an explicit Telegram FAQ line. |

### Program mechanics **[VERIFIED]**

1. Owner creates program (Mini App profile → Affiliate Program, or `bots.updateStarRefProgram`).
2. Sets **`commission_permille`** (e.g. 200 = 20%) and optional **`duration_months`** (per-referral window from **join / first start via affiliate link**; omit → no expiration per docs).
3. Affiliates join, get unique StarRef URL; earn on qualifying in-app Stars purchases (incl. renewals) inside the period.
4. Telegram credits the affiliate’s chosen Star balance (personal / channel / mini app).
5. Digital Stars goods only — physical goods via third-party providers do not commission.

Sources: [blog](https://telegram.org/blog/affiliate-programs), [ToS](https://telegram.org/tos/affiliate-program), [MTProto referrals](https://core.telegram.org/api/bots/referrals), [`bots.updateStarRefProgram`](https://core.telegram.org/method/bots.updateStarRefProgram).

### Raise-only / terminate-to-lower **[VERIFIED]**

- Rate and duration may **only be raised** after creation.
- To lower: terminate (`commission_permille = 0`), wait ~**24h** (`end_date` / `STARREF_AWAITING_END`), recreate.
- After termination: links die; prior earnings kept; referred users continue until **their originally established** period ends.

### Hold, refunds, expiry **[VERIFIED]**

- Affiliate Stars: **21-day** no use/convert/withdraw after receipt.
- Refunds may **debit** affiliate balances (`AffiliateInfo` can be negative).
- Affiliate Stars expire after **3 years** unused.

### Rate bounds **[VERIFIED with live-config caveat]**

Defaults documented ~**1–800 permille** (0.1%–80%); live via `help.getAppConfig`. Gated by `starref_program_allowed` / `starref_connect_allowed`.

### HTTP Bot API vs MTProto **[VERIFIED]**

Program create/edit = MTProto / client UI. HTTP Bot API exposes `AffiliateInfo` on star transactions for observation — useful after the fact, **not** available as a reliable stamp at YORZA `confirmStarsPayment` time (§4.3).

No `startapp` / clan deep-link format in this repo. YORZA uses `t.me/<bot>?start=ref_<CODE>`.

### Caveats

1. Raise-only + **prospective duration raises** (§3.7.1) favor locking the creator story you actually need.
2. Native 21-day hold is on **affiliate Stars**, not YORZA treasury TON.
3. YORZA’s 21-day Fragment hold is **display-only**; settle API does not enforce it **[CODE]**.
4. `confirmedAt` is **webhook / confirm time**, not purchase time at Telegram’s edge (§4.3).
5. First-start attribution + dual links remain the largest product gaps (§2.1–2.2).

---

### 2.1 First-start attribution gap (StarRef vs YORZA `ref_`)

#### StarRef **[VERIFIED]**

Successful referral = user **starts the mini app for the first time** after following the affiliate link. Period runs `duration_months` from that import. Already-started users are generally **not** re-attributed. Edge cases (reinstall, delete chat) = **[MODELED]** until proven on a test bot.

#### YORZA `ref_` today **[CODE]**

| Rule | Behavior |
| --- | --- |
| Bind on first user create | `applyReferralOnSignup` |
| Already referred | Locked — no rebind |
| Velocity | 3/hr, 10/day |
| Stars share | Uses `referrerId` at first Stars confirm; needs referrer wallet |
| Consumed without pay | `tonFirstCommissionConsumed=true` even if share stays `NONE` |

#### Gap matrix (summary)

| Journey | `ref_` today | StarRef | Implication |
| --- | --- | --- | --- |
| Cold → StarRef → pay | No YORZA bind unless composite | Affiliate earns Stars | YP miss unless Option 2/3 |
| Cold → `ref_` → pay | Referrer locked; 50★ if wallet OK | No StarRef | After cutover: YP only unless StarRef used |
| Warm organic → later StarRef → pay | No bind | Typically no commission | **Zero affiliate money** |
| `ref_` pre-cutover → first pay post-cutover | Was promised 50★ path | Not StarRef-attributed | **Grandfathering policy** (§4.3 G) — not “invariant OK” |

#### Revenue / UX

- Existing warm users largely ineligible for StarRef re-attribution.
- Invite must not promise 50★ on `ref_` after TON rail off.
- Creators need a StarRef join step; support “I shared but got nothing” will rise without first-start copy.

---

### 2.2 Dual-link split: StarRef vs YORZA `ref_`

#### Conflict **[CODE] + [VERIFIED]**

| Concern | YORZA `ref_` | StarRef |
| --- | --- | --- |
| YP milestones 1/5/10 | Yes | **Bypassed** |
| Velocity 3/hr 10/day | Yes | **Bypassed** |
| Stars money today | 50★ → TON PENDING | N/A |
| Stars money after native | Must be off | Automatic % |

**Double-pay risk by option**

| Option | Double-pay if StarRef enabled while TON share still on? |
| --- | --- |
| **1** StarRef-only | Only if TON `applyFirstMonthReferralShare` still writes PENDING for somehow-linked users — avoid by flag |
| **2** Dual independent rails | **No** under normal operation: StarRef starts create **no** `referrerId`; `ref_` starts create **no** StarRef import — money rails are disjoint |
| **3** Composite one-link | **Yes risk** — same first start can bind both |
| **4** Observe→bind | **Yes risk** — synthetic `referrerId` plus StarRef |

Therefore: under **Option 2**, enabling StarRef **before** the flag flip does **not** by itself double-pay. Double-pay is an Option **3/4** (or buggy composite) problem. The real Option-2 hazard in a bad order is **zero-pay messaging** (CTA still promises 50★ on `ref_` while TON is off and StarRef isn’t the share URL) — fixed by atomic CTA/Terms at `CUTOVER_AT` (§4.3 Z2).

#### Options (trade-offs unchanged)

1. **StarRef-only money** — sunset `ref_` share CTA; YP weak/gone.  
2. **Dual rails** (recommended default) — StarRef=Stars, `ref_`=YP+velocity; two CTAs.  
3. **Composite** — one link does both; unproven; spike required.  
4. **Observe→bind** — high eng risk; not launch default.

---

## 3. Economics Comparison

### 3.1 Current model **[CODE]**

| Item | Value |
| --- | --- |
| Subscription | **100 Stars / 30 days** |
| Affiliate share | **50% first month** → 50 Stars → manual TON |
| Renewals | **0%** |
| Wallet gate | `walletVerified` + address or share `NONE` (slot still consumed) |
| Hold | ~21d Fragment (UI only) |

### 3.2 Valuation assumptions **[MODELED]**

| Use | USD / Star |
| --- | --- |
| Cash-out | **$0.013** |
| Ads reinvestment | **$0.02** |

### 3.3 Retention curve **[MODELED]**

| Month since **first payment** | Still paying | Cumulative expected payments |
| --- | ---: | ---: |
| 1 | 100% | 1.00 |
| 2 | 70% | 1.70 |
| 3 | 55% | 2.25 |
| 4–6 | 45 / 40 / 35% | → **3.45** by M6 |

**Join vs first payment (critical):** StarRef `duration_months` runs from **join / first start** (§2), while this EV table counts from **first payment**. Trial lag + manual re-buy means some M2–M3 charges fall **outside** the window. Treat **45★ @ 20%×3** as an **upper bound**, not expected value under manual renew.

### 3.4 Headline affiliate Stars (upper bound if pay starts immediately after join)

| Model | M1 | M3 | M6 |
| --- | ---: | ---: | ---: |
| Current 50% M1→TON (if wallet OK) | 50 | 50 | 50 |
| Native 15%×1 | 15 | 15 | 15 |
| Native 20%×1 | 20 | 20 | 20 |
| Native **20%×3** | 20 | **≤45** | **≤45** |
| Native 15%×3 | 15 | ≤33.75 | ≤33.75 |

USD @ $0.013 / $0.02: 45★ → **$0.59 / $0.90**; 50★ → **$0.65 / $1.00**.

### 3.5 Apples-to-apples EV adjustments **[MODELED]**

| Adjustment | Current TON path | Native StarRef |
| --- | --- | --- |
| Realization probability | **`p(wallet)`** — share of first confirms where referrer is verified | **`p(attr)`** — share of converting referred users whose **first start** was StarRef |
| Adjusted EV | `50 × p(wallet)` | `(rate × 100 × Σret_in_window) × p(attr)` × lag_factor |

Illustrative (not measured):

| Scenario | Current EV | Native 20%×3 upper | Native adj. if `p(attr)=0.7`, lag 0.85 |
| --- | ---: | ---: | ---: |
| `p(wallet)=0.9` | 45★ | ≤45★ | ≤**26.8★** |
| `p(wallet)=0.7` | 35★ | ≤45★ | ≤26.8★ |
| `p(wallet)=0.5` | 25★ | ≤45★ | ≤26.8★ |

Native can beat a wallet-gated 50★ promise **in theory** for well-attributed creator traffic, and lose for warm/`ref_`-only funnels.

#### CAC / incrementality break-even **[MODELED]**

All figures below use the same symbols as §3.6–3.7 and the §3.3–3.4 upper-bound retention weights.

| Symbol | Definition | Example @ **20% × 3**, `f = 0.40` |
| --- | --- | ---: |
| `G` | Monthly renewing gross = `356 × 100` | **35,600★** |
| `r` | StarRef commission rate | **0.20** |
| `f` | Share of that month’s charges still in-window (§3.6) | **0.40** (≈ `g ≈ 61%` new subs StarRef-referred) |
| `C` | Monthly affiliate commission load = `G × f × r` | `35600 × 0.40 × 0.20` = **2,848★/mo** (~**$37.02** @ $0.013) |
| Cross-check | §3.6 net at this mix = `G − C` | `35600 − 2848` = **32,752★** (matches §3.6 / §3.7 tables) |

**Per incremental StarRef-attributed converter** (upper bound: join ≈ first pay; §3.3 weights through M3):

| Line | Formula | Stars |
| --- | --- | ---: |
| In-window **gross** through M3 | `100 × 2.25` | **225★** |
| Affiliate **share** @ 20% | `225 × 0.20` | **45★** |
| Operator **net** through M3 | `225 − 45` | **180★** |
| Operator **net** on M1 charge only | `100 × (1 − 0.20)` | **80★** |

`C` is a **monthly flow**, so `N*` is also per month: converters **on top of** the existing referred base. Two reconciled break-evens:

| Framing | Denominator (operator net / converter) | `N* = C / denom` | Meaning |
| --- | ---: | ---: | --- |
| **First month only** | **80★** (M1 only) | `2848 / 80` = **35.6 ≈ 36** | Load covered by that month’s incremental first pays alone, before their renewals build up |
| **Steady state, through M3** | **180★** (`80 × 2.25`) | `2848 / 180` = **15.82 ≈ 16** | With `N*` incremental converters **every** month, the M1, M2 and M3 cohorts together return `180 × N*` each month. Ignores M4+ renewals, so it is not a best case |

Cross-check on the base: 356 charges/mo ÷ 3.45 payments per converter ≈ **103** new converters/mo; × `g` 61.3% ≈ **63** referred; × 45★ = **2,848★** = `C`.

Same arithmetic at the §3.6 ×3 cap (`f = 0.65`, `g = 1`): `C = 35600 × 0.65 × 0.20 = 4,628★/mo` → `4628/80 ≈ 58` (first month only) or `4628/180 ≈ 26` (steady state).

If StarRef mostly re-labels traffic that would have converted on `ref_` anyway, **incrementality ≈ 0** and the entire `C` is pure margin giveaway (no break-even `N*` helps).

### 3.6 Impact on ~356 renewing-subscribers / month **[MODELED — corrected bounds]**

Gross organic benchmark: `356 × 100 = 35,600` Stars/mo.

#### Steady-state `f` caps (why `f=1` is not a planning case)

Using §3.3 weights (lifetime proxy **L = 3.45** payment-months in the 6-mo window):

| Duration | In-window weight W | Max `f` if **every** new sub is StarRef-referred (`g=1`) |
| --- | ---: | ---: |
| **×1** | W = 1.00 | **f ≤ W/L ≈ 29%** |
| **×3** | W = 2.25 | **f ≤ W/L ≈ 65%** |

So required-N tables that assume **`f=1` are mathematically unreachable** in steady state for ×1 (and extreme for ×3). They are removed as planning targets.

Relation: `f ≈ g × (W/L)`.  
A “balanced” **`f=0.40` at ×3** implies `g ≈ 0.40 / 0.65 ≈ 61%` of **new** subs are StarRef-referred — creator-heavy, not mild mix. Label it that way.

#### A) Net Stars at N=356 — audited cells (`net = round(35600 × (1 − f × r))`)

| Mix | Meaning | 15% | 20% |
| --- | --- | ---: | ---: |
| Organic | `f=0` | 35,600 | 35,600 |
| Mild ×1 | `f=0.10` (≈ `g≈34%` at ×1) | **35,066** | **34,888** |
| Upper ×1 | `f=0.29` (`g=1`) | **34,051** | **33,535** |
| Balanced-heavy ×3 | `f=0.40` (≈ `g≈61%`) | **33,464** | **32,752** |
| Upper ×3 | `f=0.65` (`g=1`) | **32,129** | **30,972** |

*(Legacy incorrect cell: `f=0.20` @ 20% is **34,176**, not 34,240.)*

#### B) Gross renewing N to hold **35,600 net** at reachable `f` caps

| Program | `f` used | Required N | vs 356 |
| --- | ---: | ---: | ---: |
| 15%×1 at `f=0.29` | 0.29 | **~372** | +16 |
| 20%×1 at `f=0.29` | 0.29 | **~378** | +22 |
| 20%×3 at `f=0.40` | 0.40 | **~387** | +31 |
| 20%×3 at `f=0.65` | 0.65 | **~409** | +53 |

---

### 3.7 Owner lean: **20% × 3 months** vs **15% × 1** / **20% × 1**

#### 3.7.1 Does raising duration later help early creators?

**Planning assumption — prospective-only [BEST READING]:**

- ToS/termination language freezes an **“originally established commission period”** per referred user from join.
- `connectedBotStarRef` stores `duration_months` on the affiliation object.
- Docs allow **prolonging** the program’s period, but **do not state** that already-imported users’ windows are retroactively extended.

**Conclusion for YORZA:** treat a later raise of `duration_months` as applying to **new imports** (and possibly new affiliate connections), **not** as a gift to early creators’ existing referred cohorts. Therefore **20%×1 → later ×3 does not repair early-creator EV**. If the launch story needs “earn for 3 months,” **lock ×3 on day one**.

*(If a live test later proves retroactive extension, revisit — do not bet the launch on it.)*

#### Side-by-side (upper-bound EVs; then adjusted)

| Metric | 15%×1 | 20%×1 | **20%×3 (owner)** | Current 50★ |
| --- | ---: | ---: | ---: | ---: |
| Upper-bound affiliate Stars by M3 | 15 | 20 | **≤45** | 50 × `p(wallet)` |
| Month-1 vs today’s promise | −70% | **−60%** | **−60%** M1; M3 can approach parity | baseline |
| Raise duration later helps early creators? | N/A | **Likely no** | Already locked | N/A |
| Steady-state `f` cap (`g=1`) | ~29% | ~29% | **~65%** | renewals untaxed |
| Net @356, mild/upper | 35,066 / 34,051 | 34,888 / 33,535 | **32,752** (`f=0.40`) / **30,972** (`f=0.65`) | ~35,600 on mature renewals |

#### Optionality premium of ×1 vs locking ×3

Same creator mix that produces **`f=0.40` at ×3** (`g≈61%`) implies **`f≈0.18` at ×1**:

| | Stars cost / mo @ 20% | USD @ $0.013 |
| --- | ---: | ---: |
| ×1 (`f≈0.178`) | ~1,260 | ~$16 |
| ×3 (`f=0.40`) | 2,848 | ~$37 |
| **Premium to lock ×3** | **~1,590** | **~$21** |

Owner ballpark ~**1,780★ (~$23)** corresponds to a ~**0.25** `f` delta at 20% (`35600×0.2×0.25=1,780`) — same order. **Preserved optionality is small in absolute USD** vs launching with a −60% Month-1 creator cut and a step path that **doesn’t help early affiliates**.

#### Manual vs auto-renew

| | Effect on 20%×3 |
| --- | --- |
| Manual (flag default **false** **[CODE]**) | Realized EV often **≪ 45★**; renewal tax softer |
| Auto-renew within 1–2 cycles | 45★ upper bound becomes plausible; **×3 fully loads** — prefer start **20%×1** until refund/retention seen |

#### Final call

| Choice | When |
| --- | --- |
| **Start 20% × 3 months** | **Default / owner lean / this doc’s recommendation** — creator story matters; auto-renew not imminent; ~$21–37/mo commission load acceptable |
| **Start 20% × 1 month** | `FEATURE_STARS_AUTO_RENEW` enabling within **1–2 cycles** |
| **Start 15% × 1 month** | Only if margin is existential |

---

## 4. Code Impact Inventory (exact paths on `main`)

> Live Stars→TON shares live on **`Payment`** (`referrerShareStars`, `referrerShareStatus`, `settlementTxHash`, `settledAt`). No model named `ReferralPayout`. Legacy testnet: `ReferralTonPayout`.

### 4.1 What gets retired vs retained (partial-file precision)

Do **not** delete whole files that still serve non-referral purposes. Retire **symbols / routes / UI sections** as follows.

#### Backend — retire (referral TON money rail)

| Path | Retire exactly | Retain |
| --- | --- | --- |
| `backend/src/services/starsPaymentService.js` | `applyFirstMonthReferralShare` and its call from first-confirm path when native flag on | Invoice create, `confirmStarsPayment`, entitlement, renewals |
| `backend/src/services/adminReferralPayoutService.js` | After drain complete: entire settle/list helpers **or** gate behind `FEATURE_LEGACY_TON_REFERRAL_SETTLE` then delete | Nothing long-term |
| `backend/src/controllers/adminPanelController.js` | `adminListReferralPayouts`, `adminSettleReferralPayout` | Login, refunds, boss, season, me, credentials |
| `backend/src/routes/adminPanelRoutes.js` | `GET /referral-payouts`, `POST /referral-payouts/:paymentId/settle` | All other admin routes |
| `backend/src/services/publicAffiliateTrustService.js` | Settled-payout list + treasury payload fields used only for referral trust | Keep file only if other public config remains; else delete after `/config` simplified |
| `backend/src/routes/publicRoutes.js` | `/settled-referral-payouts`, `/affiliate-trust` (or strip payout fields) | `/config` if still needed for non-treasury public config |
| `backend/src/services/starsRefundService.js` | PENDING-void branch becomes legacy-only | Refund entitlement clamp, Telegram `refundStarPayment` |
| `backend/tests/adminReferralPayouts.test.js` | Delete after settle retired | — |
| `backend/tests/publicAffiliateTrust.test.js` | Delete or rewrite for remaining public config | — |

#### ton_proof — **do not blanket-delete**

| Path | Retire | Retain |
| --- | --- | --- |
| `tonProofService.js` / controller / routes / `TonProofNonce` | Referral-payout **UX requirement** and Invite copy that demands wallet for Stars share | Modules themselves while testnet TON router / `requireVerifiedWallet` still exists (`tonPaymentService.js`) |

#### Frontend — section-level

| Path | Retire | Retain |
| --- | --- | --- |
| `AdminPanelPage.tsx` | **`payouts` tab** settle UI (after drain) | Refunds, boss, auth, other tabs |
| `InviteFriendsScreen.tsx` | 50★/Fragment/treasury/verified-feed blocks; wallet-required-for-share copy | Share UX, referral list, YP milestone copy |
| `ConnectWalletScreen.tsx` | Copy that wallet is required to earn referral Stars | Screen if TON testnet / other wallet features remain |
| `ProfileScreen.tsx` | Referral TON earnings / wallet-missing-for-share warnings | Profile, subscription, YP |
| `MarketingHomePage.tsx` | 21-day TON settle marketing lines | Rest of marketing |
| `LegalPage.tsx` | TON referral + treasury paragraphs | Rewrite Terms/Privacy; keep page |
| `api.ts` | `getAffiliateTrust` payout helpers; admin settle client | Other API methods |
| `config/ton.ts` | Public treasury helpers when feed gone | Other TON config still used by Connect/testnet |

#### Env / docs copy

Retire referral use of `PUBLIC_TON_TREASURY_ADDRESS`, `YORZA_PUBLIC_TREASURY_ADDRESS`, `VITE_PUBLIC_TON_TREASURY_ADDRESS` when feed removed; update README / MVP_STATUS / UX_UI referral paragraphs.

### 4.2 What stays

Signup `ref_` (if Option 2/3), velocity 3/hr 10/day, YP milestones 500/1,500/3,000 via `awardPoints`, closed-loop YP, Stars 100★/30d, `FEATURE_STARS_AUTO_RENEW`, refund clamp, leaderboard referrals.

---

### 4.3 Cutover ordering, grandfathering, and pay invariants

#### Timing facts **[CODE]**

- **`Payment.confirmedAt`**: set when YORZA handles Telegram `successful_payment` — **webhook/confirm time**, not the user’s tap time in Telegram UI and not StarRef import time.
- **StarRef attribution** is **not known server-side at confirm** today (no StarRef fields in repo). `AffiliateInfo` may appear on later star-transaction fetches — **observation**, not a synchronous stamp inside `confirmStarsPayment`.
- Therefore **`affiliateRail=STARREF` must not be required at confirm time.** Use:
  - **`CUTOVER_AT`** + “native flag on ⇒ never create PENDING, **except under the Z4 grace predicate**,” and
  - optional **async** `starrefCommissionObserved` when/if Bot API books are polled.

#### Z2 — Correct cutover order (replaces drain-before-freeze)

**Why old order fails**

1. Draining PENDING **before** freezing new PENDING **never reaches count 0** while production confirms still call `applyFirstMonthReferralShare`.
2. Window “TON off + StarRef not live + Invite still shares `ref_` promising 50★” creates **messaging zero-pay** and permanently burns first-start slots that can never become StarRef-attributed.
3. Under **Option 2**, StarRef-before-flag does **not** double-pay (disjoint rails). Double-pay is Option **3/4**.

**Required order**

```text
T0  Deploy code: FEATURE_NATIVE_STARS_AFFILIATE=false
    FEATURE_LEGACY_TON_REFERRAL_SETTLE=true
    (drain tooling ready; Invite still old copy)

T1  Enable Telegram StarRef program in client UI at approved % / duration
    (Option 2: safe w.r.t. double-pay; do not yet switch primary Invite CTA)

T2  Atomic CUTOVER_AT moment (single release / ops switch):
      - FEATURE_NATIVE_STARS_AFFILIATE=true   // freeze NEW Pending
        except late-webhook grace (Z4)
      - Flip Invite CTA + Terms/Privacy to StarRef money rules
      - Snapshot A: referrer-share PENDING with confirmedAt < CUTOVER_AT
        (freeze membership by paymentId list)
      - Snapshot B (open invoices): STARS_SUBSCRIPTION rows with
        createdAt < CUTOVER_AT AND status not yet CONFIRMED/REFUNDED
        (candidates for Z4 grace)

T3  Drain Snapshot A ∪ grace-appended PENDING from Z4 (legacy settle on)
      - Invoices created at/after CUTOVER_AT must not create TON PENDING
      - Goal: combined snapshot count → 0

T4  After snapshots empty + Z4 grace window closed: retire payouts tab /
    public feed / settle routes
```

#### Z4 — Late-webhook grace rule (in-flight checkouts)

**Problem:** A user can open / pay a Stars invoice **before** `CUTOVER_AT` while Telegram’s `successful_payment` webhook (and thus `Payment.confirmedAt`) arrives **after** `CUTOVER_AT`. A naive “`confirmedAt ≥ CUTOVER_AT` ⇒ never create TON PENDING” rule **zero-pays** that referrer. Blindly always creating PENDING on every post-cutover webhook **double-pays** if the same charge also earns StarRef (Option 3/4) or if a **post-cutover** invoice is misclassified.

**Anchor on invoice creation, not webhook time** **[CODE]:** `Payment.create` runs when the Stars invoice is issued (`starsPaymentService`); `confirmedAt` is stamped only when `successful_payment` is handled.

**Grace predicate (all must hold):**

```text
GRACE_WINDOW = 24 hours after CUTOVER_AT   // ops-tunable; document the chosen value

Allow applyFirstMonthReferralShare (TON rail) on confirm IFF:
  1. invoice Payment.createdAt < CUTOVER_AT
  2. invoice was still open at cutover (not already CONFIRMED / REFUNDED)
  3. this confirm is the first-charge path (not a renewal row)
  4. confirmedAt ∈ [CUTOVER_AT, CUTOVER_AT + GRACE_WINDOW]
  5. starrefCommissionObserved != true for this telegramPaymentChargeId
  6. FEATURE_LEGACY_TON_REFERRAL_SETTLE remains true
```

**Effects:**

| Outcome | Rule |
| --- | --- |
| Grace fires + wallet OK | Create `referrerShareStatus=PENDING` as today; **append** `paymentId` to drain Snapshot A′ (grace-append). Settle via legacy path. |
| Grace fires + no wallet | Same as today: share `NONE`, `tonFirstCommissionConsumed` set — **not** G1 (pre-cutover terms already said no wallet ⇒ no payout). |
| Invoice `createdAt ≥ CUTOVER_AT` | **Never** TON PENDING, even inside the wall-clock grace window. |
| Webhook after `CUTOVER_AT + GRACE_WINDOW` on a pre-cutover invoice | **No** TON PENDING. Classify under **G1** (or ops exception commute) — do not silently extend grace. |
| Double-pay guard | If `starrefCommissionObserved` for the charge id → skip TON share even if grace predicate matches (Option 3/4). Under Option 2 this should be rare for `ref_`-invoice traffic. |

**Open-invoice freeze at T2:** export Snapshot B (`createdAt < CUTOVER_AT`, not yet confirmed). Every B row must end as: confirmed under Z4 (possibly PENDING→drain), abandoned/expired, refunded, or explicitly G1/ops-closed after grace expiry. Do not retire legacy settle until B is empty **and** grace window has elapsed.

**Does not apply to:** renewals; users with no pre-cutover invoice; StarRef-only first starts with no YORZA invoice row from before cutover.

#### G — Grandfathering policy (named explicitly — not a zero-pay “invariant”)

**Cohort G1 — promised 50★, unpaid by rail change**

Definition:

```text
User U has referrerId set via ref_ BEFORE CUTOVER_AT
AND U’s first CONFIRMED STARS_SUBSCRIPTION is NOT grace-eligible under Z4
    (no open pre-cutover invoice, OR webhook after CUTOVER_AT + GRACE_WINDOW)
AND confirmedAt ≥ CUTOVER_AT
AND native flag prevented PENDING
AND U was not StarRef-attributed at first start
→ Referrer R receives $0 Stars commission and $0 TON share for that first pay
   while pre-cutover marketing/Terms promised 50★ (wallet-gated).

Z4 grace successes are NOT G1 — they create TON PENDING and enter the drain snapshot.
```

This is **allowed by “active rules at confirm time”** if we naively say rail=NONE — and that is exactly the problem. It is a **grandfathering policy decision**, not an invariant success.

**Owner choices for G1**

| Policy | Action | Cost |
| --- | --- | --- |
| **G1-A Write-off** | Disclose cutover; YP milestones still apply if `ref_` bound; no Stars/TON commute | Support risk; possible goodwill hit |
| **G1-B Commute** | One-time TON or manual Stars credit ≈ 50 × `p`-style for wallet-ready referrers | Ops cost; keep legacy settle longer |
| **G1-C Soft delay** | Delay Invite/Terms cutover messaging until G1 backlog estimated small | Slower launch |

**Cohort estimate method [MODELED — run at T2−]**

```text
G1_estimate ≈ count Users with
  referrerId != null
  AND tonFirstCommissionConsumed == false
  AND createdAt / referral joinedAt < CUTOVER_AT
  AND (no CONFIRMED STARS_SUBSCRIPTION yet)
  AND (no open pre-cutover invoice in Snapshot B)
      // Snapshot B rows are Z4 candidates — exclude from G1 until grace ends
```

Export before cutover. After grace window, any remaining unpaid Snapshot B / late-webhook misses fold into G1 (or ops commute). Owner picks G1-A/B/C with that count in hand.

#### Z1 — Rail consistency (post-fix; no confirm-time STARREF stamp)

```text
For each CONFIRMED STARS_SUBSCRIPTION Payment P:

  If confirmedAt < CUTOVER_AT
     OR Z4 grace predicate matched (invoice createdAt < CUTOVER_AT, etc.):
      referrerShareStatus ∈ {PENDING, SETTLED, VOIDED, NONE}
      // NONE includes wallet-miss consumed — see drain dispositions
      TON-manual first-month design; drain via Snapshot A / A′

  Else (post-cutover invoice, or late webhook after grace expiry):
      referrerShareStars == 0 AND referrerShareStatus == NONE
      // Telegram may pay StarRef out-of-band if first start was StarRef
      // Optional later: starrefCommissionObserved from books (async)
      // May fall into G1 if ref_ was promised pre-cutover

  Forbidden: PENDING/SETTLED TON share on a charge that also has
             starrefCommissionObserved == true   // Option 3/4 guard
```

#### Z3 — Boundary uses invoice time + snapshot IDs (webhook time is not enough)

- Do not pretend `confirmedAt` is purchase time.
- **Money-rail boundary for new TON shares:** `Payment.createdAt` (invoice issue) vs `CUTOVER_AT`, plus Z4 grace.
- **Drain membership:** frozen Snapshot A at T2, plus Z4 grace-appends; not a living `confirmedAt < CUTOVER_AT`-only query that misses late webhooks.

#### R — Rollback double-pay

```text
R1  Invoices with createdAt ≥ CUTOVER_AT never gain TON PENDING on rollback
    (Z4 grace does not apply to post-cutover invoices)
R2  applyFirstMonthReferralShare blocked if starrefCommissionObserved
R3  Telegram terminate ≠ permission to mint TON for StarRef-era users
R4  Idempotent on telegramPaymentChargeId [CODE]
```

#### State machine (share status)

```text
Pre-cutover confirm (or Z4 grace) + wallet OK:
    NONE → PENDING → SETTLED
           PENDING → VOIDED (refund execute)
Pre-cutover / Z4 + no wallet:     NONE (consumed flag set)
Post-cutover invoice:             NONE only (no new PENDING)
Webhook after grace on old invoice without Z4 success:
    NONE (may be G1 policy commute — not automatic PENDING)
Rollback cannot move post-cutover-invoice NONE → PENDING
```

---

### 4.4 Complete `PENDING` drain inventory + dispositions

#### Canonical live query (incomplete alone — see dispositions)

```js
Payment.find({
  paymentKind: 'STARS_SUBSCRIPTION',
  referrerShareStars: { $gt: 0 },
  referrerShareStatus: 'PENDING'
})
// NOTE: does NOT filter refundStatus — refund-requested rows still appear
```

At **T2**, freeze that query’s `_id` list as **Snapshot A** (and optionally re-check `refundStatus`); freeze open pre-cutover invoices as **Snapshot B** (§4.3 Z2). `PENDING` shares created under Z4 are appended as **A′**.

#### A) Collections / fields

| Collection | Fields |
| --- | --- |
| `payments` | `paymentKind`, `status`, `userId`, `referrerId`, `referrerShareStars`, `referrerShareStatus`, `settlementTxHash`, `settledAt`, `confirmedAt`, `telegramPaymentChargeId`, `refundStatus`, `starsAmount`, `isFirstPayment` |
| `users` | `telegramId`, `walletAddress`, `walletVerified`, `tonFirstCommissionConsumed`, **`tonFirstCommissionLockPaymentId`**, **`tonFirstCommissionLockAt`**, `referrerId` |
| `referraltonpayouts` | Legacy **testnet TON router** ledger — separate drain if any `PENDING` |
| `referralrewards` | Legacy YP — leave alone |

#### B) Create / mutate / read paths

**Create PENDING:** `starsPaymentService.applyFirstMonthReferralShare` ← `confirmStarsPayment` ← bot `successful_payment`.

**Mutate:** `settleStarsReferralPayout` (→ SETTLED); `starsRefundService` execute (PENDING→VOIDED; SETTLED warns).

**Read:** admin list/settle; `listStarsReferralPayoutsForReferrer`; public settled feed; Invite trust UI; `userController` wallet/share flags.

#### C) HTTP / UI

| Route / UI | Role |
| --- | --- |
| `GET/POST .../admin-panel/referral-payouts...` | List + settle |
| Stars refund admin routes | May VOID PENDING or warn on SETTLED |
| `GET /api/public/config`, `/settled-referral-payouts`, `/affiliate-trust` | Treasury + SETTLED feed |
| Admin **payouts** tab; Invite verified feed | Ops + trust UX |

#### D) Explicit dispositions for every missing case

##### D1 — In-flight intents / `tonFirstCommissionLockPaymentId`

| Fact | Disposition |
| --- | --- |
| Field lives on `User` for **TON testnet router** first-commission locks (`tonPaymentService.js`) **[CODE]** | **Not** part of Stars `PENDING` share rows |
| Open Stars invoice (`Payment` not yet CONFIRMED) | No share yet. `createdAt < CUTOVER_AT`: in Snapshot B, and a first-charge confirm inside `GRACE_WINDOW` **does** create a TON `PENDING` share under Z4 (wallet permitting); after the window it goes to G1. `createdAt ≥ CUTOVER_AT`: **never** creates `PENDING`; no TON share owed |
| Open TON-router intent with lock set | Out of scope for Stars affiliate cutover; clear/expire locks via existing TON tooling if testnet still used; do not treat as Stars drain |

##### D2 — `PENDING` still inside 21-day hold

| Option | When to use |
| --- | --- |
| **Wait out hold** then settle | Default if Fragment/treasury risk matters; hold is policy not code |
| **Settle early** | Faster drain; **operator absorbs refund risk** if charge later refunds (SETTLED share is not auto-clawed — code only warns) |

Owner picks per treasury risk tolerance. Document choice in ops runbook.

##### D3 — Refund-requested-but-unapproved `PENDING`

Canonical PENDING query **includes** rows with `refundStatus ∈ {REQUESTED, PROCESSING, …}`.

| Disposition | Steps |
| --- | --- |
| Prefer | Finish refund decision **before** TON settle: approve → VOID PENDING; or reject → then settle |
| Forbid | Settling while `refundStatus=REQUESTED/PROCESSING` without owner override |
| Drain query for “payable now” | Add `refundStatus ∈ {NONE, REJECTED}` filter |

##### D4 — Settled-then-refunded

| Fact | Disposition |
| --- | --- |
| Refund execute on SETTLED leaves share SETTLED and logs warning **[CODE]** | TON may already have left treasury |
| Owner policy | **Write-off** (default) or **reserve/clawback** attempt off-platform; do not silently re-open PENDING |
| Accounting | Export SETTLED ∩ refund EXECUTED/REFUNDED for reserve schedule |

##### D5 — Wallet-gated `NONE`-but-consumed cohort

```text
Users with tonFirstCommissionConsumed=true
AND no Payment with referrerShareStatus ∈ {PENDING, SETTLED}
  for their referred first Stars charge
= promised path failed on wallet gate
```

| Policy | Notes |
| --- | --- |
| Count at T2− | Export size vs Terms (“no verified wallet → no payout”) — Terms already disclose this **[CODE]** |
| Default | **No commute** — Terms-aligned |
| Exception | Goodwill commute only with explicit owner approval |

##### D6 — G1 grandfather cohort

See §4.3 G — separate from PENDING drain; may need commute budget even when PENDING count is 0.

#### E) Drain runbook (aligned to Z2 + Z4)

1. T1 enable StarRef (Option 2 OK).  
2. T2 atomic flag+CTA+Terms; **freeze Snapshot A** (PENDING) + **Snapshot B** (open pre-cutover invoices).  
3. During `GRACE_WINDOW`, confirm Z4 webhooks; append any new TON PENDING ids to Snapshot A′.  
4. Partition A ∪ A′: payable / in-hold / refund-pending / settle-early overrides.  
5. Settle or VOID each snapshot id; never add **post-cutover invoices** (`createdAt ≥ CUTOVER_AT`).  
6. After grace ends: close leftover Snapshot B (expire / G1 / ops); assert no PENDING in A ∪ A′.  
7. Export D4/D5/G1 reports for owner sign-off.  
8. Retire legacy settle UI when snapshots empty + grace closed + G1 policy executed.

---

### 4.5 Terms / privacy / UI copy

Update `/terms`, `/privacy`, Invite, Marketing, Admin payouts for StarRef %/period, first-start rules, dual-link, cutover/grandfathering disclosure, drop treasury feed when retired. Operator placeholders = owner-only.

### 4.6 Abuse & fraud

StarRef bypasses YP velocity unless Option 2/3; warm-user zero-pay; refund debit on Telegram side; Option 3/4 double-pay risk.

---

## 5. Legal & Platform Risk Notes (Dubai context)

> **Not legal advice.**

### What changes

Native StarRef **removes operator treasury referral TON payouts** and the public verified-payouts theater — a meaningful reduction in “operator pays affiliates in crypto from a treasury” appearance.

### What does **not** disappear

- The operator (and affiliates) may still **cash out Stars via Fragment → TON** under Telegram’s own rails.
- YORZA may still hold TON for testnet/treasury leftovers during drain.
- Therefore VARA / virtual-asset surface is **reduced and shifted**, **not eliminated**. Counsel should treat “we no longer settle referral TON manually” as helpful but insufficient alone for a no-licence conclusion.

### Owner-only questions

1. VARA positioning given Fragment cash-out still exists upstream.  
2. Operator legal name / jurisdiction on Terms/Privacy.  
3. Tax on Stars affiliate income.  
4. Lock **20%×3** vs **20%×1** if auto-renew imminent.  
5. G1 grandfathering policy + dual-link option.

---

## 6. Ready-to-Execute Implementation Plan (gated on owner approval)

### 6.1 Flags

| Flag | Default | Role |
| --- | --- | --- |
| `FEATURE_NATIVE_STARS_AFFILIATE` | `false` until T2 | Freeze new PENDING except Z4 grace; part of atomic cutover |
| `FEATURE_LEGACY_TON_REFERRAL_SETTLE` | `true` until A ∪ A′ drained **and** Z4 grace closed | Admin settle for **Snapshot A ∪ A′ only** |

### 6.2 PR sequence (matches Z2 — not drain-first)

| PR | Contents |
| --- | --- |
| A | Flags, snapshot drain scripts, invariants R1–R4 / Z1, refund-aware payable filter |
| B | Terms/Privacy/Invite dual-link CTA (dark-deployable; flip at T2) |
| C | Ops: T1 enable StarRef → T2 atomic flip → T3 drain snapshot |
| D | Retire settle routes/UI/feed after snapshot 0 |

### 6.3 Scripts

```text
listPendingStarsReferralShares.js      # + refundStatus, holdEndsAt
freezeCutoverSnapshot.js               # write Snapshots A and B at T2; A′ appended during Z4 grace
assertSnapshotDrained.js
reportG1GrandfatherCohort.js
reportWalletMissConsumed.js            # D5
reportSettledThenRefunded.js           # D4
```

### 6.4 Tests

- Flag on ⇒ no new PENDING for invoices with `createdAt ≥ CUTOVER_AT`.  
- Z4: pre-cutover open invoice + webhook inside grace ⇒ PENDING allowed and grace-appended.  
- Z4: webhook after grace on pre-cutover invoice ⇒ no PENDING (G1 path).  
- Snapshot A membership + grace-appends only; post-cutover invoices excluded.  
- Rollback cannot PENDING post-cutover-invoice charges.  
- Option 2: StarRef enabled + flag off does not create double PENDING+StarRef for disjoint starts.  
- Milestones/velocity regression on `ref_`.  
- §3.5 CAC identities: `C = G×f×r`, `G−C` matches §3.6 net cell, `2848/80` and `2848/180` break-evens.

### 6.5 Manual checklist (owner)

- [ ] Approve **20% × 3** (or 20%×1 if auto-renew ≤1–2 cycles)  
- [ ] Pick dual-link option (default 2) + G1 grandfathering policy  
- [ ] Set `GRACE_WINDOW` (default 24h) for Z4 late webhooks  
- [ ] Counsel: VARA reduced/shifted (§5)  
- [ ] Fill operator placeholders  
- [ ] T1 enable StarRef → T2 atomic flag/CTA/Terms + freeze A/B → Z4 grace → T3 drain  
- [ ] Sign off D3/D4/D5/G1 reports (G1 after grace)  
- [ ] Verify no double-pay (esp. if experimenting with Option 3)  
- [ ] Retire public treasury feed when snapshots done + grace closed  

### 6.6 Rollback

Obey R1–R4. Telegram terminate ≠ mint TON for StarRef-era charges.

---

## Appendix A — Grounding snapshot (`main` @ `81cbc2c`)

| Fact | Location |
| --- | --- |
| 50% first-month share | `starsPaymentService.applyFirstMonthReferralShare` |
| `ref_` lock + velocity | `referralService.js` |
| 21d hold display | `adminReferralPayoutService.js` |
| Settle / public feed routes | `adminPanelRoutes.js`, `publicRoutes.js` |
| Refund void PENDING / warn SETTLED | `starsRefundService.js` |
| TON lock fields | `User.tonFirstCommissionLockPaymentId` — testnet path |
| YP milestones | `referralMilestones.js` |
| No StarRef in repo | no `AffiliateInfo` / `starref_` / `updateStarRefProgram` |

## Appendix B — Telegram sources

- https://telegram.org/blog/affiliate-programs  
- https://telegram.org/tos/affiliate-program  
- https://core.telegram.org/api/bots/referrals  
- https://core.telegram.org/method/bots.updateStarRefProgram  
