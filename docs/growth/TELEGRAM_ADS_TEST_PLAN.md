# YORZA Telegram Ads — Soft Test Plan

**Scope:** Small, gated Telegram Ads tests for `@YORZAEARNBOT`. Docs only — no spend is authorized by this file.  
**Ground rules:** Game-first creatives. YP = closed-loop gameplay points. No airdrop / token / passive-income / “earn money” claims. No incentivized YouTube or fake-engagement CTAs.  
**Referral conversion basis:** Any referral mention in ads must state Stars shares apply **only on paid Stars membership conversions** — never guaranteed income, never YP cash-out. Prefer **not** leading ads with referral economics; lead with gameplay.  
**Clan gate:** Clan creatives are **blocked until [PR #29](https://github.com/FaiqAli-dot/tapEarn/pull/29) merges**.  
**Auto-renew default:** `FEATURE_STARS_AUTO_RENEW=false` — baseline CAC assumes **manual** repurchase for months 2–3, not automatic recurring billing.  
**Owner-only:** Any ad spend commitment, bid changes beyond this test grid, and public launch timing.

---

## 1. Objectives

1. Measure **cost per Mini App start** and **cost per first tap** under compliant game creatives.
2. Measure **start → tap** and **tap → Stars membership** conversion for each angle.
3. Decide **kill / hold / scale** using the CAC math in §5 before any larger budget — **Month-1 cash break-even is the primary gate**.

Primary KPI for scale decisions: **CAC to first confirmed 100-Star membership** (secondary: CAC to activated player = ≥1 validated tap session).

---

## 2. Telegram Ads targeting model (how it actually works)

Telegram Ads does **not** offer classic Meta/Google-style demographic age/gender panels, website pixels, or CRM lookalike audiences as the primary model. Plan against the levers Telegram actually exposes:

| Supported lever | How to use for YORZA | Examples |
| --- | --- | --- |
| **Public channels** | Target (or exclude) subscribers of specific public channels | Gaming Mini App channels, tap/clicker game channels, Telegram game discovery channels |
| **Topics / channel categories** | Topic bundles Telegram surfaces around channel themes | Games, Entertainment, Technology (avoid Finance / Crypto “signals”) |
| **Search queries** | Bid on search terms users type in Telegram search ads | `mini app game`, `telegram tap game`, `weekly league game` (no “airdrop”, “earn money”, “passive income”) |
| **Bots / Mini Apps adjacency** | Where available, place near or exclude similar bots | Other casual games / Mini Apps; exclude finance/airdrop bots |
| **Audience interests via channels** | Reach people who join/read the selected channels | Build a **channel list**, not a demographic persona spreadsheet |

**Do not plan as if you have:** precise age/gender demographic targeting, web-pixel retargeting pools, or uploadable email lookalikes as first-class Telegram Ads controls. If Telegram later adds a lever, update this section — until then, **channel + topic + search** is the operating model.

### 2.1 Channel / topic / search packs (hypotheses)

| Pack | Channels / topics / queries to prioritize | Creative angle |
| --- | --- | --- |
| **P1 — Competitive / leagues** | Leaderboard, season-rank, competitive Mini App game channels; queries like `telegram league game` | Weekly Leagues |
| **P2 — Casual Mini Apps** | Casual Telegram game / clicker / Mini App discovery channels; queries like `telegram mini app`, `tap game` | Product-truth control |
| **P3 — Co-op / events** | Raid / event / limited-time challenge gaming channels | Cooperative Boss |
| **P4 — Crew / clans** | **GATED until PR #29 merges** — social/clan gaming channels | Clan creative (post-#29 only) |

**Exclude / never buy:** crypto-trading “signals,” airdrop lists, passive-income channels, paid-engagement farms, YouTube sub-for-sub schemes.

---

## 3. Creative angles — **all paste-ready ads ≤ 160 characters**

Telegram Ads text creatives in this plan are capped at **≤ 160 characters**. Each block lists a **verified character count**. Re-verify after any edit:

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

### Angle 4 — Clans (**GATED — only after PR #29 merges**)

| ID | Copy | Chars |
| --- | --- | --- |
| **K1** | `YORZA Clans: tap with your crew. Leagues + weekend bosses. Closed-loop YP only — not cash, not a token.` | **103** |
| **K2** | `Bring your chat to YORZA Clans. League climb + boss raids together. YP=gameplay points only.` | **92** |

> Until PR #29 merges: run **L / B / C** only. Do not enable K1/K2 in Ads Manager.

**Banned in all creatives:** earn money, passive income, airdrop, free money, guaranteed earnings, “cash out YP,” fake urgency about tokens, incentivized YouTube views/subs.

**If an ad mentions referrals at all** (discouraged for cold traffic), append/ensure: paid Stars membership conversions only — never guaranteed income, never YP cash-out — and still stay ≤ 160 chars.

---

## 4. Starter test budget structure (small gated slices)

> **OWNER-ONLY:** Approving any real spend. Numbers below are a recommended *structure*, not an authorization.

Assume a **total test ceiling** the owner sets (example envelope: **$150–300**). Split into gated slices; do not unlock the next slice until the prior slice clears hold criteria (§6).

| Slice | Budget share | What it buys | Gate to next |
| --- | --- | --- | --- |
| **S0 — Creative smoke** | 15% | 1–2 days; L1/L2 + B1/B2 + C1 on Pack P2 channels/topics | CTR ≥ floor; no policy rejects; all creatives ≤ 160 |
| **S1 — Angle winner** | 25% | Double down on top-2 CTR × start-rate creatives | Start→tap ≥ hold; CAC proxy vs **M1** BE |
| **S2 — Channel/topic fit** | 30% | Winning creative × Packs P1 / P3 (and P4 **only post–#29**) | Tap→sub signal or clear kill |
| **S3 — Confirm** | 30% | Replication of winner only | Scale only if §6 Scale met |

**Tracking (minimum):**

- Telegram Ads campaign / ad id per creative × channel-pack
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
- Ads-credit path: if earned Stars are **reinvested into Telegram Ads**, the same 100-Star month funds about **$2.00** of new ad delivery.

**Referral note (ads-acquired users):** ads traffic typically has **no inviter**, so YORZA keeps the full first-month Stars (subject to Telegram/Fragment processing). Where an inviter exists, first-month Stars share is 50% to inviter **only on that paid conversion** — never guaranteed income, never YP cash-out. Renewals: inviter share **0%**.

### 5.2 Auto-renew OFF is the baseline (`FEATURE_STARS_AUTO_RENEW=false`)

**Default product state:** Stars auto-renew is **off**. After the first 100-Star month expires, the player must **manually** repurchase. Do **not** treat Months 2–3 as automatic recurring revenue in baseline payback.

| Scenario | What it means for CAC |
| --- | --- |
| **Baseline (use for kill/hold/scale)** | Count **Month 1 payment only**. Manual renewal friction → do not bake R2/R3 into the go/no-go gate. |
| **Sensitivity (optional, labeled)** | Model manual R2/R3 only as upside; assume **lower** repurchase rates than auto-renew products; never label as “subscription LTV” without saying **manual renew**. |
| **If owner later enables auto-renew** | Re-run CAC with recurring R2/R3 — **owner-only** flag flip + copy/ops update. |

### 5.3 Break-even CAC

Let `C` = ad spend / confirmed **first** 100-Star memberships from that spend.

**Month 1 break-even (baseline — primary gate)**

| Path | Break-even CAC |
| --- | --- |
| Fragment cash | **`C ≤ $1.30`** |
| Ads credit reinvestment | **`C ≤ $2.00`** (only if owner locked Stars→Ads reinvest) |

**Month 3 sensitivity (manual renewals only — not baseline)**

If measuring optional upside with **manual** repurchase probabilities `Rm2`, `Rm3` (expected extra paid months beyond the first):

| Path | Formula | Example if `Rm2=20%`, `Rm3=10%` → `1.30` expected paid months |
| --- | --- | --- |
| Fragment cash | `C ≤ $1.30 × (1 + Rm2 + Rm3)` | `C ≤ $1.69` |
| Ads credit | `C ≤ $2.00 × (1 + Rm2 + Rm3)` | `C ≤ $2.60` |

**Planning defaults while auto-renew is false:**

| Case | Assumed `1+Rm2+Rm3` | Cash BE | Ads-credit BE | Use for |
| --- | --- | --- | --- | --- |
| **Baseline M1** | **1.00** | **$1.30** | **$2.00** | **Primary gate** |
| Manual M3 pessimistic | 1.15 | $1.50 | $2.30 | Sensitivity only |
| Manual M3 base | 1.30 | $1.69 | $2.60 | Sensitivity only |

Do **not** use the old auto-renew-style assumptions (e.g. 1.65–2.20 expected months) while `FEATURE_STARS_AUTO_RENEW=false`.

**Payback window (baseline):** recover CAC within **≤ 30 days** on the Month-1 payment (`C ≤ $1.30` cash or `C ≤ $2.00` ads-credit). Any longer payback requires measured **manual** repurchase data and an explicit owner exception.

### 5.4 Funnel math (diagnostic)

```
Spend
  → Impressions → Clicks (CTR)
    → Bot/Mini App starts
      → Players with ≥1 tap (start→tap)
        → Stars membership paid (tap→sub)
```

`CAC ≈ CPC / (click_to_start × start_to_tap × tap_to_sub)`  
(or use platform CPC and measured rates directly).

Example (illustrative only): CPC = $0.05, click→start = 50%, start→tap = 60%, tap→sub = 4%  
→ paying sub rate from click ≈ 1.2% → CAC ≈ **$4.17** → above M1 cash BE → **kill or fix funnel** before scale.

---

## 6. Kill / hold / scale criteria

Evaluate per creative × channel-pack after each slice (min. ~1–2k impressions or 3 days, whichever first — owner may raise floors).

| Metric | **Kill** | **Hold** (iterate copy/bid/channels) | **Scale** |
| --- | --- | --- | --- |
| **CTR** | &lt; 0.4% after S0 | 0.4–1.0% | ≥ 1.0% sustained |
| **Start-to-tap** | &lt; 35% | 35–55% | ≥ 55% |
| **Tap-to-sub** (first 7 days) | &lt; 1.0% | 1.0–3.0% | ≥ 3.0% |
| **CAC vs M1 cash BE ($1.30)** | `C > $2.00` with no funnel fix | `$1.30 &lt; C ≤ $2.00` (needs owner ads-credit path **or** temporary hold) | **`C ≤ $1.30` cash** **or** **`C ≤ $2.00` with owner-locked Ads reinvest** |
| **Payback** | No path to ≤30-day M1 payback | Needs exception + manual-renew data | ≤ 30 days on M1 |
| **Policy / compliance** | Finance/misleading reject; &gt;160-char creative | Soft warnings → rewrite | Clean + ≤160 |

**Hard kills (immediate pause):**

- Creative implies YP is money, a token, or redeemable
- Airdrop / passive-income / guaranteed-earnings language
- Incentivized YouTube views/subs or fake engagement
- Clan creatives while PR #29 is unmerged
- CAC stuck above M1 ads-credit BE after one iterate

**Hold actions:** refresh hook, swap channel pack, improve onboarding to first tap — product code changes are out of this docs PR.

**Scale actions (owner-only spend):** raise daily cap ≤2× on the single winning creative × pack; keep a 10–15% always-on control; re-check CAC every 48h against **M1** BE.

---

## 7. Reporting template (daily)

| Date | Slice | Creative ID | Channel pack | Spend | Impr. | Clicks | CTR | Starts | Taps | Subs | CAC | Chars≤160? | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | | | | Y/N | Kill/Hold/Scale |

Tag economics path: `cash@$1.30` or `ads_credit@$2.00`. Tag renewal model: `auto_renew=false (manual)`.

---

## 8. Owner-only decisions flagged

- Approving the test envelope and each slice unlock
- Choosing cash-out vs Stars→Ads reinvestment as the planning path
- Enabling `FEATURE_STARS_AUTO_RENEW` (would change CAC framing)
- Any bid/budget above this gated structure
- Public launch announcement timing tied to ads go-live
- Pricing changes beyond the current 100★ / 30 days spec
- Enabling Clan creatives before/after PR #29 merge
