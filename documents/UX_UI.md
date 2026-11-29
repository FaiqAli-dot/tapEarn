# YORZA UX and UI audit

The screenshots are embedded in [YORZA-UX-UI.html](YORZA-UX-UI.html). Open that file in a browser. This markdown links the same notes and the image files beside it.

Captured 29 Nov 2026 from the local app at a 390px-wide phone viewport (local user Alex, `@alex`). Game shots are the full scroll of each screen. The tab bar is shown at the end of the scroll so it does not cover the content the way a fixed bar does on a phone. No visual redesign was applied. These are the screens as they are today.

The public site and the Mini App do not look like the same product. `/home` is near-black, gold, and cyan. The game is a light blue gradient, white cards, and blue pills. This document says what to keep, what to change, and what to add so the game feels like YORZA and the tap is the thing people come back for.

Launch decisions these notes assume: **100 Stars / 30 days**, subscriber perk of **2× tap**, **2,000 max energy**, and a **badge**, offline earnings removed, and referral copy of **50 Stars** from a friend’s first month paid in TON after settlement.

## One visual system

Bring the Mini App onto the public YORZA system.

| Token | Use |
| --- | --- |
| `#050505` ink | App background |
| `#e8c547` gold | YP, the tap ring, primary rewards |
| `#2ef2ff` cyan | Links, active tab, energy when healthy |
| Syne | The word YORZA only |
| Outfit | All UI text |

Telegram theme colors are written to `--tg-*` in `src/hooks/useTelegram.ts` and never read. `setMainButton` exists and no screen calls it. The favicon is a flat blue square.

Keep Telegram haptics, the bottom safe area (`env(safe-area-inset-bottom)`), and `MainButton` for the single primary action on a screen. The game should stay the YORZA dark system inside Telegram, including when the chat is in light mode. Set the Mini App header color to the same ink so the Telegram chrome matches.

## Home

![Home, with the tap below the quest list](ux/home.png)

**Keep.** Streak, level, quest progress, and the milestone bar are the right information. Haptics already fire on tap.

**Change.** The tap is the product and it sits under the greeting, a second YP total, streak, level, an XP bar, three quests, and a second energy bar. Points and energy are already in the top bar (“Points”) and again on the page (“YP”). The `+N` floater is white and centered on the blue button, so it disappears into the lightning icon. `whileHover` on the button does nothing on a phone.

**Add.** A thin HUD under the status area: YP, energy, streak. The tap is the next thing, large, with a gold ring that flashes on press and a gold `+YP` that floats above the button. A short combo count after repeated taps in the same second. When energy is 0, say when it is full again (“Full in 4 min”) instead of only dimming the button. Leave the full quest list on Earn. Home can keep one line: “2 quests ready” that links there.

## Top bar and bottom nav

The bar is on every game shot above. Avatar, name, points, an energy bar, and a wallet chip (“TON / Off”) do not fit a 360px screen. The wallet chip is noise once checkout is 100 Stars.

**Change the top bar** to one row: name, YP, energy. Drop the wallet chip. Put the subscriber badge on this row once the perk exists.

![Bottom nav, five labels at 10px](ux/leaderboard.png)

**Change the tab bar.** Five labels at 10px, and “Leaderboard” is the long one. The bar ignores the iPhone home indicator. Use shorter labels (Home, Earn, Invite, Ranks, You), or show the label only on the active tab. Pad with `env(safe-area-inset-bottom)`.

## Earn

![Earn, daily quests duplicated from Home](ux/earn.png)

Daily quests are the same three tasks already on Home, plus Refer a Friend. Every row ends in a disabled “In Progress” button, so the card is a status with a button that cannot be pressed.

**Change.** Keep the quests here, not as a second full list on Home. Hide the button until the quest can be claimed. A claimable row should be the only strong button on the card.

![Earn, upgrades, including offline earning](ux/earn-upgrades.png)

Three upgrades, same white card, colored circle, and a gray “Not Enough Points” button. Offline Earning is still for sale (200 points, “+4 points/hour”) even though nothing ever accrues it. The level line is hard to read: “Lv 1/5” plus “+1 point per tap (1/5)” on the same row. Energy shows **Lv 0/7** here.

**Change.** Remove Offline Earning from this list, from Profile, and from the purchase API. Two upgrades remain. Each card should say the before and after in one line (“1 → 2 YP per tap”) and show filled pips for the level. The button stays quiet until the player can afford it. Say the missing amount (“80 YP to go”) instead of only “Not Enough Points”.

![Earn, empty campaigns](ux/earn-campaigns.png)

**Add.** A thumbnail or a clear “Sponsored” mark on campaign cards when ads exist. This empty state should say when to come back, or point at the invite tab, instead of only “Check back soon”.

## Invite

![Invite, still describing a testnet TON split](ux/invite.png)

**Keep.** The code, the deep link, Telegram and WhatsApp share, and the empty friends list.

**Change.** The share string in code still says “Join TapEarn”. Step 3 still says a friend pays a testnet TON subscription and the inviter receives 50% of net. That is the old checkout. The line should be: they subscribe for **100 Stars**, and you are owed **50 Stars** from that first month, paid in TON after settlement. One primary share button. Copy can stay as the secondary action. Payout history, when it exists, should say “50 Stars owed” until a TON transfer has a tx hash.

**Add.** A one-line warning before someone pays, if their inviter has no verified wallet: that first month does not create a TON payout.

## Leaderboard

![Leaderboard, a single name](ux/leaderboard.png)

**Keep.** Server rank, the three sorts, and the highlighted row for the current player. “Most Referrals” already wraps, which is the fit problem.

**Change.** Tab labels to **Points / Taps / Invites** so they stay on one line. Pin “Your rank” under the tabs. When more than three people exist, the top three should be a podium, and the rest a list. When this player’s rank changes after a refresh, highlight the row once.

## Profile

![Profile, with offline earnings and a second leaderboard link](ux/profile.png)

**Keep.** The referral code chip, total taps, total YP, and the empty earning history.

**Change.** Remove Offline Earnings and the Offline Earning upgrade row. Remove the Leaderboard row. That destination is already a tab. Energy Regen shows **Lv 1/8** here and **Lv 0/7** on the Earn shop. Both should use the server level (regen starts at 3/sec, max 10, so the shop’s 0–7 scale). “Stats synced from the server” can go. History rows should use plain words (Tap, Quest, Campaign) and a signed amount (`+250`).

**Add.** Subscription as the first card. Unsubscribed: “100 Stars / 30 days”, the three perks (2× tap, 2,000 energy, badge), and one subscribe action. Subscribed: days left and the badge. Wallet for payouts stays one row under that, worded as payout setup, not as the way to pay.

## Wallet

![Wallet, a testnet TON checkout](ux/wallet.png)

**Keep.** Connect, verify, the address, and the line that YP stays off-chain and the server does not hold a seed phrase.

**Change.** This screen should be “Wallet for payouts”: connect, verify, copy the address. Take the in-app “Pay Testnet Subscription” block off the player path, including the 0.1 TON quote, the fee grid, and the amber “TESTNET ONLY” pill. Selling the subscription for TON inside the Mini App is the wrong checkout.

**Add.** Subscribe for **100 Stars** on Home and Profile, opened with `Telegram.WebApp.openInvoice`. The button copy lists the three perks. The invoice popup is a hint. The subscription turns on only after the bot receives `successful_payment`.

## Public home

![Public home, brand without price or perks](ux/marketing.png)

**Keep.** The wordmark, the gold-to-cyan button, the orb, and the dark field. This is the look the Mini App should inherit.

**Change.** The page never shows the tap, the price, or what a subscriber gets. The body still says “referrals on TON testnet”.

**Add.** A phone frame of the tap screen, three perk lines (2× tap, 2,000 energy, badge), “100 Stars / 30 days”, and links to terms and privacy.

## Loading

![Loading, a blue spinner on the light gradient](ux/loading.png)

**Change.** Use the same ink background as `/home`, the YORZA wordmark, and a gold or cyan spinner. The signed-out state (a gray “Sign-in required” paragraph on the light gradient) should use that same frame, with one action: open `@YORZAEARNBOT`.

## Admin

`/admin-panel` and `/admin/video-codes` already use the dark YORZA panels. Leave them. They are not a player surface, and this pass should not restyle them.

## Making it more interactive

In this order:

1. **Tap feel.** Gold floater, a ring flash on press, the haptic that already fires (`medium` on tap, `heavy` on claim). Combo text after repeated taps in one second. No hover-based motion.
2. **Numbers that move.** The YP in the HUD ticks up. The energy bar eases down on each tap and back up as it regenerates. A claim plays a short burst, then the new balance.
3. **One primary action per screen.** Home: the tap. An upgrade: buy, once it is affordable. Invite: share. Profile, when unsubscribed: “Subscribe · 100 Stars” through Telegram `MainButton`.
4. **Empty and blocked states.** No energy, no campaigns, no friends, payment pending, subscription expired. Each gets one sentence and one action.
5. **Motion budget.** The short page fade can stay. Respect `prefers-reduced-motion` in the Mini App the way the marketing orb already does. Skip floaters and bursts when that is set.
6. **First session.** Three beats, dismissable, and not a modal on every later launch: tap once, claim a quest, copy the invite link.

## MainButton across routes

`Telegram.WebApp.MainButton` is one button for the whole Mini App, not one per screen. Profile shows “Subscribe · 100 Stars” on it. Leaving Profile — including a bottom-nav tap — must call `MainButton.hide()` and `offClick` when that screen unmounts, or the label stays on the next screen. A route change also hides it before the next screen decides whether to show it again.

The MainButton runs the same Stars flow as the on-page control: `openInvoice`, then poll the backend until Telegram’s `successful_payment` marks the invoice confirmed. Closing the invoice popup is not payment confirmation, including when the callback says `paid`.

## Subscribe entry on Home

Home’s subscribe control is a compact pill in the top HUD (name, YP, energy), not a card. A card would push the tap button down the 390px screen. Profile keeps the subscription card and the MainButton. Both call the same invoice function.

## Out of scope for this pass

- New game modes.
- An illustration or animation for offline earnings. The upgrade comes out.
- An in-app TON checkout on the player path. Stars is the subscription. The wallet screen is for receiving TON later.
