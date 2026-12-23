# YORZA Telegram Ads — Soft Test Plan

**Scope:** Small, gated Telegram Ads tests for `@YORZAEARNBOT`. Docs only — no spend is authorized by this file.  
**Ground rules:** Game-first creatives. YP = closed-loop gameplay points. No airdrop / token / passive-income / “earn money” claims. No incentivized YouTube or fake-engagement CTAs.  
**Owner-only:** Any ad spend commitment, bid changes beyond this test grid, and public launch timing.

---

## 1. Objectives

1. Measure **cost per Mini App start** and **cost per first tap** under compliant game creatives.
2. Measure **start → tap** and **tap → Stars membership** conversion for each angle.
3. Decide **kill / hold / scale** using the CAC math in §5 before any larger budget.

Primary KPI for scale decisions: **CAC to first confirmed 100-Star membership** (and secondary: CAC to activated player = ≥1 validated tap session).

---

## 2. Target audiences & channel categories

### 2.1 Audience hypotheses (Telegram Ads interest / lookalike style)

| Segment | Who | Why |
| --- | --- | --- |
| **A — Competitive mobile / Mini App gamers** | Players who engage with leaderboards, seasons, rank climb | Weekly Leagues (promo/relegation) is the hook |
| **B — Casual Telegram Mini App users** | People already opening Mini Apps inside Telegram | Lowest friction; tap-first onboarding |
| **C — Co-op / event gamers** | Raid / event / limited-time challenge affinity | Cooperative Boss weekend loop |
| **D — Social / crew players** | Group chats, clan-style social gaming | Clans + invite loop (game-first, not “invite to get rich”) |

Exclude / do not target: crypto-trading, “airdrop hunter,” passive-income, or get-rich-quick audiences. Those inflate the wrong intent and raise compliance risk.

### 2.2 Channel / placement categories (manual boosts & contextual)

Prefer placements and peer channels in:

- Gaming & Mini App discovery channels
- Casual Telegram game / clicker communities
- Competitive leaderboard / season-rank communities
- Co-op event and weekend-raid style gaming chats

Avoid: financial “signal” channels, airdrop lists, paid-engagement farms, YouTube sub-for-sub schemes.

---

## 3. Creative angles (compliant sample ad copy)

Each ad: one job, one CTA (“Open YORZA” / “Play in Telegram”). Always include a YP disclosure on long copy; short ads use the micro snippet.

### Angle 1 — Weekly Leagues (promotion / relegation)

**Hook:** Climb or drop every Monday.

```
Weekly Leagues on YORZA.
Tap & quest for season score. Top of your cohort promotes — bottom relegates. Reset Monday 00:00 UTC.

YP = closed-loop gameplay points — not cash, not a token.

Play → @YORZAEARNBOT
```

**Short (≤90 chars):** `Promote or relegate every Monday. YORZA Weekly Leagues — tap to climb.`

### Angle 2 — Cooperative Boss raids

**Hook:** Shared HP bar, weekend window.

```
Weekend Cooperative Boss on YORZA.
The whole community damages one HP bar. Hit milestones for closed-loop YP. Top contributors get cosmetics.

YP is in-app score only — not cash, not redeemable.

Open @YORZAEARNBOT
```

**Short:** `Raid the weekend boss together. Shared HP. Milestone YP. @YORZAEARNBOT`

### Angle 3 — Clans / crew

**Hook:** Play with your chat — not “recruit for payouts.”

```
Bring your crew to YORZA.
Clan quests, Weekly Leagues, and weekend boss raids. Tap together; score closed-loop YP.

Not cash. Not a token. Just the game.

@YORZAEARNBOT
```

**Short:** `Clan up on YORZA — leagues, bosses, crew quests. Gameplay YP only.`

### Angle 4 — Product truth (control)

```
YORZA — Telegram tap Mini App.
Weekly Leagues. Cooperative Boss Events. Optional 100★ / 30-day membership for in-app perks.

YP = closed-loop gameplay points (not cash, not a token).

Start in Telegram → @YORZAEARNBOT
```

**Banned in all creatives:** earn money, passive income, airdrop, free money, guaranteed earnings, “cash out YP,” fake urgency about tokens.

---

## 4. Starter test budget structure (small gated slices)

> **OWNER-ONLY:** Approving any real spend. Numbers below are a recommended *structure*, not an authorization.

Assume a **total test ceiling** the owner sets (example envelope: **$150–300**). Split into gated slices; do not unlock the next slice until the prior slice clears hold criteria (§6).

| Slice | Budget share | What it buys | Gate to next |
| --- | --- | --- | --- |
| **S0 — Creative smoke** | 15% | 1–2 days, all 4 angles, broad Segment B | CTR ≥ floor; no policy rejects |
| **S1 — Angle winner** | 25% | Double down on top-2 CTR × start rate angles | Start→tap ≥ hold; CAC proxy on track |
| **S2 — Audience fit** | 30% | Winning angle × Segments A/C/D | Tap→sub signal or clear kill |
| **S3 — Confirm** | 30% | Replication of winner only | Scale only if §6 Scale met |

**Tracking (minimum):**

- UTM / Telegram Ads campaign id per angle × segment
- Bot `/start` with campaign deep link if available
- Server events: first tap, membership invoice paid (Stars charge id)
- Daily sheet: spend, impressions, clicks, starts, taps, paid subs

Pause any creative that Telegram flags or that drifts into financial claims.

---

## 5. Explicit CAC target math

### 5.1 Unit economics anchors (given)

| Path | Per-Star value | Per **100-Star** membership |
| --- | --- | --- |
| **Fragment cash-out (gross)** | **$0.013 / Star** | **$1.30 gross** |
| **Telegram Ads credit reinvestment** | **$0.02 / Star** | **~$2.00 ad value** |

Interpretation:

- Cash path: each confirmed 100-Star month is worth **$1.30 gross** at Fragment cash-out rates (before any other fees, refunds, or opex).
- Ads-credit path: if earned Stars are **reinvested into Telegram Ads**, the same 100-Star month funds about **$2.00** of new ad delivery — a higher *media* break-even than cashing out.

Renewals: YORZA keeps **100%** of renewal Stars under current referral terms (inviter share on renewals = **0%**). First-month **referred** users may owe the inviter 50% of Stars charged; **ads-acquired users** typically have no inviter, so YORZA keeps the full first-month Stars (subject to Telegram/Fragment processing).

### 5.2 Break-even CAC (paid membership)

Let:

- `C` = CAC = ad spend / confirmed first 100-Star memberships from that spend  
- `R1` = probability a new paid member is still paid in Month 1 (by definition ≈ 1 for “paid once”)  
- `R2`, `R3` = probability still subscribed in Months 2 and 3 (renewal retention)  
- `G_cash = $1.30` gross Fragment per paid month  
- `G_ads = $2.00` ad-credit value per paid month (if Stars → Ads)

**Month 1 break-even (first payment only)**

| Path | Break-even CAC (gross, simplified) |
| --- | --- |
| Fragment cash | `C ≤ $1.30` |
| Ads credit reinvestment | `C ≤ $2.00` |

**Month 3 break-even (expected gross over 3 months, renewals fully kept)**

Expected gross months ≈ `1 + R2 + R3` (first month paid + renewals).

| Path | Formula | Example if `R2 = 40%`, `R3 = 25%` → `1.65` months |
| --- | --- | --- |
| Fragment cash | `C ≤ $1.30 × (1 + R2 + R3)` | `C ≤ $2.15` |
| Ads credit | `C ≤ $2.00 × (1 + R2 + R3)` | `C ≤ $3.30` |

**Conservative planning defaults (until real retention is measured):**

| Planning case | Assumed `1+R2+R3` | Cash BE CAC | Ads-credit BE CAC |
| --- | --- | --- | --- |
| **Pessimistic M3** | 1.20 | **$1.56** | **$2.40** |
| **Base M3** | 1.65 | **$2.15** | **$3.30** |
| **Optimistic M3** | 2.20 | **$2.86** | **$4.40** |

Use **cash BE** for “can we survive if we cash out Stars.” Use **ads-credit BE** only when the owner commits to **reinvesting** Stars into Ads (owner-only). Do not mix the two in one dashboard cell without labeling the path.

**Payback window target:** recover CAC within **≤ 30 days** on cash path if `C ≤ $1.30`; within **≤ 90 days** if relying on base M3 retention (`C` between M1 and M3 BE).

### 5.3 Funnel math (diagnostic)

```
Spend
  → Impressions → Clicks (CTR)
    → Bot/Mini App starts
      → Players with ≥1 tap (start→tap)
        → Stars membership paid (tap→sub)
```

Approximate:

`CAC ≈ CPC / (CTR_to_start × start_to_tap × tap_to_sub)`  
(or use platform CPC and measured start/tap/sub rates directly).

Example (illustrative only): if CPC = $0.05, start rate from click = 50%, start→tap = 60%, tap→sub = 4%  
→ paying sub rate from click ≈ 0.5 × 0.6 × 0.04 = 1.2%  
→ CAC ≈ 0.05 / 0.012 ≈ **$4.17** → above M1 cash BE → **kill or fix funnel** before scale.

---

## 6. Kill / hold / scale criteria

Evaluate per angle × segment after each slice (min. ~1–2k impressions or 3 days, whichever first — owner may raise floors).

| Metric | **Kill** | **Hold** (iterate copy/bid) | **Scale** (unlock next slice / modest raise) |
| --- | --- | --- | --- |
| **CTR** (click / impression) | &lt; 0.4% after S0 | 0.4–1.0% | ≥ 1.0% sustained |
| **Start-to-tap rate** | &lt; 35% | 35–55% | ≥ 55% |
| **Tap-to-sub** (first 7 days) | &lt; 1.0% | 1.0–3.0% | ≥ 3.0% |
| **CAC vs cash M1 BE ($1.30)** | `C > $2.15` with no funnel fix path | `$1.30 &lt; C ≤ $2.15` (needs M3 retention proof) | `C ≤ $1.30` (cash) **or** `C ≤ $2.00` **and** owner locked Ads-reinvest path |
| **Payback window** | No path to ≤90 days under base M3 | 30–90 days under base M3 | ≤ 30 days cash **or** ≤ 60 days ads-credit with measured R2 |
| **Policy / compliance** | Any reject for misleading finance claims | Soft warnings → rewrite | Clean |

**Hard kills (immediate pause):**

- Creative implies YP is money, a token, or redeemable
- Airdrop / passive-income / guaranteed-earnings language
- Incentivized YouTube views/subs or fake engagement
- CAC &gt; optimistic M3 ads-credit BE with flat funnel after one iterate

**Hold actions:** refresh hook, tighten game screenshot, retarget Segment B, improve onboarding coach to first tap, ensure Stars checkout is one tap from You tab — **product changes are out of scope for this docs PR** (request to product/engineering agents).

**Scale actions (owner-only spend):** raise daily cap ≤2× on the single winning angle × segment; keep a 10–15% always-on control; re-check CAC every 48h.

---

## 7. Reporting template (daily)

| Date | Slice | Angle | Segment | Spend | Impr. | Clicks | CTR | Starts | Taps | Subs | CAC | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | | | | Kill/Hold/Scale |

Tag each row with economics path used: `cash@$1.30` or `ads_credit@$2.00`.

---

## 8. Owner-only decisions flagged

- Approving the test envelope and each slice unlock
- Choosing cash-out vs Stars→Ads reinvestment as the planning path
- Any bid/budget above this gated structure
- Public launch announcement timing tied to ads go-live
- Pricing changes beyond the current 100★ / 30 days spec
