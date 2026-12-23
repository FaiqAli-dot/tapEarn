# Deploy helper scripts

Read-only / preflight helpers for YORZA production deploys. **No secrets are written or printed as values** — scripts only check that required variable *names* are set in the environment.

See the full runbook: [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md).

## Scripts

| File | What it does |
| --- | --- |
| `preflight.sh` | Verifies required env vars are non-empty, runs `npm run check-duplicate-wallets --prefix backend` (needs `MONGODB_URI`), optionally hits `/health` |
| `healthcheck.sh` | `GET {base}/health` and asserts JSON `status=ok` |

## Usage

From the repo root:

```bash
# Load secrets from your secret store first (example — do not commit the file):
#   set -a; source /etc/yorza/backend.env; set +a

export MONGODB_URI   # required for duplicate-wallet check
# optional:
export HEALTH_URL=https://yorza.onrender.com/health
export REQUIRE_BOT_TOKEN=1   # also require TELEGRAM_BOT_TOKEN to be set

./scripts/deploy/preflight.sh

./scripts/deploy/healthcheck.sh https://yorza.onrender.com
# or: HEALTH_URL=https://yorza.onrender.com/health ./scripts/deploy/healthcheck.sh
```

Exit codes: `0` success, non-zero failure (safe for CI / systemd ExecStartPre).

## Safety

- Never pass real tokens on the command line in shared shell history when avoidable — prefer `EnvironmentFile` / Render env.
- These scripts do not modify databases (except the read-only aggregation in `check-duplicate-wallets`).
- Do not add CI workflow steps that echo secret values.
