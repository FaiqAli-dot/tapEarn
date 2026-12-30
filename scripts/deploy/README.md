# Deploy helper scripts

Read-only / preflight helpers for YORZA **production** deploys. Never print secret values.

Full runbook: [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md).

## Scripts

| File | What it does |
| --- | --- |
| `preflight.sh` | Requires `NODE_ENV=production`, `TELEGRAM_BOT_TOKEN` (not `BOT_TOKEN`), https non-loopback `FRONTEND_URL` (rejects `[::1]`/`::1`), non-loopback `MONGODB_URI`, positive-integer `STARS_SUBSCRIPTION_AMOUNT`, strong `JWT_SECRET`. Hard-fails `ALLOW_DEV_AUTH` / `USE_MEMORY_MONGO` / `TON_CHAIN_MOCK`, `TELEGRAM_BOT_POLLING=false`, `FEATURE_STARS_AUTO_RENEW=true` (unless `ALLOW_STARS_AUTO_RENEW=1`), and `FEATURE_CLANS=true` (unless `ALLOW_FEATURE_CLANS=1`). Then wallet-dupe check + optional health |
| `healthcheck.sh` | https-only; rejects URL userinfo; `curl --` before URL; requires JSON `status=="ok"` and **strict booleans** `auth.devAuthEnabled===false` and `auth.botTokenConfigured===true` |
| `test-preflight.sh` | Offline negative + happy-path cases for `preflight.sh` (fake values, no network) |

## Usage

Prefer loading env via **systemd `EnvironmentFile`** (see runbook). Avoid `source` of root `0600` files in an interactive shell when possible.

```bash
# Example one-shot with the same EnvironmentFile the unit uses:
sudo systemd-run --uid=yorza \
  --property=EnvironmentFile=/etc/yorza/backend.env \
  --property=Environment=NODE_ENV=production \
  --property=Environment=SKIP_WALLET_CHECK=1 \
  --working-directory=/opt/yorza/app \
  /opt/yorza/app/scripts/deploy/preflight.sh

./scripts/deploy/healthcheck.sh https://yorza.onrender.com
```

Env knobs: `SKIP_WALLET_CHECK=1`, `SKIP_HEALTH=1`, `ALLOW_STARS_AUTO_RENEW=1` (owner override only).

Exit codes: `0` success, non-zero failure (safe for `ExecStartPre`).

## Safety

- Never paste connection strings or tokens onto the shell command line.
- Do not echo secrets in CI.
