# YORZA MVP — Progress Status

**Product:** YORZA (Telegram Mini App via @YORZAEARNBOT)  
**Repo:** `FaiqAli-dot/tapEarn`  
**Audit date:** 2026-12-02  

**Related:** [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) · [`LOCAL_DEV.md`](./LOCAL_DEV.md) · root [`README.md`](../README.md)

---

## Executive summary

Live checkout is **Telegram Stars (100 XTR / 30 days)**. YP is a **closed-loop off-chain** ledger. Referral rewards from a friend’s first Stars month are **50 Stars** of value, settled later in **TON** to a verified payout wallet. The FunC router at `0QArUl48x88i_NjfNbHTpPY2RZy5fEJZcbBltu6PPWQllvkH` is a **testnet reference only** — **mainnet is not deployed**.

| Area | Status |
| --- | --- |
| Telegram auth + bot | Done |
| Closed-loop YP economy (taps, quests, streaks, campaigns) | Done |
| Stars subscription (100★ / 30d, 2× tap, 2k energy, badge) | Done |
| Referrals (direct lock; 50★ first-month share → TON settle) | Done (admin settle path) |
| TON Connect + `ton_proof` payout wallet | Done |
| Testnet ReferralPayment V3.1.2 tooling | Done (not product checkout) |
| Admin panel (campaigns, video codes, referral payouts) | Partial → improving |
| Production hardening | In progress (this audit branch) |

---

## Stack today

| Layer | Notes |
| --- | --- |
| Frontend | React 18 + TS + Vite + Tailwind; GitHub Pages `/tapEarn/` |
| Backend | Express + Mongoose on Render (`yorza.onrender.com`) |
| Bot | `@YORZAEARNBOT` — `/start`, `ref_CODE`, Mini App button, Stars invoices |
| Checkout | Telegram Stars (`XTR`) via Bot API |
| TON | Wallet connect + ton_proof; optional testnet router scripts |

---

## Product rules (current)

| Rule | Implementation |
| --- | --- |
| Subscription price | 100 Stars / 30 days (`STARS_SUBSCRIPTION_AMOUNT`) |
| Subscriber perks | 2× tap power, 2,000 max energy, member badge |
| YP | Off-chain only (`PointTransaction`); never an on-chain token |
| Referral | Direct referrer locked at signup; self-referral blocked |
| First-month referral | 50 Stars worth → pending TON payout after Stars confirm + verified wallet |
| Payout wallet | Connect Wallet screen + ton_proof — not used to buy the subscription |

---

## Remaining before launch

1. Rotate any credentials that ever lived in git history (admin bootstrap defaults, bot token if ever real).
2. Confirm Render env: `JWT_SECRET`, `TELEGRAM_BOT_TOKEN`, `MONGODB_URI`, no `ALLOW_DEV_AUTH` / `USE_MEMORY_MONGO` / `TON_CHAIN_MOCK`.
3. Manual E2E on a real Telegram client: Stars invoice → confirm → perks → referral pending → admin TON settle.
4. Optional: further admin analytics / monitoring.

---

## Test coverage

```bash
cd backend && npm test
```

Covers: Telegram/dev auth, referrals, taps, campaigns, leaderboards, admin ACL, Stars invoices, admin referral payouts, production guardrails, TON payment intents/confirm under `TON_CHAIN_MOCK` (test only), rate limits.
