# YORZA Launch Copy Pack

**Scope:** Ready-to-paste public copy for `@YORZAEARNBOT` and soft-launch invites.  
**Ground rules:** Game-first. YP = closed-loop gameplay points (not cash, not a token, not redeemable). No airdrop, token, passive-income, or “earn money” claims. Referral copy is factual and one-level only.  
**Referral conversion basis (always):** Referral Stars shares apply **only** on **paid Stars membership conversions** (invitee’s first confirmed 100-Star month). Never guaranteed income. Never a YP cash-out.  
**Stars→TON basis:** The owed share is **50 Stars of value** on a 100-Star first month (50% of Stars charged), **settled later in TON** after Fragment clearance (~21 days). Planning USD reference for Fragment cash-out math is **~$0.013 / Star** (so ~$0.65 gross Fragment-equivalent for the 50★ share) — the on-chain TON amount depends on the TON/USD rate at settlement, not a fixed TON quote in copy.  
**No wallet = no payout:** If the inviter has **no verified TON wallet at payment time**, **no TON payout is created** for that Stars share.  
**“At payment time” means:** the moment Telegram’s Stars charge for the invitee’s first membership is **confirmed and applied** on YORZA (not signup, not later wallet connect, not settlement day).  
**Clan gate:** Any Clan-related public copy is **blocked until [PR #29 (Phase 3 Clans)](https://github.com/FaiqAli-dot/tapEarn/pull/29) is merged and deployed**. Do not paste Clan lines into BotFather, channel, ads, or invites before that.  
**Owner-only:** Publishing the channel launch announcement, changing pricing, and any public launch date are owner decisions.

---

## 1. BotFather — About (`/setabouttext`)

Telegram BotFather command: **`/setabouttext`**. Hard limit: **120 characters**.

**Verified length: 74 / 120 characters.**

```
YORZA — tap, Weekly Leagues, weekend bosses. Closed-loop YP. @YORZAEARNBOT
```

```bash
python3 -c "print(len('''YORZA — tap, Weekly Leagues, weekend bosses. Closed-loop YP. @YORZAEARNBOT'''))"
# → 74 (must be ≤ 120)
```

---

## 2. BotFather — full description (`/setdescription`)

Telegram BotFather description limit: **≤ 512 characters**. Paste exactly the block below.

**Verified length: 510 / 512 characters** (Unicode code points).

```
YORZA — tap Mini App. Weekly Leagues (promote/relegate Mon 00:00 UTC) + weekend Cooperative Boss raids.
YP = closed-loop gameplay points (not cash/token; not redeemable). Optional 100★/30-day membership for in-app perks.
Referrals (1-level; paid Stars conversions only — never guaranteed income, never YP cash-out): first 100★ month may owe 50★ settled in TON after Fragment ~21d. No verified wallet when Stars charge confirms = no payout. Renewals: 0%. Active invitees unlock YP milestones. Terms apply.
Play.
```

```bash
python3 - <<'PY'
text = """YORZA — tap Mini App. Weekly Leagues (promote/relegate Mon 00:00 UTC) + weekend Cooperative Boss raids.
YP = closed-loop gameplay points (not cash/token; not redeemable). Optional 100★/30-day membership for in-app perks.
Referrals (1-level; paid Stars conversions only — never guaranteed income, never YP cash-out): first 100★ month may owe 50★ settled in TON after Fragment ~21d. No verified wallet when Stars charge confirms = no payout. Renewals: 0%. Active invitees unlock YP milestones. Terms apply.
Play."""
print(len(text))  # expect 510; must be <= 512
assert len(text) <= 512
PY
```

**Post–PR #29 only:** After Clans are **merged and deployed**, owner may revise this description to mention Clans — still must stay ≤ 512 and keep the paid-Stars-conversion + no-wallet + payment-time lines.

---

## 3. Telegram Mini App profile text

| Field | Copy (**pre–PR #29 merged + deployed**) | Copy (**only after PR #29 merged and deployed**) |
| --- | --- | --- |
| **App name** | YORZA | YORZA |
| **Short subtitle** | Tap. League. Raid. | Tap. League. Raid. Clan up. |
| **Profile blurb** | Competitive tapping in Telegram: Weekly Leagues with promotion & relegation, weekend Cooperative Boss Events. Score closed-loop YP — gameplay points only, not cash or a token. Optional 100★ / 30-day membership for in-app perks. | Same as pre–#29, plus: social Clans / crew play. |
| **Keywords (internal)** | telegram mini app, tap game, weekly leagues, boss raid, competitive | … + clans |

---

## 4. Channel launch announcement (DRAFT — owner-only to publish)

> **OWNER-ONLY DECISION:** Do not post until the owner approves the launch window, channel handle, and final wording. Soft-launch friends may see a shorter private version; this is the public draft.  
> **Clan gate:** This draft has **no Clan mentions**. Add Clans only after PR #29 is **merged and deployed**.  
> **Public copy rule:** Do not paste internal env-var names into the channel.

```
YORZA is live in Telegram.

Tap to score closed-loop YP. Climb Weekly Leagues — promote or relegate every Monday 00:00 UTC. On weekends, the community stacks damage on Cooperative Boss Events for milestone YP and cosmetics.

Open @YORZAEARNBOT → Launch Mini App.

What YP is (and isn’t): YP is an in-app gameplay score. It is not cash, not a token, and not redeemable outside YORZA.

Optional membership: 100 Telegram Stars / 30 days for member tap & energy perks. Stars checkout is handled by Telegram. Auto-renew is off by default — renewals are manual unless the owner later enables auto-renew.

Invites: one-level referrals only. Referral Stars shares apply only on paid Stars membership conversions — never guaranteed income, never a YP cash-out. On your friend’s first 100-Star membership month, you may be owed 50% of Stars charged (50★ on 100★), settled later in TON after Fragment clearance (~21 days). Planning reference: ~$0.013 / Star Fragment cash-out (~$0.65 for the 50★ share); actual TON depends on the rate at settlement. “At payment time” means when the Stars charge confirms — if your TON wallet is not verified then, no payout is created. Renewals stay with YORZA (0% to inviter). Active invitees also unlock closed-loop YP milestones (YP only). Program terms can change.

No airdrops. No token sale. Just the game.

Play → @YORZAEARNBOT
```

---

## 5. Player-to-player invite message templates

Short, punchy, game-first. Players paste these with their personal `t.me/YORZAEARNBOT?start=ref_…` link. Swap `[LINK]` for the real invite URL.

### Variant A — Weekly Leagues (**ship now**)

```
Climb with me on YORZA.
Weekly Leagues, promotion & relegation every Monday.
Tap, quest, don’t get dropped.
[LINK]
```

### Variant B — Cooperative Boss (**ship now**)

```
Weekend boss raid on YORZA — we all hit the same HP bar.
Milestone YP + top cosmetics if we clear it.
Jump in:
[LINK]
```

### Variant C — Clans + social (**GATED — PR #29 merged and deployed**)

> **DO NOT publish / share until https://github.com/FaiqAli-dot/tapEarn/pull/29 is merged and deployed.**

```
YORZA — tap game with leagues, weekend bosses, and clans.
Bring your crew. Closed-loop YP only (not cash).
[LINK]
```

### Variant D — Full loop leagues + boss + clans (**GATED — PR #29 merged and deployed**)

> **DO NOT publish / share until https://github.com/FaiqAli-dot/tapEarn/pull/29 is merged and deployed.**

```
I’m on YORZA: Weekly Leagues Mon reset, Fri–Sun boss raids, clan quests.
Tap to play. Optional Stars membership for perks — not required to start.
[LINK]
```

**Pre–#29 default:** use **A** or **B** only.

---

## 6. YP closed-loop disclosure snippets

| Surface | Snippet |
| --- | --- |
| **Micro (≤80 chars)** | YP = closed-loop gameplay points — not cash, not a token. |
| **Short** | YORZA Points (YP) are closed-loop in-app gameplay score. Not cash, not a cryptocurrency or token, not redeemable outside the Mini App. |
| **Full** | YORZA Points (YP) are a closed-loop, off-chain in-app score. They are not cash, not a cryptocurrency or token, not redeemable for TON or Stars, and they carry no cash value outside the Mini App. There is no airdrop, token sale, or passive-income promise attached to YP. |
| **Footer / legal line** | YP is gameplay score only. Not redeemable. Not financial advice. |

---

## 7. Factual referral blurbs

**Always state:** paid Stars membership conversions only · never guaranteed income · never YP cash-out · one-level · **0% on renewals** · 50★ share on first 100★ month **settled in TON** after Fragment clearance (~21d) · USD planning ref **~$0.013/Star** for the Stars leg · **no verified wallet at payment time = no payout** · **“at payment time” = when the Stars charge confirms** · program terms · closed-loop YP milestones for **active** invitees.

### Micro disclosure (append near any referral claim)

```
Referral Stars shares apply only on paid Stars membership conversions — never guaranteed income, never a YP cash-out. No verified wallet when the Stars charge confirms = no payout.
```

### Short (invite screen / share footer)

```
One-level invites. Referral Stars shares apply only on paid Stars membership conversions — never guaranteed income, never a YP cash-out. Friend’s first 100★ month → you may be owed 50% of Stars charged (50★ on 100★), settled later in TON after Fragment clearance (~21 days; planning ref ~$0.013/Star for the Stars leg). “At payment time” = when the Stars charge confirms — no verified wallet then = no payout. Renewals: 0%. Active invitees unlock closed-loop YP milestones. Subject to program terms.
```

### Medium (channel FAQ / Legal mirror)

```
Referral program (one level only): sharing an invite link is free; affiliates never deposit with YORZA. Referral Stars shares apply only on paid Stars membership conversions — never guaranteed income, never a YP cash-out. When a referred friend pays their first Stars membership month (100 Stars / 30 days) and the inviter has a verified TON wallet at payment time, the inviter is owed 50% of the Stars charged on that first month — 50 Stars on a 100-Star month — settled later in TON after Fragment clearance (~21 days). Stars→TON: the obligation is denominated as that Stars share; planning USD reference for Fragment cash-out is ~$0.013/Star (~$0.65 for 50★); the TON sent depends on the rate at settlement. “At payment time” means when Telegram’s Stars charge is confirmed and applied on YORZA — not at signup, not when a wallet is connected later, and not on settlement day. If the inviter has no verified wallet at payment time, no TON payout is created for that Stars share. Renewals stay with YORZA (0% to the inviter). Separately, invitees who become active (≥100 taps or level ≥2) count toward one-time closed-loop YP milestones for the inviter (YP only — not cash). YORZA may change or end the referral program at any time.
```

### Future copy note — Telegram native Stars affiliate

> If the owner later adopts **Telegram’s native Stars affiliate / ads credit program**, update BotFather text, channel FAQ, invite templates, and this pack to name Telegram’s terms as the source of truth for any Stars-share path that Telegram operates, and clearly separate: (1) YORZA’s current one-level first-month 50% Stars→TON path (paid conversions only; no wallet = no payout), (2) closed-loop YP milestones, and (3) any Telegram-native affiliate mechanics. Do not mix those programs in one sentence without labels. **Owner-only decision** to enable and announce.

---

## 8. Compliance checklist (before any paste)

- [ ] `/setabouttext` ≤ 120 chars; `/setdescription` ≤ 512 chars (re-run verification snippets)
- [ ] No “earn money,” “passive income,” “airdrop,” “free money,” or guaranteed-earnings language
- [ ] YP described as closed-loop gameplay points
- [ ] Referral: paid Stars conversions only; Stars→TON basis; no wallet = no payout; “at payment time” defined; never guaranteed income; never YP cash-out
- [ ] No internal env-var names in public channel/sponsor paste
- [ ] Membership framed as optional in-app perks via Telegram Stars
- [ ] No Clan copy unless PR #29 is **merged and deployed**
- [ ] Channel announcement held until owner publishes
- [ ] No incentivized YouTube views/subs or fake-engagement CTAs
