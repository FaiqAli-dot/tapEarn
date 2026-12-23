# Soft-Launch Feedback & Weekly Live-Ops

**Scope:** Friend soft launch (5–10 people) feedback form + reusable weekly Live-Ops calendar.  
**Ground rules:** Channel posts only for announcements — **no unsolicited bot DMs/broadcasts** (Telegram treats spam broadcasts as abuse). YP = closed-loop gameplay points.  
**Referral conversion basis:** When discussing invites in feedback intros or channel posts, state that referral Stars shares apply **only on paid Stars membership conversions** — never guaranteed income, never a YP cash-out.  
**Clan gate:** Clan questions, quests, and channel lines are **blocked until [PR #29 (Phase 3 Clans)](https://github.com/FaiqAli-dot/tapEarn/pull/29) merges**.  
**Owner-only:** Public launch posts, ad spend, pricing beyond 100★ / 30 days, Dubai licence / legal operator details.

---

## 1. Soft-launch feedback form (8–10 high-signal questions)

**Audience:** 5–10 trusted friends / playtesters with Telegram already installed.  
**Goal:** Catch onboarding friction, league/boss clarity, and trust issues before wider invites — not vanity NPS alone.

### 1.1 Questions (**ship now** — no Clan dependency)

1. **First session:** How long until you completed your first tap in the Mini App? What blocked you (if anything)?
2. **Onboarding clarity:** In one sentence, what do you think YORZA *is*? (We want “tap / league / boss game,” not “money app.”)
3. **YP understanding:** Did you understand that YP is closed-loop gameplay score (not cash / not a token / not redeemable)? If not, where did it feel unclear?
4. **Weekly Leagues:** Was promotion / relegation understandable? Anything confusing about Monday 00:00 UTC reset?
5. **Cooperative Boss (if live during test):** Did the shared HP bar feel exciting? Too easy, too hard, or about right? Did milestone YP / cosmetics make sense?
6. **Membership:** Was the optional 100 Stars / 30-day membership offer clear as *in-app perks* (not a financial product)? Any checkout friction? (Note for operators: auto-renew is off by default — did expiry / manual renew feel clear?)
7. **Invites:** Would you send your invite link to a friend? Why / why not? (Watch for “to make money” framing — if they say that, copy needs a fix. Remind: referral Stars shares only on paid Stars membership conversions — never guaranteed income, never YP cash-out.)
8. **Bugs / trust:** Any crashes, wrong balances, or moments that felt unfair or untrustworthy?
9. **One keep / one change:** What is the single best moment, and the single change that would make you play again tomorrow?

### 1.2 Question 10 — Clans (**GATED — PR #29 must merge first**)

> **Do not include in the soft-launch form until https://github.com/FaiqAli-dot/tapEarn/pull/29 is merged.**

10. **Clans:** If you saw clan features, did “play with a crew” feel useful? What was confusing?

### 1.3 Recommended collection workflow

| Option | Best for | Workflow |
| --- | --- | --- |
| **Tally or Google Form** (recommended) | Structured answers + spreadsheet export | Create form → share link in a private Telegram group → one reminder after 48h → export CSV to Notion/Sheet |
| **Notion form / database** | Owner already lives in Notion | Same questions as properties; tag build version + date |
| **Lightweight Telegram feedback channel** | Fast qualitative dumps | Private channel or group: players post screenshots + short answers; **do not** auto-DM via bot. Pin the question list. |

**Ops checklist:**

1. Create private soft-launch chat (5–10 people).
2. Share `@YORZAEARNBOT` + form link; ask for 15–20 minutes of play across a weekday + one weekend boss window if scheduled.
3. Collect responses within 72 hours of first open.
4. Tag each note: `onboarding` / `league` / `boss` / `membership` / `invite` / `bug` (add `clan` only post–#29).
5. File product bugs to engineering; copy issues back into `docs/growth/LAUNCH_COPY_PACK.md` (Growth agent ownership).

**Do not:** mass-message non-opted users from the bot; run incentivized YouTube view/sub campaigns; promise YP cash value in the form intro; ship Clan questions before PR #29 merges.

---

## 2. Weekly Live-Ops Calendar Template

All times **UTC**. Clone this table each week; fill boss name + HP from §3.

| Day | Time (UTC) | Live-Ops action | Channel post? | Notes |
| --- | --- | --- | --- | --- |
| **Mon** | **00:00** | New Weekly League season start & rollover | Yes — short recap | Promote/relegate results; new season score = 0; YP rewards from prior season are closed-loop |
| Mon | 12:00 | Optional mid-day “season is live” tip | Optional | One tip only; no spam |
| Tue–Thu | — | Community challenge focus (**or** Clan Quest rotation **only after PR #29** — see §4) | Optional Wed | Keep to ≤3 posts/week total unless boss weekend |
| **Fri** | **00:00** (or owner-chosen Fri start) | Cooperative Boss Event **ACTIVE** | Yes — kickoff | Post HP, window end, milestone YP bands, min contribution |
| Sat | 12:00 | Boss mid-event status (% HP, top 3 cosmetics race) | Yes | Facts only; no “last chance to earn money” |
| **Sun** | End of window | Boss settlement / defeat or expire | Yes — results | Closed-loop YP + cosmetics; thank contributors |
| Sun | Evening | Tease next Monday league reset | Optional | Game-first |

### 2.1 Monday 00:00 UTC — season start & rollover recap (template)

```
New Weekly League season is live (Monday 00:00 UTC).

Last week: [promoted / stayed / relegated counts if you share aggregate only].
This week: tap & quest for season score in your cohort. Top band promotes; bottom relegates (tier rules apply).

Season rewards are closed-loop YP + cosmetics — not cash, not a token.

Play → @YORZAEARNBOT
```

### 2.2 Compliant announcement cadence

| Allowed | Not allowed |
| --- | --- |
| Posts in the **official YORZA channel** (users who joined) | Unsolicited bot **DMs** or broadcast blasts to all users |
| Replies in soft-launch chats where players already talk | Bought comment/view farms; fake engagement |
| In-app banners / boss UI already in the product | “Sponsored” posts without a real sponsor + disclosure |
| Clan chat posts | **Only after PR #29 merges** and players opted into clans |

Telegram may restrict or ban accounts that spam broadcasts. Prefer **channel posts + in-app surfaces** only.

---

## 3. Cooperative Boss HP scaling guidance

Damage model in product: applied damage ≈ `tapPower × validatedTapCount` while the event is `ACTIVE` and HP remains. Live-Ops sets `maxHp` from **active tappers × taps/day × event window × avg tap power × hardness**, so fights feel **exciting and beatable** — not cleared in five minutes, not stuck near 10% at window end.

### 3.1 Inputs (derive every weekend)

| Symbol | Meaning | Soft-launch default | Source |
| --- | --- | --- | --- |
| `N` | Expected **active tappers** (dealt &gt;0 damage in window) | Soft-launch roster or last event count | Analytics / admin |
| `Tpd` | Expected **taps per active tapper per day** | **500** | Calibrate after 1–2 events (energy-gated reality, not theoretical regen max) |
| `W` | Event window in **days** | **3** (Fri 00:00 → Sun end) | Schedule |
| `Pavg` | Blended **effective tap power** | **1.5** (mix of free tapPower≈1 and member 2×) | Progression mix |
| `H` | **Hardness** multiplier | See §3.2 tiers | Live-Ops choice |

**Expected damage per active over the window:**

```
D_active = Tpd × W × Pavg
         = 500 × 3 × 1.5
         = 2,250
```

**Boss HP:**

```
maxHp = round(N × Tpd × W × Pavg × H)
      = round(N × 2,250 × H)
```

### 3.2 Hardness tiers

| Tier | `H` | Intent | When to use |
| --- | --- | --- | --- |
| **Soft** | **0.90** | Clears with room to spare if actives show up | First soft-launch weekend / low N |
| **Standard** | **1.15** | Target clear Sat night–Sun if ~planned taps land | Default ongoing |
| **Hard** | **1.35** | Needs strong weekend participation | High-engagement weeks |
| **Brutal** | **1.55** | Likely ends 75–95% unless over-index on taps | Special challenge; risk of stall — use sparingly |

**Post-event tuning:**

- Cleared in &lt; 4 hours of peak → bump one hardness tier (or raise `Tpd` estimate if you undercounted whales)
- Ended &lt; 40% HP → drop one tier or lower `Tpd` assumption
- Sweet spot: defeat **Saturday evening–Sunday afternoon**, or land **75–100%** with a close finish

### 3.3 HP tables by active tappers (defaults `Tpd=500`, `W=3`, `Pavg=1.5`)

**Standard (`H=1.15`) → `maxHp ≈ N × 2,588`**

| Active tappers `N` | Soft `H=0.90` (`N×2,025`) | **Standard `H=1.15` (`N×2,588`)** | Hard `H=1.35` (`N×3,038`) | Brutal `H=1.55` (`N×3,488`) |
| --- | --- | --- | --- | --- |
| **10** | 20,250 | **25,880** | 30,380 | 34,880 |
| **50** | 101,250 | **129,400** | 151,900 | 174,400 |
| **250** | 506,250 | **647,000** | 759,500 | 872,000 |
| **1,000** | 2,025,000 | **2,588,000** | 3,038,000 | 3,488,000 |

Round in admin to friendly values (e.g. 26_000 / 130_000 / 650_000 / 2_600_000 for Standard).

**Worked example (N=50, Standard):**

```
maxHp = 50 × 500 taps/day × 3 days × 1.5 power × 1.15
      = 50 × 2,250 × 1.15
      = 129,375 ≈ 129,400
```

**Milestone YP (product defaults, closed-loop):** 25% → 50 YP, 50% → 100 YP, 75% → 150 YP, 100% → 250 YP (admin may override). Min contribution to qualify defaults to **100** damage — state that in the kickoff post.

### 3.4 Boss kickoff channel blurb (template)

```
Cooperative Boss: [NAME] is live until [SUN TIME] UTC.

Shared HP: [maxHp] (scaled for ~[N] active tappers × [Tpd] taps/day × [W] days × hardness [H]).
Tap to deal damage. Milestones grant closed-loop YP; top contributors earn cosmetics.
Min contribution to qualify: [100] damage.

YP is gameplay score only — not cash, not a token.

@YORZAEARNBOT
```

---

## 4. Weekly Clan Quest rotation ideas (**GATED — PR #29**)

> **Do not run Clan-branded quests or channel posts until https://github.com/FaiqAli-dot/tapEarn/pull/29 merges.**  
> **Pre–#29 substitute:** use the same themes as **community challenges** (global / channel-announced), without the word “Clan.”

| Week theme | Quest focus | Example objectives (closed-loop YP / cosmetics only) |
| --- | --- | --- |
| **Tap Surge** | Raw taps | Combined taps threshold; personal tap floor |
| **Boss Breakers** | Boss damage | Total damage band; personal min damage |
| **Quest Crawl** | Daily quests | Complete N primary quests during the week |
| **League Climb** | Season score | Members scoring in Weekly League — keep playful |
| **Streak Keepers** | Login streaks | Hold a 3+ day streak |
| **Newcomer Shield** | Onboarding | Help X new players reach first tap + level 2 (YP only) |

Announce **one** headline challenge per week. Rewards: closed-loop YP and/or cosmetics — never Stars cash framing, never “earn money with your clan.”

---

## 5. Owner-only decisions flagged

- Publishing soft-launch results or public “we’re live” posts
- Choosing feedback tool workspace / owning the response spreadsheet
- Ad spend tied to soft-launch learnings
- Pricing or membership perk changes beyond current spec
- Enabling `FEATURE_STARS_AUTO_RENEW` (changes renewal UX + CAC framing in ads plan)
- Dubai licence / legal operator details in any public or partner material
- Merging / enabling Clans (PR #29) and dating the first clan season
