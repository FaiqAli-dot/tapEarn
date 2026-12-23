# Soft-Launch Feedback & Weekly Live-Ops

**Scope:** Friend soft launch (5–10 people) feedback form + reusable weekly Live-Ops calendar.  
**Ground rules:** Channel posts only for announcements — **no unsolicited bot DMs/broadcasts** (Telegram treats spam broadcasts as abuse). YP = closed-loop gameplay points.  
**Referral conversion basis:** Referral Stars shares apply **only on paid Stars membership conversions** — never guaranteed income, never a YP cash-out; **50★ settled in TON** after Fragment clearance (~21d; planning ref ~$0.013/Star); **no verified wallet when the Stars charge confirms = no payout**; **“at payment time” = when the Stars charge confirms**.  
**Clan gate:** Clan questions, quests, and channel lines are **blocked until [PR #29 (Phase 3 Clans)](https://github.com/FaiqAli-dot/tapEarn/pull/29) is merged and deployed**.  
**Owner-only:** Public launch posts, ad spend, pricing beyond 100★ / 30 days, Dubai licence / legal operator details.

---

## 1. Soft-launch feedback form

**Audience:** 5–10 trusted friends / playtesters with Telegram already installed.  
**Goal:** High-signal qualitative + a few numeric Go/No-Go inputs — not vanity NPS alone.

### 1.1 Questions (**ship now** — no Clan dependency; non-leading)

1. **First session:** How long until you completed your first tap? What (if anything) blocked you?
2. **Product read:** In one sentence, what do you think YORZA is?
3. **YP:** How would you describe YP to a friend? (Do not prompt “not cash / not a token” in the question itself — score answers afterward against the closed-loop disclosure.)
4. **Weekly Leagues:** What did you understand about promotion, relegation, and the Monday 00:00 UTC reset? What was unclear?
5. **Cooperative Boss (if live):** How did the shared HP bar feel (pace, clarity of milestones/cosmetics)? What would you change?
6. **Membership:** What did you think the optional 100 Stars / 30-day membership is for? Any checkout friction? Did expiry / renewing feel clear? (Operators: auto-renew is off by default — renewals are manual.)
7. **Invites:** Would you send your invite link to someone? Why or why not?
8. **Bugs / trust:** Any crashes, wrong balances, or unfair/untrustworthy moments?
9. **Pay intent (numeric):** On a 1–5 scale, how likely are you to buy the 100★ / 30-day membership in the next 7 days? (1 = not at all, 5 = very likely)
10. **Return intent:** Do you plan to open YORZA again tomorrow? (Yes / No / Not sure)

### 1.2 Question — Clans (**GATED — PR #29 merged and deployed**)

> **Do not include until https://github.com/FaiqAli-dot/tapEarn/pull/29 is merged and deployed.**

11. **Clans:** What did you try in Clans? What was useful or confusing?

### 1.3 Success thresholds (Go / No-Go)

Collect form answers **and** server/behavioral signals from the same 5–10 soft-launch cohort.

| Signal | **No-Go** | **Hold / iterate** | **Go (advance to wider invite / gated ads smoke)** |
| --- | --- | --- | --- |
| **Pay intent** (Q9 average) | Avg &lt; **2.0** | **2.0–3.0** | Avg ≥ **3.0** **or** ≥1 actual Stars checkout in cohort |
| **D1 retention** | &lt; **40%** of starters tap again on calendar day +1 | **40–60%** | ≥ **60%** return-and-tap on day +1 |
| **YP comprehension** | &gt;50% describe YP as money/token/cash-out | Mixed; fix copy | ≥ **70%** describe YP as in-app / gameplay score without cash claims |
| **Critical bugs** | Any balance-theft, stuck checkout, or crash-on-start | Minor UI bugs only | No blocker bugs in 72h |
| **Invite framing** | Majority cite “make money” as why they’d share | Mixed | Majority cite game/league/boss reasons |

**Go** requires: no No-Go row, and at least **Hold** on pay intent **and** D1 retention.  
**No-Go:** any No-Go cell → fix before wider invites or ad spend.

### 1.4 Collection workflow

| Option | Best for | Workflow |
| --- | --- | --- |
| **Tally or Google Form** (recommended) | Structured + export | Form link in private Telegram group → one reminder after 48h → CSV |
| **Notion database** | Owner already in Notion | Same questions as properties; tag build version + date |
| **Private Telegram feedback chat** | Qualitative dumps | Pin question list; **no** bot auto-DMs |

**Ops checklist:** private chat → share bot + form → 15–20 min play across a weekday + one weekend boss window if scheduled → responses within 72h → tag `onboarding` / `league` / `boss` / `membership` / `invite` / `bug` → apply §1.3 Go/No-Go.

**Do not:** mass-message non-opted users; incentivized YouTube; promise YP cash value; ship Clan questions before PR #29 is merged **and** deployed.

---

## 2. Weekly Live-Ops Calendar Template

All times **UTC**. Clone each week; fill boss name + HP from §3.

### 2.1 Post cadence (reconciled)

| Week type | Cap | Allowed posts |
| --- | --- | --- |
| **Quiet week** (no boss) | **≤ 3 channel posts** | Mon league recap (required); optional Tue–Thu tip (**counts toward 3**); optional Sun tease |
| **Boss week** (Fri–Sun event) | **≤ 5 channel posts** | Mon league recap; Fri boss kickoff; Sat mid-status; Sun results; **one** optional tip/tease |

Do **not** claim a flat “≤3 posts/week” while also scheduling 4–7 posts. Use the table above. Still: **channel posts only** — no unsolicited bot DMs/broadcasts.

| Day | Time (UTC) | Live-Ops action | Channel post? | Counts toward |
| --- | --- | --- | --- | --- |
| **Mon** | **00:00** | New Weekly League season start & rollover | Yes — short recap | Quiet or boss week |
| Mon–Thu | optional | One tip max | Optional | Quiet/boss tip slot |
| Tue–Thu | — | Community challenge (**or** Clan Quest **only after PR #29 merged and deployed**) | Optional (uses tip slot) | — |
| **Fri** | **00:00** (or owner start) | Cooperative Boss **ACTIVE** | Yes — kickoff | Boss week only |
| Sat | 12:00 | Boss mid-event status | Yes | Boss week only |
| **Sun** | End of window | Boss settlement | Yes — results | Boss week only |
| Sun | Evening | Tease next Monday reset | Optional | Tip/tease slot |

### 2.2 Monday 00:00 UTC — season start & rollover recap (template)

```
New Weekly League season is live (Monday 00:00 UTC).

Last week: [promoted / stayed / relegated counts if you share aggregate only].
This week: tap & quest for season score in your cohort. Top band promotes; bottom relegates (tier rules apply).

Season rewards are closed-loop YP + cosmetics — not cash, not a token.

Play → @YORZAEARNBOT
```

### 2.3 Compliant announcement cadence

| Allowed | Not allowed |
| --- | --- |
| Posts in the **official YORZA channel** within §2.1 caps | Unsolicited bot **DMs** or broadcast blasts |
| Replies in soft-launch chats where players already talk | Bought engagement farms |
| In-app banners / boss UI | Undisclosed sponsored posts |
| Clan chat posts | **Only after PR #29 merged and deployed** |

---

## 3. Cooperative Boss HP scaling guidance

Damage model: applied damage ≈ `tapPower × validatedTapCount` while `ACTIVE`. Live-Ops sets `maxHp` from **active tappers × taps/day × event window × avg tap power × hardness**.

### 3.1 Inputs

| Symbol | Meaning | Soft-launch default |
| --- | --- | --- |
| `N` | Expected **active tappers** (dealt &gt;0 damage) | Soft-launch roster or last event |
| `Tpd` | **Taps per active tapper per day** | **500** |
| `W` | Event window **days** | **3** (Fri→Sun) |
| `Pavg` | Blended **effective tap power** | **1.5** |
| `H` | **Hardness** | See §3.2 |

```
D_active = Tpd × W × Pavg = 500 × 3 × 1.5 = 2,250
maxHp    = round_half_up(N × Tpd × W × Pavg × H) = round_half_up(N × 2,250 × H)
```

Use **half-up** rounding (0.5 → away from zero / up for positive values), not binary float `round()` quirks. Soft (`H=0.90`) lands on exact integers (`N × 2,025`).

**Progress if every active deals exactly `D_active`:** `progress = 1 / H` (not “~100%” unless `H = 1`).

### 3.2 Hardness tiers (aligned to `1/H`)

| Tier | `H` | Progress at planned taps (`1/H`) | Intent |
| --- | --- | --- | --- |
| **Soft** | **0.90** | **~111%** (overclears) | First soft-launch / very low N — expect early clear |
| **Standard** | **1.15** | **~87%** | Default — finishes only if actives slightly over-index or a few stronger tappers show up |
| **Hard** | **1.35** | **~74%** | Needs strong weekend participation to clear |
| **Brutal** | **1.55** | **~64.5%** | Likely ends mid-bar unless over-index heavily — use sparingly |

**Post-event tuning:** cleared in &lt;4h peak → bump one tier; ended &lt;40% → drop one tier; sweet spot = Sat evening–Sun afternoon clear **or** a close 75–100% finish when `H` and actual taps warrant it (do not claim Brutal “lands 75–95%”).

### 3.3 Milestone YP + min contribution (context)

Product defaults (closed-loop YP only):

| Milestone | YP |
| --- | --- |
| 25% | 50 |
| 50% | 100 |
| 75% | 150 |
| 100% | 250 |
| **Cumulative if all hit** | **550 YP** |

**`minContribution` (default): 100 damage** — players below this do not qualify for milestone YP / top cosmetics. State both **550 YP cumulative** and **minContribution = 100** in kickoff posts.

### 3.4 HP table — every cell = `round_half_up(N × 2,250 × H)`

| Active tappers `N` | Soft `H=0.90` | **Standard `H=1.15`** | Hard `H=1.35` | Brutal `H=1.55` |
| --- | --- | --- | --- | --- |
| **5** (soft-launch) | **10,125** | **12,938** | **15,188** | **17,438** |
| **10** | **20,250** | **25,875** | **30,375** | **34,875** |
| **50** | **101,250** | **129,375** | **151,875** | **174,375** |
| **250** | **506,250** | **646,875** | **759,375** | **871,875** |
| **1,000** | **2,025,000** | **2,587,500** | **3,037,500** | **3,487,500** |

Verification (must match the table exactly):

```bash
python3 - <<'PY'
from decimal import Decimal, ROUND_HALF_UP
def hp(N, H):
    return int((Decimal(N) * Decimal('2250') * Decimal(str(H))).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
for N in (5, 10, 50, 250, 1000):
    print(N, [hp(N, H) for H in (0.90, 1.15, 1.35, 1.55)])
# expect:
# 5 [10125, 12938, 15188, 17438]
# 10 [20250, 25875, 30375, 34875]
# 50 [101250, 129375, 151875, 174375]
# 250 [506250, 646875, 759375, 871875]
# 1000 [2025000, 2587500, 3037500, 3487500]
PY
```

**Worked example (N=50, Standard):** `50 × 500 × 3 × 1.5 × 1.15 = 129,375`.

### 3.5 Boss kickoff channel blurb (template)

```
Cooperative Boss: [NAME] is live until [SUN TIME] UTC.

Shared HP: [maxHp] (N≈[N], Tpd=[Tpd], W=[W], H=[H]).
Milestones: 25/50/75/100% → up to 550 closed-loop YP cumulative if all hit.
Min contribution to qualify: 100 damage. Top contributors earn cosmetics.

YP is gameplay score only — not cash, not a token.

@YORZAEARNBOT
```

---

## 4. Weekly Clan Quest rotation ideas (**GATED — PR #29 merged and deployed**)

> **Do not run Clan-branded quests or channel posts until https://github.com/FaiqAli-dot/tapEarn/pull/29 is merged and deployed.**  
> **Pre–#29 substitute:** same themes as **community challenges** (no “Clan” wording).

| Week theme | Quest focus | Example objectives (closed-loop YP / cosmetics only) |
| --- | --- | --- |
| **Tap Surge** | Raw taps | Combined taps threshold; personal tap floor |
| **Boss Breakers** | Boss damage | Total damage band; personal min damage |
| **Quest Crawl** | Daily quests | Complete N primary quests during the week |
| **League Climb** | Season score | Scoring in Weekly League — keep playful |
| **Streak Keepers** | Login streaks | Hold a 3+ day streak |
| **Newcomer Shield** | Onboarding | Help X new players reach first tap + level 2 (YP only) |

One headline challenge per week. Rewards: closed-loop YP and/or cosmetics only.

---

## 5. Owner-only decisions flagged

- Publishing soft-launch results or public “we’re live” posts
- Choosing feedback tool / owning the response spreadsheet
- Ad spend tied to soft-launch learnings
- Pricing or membership perk changes beyond current spec
- Enabling Stars auto-renew (changes renewal UX + ads CAC framing)
- Dubai licence / legal operator details in any public or partner material
- Merging **and deploying** Clans (PR #29) and dating the first clan season
