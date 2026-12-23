# Soft-Launch Feedback & Weekly Live-Ops

**Scope:** Friend soft launch (5–10 people) feedback form + reusable weekly Live-Ops calendar.  
**Ground rules:** Channel posts only for announcements — **no unsolicited bot DMs/broadcasts** (Telegram treats spam broadcasts as abuse). YP = closed-loop gameplay points.  
**Owner-only:** Public launch posts, ad spend, pricing beyond 100★ / 30 days, Dubai licence / legal operator details.

---

## 1. Soft-launch feedback form (8–10 high-signal questions)

**Audience:** 5–10 trusted friends / playtesters with Telegram already installed.  
**Goal:** Catch onboarding friction, league/boss clarity, and trust issues before wider invites — not vanity NPS alone.

### 1.1 Questions

1. **First session:** How long until you completed your first tap in the Mini App? What blocked you (if anything)?
2. **Onboarding clarity:** In one sentence, what do you think YORZA *is*? (We want “tap / league / boss game,” not “money app.”)
3. **YP understanding:** Did you understand that YP is closed-loop gameplay score (not cash / not a token / not redeemable)? If not, where did it feel unclear?
4. **Weekly Leagues:** Was promotion / relegation understandable? Anything confusing about Monday 00:00 UTC reset?
5. **Cooperative Boss (if live during test):** Did the shared HP bar feel exciting? Too easy, too hard, or about right? Did milestone YP / cosmetics make sense?
6. **Membership:** Was the optional 100 Stars / 30-day membership offer clear as *in-app perks* (not a financial product)? Any checkout friction?
7. **Invites:** Would you send your invite link to a friend? Why / why not? (Watch for “to make money” framing — if they say that, copy needs a fix.)
8. **Bugs / trust:** Any crashes, wrong balances, or moments that felt unfair or untrustworthy?
9. **One keep / one change:** What is the single best moment, and the single change that would make you play again tomorrow?
10. **(Optional) Clans:** If you saw clan features, did “play with a crew” feel useful? If you didn’t see them, skip.

### 1.2 Recommended collection workflow

| Option | Best for | Workflow |
| --- | --- | --- |
| **Tally or Google Form** (recommended) | Structured answers + spreadsheet export | Create form → share link in a private Telegram group → one reminder after 48h → export CSV to Notion/Sheet |
| **Notion form / database** | Owner already lives in Notion | Same questions as properties; tag build version + date |
| **Lightweight Telegram feedback channel** | Fast qualitative dumps | Private channel or group: players post screenshots + short answers; **do not** auto-DM via bot. Pin the question list. |

**Ops checklist:**

1. Create private soft-launch chat (5–10 people).
2. Share `@YORZAEARNBOT` + form link; ask for 15–20 minutes of play across a weekday + one weekend boss window if scheduled.
3. Collect responses within 72 hours of first open.
4. Tag each note: `onboarding` / `league` / `boss` / `membership` / `invite` / `bug`.
5. File product bugs to engineering; copy issues back into `docs/growth/LAUNCH_COPY_PACK.md` (Growth agent ownership).

**Do not:** mass-message non-opted users from the bot; run incentivized YouTube view/sub campaigns; promise YP cash value in the form intro.

---

## 2. Weekly Live-Ops Calendar Template

All times **UTC**. Clone this table each week; fill boss name + HP from §3.

| Day | Time (UTC) | Live-Ops action | Channel post? | Notes |
| --- | --- | --- | --- | --- |
| **Mon** | **00:00** | New Weekly League season start & rollover | Yes — short recap | Promote/relegate results; new season score = 0; YP rewards from prior season are closed-loop |
| Mon | 12:00 | Optional mid-day “season is live” tip | Optional | One tip only; no spam |
| Tue–Thu | — | Clan Quest rotation focus (see §4) | Optional Wed | Keep to ≤3 posts/week total unless boss weekend |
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
| Replies in soft-launch / clan chats where players already talk | Bought comment/view farms; fake engagement |
| In-app banners / boss UI already in the product | “Sponsored” posts without a real sponsor + disclosure |

Telegram may restrict or ban accounts that spam broadcasts. Prefer **channel posts + in-app surfaces** only.

---

## 3. Cooperative Boss HP scaling guidance

Damage model in product: boss damage from taps ≈ `tapPower × validatedTapCount` while the event is `ACTIVE` and HP remains. Live-Ops sets `maxHp` so the weekend fight feels **exciting and beatable** — not cleared in five minutes, not stuck at ~10% when the window ends.

### 3.1 Planning formula

Define for each event:

| Symbol | Meaning | Soft-launch default |
| --- | --- | --- |
| `N` | Expected **active tappers** during Fri–Sun (players who deal &gt;0 damage) | Count from last event or soft-launch roster |
| `D` | Estimated **total damage per active tapper** over the full window | **20,000** (calibrate after 1–2 events) |
| `P` | Assumed **participation intensity** (share of `N` that plays a full share) | **0.60** |
| `T` | Target clear progress if intensity `P` shows up | **1.00** (full clear) when `P` is met |
| `B` | Buffer so early whales don’t one-shot the bar | **1.15** |

```
maxHp = round(N × D × P × B)
```

With defaults (`D=20_000`, `P=0.60`, `B=1.15`):

```
maxHp ≈ round(N × 20_000 × 0.60 × 1.15) = round(N × 13_800)
```

**Tuning knobs after each weekend:**

- Cleared in &lt; 4 hours of peak → raise `B` or `D` (harder), or raise `maxHp` ~1.3–1.5×  
- Ended at &lt; 40% HP → lower `maxHp` ~0.7× or extend window  
- Sweet spot: **defeat between Saturday evening and Sunday afternoon**, or land **75–100%** with a dramatic finish

### 3.2 HP table by active tappers

| Active tappers `N` | Suggested `maxHp` (`N × 13_800`) | Soft target clear | Too easy if… | Too hard if… |
| --- | --- | --- | --- | --- |
| **10** | **138,000** | Sun afternoon | Dead Fri night | &lt;40% by Sun end |
| **50** | **690,000** | Sat night – Sun | Dead within ~4h peak | Stuck ≤50% |
| **250** | **3,450,000** | Sat night – Sun | Dead Fri | Stuck ≤50% |
| **1,000** | **13,800,000** | Sat night – Sun | Dead Fri | Stuck ≤50% |

Round to friendly numbers in admin (e.g. 140_000 / 700_000 / 3_500_000 / 14_000_000) if preferred.

**Milestone YP (product defaults, closed-loop):** 25% → 50 YP, 50% → 100 YP, 75% → 150 YP, 100% → 250 YP (admin may override). Min contribution to qualify defaults to **100** damage — keep that in the kickoff post so lurkers know the bar.

### 3.3 Boss kickoff channel blurb (template)

```
Cooperative Boss: [NAME] is live until [SUN TIME] UTC.

Shared HP: [maxHp]. Tap to deal damage. Milestones grant closed-loop YP; top contributors earn cosmetics.
Min contribution to qualify: [100] damage.

YP is gameplay score only — not cash, not a token.

@YORZAEARNBOT
```

---

## 4. Weekly Clan Quest rotation ideas

Use when Clans are enabled; if flagged off, run the same ideas as **community challenges** announced in-channel (still no bot spam DMs).

| Week theme | Quest focus | Example objectives (closed-loop YP / cosmetics only) |
| --- | --- | --- |
| **Tap Surge** | Raw taps | Clan combined taps threshold; personal tap floor |
| **Boss Breakers** | Boss damage | Clan total damage band; personal min damage |
| **Quest Crawl** | Daily quests | Complete N primary quests as a clan during the week |
| **League Climb** | Season score | Members scoring in Weekly League; avoid all-relegation shame boards framed as hate — keep playful |
| **Streak Keepers** | Login streaks | Clan members holding a 3+ day streak |
| **Newcomer Shield** | Onboarding | Clan helps X new members reach first tap + level 2 (active-invitee style play, YP only) |

Announce **one** clan quest headline per week. Rewards: closed-loop YP and/or cosmetics — never Stars cash framing, never “earn money with your clan.”

---

## 5. Owner-only decisions flagged

- Publishing soft-launch results or public “we’re live” posts
- Choosing feedback tool workspace / owning the response spreadsheet
- Ad spend tied to soft-launch learnings
- Pricing or membership perk changes beyond current spec
- Dubai licence / legal operator details in any public or partner material
- Enabling Clans feature flag and dating the first clan season
