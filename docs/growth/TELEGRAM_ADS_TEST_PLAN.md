# YORZA Telegram Ads — Soft Test Plan

**Scope:** Small, gated Telegram Ads tests for `@YORZAEARNBOT`. Docs only — no spend is authorized by this file.  
**Ground rules:** Game-first creatives. YP = closed-loop gameplay points. No airdrop / token / passive-income / “earn money” claims. No incentivized YouTube or fake-engagement CTAs.  
**Referral conversion basis:** Any referral mention in ads must state Stars shares apply **only on paid Stars membership conversions** — never guaranteed income, never YP cash-out; **no verified wallet when the Stars charge confirms = no payout**; share is **50★ settled in TON** after Fragment clearance (~21d; planning ref ~$0.013/Star). Prefer **not** leading ads with referral economics.  
**Clan gate:** Clan creatives are **blocked until [PR #29](https://github.com/FaiqAli-dot/tapEarn/pull/29) is merged and deployed**.  
**Auto-renew default:** Stars auto-renew is **off** by default — baseline CAC assumes **manual** repurchase for months 2–3 (do not paste internal env-var names into Ads creatives).  
**Buy model:** Telegram Ads inventory in this plan is **CPM-bought** (cost per thousand impressions). Do not plan as if bids are primarily CPC.  
**Owner-only:** Any ad spend commitment, bid changes beyond this test grid, and public launch timing.

---

## 1. Objectives

1. Measure **cost per Mini App start** and **cost per first tap** under compliant game creatives (derived from CPM + measured rates).
2. Measure **start → tap** and **tap → Stars membership** conversion for each angle.
3. Decide **kill / hold / scale** using the CAC math in §5 — **Month-1 net economics are the primary gate**.

Primary KPI: **CAC to first confirmed 100-Star membership**. Secondary: CAC to activated player (≥1 validated tap session).

---

## 2. Telegram Ads targeting model (how it actually works)

Telegram Ads does **not** offer classic Meta/Google-style demographic age/gender panels, website pixels, or CRM lookalike audiences as the primary model. Plan against the levers Telegram actually exposes:

| Supported lever | How to use for YORZA | Examples |
| --- | --- | --- |
| **Public channels** | Target (or exclude) subscribers of specific public channels | Gaming Mini App channels, tap/clicker game channels, Telegram game discovery channels |
| **Topics / channel categories** | Topic bundles Telegram surfaces around channel themes | Games, Entertainment, Technology (avoid Finance / Crypto “signals”) |
| **Search queries** | Bid on Telegram search terms — **see §2.2** (different creative + attribution rules) | `mini app game`, `telegram tap game`, `weekly league game` (no “airdrop”, “earn money”, “passive income”) |
| **Bots / Mini Apps adjacency** | Where available, place near or exclude similar bots | Other casual games / Mini Apps; exclude finance/airdrop bots |
| **Audience via channels** | Reach people who join/read selected channels | Build a **channel list**, not a demographic persona spreadsheet |

**Do not plan as if you have:** precise age/gender demographic targeting, web-pixel retargeting pools, or uploadable email lookalikes as first-class Telegram Ads controls.

### 2.1 Channel / topic packs (hypotheses — not proven audiences)

These are **targeting hypotheses** for testing, not claims that YORZA already reaches these people at scale.

| Pack | Channels / topics to try | Creative angle |
| --- | --- | --- |
| **P1 — Competitive / leagues** | Leaderboard / season-rank / competitive Mini App game channels | Weekly Leagues |
| **P2 — Casual Mini Apps** | Casual Telegram game / clicker / Mini App discovery channels | Product-truth control |
| **P3 — Co-op / events** | Raid / event / limited-time challenge gaming channels | Cooperative Boss |
| **P4 — Crew / clans** | **GATED until PR #29 merged and deployed** | Clan creative (post-#29 only) |

**Exclude / never buy:** crypto-trading “signals,” airdrop lists, passive-income channels, paid-engagement farms, YouTube sub-for-sub schemes, gambling, adult, alcohol/tobacco, medical claim channels.

### 2.2 Search placement (separate rules)

Telegram **search** ads are **not** the same as channel/topic sponsored posts:

| Rule | Search placement | Channel / topic sponsored posts |
| --- | --- | --- |
| **Buy model** | CPM (same wallet) | CPM |
| **Ad text body** | **No ad text body** to paste — search UI shows bot/name/link surfaces Telegram provides | Use ≤160-char creatives in §3 |
| **Deep-link tracking** | **No `start=` / `startapp=` param tracking** on the search click path — do not assume campaign ids in the start payload | Prefer bot `/start` (or Mini App `startapp`) campaign deep links when the placement supports them |
| **Attribution** | Time-window + campaign spend vs observed starts **without** start-param join; label rows `placement=search` | Join on campaign deep-link id when present; label `placement=channel` / `topic` |
| **Creatives in §3** | **N/A** for search — do not force L1/B1 text into search | Required |

Run search as its **own slice** with separate kill/hold/scale reads. Never mix search CPM + channel CTR assumptions in one CAC cell.

---

## 3. Creative angles — **channel/topic paste-ready ads ≤ 160 characters**

These apply to **channel/topic** placements only (not search — see §2.2). Cap: **≤ 160 characters**. Each row lists a **verified character count**.

```bash
python3 -c "print(len('''PASTE_CREATIVE_HERE'''))"
```

### Angle 1 — Weekly Leagues (**ship now**)

| ID | Copy | Chars |
| --- | --- | --- |
| **L1** | `YORZA Weekly Leagues: promote or relegate every Monday. Tap to climb. YP=gameplay points only (not cash).` | **105** |
| **L2** | `Climb or drop each Monday on YORZA Weekly Leagues. Tap & quest for season score. YP=in-app points only.` | **103** |

### Angle 2 — Cooperative Boss (**ship now**)

| ID | Copy | Chars |
| --- | --- | --- |
| **B1** | `Weekend Cooperative Boss on YORZA — shared HP, milestone YP, cosmetics. YP not cash/token. @YORZAEARNBOT` | **104** |
| **B2** | `Raid YORZA’s weekend boss together. One shared HP bar. Milestone YP + cosmetics. Not cash. @YORZAEARNBOT` | **104** |

### Angle 3 — Product truth / control (**ship now**)

| ID | Copy | Chars |
| --- | --- | --- |
| **C1** | `YORZA — Telegram tap Mini App. Weekly Leagues + weekend bosses. Closed-loop YP (not cash, not a token).` | **103** |
| **C2** | `YORZA tap game: Weekly Leagues + Cooperative Boss Events. Optional 100★ perks. YP not cash.` | **91** |

### Angle 4 — Clans (**GATED — PR #29 merged and deployed**)

| ID | Copy | Chars |
| --- | --- | --- |
| **K1** | `YORZA Clans: tap with your crew. Leagues + weekend bosses. Closed-loop YP only — not cash, not a token.` | **103** |
| **K2** | `Bring your chat to YORZA Clans. League climb + boss raids together. YP=gameplay points only.` | **92** |

Until PR #29 is merged **and** deployed: run **L / B / C** only.

**Banned in all creatives:** earn money, passive income, airdrop, free money, guaranteed earnings, “cash out YP,” fake urgency about tokens, incentivized YouTube views/subs.

---

## 4. Starter test budget structure (small gated slices)

> **OWNER-ONLY:** Approving any real spend. Numbers below are a recommended *structure*, not an authorization.

Assume a **total test ceiling** the owner sets (example envelope: **$150–300**). Split into gated slices; do not unlock the next slice until the prior slice clears hold criteria (§6) **and** meets §6 minimum sample thresholds.

| Slice | Budget share | What it buys | Gate to next |
| --- | --- | --- | --- |
| **S0 — Creative smoke** | 15% | Channel/topic: L1/L2 + B1/B2 + C1 on Pack P2 | CTR floor; no policy rejects; creatives ≤160; min samples in §6 |
| **S1 — Angle winner** | 25% | Double down on top-2 CTR × start-rate creatives | Start→tap ≥ hold; CAC vs **net** M1 |
| **S2 — Channel/topic fit** | 30% | Winning creative × Packs P1 / P3 (P4 only post–#29 deployed) | Tap→sub signal or clear kill |
| **S3 — Confirm** | 30% | Replication of winner only | Scale only if §6 Scale met |
| **S-search (parallel, optional)** | Owner carve-out | Search placement only — no §3 text body; no `start=`/`startapp=` join | Separate sheet; never average into channel CAC |

**Tracking (minimum):**

- Telegram Ads campaign / ad id × placement (`channel` / `topic` / `search`)
- Bot `/start` or Mini App `startapp` campaign deep link **when the placement supports it** (channel/topic). **Search: no start-param join**
- Server events: first tap, membership invoice paid (Stars charge id)
- Daily sheet: spend, impressions, **CPM**, clicks, CTR, starts, taps, paid subs, CAC

---

## 5. Explicit CAC target math (CPM-bought)

### 5.1 Unit economics anchors

| Path | Per-Star value | Per **100-Star** membership |
| --- | --- | --- |
| **Fragment cash-out (gross)** | **$0.013 / Star** | **$1.30 gross** |
| **After first-month inviter share (50%)** | — | **$0.65 net to YORZA** on that referred first month |
| **Ads-acquired, no inviter** | — | **$1.30 gross ≈ $1.30 net of inviter share** (still before other fees/refunds) |
| **Telegram Ads credit reinvestment** | **$0.02 / Star** | **~$2.00 gross ad value** / **~$1.00** if 50% Stars share already owed to an inviter |

**Important framing:**

- **$1.30 is a gross Fragment ceiling**, not a safe break-even for referred users.
- **Net break-even on a referred first month** (after the 50% inviter Stars share) is **$0.65** Fragment-equivalent.
- Ads traffic usually has **no inviter**, so inviter share is often $0 — still label **$1.30 as gross** and treat **$0.65 as the conservative planning BE** whenever cohort mix is unknown.
- Referral Stars shares apply **only on paid Stars membership conversions** — never guaranteed income, never YP cash-out; no verified wallet when the Stars charge confirms = no payout; 50★ settled in TON after Fragment ~21d.

### 5.2 Auto-renew OFF is the baseline

**Default product state:** Stars auto-renew is **off**. After the first 100-Star month expires, the player must **manually** repurchase. Do **not** treat Months 2–3 as automatic recurring revenue in baseline payback.

| Scenario | CAC use |
| --- | --- |
| **Baseline (primary gate)** | **Month 1 only** |
| **Sensitivity** | Manual `Rm2` / `Rm3` only; label **manual renew** |
| **Pessimistic planning default** | Expected paid-month factor **`1.20`** (= `1 + Rm2 + Rm3` under weak manual renew) — sensitivity only |

### 5.3 Break-even CAC tables

Let `C` = ad spend / confirmed **first** 100-Star memberships from that spend.

**Month 1 (baseline — primary gate)**

| Planning basis | Break-even `C` | When to use |
| --- | --- | --- |
| **Conservative / unknown mix (recommended)** | **`C ≤ $0.65`** | Default scale gate — survives inviter share |
| **Confirmed ads, no inviter** | **`C ≤ $1.30` gross** | Only when attribution shows no referrer |
| **Ads-credit reinvest, no inviter** | **`C ≤ $2.00` gross media** | Owner locked Stars→Ads path |
| **Ads-credit reinvest, referred** | **`C ≤ $1.00` media** | If 50★ share already owed |

**Month 3 sensitivity (manual renew only) using pessimistic factor `1.20`**

| Basis | Formula | Value |
| --- | --- | --- |
| Conservative net | `$0.65 × 1.20` | **$0.78** |
| No-inviter gross | `$1.30 × 1.20` | **$1.56** |
| Ads-credit no-inviter | `$2.00 × 1.20` | **$2.40** |

Do **not** use auto-renew-style 1.65–2.20 factors while auto-renew is off.

**Payback (baseline):** recover CAC within **≤ 30 days** on the Month-1 payment against the **applicable** BE row above.

### 5.4 Funnel math on a **CPM** basis (channel/topic)

```
Spend = CPM × (Impressions / 1000)

CTR = Clicks / Impressions
click→start, start→tap, tap→sub = measured rates

Paid subs ≈ Impressions × CTR × click_to_start × start_to_tap × tap_to_sub

CAC = Spend / Paid subs
    = CPM / (1000 × CTR × click_to_start × start_to_tap × tap_to_sub)
```

**Worked example (illustrative — expect Kill, not Scale):**  
CPM = $4.00, CTR = 0.8%, click→start = 50%, start→tap = 60%, tap→sub = 4%  
→ conversion from impression = 0.008 × 0.5 × 0.6 × 0.04 = **0.000096**  
→ CAC = 4 / (1000 × 0.000096) = **~$41.67** → far above **$0.65 / $1.30** → **Kill or fix funnel** before any scale.  
(This example deliberately shows why impression-only samples are useless and why scale thresholds must sit at the net/gross BE rows — not at aspirational CPCs.)

**Search placement:** same CPM spend identity, but CTR/start join rules differ (§2.2). Compute CAC from spend ÷ attributed paid subs using the search attribution method; do not plug channel CTR into search rows.

---

## 6. Kill / hold / scale criteria

### 6.1 Minimum sample before a Kill/Hold/Scale call

Do **not** decide on ~1–2k impressions alone (at 0.8% CTR and 4% tap→sub that is ≈ **0 expected subs**).

| Decision type | Minimum sample (channel/topic) | Search placement |
| --- | --- | --- |
| **CTR / creative smoke** | ≥ **200 clicks** **or** ≥ **3 days** with ≥ **100 clicks** | ≥ **200 clicks** (or Telegram’s search click equivalent) |
| **Start-to-tap** | ≥ **100 bot/Mini App starts** | ≥ **100 starts** in the search attribution window |
| **Tap-to-sub / CAC** | ≥ **5 paid subs** **or** ≥ **500 starts** with **0 paid** (then Kill for tap→sub) | Same, using search-attributed starts/subs |
| **Scale unlock** | Meet tap-to-sub sample **and** CAC ≤ applicable BE for **≥ 48h** | Separate scale decision; never unlock channel scale from search-only data |

### 6.2 Metric thresholds

| Metric | **Kill** | **Hold** | **Scale** |
| --- | --- | --- | --- |
| **CTR** | &lt; 0.4% after smoke sample | 0.4–1.0% | ≥ 1.0% sustained |
| **Start-to-tap** | &lt; 35% | 35–55% | ≥ 55% |
| **Tap-to-sub** (first 7 days) | &lt; 1.0% | 1.0–3.0% | ≥ 3.0% |
| **CAC (primary)** | `C > $1.30` with no funnel fix after one iterate | `$0.65 &lt; C ≤ $1.30` (prove no-inviter mix **or** accept hold) | **`C ≤ $0.65`** (default) **or** **`C ≤ $1.30` only on confirmed no-inviter ads cohort** **or** ads-credit BE if owner locked reinvest |
| **Payback** | No path to ≤30-day M1 payback at applicable BE | Needs owner exception + manual-renew data | ≤ 30 days on M1 at applicable BE |
| **Policy** | Finance/misleading reject; &gt;160-char channel creative | Soft warnings → rewrite | Clean |

**Hard kills:** YP-as-money claims; airdrop / passive-income / guaranteed-earnings; incentivized YouTube; Clan creatives before PR #29 merged **and** deployed; mixing search and channel CAC; scaling on impression-only samples.

**Scale actions (owner-only spend):** raise daily cap ≤2× on the single winning creative × pack; 10–15% always-on control; re-check CAC every 48h against **$0.65** (default) / **$1.30** (no-inviter proof).

---

## 7. Reporting template (daily)

| Date | Slice | Placement | Creative ID | Pack | Spend | Impr. | CPM | Clicks | CTR | Starts | Taps | Subs | CAC | BE basis | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | channel/topic/search | | | | | | | | | | | | `$0.65` / `$1.30` / ads-credit | Kill/Hold/Scale |

Tag: `auto_renew=off (manual)`; search rows: `start_param=n/a`.

---

## 8. Owner-only decisions flagged

- Approving the test envelope and each slice unlock
- Choosing cash-out vs Stars→Ads reinvestment as the planning path
- Enabling Stars auto-renew (would change CAC framing)
- Any bid/budget above this gated structure
- Public launch announcement timing tied to ads go-live
- Pricing changes beyond the current 100★ / 30 days spec
- Enabling Clan creatives after PR #29 is merged **and** deployed
