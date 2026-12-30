# YORZA (tapEarn)

Telegram Mini App for a closed-loop **YORZA Points (YP)** economy. Live product is served by **[@YORZAEARNBOT](https://t.me/YORZAEARNBOT)**.

| Layer | Stack / host |
| --- | --- |
| Mini App | React 18 + TypeScript + Vite + Tailwind → GitHub Pages at [https://faiqali-dot.github.io/tapEarn/](https://faiqali-dot.github.io/tapEarn/) |
| Backend | Express + MongoDB on Render (`yorza.onrender.com`) |
| Bot | `@YORZAEARNBOT` — `/start`, referral deep links (`ref_CODE`), Mini App button |
| Checkout | **Telegram Stars (XTR)** — 100 Stars for 30 days |
| TON | Wallet connect + `ton_proof` for verified payout wallets; referral rewards settle in TON. Testnet `ReferralPayment.fc` exists; **mainnet not deployed**. |

## What the product does

### Off-chain YP economy

Server-authoritative balances and energy. Players earn YP through:

- **Taps** — energy-gated taps; upgrades for tap power and energy regen
- **Quests** — daily primary quests and bonuses
- **Streaks** — login streak milestones
- **Campaigns** — sponsored / video campaigns
- **Referrals & milestones** — invite tracking and lifetime point milestones

YP is not an on-chain token. Ledger entries go through the backend `PointTransaction` model.

### Stars subscription (100 XTR / 30 days)

Paid from the You tab / top bar via Telegram Stars invoices. Active status is derived from the server (`tonSubscriptionActive` + `tonSubscriptionExpiresAt`), not from client-only state.

While subscribed:

- **2× tap power** (effective; stored free-user tap power unchanged)
- **2,000 max energy**
- **Member badge** in the Mini App UI

### Referrals and TON payouts

- Direct (one-level) referrer is locked at signup.
- On a friend’s **first** confirmed Stars month, the referrer is owed **50 Stars** worth of value when they have a **verified** TON wallet; that share is recorded as pending and settled later in **TON**.
- The Connect Wallet screen is for **payout wallet** connect / `ton_proof` verify / address copy — not for buying the subscription.

## Architecture

```
Telegram (@YORZAEARNBOT)
        │
        ▼
GitHub Pages Mini App  ──JWT──►  Express API (Render)
   React + Vite                     │
   TON Connect UI                   ├── MongoDB
                                    ├── Stars invoices (Bot API)
                                    └── ton_proof + optional testnet router
```

Frontend build for Pages uses `npm run build:pages` and points at `https://yorza.onrender.com/api` (see `.github/workflows/deploy-github-pages.yml`).

## Local development

### Prerequisites

- Node.js 20+ (CI uses 20) and npm

### Frontend

```bash
npm install
cp env.example .env   # optional; defaults work for local API
npm run dev           # Vite on http://localhost:5173
```

Useful root scripts: `npm run typecheck`, `npm run build`, `npm run build:pages`.

### Backend

```bash
cd backend
npm install
cp env.example .env
```

For local/browser testing without Telegram or a real MongoDB, set in `backend/.env`:

```env
NODE_ENV=development
ALLOW_DEV_AUTH=true
USE_MEMORY_MONGO=true
JWT_SECRET=change-me-local-only
```

Then:

```bash
npm run dev           # or: npm run dev:local
npm test              # NODE_ENV=test; tests use in-memory Mongo as configured
```

Open the Mini App with a fake user (dev auth):

`http://localhost:5173/?userId=123456789`

**Never** enable `ALLOW_DEV_AUTH`, `USE_MEMORY_MONGO`, or `TON_CHAIN_MOCK` in production — the API refuses to boot if they are set when `NODE_ENV=production`. `JWT_SECRET` is required in production. Never commit `.env`, bot tokens, JWT secrets, or TON signer keys.

More detail: [`documents/LOCAL_DEV.md`](documents/LOCAL_DEV.md).

## Contracts (testnet only)

See [`contracts/README.md`](contracts/README.md). Active testnet reference is **ReferralPayment.fc V3.1.2** (`0QArUl48x88i_NjfNbHTpPY2RZy5fEJZcbBltu6PPWQllvkH`). Production Mini App checkout uses **Telegram Stars**, not that contract. **Mainnet is not deployed.**

## CI

- **Pages deploy** — `.github/workflows/deploy-github-pages.yml` (push to `main`)
- **Backend tests** — `.github/workflows/backend-tests.yml` (push / PR to `main`)

## Production runbook & soft-launch

Ops docs and preflight helpers (no app-code changes required to follow them):

- **[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)** — VPS or paid Render, MongoDB backup/restore, env + `FEATURE_*` defaults, BotFather URL/commands, secret rotation, rollback
- **[`docs/SOFT_LAUNCH_CHECKLIST.md`](docs/SOFT_LAUNCH_CHECKLIST.md)** — on-device QA script for a 5–10 friend soft-launch (Stars refund, leagues, boss, Go/No-Go for auto-renew)
- **[`scripts/deploy/`](scripts/deploy/)** — `preflight.sh` / `healthcheck.sh` (read-only; never commit real secrets)

Owner-only before public launch: rotate BotFather/JWT/Mongo secrets, legal operator & jurisdiction in terms, paid always-on hosting, and keep `FEATURE_STARS_AUTO_RENEW=false` until on-device renewal QA passes.

## License

MIT
