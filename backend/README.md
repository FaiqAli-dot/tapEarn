# YORZA backend

Express + MongoDB API for the YORZA Telegram Mini App.

## Product path

- **Checkout:** Telegram Stars (`STARS_SUBSCRIPTION_AMOUNT`, default 100 XTR / 30 days)
- **Economy:** closed-loop off-chain YP (`PointTransaction`)
- **Referrals:** 50 Stars first-month share → pending TON settle to a ton_proof-verified wallet
- **TON routes:** kept for payout wallet proof + **testnet** ReferralPayment tooling — not production Mini App checkout

## Setup

```bash
npm install
cp env.example .env
# Set TELEGRAM_BOT_TOKEN, JWT_SECRET, and either MONGODB_URI or USE_MEMORY_MONGO=true
npm run dev
```

Local without Telegram / Mongo:

```env
NODE_ENV=development
ALLOW_DEV_AUTH=true
USE_MEMORY_MONGO=true
JWT_SECRET=change-me-local-only
```

```bash
npm run dev:local
npm test
```

## Production guardrails

When `NODE_ENV=production`, boot **fails** if any of these are true:

- `JWT_SECRET` missing
- `ALLOW_DEV_AUTH=true`
- `USE_MEMORY_MONGO=true`
- `TON_CHAIN_MOCK=true`

Never commit `.env`, bot tokens, JWT secrets, or TON signer keys. See `env.example` for the full variable list.

## Admin panel bootstrap

On a fresh DB, set `ADMIN_PANEL_BOOTSTRAP_USERNAME` and `ADMIN_PANEL_BOOTSTRAP_PASSWORD` once to seed the first panel user. There are no hardcoded defaults.
