# Deploy helper scripts

Read-only / preflight helpers for YORZA production deploys. **No secrets are written or printed as values** — scripts only check that required variable *names* are set (and that unsafe flags / weak secrets are absent).

See the full runbook: [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md).

## Scripts

| File | What it does |
| --- | --- |
| `preflight.sh` | **Hard-fails** if `TELEGRAM_BOT_TOKEN`/`BOT_TOKEN`, `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL`, or `STARS_SUBSCRIPTION_AMOUNT` missing; if `JWT_SECRET` is placeholder/short; if `ALLOW_DEV_AUTH`, `USE_MEMORY_MONGO`, or `TON_CHAIN_MOCK` is true. Then runs `check-duplicate-wallets` and optional health |
| `healthcheck.sh` | `GET {base}/health`; **hard-fails** unless `status=ok`, bot configured, and `devAuthEnabled` is false |

## Usage

From the repo root:

```bash
# Load secrets from your secret store first (example — do not commit the file):
#   set -a; source /etc/yorza/backend.env; set +a

export HEALTH_URL=https://yorza.onrender.com/health   # optional
./scripts/deploy/preflight.sh

./scripts/deploy/healthcheck.sh https://yorza.onrender.com
```

Exit codes: `0` success, non-zero failure (safe for CI / systemd `ExecStartPre`).

## Safety

- Never pass real tokens on the command line in shared shell history when avoidable — prefer systemd `EnvironmentFile` / Render env.
- These scripts do not modify databases (wallet check is a read-only aggregation).
- Do not add CI workflow steps that echo secret values.
