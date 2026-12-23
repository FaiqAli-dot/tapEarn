# YORZA Production Deployment Runbook

Operational guide for deploying the Express API + Telegram bot, MongoDB, and GitHub Pages Mini App.  
**Scope:** ops / env / process only. Application code lives under `backend/src/**` and `src/**` — do not change it from this runbook.

**Grounded against `main` @ `81cbc2c` (Phase 0 #23, Phase 1 #24, Phase 2 #25).**  
Cross-check env keys with [`backend/env.example`](../backend/env.example) and defaults with [`backend/src/config/featureFlags.js`](../backend/src/config/featureFlags.js).

**Never put real tokens, passwords, connection strings with credentials, or private keys in git, tickets, or this document.** Use placeholders and host secret stores only.

---

## Architecture (production)

| Layer | Host | Notes |
| --- | --- | --- |
| Mini App | GitHub Pages `https://faiqali-dot.github.io/tapEarn/` | Built via `.github/workflows/deploy-github-pages.yml`; `VITE_API_BASE_URL=https://yorza.onrender.com/api` today |
| API + bot polling | Node process (`backend`: `npm start` → `node src/index.js`) | Long-polls Telegram when `NODE_ENV=production` (unless `TELEGRAM_BOT_POLLING=false`) |
| MongoDB | Atlas M10 / Flex **or** self-hosted | Required in production (`USE_MEMORY_MONGO` refused) |
| Health | `GET /health` | Returns `{ status: 'ok', … }` — see [`backend/src/app.js`](../backend/src/app.js) |

Boot **fails** in production if any of these are true ([`productionGuardrails.js`](../backend/src/config/productionGuardrails.js)):

- `JWT_SECRET` missing / empty
- `ALLOW_DEV_AUTH=true`
- `USE_MEMORY_MONGO=true`
- `TON_CHAIN_MOCK=true`

---

## Owner-only decisions (do not automate)

Flag these explicitly; the deploy operator cannot complete soft-launch alone:

1. **Hosting billing** — VPS provider account **or** paid Render Web Service (avoid free-tier sleep).
2. **MongoDB Atlas** org / project billing, IP allowlist, backup retention.
3. **BotFather** — create/rotate `@YORZAEARNBOT` token; set Mini App URL; register bot commands.
4. **Legal operator & jurisdiction** — Dubai trade licence / terms operator name; publish accurate `/terms` and `/privacy` content (**owner legal review**).
5. **`FEATURE_STARS_AUTO_RENEW=true`** — only after on-device renewal QA passes (see soft-launch Go/No-Go).
6. **`PUBLIC_TON_TREASURY_ADDRESS`** — official mainnet treasury for affiliate-trust UI (optional until set).
7. **Public launch announcement** — soft-launch friends first; no broad promo until checklist is green.

---

## Option A — Small VPS (2 vCPU / 4 GB RAM)

Target: Ubuntu 22.04/24.04 LTS, single API+bot process, reverse proxy with automatic HTTPS.

### 1. Baseline OS

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl ufw fail2ban unattended-upgrades
# Node.js 20 LTS (matches CI)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # v20.x
```

### 2. App user + checkout

```bash
sudo useradd -m -s /bin/bash yorza
sudo mkdir -p /opt/yorza
sudo chown yorza:yorza /opt/yorza
sudo -u yorza -i
cd /opt/yorza
git clone https://github.com/FaiqAli-dot/tapEarn.git app
cd app/backend
npm ci --omit=dev
```

Put secrets in `/etc/yorza/backend.env` (root-owned `0600`), **not** in the repo:

```bash
sudo mkdir -p /etc/yorza
sudo install -m 600 /dev/null /etc/yorza/backend.env
sudo $EDITOR /etc/yorza/backend.env
# Fill from the Env Checklist below — placeholders only in docs.
```

### 3. Process manager — systemd only

Use a single systemd unit. Do **not** use PM2 for YORZA production: sourcing root-owned env into an interactive shell, global `npm i -g`, and mixed-user `pm2 startup` paths are easy to misconfigure (env leakage, reboot gaps, accidental second poller). systemd loads secrets via `EnvironmentFile` as the service user with no shell `source`.

Unit `/etc/systemd/system/yorza-api.service`:

```ini
[Unit]
Description=YORZA API + Telegram bot
After=network.target
# Optional: run preflight before start (requires env already in EnvironmentFile)
# ExecStartPre=/opt/yorza/app/scripts/deploy/preflight.sh

[Service]
Type=simple
User=yorza
Group=yorza
WorkingDirectory=/opt/yorza/app/backend
# Root-owned 0600 file; systemd injects vars into the process without a shell.
EnvironmentFile=/etc/yorza/backend.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/node src/index.js
Restart=on-failure
RestartSec=5
# One process must own bot polling — do not run a second replica with the same token.
LimitNOFILE=65535
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

```bash
# Ensure the service user can read the env file (root:yorza 0640) or keep root:root 0600
# and rely on systemd (it reads EnvironmentFile as root before dropping to User=).
sudo chown root:root /etc/yorza/backend.env
sudo chmod 600 /etc/yorza/backend.env

sudo systemctl daemon-reload
sudo systemctl enable --now yorza-api
sudo systemctl status yorza-api
journalctl -u yorza-api -f
```

Reboot restore: `systemctl enable` is enough — no separate process manager dump/save step.
### 4. Reverse proxy + automatic HTTPS

**Caddy** (automatic Let’s Encrypt) — `/etc/caddy/Caddyfile`:

```caddy
api.example.com {
  encode gzip
  reverse_proxy 127.0.0.1:3001
}
```

Or **Nginx** + certbot:

```nginx
server {
  listen 80;
  server_name api.example.com;
  location / {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo certbot --nginx -d api.example.com
```

Point DNS `A`/`AAAA` for `api.example.com` at the VPS before requesting certs.

If the API hostname changes from `yorza.onrender.com`, rebuild Pages with the new `VITE_API_BASE_URL` (see Deploy Steps).

### 5. Firewall

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
# Do NOT expose MongoDB (27017) or Node (3001) publicly when behind the proxy.
sudo ufw enable
sudo ufw status
```

### 6. Log rotation

App file logs use `LOG_FILE_PATH` (default `./logs/app.log` from env.example). Prefer journald for the process; rotate file logs with logrotate:

`/etc/logrotate.d/yorza`:

```
/opt/yorza/app/backend/logs/*.log {
  weekly
  rotate 8
  compress
  missingok
  notifempty
  copytruncate
}
```

```bash
# Live process logs
journalctl -u yorza-api -n 200 --no-pager
```
### 7. VPS capacity notes

- **2 vCPU / 4 GB** is enough for soft-launch (5–10 friends) + Atlas-hosted Mongo.
- Keep **one** Node process for bot polling (Telegram allows one getUpdates consumer per token).
- Season rollover + boss settlement schedulers run **inside** the same process (`index.js`); no separate worker required for soft-launch.

---

## Option B — Paid Render Web Service

Current README points API traffic at `https://yorza.onrender.com`. Soft-launch needs a plan that **does not sleep**.

### Render settings (exact)

| Setting | Value |
| --- | --- |
| Root directory | `backend` |
| Runtime | Node |
| Build command | `npm ci --omit=dev` |
| Start command | `npm start` (runs `node src/index.js`) |
| Health check path | `/health` |
| Instance | **Paid** Web Service (Starter or higher) — free tier sleeps and drops bot polling |
| Env | Paste from Env Checklist via Render Dashboard → Environment (secret values never in git) |

### Persistent worker / polling considerations

- Bot polling starts automatically when `NODE_ENV=production` and `TELEGRAM_BOT_POLLING` is not `false`.
- **Do not** run a second Render service (or local machine) with the same `TELEGRAM_BOT_TOKEN` and polling enabled — updates will fight.
- Season rollover (`FEATURE_WEEKLY_LEAGUES`) and boss settlement (`FEATURE_BOSS_EVENTS`) schedulers start in-process; a separate Background Worker is optional only if you later split work.
- Manual one-shots (ops):  
  - `npm run season-rollover --prefix backend`  
  - `npm run boss-settle --prefix backend`  
  (require `MONGODB_URI` in the shell env; use Render Shell carefully).

### Sleep avoidance

- Confirm the service is on a **paid** plan with “always on”.
- After deploy, poll `/health` for several minutes and confirm Telegram `/start` still responds (sleep = silent bot death).

### Custom domain (optional)

Attach a custom domain in Render and update `FRONTEND_URL` CORS expectations + Pages `VITE_API_BASE_URL` if the public API host changes.

---

## MongoDB (Atlas M10 / Flex or self-hosted)

### Connection string security

- Store `MONGODB_URI` only in the host secret store (`/etc/yorza/backend.env` or Render Environment).
- Prefer `mongodb+srv://…` with a **dedicated** app user (least privilege: readWrite on the app DB only).
- Enable TLS (Atlas default). Rotate the DB user password as part of secret rotation.
- Never log the full URI (startup was hardened to avoid printing it).

### IP allowlist (VPS vs Render)

**VPS:** Atlas → Network Access → allow **only** that server’s stable egress IPv4/IPv6. Deny public Mongo ports on the VPS firewall.

**Render + Atlas — do not assume regional outbound IPs are allowlistable:**

| Approach | When to use | Notes |
| --- | --- | --- |
| **Render Static Outbound IPs** | Paid Render service with **Static Outbound IPs** enabled | Copy the exact IP list from the Render Dashboard (service → Networking / Static Outbound IPs). Add **those** addresses to Atlas Network Access. Without this feature, Render egress is **not** a fixed allowlist you can safely pin. |
| **Atlas Private Endpoint / VPC peering** | Preferred for longer-term prod | Keeps Mongo off the public internet; **owner** sets up cloud networking/billing. |
| **`0.0.0.0/0` on Atlas** | Not for soft-launch or production | Opens the cluster to the whole internet. Only as a short **owner-approved** break-glass with a dedicated DB user, strong password, TLS, and immediate removal after — never as standing policy. |

Misleading patterns to avoid:

- “Allow all Render IPs for the region” — those ranges change and are not a substitute for Static Outbound IPs or private networking.
- Pinning a single guessed Render IP from one `curl ifconfig.me` run on a free/dynamic service — it will rotate and break deploys or tempt `0.0.0.0/0`.

**Self-hosted Mongo:** bind to a private interface; firewall deny public `27017`; prefer SSH tunnel or private VPC only.

### Automated backups

- **Atlas:** enable Continuous Backup / Cloud Backup for M10+; set retention ≥ 7 days for soft-launch; test restore into a **scratch** cluster monthly.
- **Self-hosted / extra off-box copy:** nightly `mongodump` to encrypted object storage + weekly restore drill. **Never delete a local backup until the off-box copy’s integrity is verified.**

### Backup procedure (`mongodump`) — paper-tested commands

**Security rule:** do **not** pass the connection string on the process command line (`mongodump --uri='…'` appears in `ps` and shell history). Put the URI in a **root-owned `0600` config file** and pass `--config`. Never `echo` / `printf` the URI into chat logs.

Create once (owner; values never committed):

```bash
# /etc/yorza/mongodump.conf — YAML/compatible tools config with a single uri line.
# Example contents (store the real URI only on the host):
#   uri: mongodb+srv://APP_USER:REDACTED@cluster/tapearn
sudo install -m 600 /dev/null /etc/yorza/mongodump.conf
sudo $EDITOR /etc/yorza/mongodump.conf
```

Dump + archive + **verify before delete**:

```bash
export BACKUP_DIR="/var/backups/yorza/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

# Credentials stay in the config file — not on argv.
mongodump --config /etc/yorza/mongodump.conf --out="$BACKUP_DIR"

ARCHIVE="${BACKUP_DIR}.tar.gz"
tar -C "$(dirname "$BACKUP_DIR")" -czf "$ARCHIVE" "$(basename "$BACKUP_DIR")"
sha256sum "$ARCHIVE" | tee "${ARCHIVE}.sha256"

# Upload archive + checksum to off-box storage (example: S3-compatible).
# Replace with your owner-approved tool; do not embed credentials on argv.
#   rclone copy "$ARCHIVE" remote:yorza-backups/
#   rclone copy "${ARCHIVE}.sha256" remote:yorza-backups/

# --- Integrity gate (REQUIRED before deleting local copies) ---
# 1) Re-download or compare remote checksum to local .sha256
# 2) Confirm they match (example after fetching remote copy):
#   sha256sum -c "${ARCHIVE}.sha256"
# 3) Optional: restore drill into a scratch DB from the *remote* object
# Only after steps 1–2 succeed, remove local dump/archive:
#   shred -u -n 0 "$BACKUP_DIR"/* 2>/dev/null || rm -rf "$BACKUP_DIR"
#   shred -u "$ARCHIVE" "${ARCHIVE}.sha256" 2>/dev/null || rm -f "$ARCHIVE" "${ARCHIVE}.sha256"
```

If upload or checksum verification fails, **keep** the local archive and alert the owner — do not prune.

### Restore procedure (`mongorestore`)

**Prefer restoring to a disposable database/cluster first.** Restoring over production is destructive. Same rule: use `--config`, never `--uri=…` on the command line.

```bash
# Extract a verified archive (checksum already passed)
tar -xzf /path/to/yorza-backup.tar.gz -C /tmp
ls /tmp/*/   # find dump root (often …/tapearn)

# Restore into a NEW database name for verification
mongorestore \
  --config /etc/yorza/mongodump.conf \
  --nsFrom='tapearn.*' \
  --nsTo='tapearn_restore_test.*' \
  /tmp/<dump-root>/tapearn

# Smoke-check document counts in tapearn_restore_test, then drop it.
# Only after verification, restore into the live DB during a maintenance window:
# mongorestore --config /etc/yorza/mongodump.conf --drop /tmp/<dump-root>/tapearn
```

Record: backup timestamp, operator, destination, checksum result, restore drill result (pass/fail).
---

## Complete environment checklist

Aligned with [`backend/env.example`](../backend/env.example) and [`featureFlags.js`](../backend/src/config/featureFlags.js).  
Values below are **recommended production defaults** for soft-launch — not secrets.

### Required core

| Variable | Prod recommendation | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Enables guardrails + bot polling default |
| `PORT` | `3001` (or host-assigned) | Render sets `PORT` automatically — do not hardcode against it on Render |
| `JWT_SECRET` | **Fresh** long random | Generate: `openssl rand -base64 48` (store only in secret manager). Rotate invalidates all sessions. `preflight.sh` **hard-fails** on placeholders / length &lt; 32 |
| `TELEGRAM_BOT_TOKEN` | **NEW BotFather token** | Required by `preflight.sh` (also accepts `BOT_TOKEN`). Rotate — historical `backend/.env` existed in git (`d37f5be` / removed by `029d8a4`). Treat any old token as burned |
| `TELEGRAM_BOT_USERNAME` | `YORZAEARNBOT` (no `@`) | Public username |
| `MONGODB_URI` | Atlas / self-hosted URI | No `USE_MEMORY_MONGO` |
| `FRONTEND_URL` | `https://faiqali-dot.github.io/tapEarn/` | Trailing slash OK; bot strips it. Used for Mini App button + `/terms` `/privacy` links |
| `STARS_SUBSCRIPTION_AMOUNT` | `100` | Matches Stars checkout |
| `ADMIN_TELEGRAM_IDS` | Owner Telegram numeric IDs | Comma-separated; for `/api/admin/*` |

### Admin panel bootstrap (env-only)

| Variable | Prod recommendation | Notes |
| --- | --- | --- |
| `ADMIN_PANEL_BOOTSTRAP_USERNAME` | Set **once** on empty DB | **Never** put real values in frontend, docs, or git. Omit after first successful seed |
| `ADMIN_PANEL_BOOTSTRAP_PASSWORD` | Strong unique password | Same rules. Hardcoded defaults were removed in `6d88541` — rotate any legacy password that ever shipped |

### Forbidden in production (must be unset / false)

| Variable | Must be |
| --- | --- |
| `ALLOW_DEV_AUTH` | unset or not `true` |
| `USE_MEMORY_MONGO` | unset or not `true` |
| `TON_CHAIN_MOCK` | unset or not `true` |

### Optional / recommended

| Variable | Prod recommendation | Notes |
| --- | --- | --- |
| `PUBLIC_TON_TREASURY_ADDRESS` | Owner-set mainnet treasury or empty | Affiliate trust + `/terms`; **owner fills real address** |
| `PUBLIC_TONVIEWER_BASE` | default `https://tonviewer.com` | Optional override |
| `PAYMENT_WEBHOOK_SECRET` | Fresh random | Legacy YP referral webhook |
| `TELEGRAM_BOT_POLLING` | unset (defaults on in prod) | Set `false` only for API-only replicas |
| `CORS_ORIGINS` | optional extras | Pages + localhost already allowed in app CORS |
| `LOG_LEVEL` | `info` | |
| `LOG_FILE_PATH` | `./logs/app.log` | Ensure directory writable |
| `TAP_RATE_LIMIT_MAX` | `120` | |
| `RATE_LIMIT_MAX_REQUESTS` | `100` | |
| `REDIS_URL` | optional | Only if you wire Redis features |

### TON testnet tooling (not Mini App checkout)

Live checkout is **Stars**. Keep testnet signer/mnemonic vars **unset** in production unless actively running testnet ops. If set, rotate them — names appeared in history (`TON_PAYMENT_SIGNER_PRIVATE_KEY`, `TON_DEPLOYER_MNEMONIC`, `TON_TREASURY_MNEMONIC`, legacy `TON_WALLET_MNEMONIC`).

### Every `FEATURE_*` flag — production soft-launch defaults

From `FEATURE_FLAG_DEFAULTS` + env.example:

| Flag | Recommended prod default | Rationale |
| --- | --- | --- |
| `FEATURE_STARS_AUTO_RENEW` | **`false`** | Keep off until on-device renewal test passes (**owner Go/No-Go**) |
| `FEATURE_STARS_REFUND` | `true` | Admin Stars refund path needed for soft-launch QA |
| `FEATURE_REFERRAL_MILESTONES` | `true` | Phase 0 milestones (1/5/10 active invitees) |
| `FEATURE_REFERRAL_VELOCITY_LIMIT` | `true` | Cap invites (`REFERRAL_VELOCITY_PER_HOUR=3`, `REFERRAL_VELOCITY_PER_DAY=10`) |
| `FEATURE_DISABLE_VIDEO_EARN` | **`true`** | Hide/block VIDEO “Watch & Earn” campaign YP |
| `FEATURE_WEEKLY_LEAGUES` | `true` | Phase 1 leagues / seasons |
| `FEATURE_BOSS_EVENTS` | `true` | Phase 2 cooperative boss events |

Related optional tunables (defaults OK):  
`STARS_REFUND_PROCESSING_STALE_MS`, `SEASON_ROLLOVER_STALE_MS`, `SEASON_ROLLOVER_INTERVAL_MS`, `BOSS_SETTLEMENT_STALE_MS`, `BOSS_SETTLEMENT_INTERVAL_MS`.

### Frontend (GitHub Pages build)

Set in CI / workflow, not in backend env:

| Variable | Soft-launch value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://yorza.onrender.com/api` **or** your VPS `https://api.example.com/api` |
| `GITHUB_PAGES` | `true` (workflow) |
| `VITE_TELEGRAM_BOT_USERNAME` | bot username without `@` |
| `VITE_PUBLIC_TON_TREASURY_ADDRESS` | optional mirror of public treasury |

---

## Pre-deploy & deploy steps

### A. Pre-deploy gates

1. **Secret rotation complete** (see checklist below) — especially BotFather token + `JWT_SECRET` + Mongo user.
2. **Duplicate wallet check** (exit `0` required before relying on partial unique index):

   ```bash
   MONGODB_URI='mongodb+srv://…' npm run check-duplicate-wallets --prefix backend
   ```

   Script: [`backend/scripts/checkDuplicateWalletAddresses.js`](../backend/scripts/checkDuplicateWalletAddresses.js).  
   Exit `0` = safe; `1` = duplicates must be resolved; `2` = config/connection error.

3. Or use the helper (read-only / preflight):

   ```bash
   export MONGODB_URI='…'   # from secret store
   export HEALTH_URL='https://yorza.onrender.com/health'  # optional for post-check
   ./scripts/deploy/preflight.sh
   ```

### B. Index creation verification

Mongoose creates indexes on model load (`autoIndex` default). After a successful boot against the target DB, verify in `mongosh`:

```javascript
// Partial unique wallets
db.users.getIndexes().filter(i => i.name === 'walletAddress_partial_unique')
// Expect: unique + partialFilterExpression on walletAddress string $gt ''

// Stars charge idempotency
db.payments.getIndexes().filter(i => i.name === 'telegram_payment_charge_id_unique')
// Expect: unique + partialFilterExpression { telegramPaymentChargeId: { $type: 'string' } }

// Season uniqueness + rollover query support
db.seasons.getIndexes()
// Expect: unique seasonKey; compound { status, endsAt }

// Boss lifecycle queries
db.bossevents.getIndexes()
// Expect: { status, startsAt, endsAt } and { startsAt, endsAt }
```

If `walletAddress_partial_unique` creation fails, re-run the duplicate check and resolve collisions **before** retrying deploy.

### C. BotFather Mini App + commands (**owner**)

1. Mini App / Web App URL:

   `https://faiqali-dot.github.io/tapEarn/`

2. Bot commands (BotFather → `/setcommands`):

   ```
   start - Open YORZA
   help - Help and commands
   paysupport - Payment and refund help
   terms - Terms of use
   privacy - Privacy policy
   ```

3. Confirm handlers exist in [`telegramBot.js`](../backend/src/bot/telegramBot.js): `/start`, `/help`, `/paysupport`, `/terms`, `/privacy`.

### D. Deploy API

**VPS:** `git fetch && git checkout <release-sha>` → `npm ci --omit=dev` in `backend` → `systemctl restart yorza-api`.  
**Render:** deploy from `main` (or pinned release); confirm build/start commands above.

### E. Bot polling verification

1. `GET https://<api-host>/health` → `status: ok`, `auth.botTokenConfigured: true`, `auth.devAuthEnabled: false`.
2. Message the bot `/start` — receive welcome + **Open YORZA** web_app button.
3. Process logs show no “Telegram bot not started” / polling skipped warnings.
4. Ensure **no second poller** (local laptop, second service) uses the same token.

### F. Frontend rebuild + GitHub Pages

1. Confirm workflow `.github/workflows/deploy-github-pages.yml` `VITE_API_BASE_URL` matches the live API.
2. Push to `main` or run **workflow_dispatch** → wait for `gh-pages` publish.
3. Open `https://faiqali-dot.github.io/tapEarn/` inside Telegram WebView (not only desktop Chrome).

### G. Post-deploy health + logs

```bash
./scripts/deploy/healthcheck.sh https://yorza.onrender.com
# or
curl -fsS https://yorza.onrender.com/health | jq .
```

| Host | Log location |
| --- | --- |
| systemd VPS | `journalctl -u yorza-api -f` |
| Render | Dashboard → Logs |
| App file log | `LOG_FILE_PATH` (default `./logs/app.log`) |

### H. Rollback procedure

1. **API (VPS):**  
   `cd /opt/yorza/app && git fetch && git checkout <last-known-good-sha>` → `cd backend && npm ci --omit=dev` → `sudo systemctl restart yorza-api` → healthcheck + `/start`.
2. **API (Render):** Dashboard → deploy previous successful deploy (or re-deploy prior commit).
3. **Frontend:** re-run Pages workflow from the last good `main` commit, or force-push previous `gh-pages` artifact from that commit’s CI.
4. **Feature kill-switches** (no redeploy of code required if env-only): set `FEATURE_BOSS_EVENTS=false`, `FEATURE_WEEKLY_LEAGUES=false`, and/or keep `FEATURE_STARS_AUTO_RENEW=false`, then restart the process.
5. **Data:** restore Mongo from the pre-deploy `mongodump` only if a migration corrupted data — prefer scratch restore first.
6. Record rollback SHA, time (UTC), and symptom in the incident note.

---

## Secret-rotation checklist

### What appeared in git history (variable **names** / files only — **no values**)

Inspected via `git log` / path history. **Do not** `git show` old blobs into tickets or docs.

| Artifact | Evidence (names/paths only) | Action |
| --- | --- | --- |
| `backend/.env` | Present in early commits (`d37f5be`); removed from tree (`029d8a4`) | Treat **all** keys that lived there as potentially exposed |
| Keys seen in that historical file (names) | `TELEGRAM_BOT_TOKEN`, `JWT_SECRET`, `MONGODB_URI`, `REDIS_URL`, `TON_WALLET_MNEMONIC`, `TON_CONTRACT_ADDRESS`, `TON_RPC_URL`, plus rate-limit/log flags | Rotate each that was ever real |
| Admin bootstrap | Hardcoded defaults removed in `6d88541`; env-only `ADMIN_PANEL_BOOTSTRAP_*` since | If any default/password was ever used in prod, change panel password / re-seed policy |
| TON signer / mnemonics (names in history) | `TON_PAYMENT_SIGNER_PRIVATE_KEY`, `TON_DEPLOYER_MNEMONIC`, `TON_TREASURY_MNEMONIC`, `TONCENTER_API_KEY` | Rotate/discard; unused in Stars checkout path |
| `PAYMENT_WEBHOOK_SECRET` | Name in env.example + history | Issue a new random value in host env |
| Docs note | `documents/MVP_STATUS.md` still lists rotation as pre-launch work | Complete before public launch |

### Where to rotate each secret

| Secret | Rotate at | Verify old value is dead |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | [@BotFather](https://t.me/BotFather) → API Token → Revoke/regenerate | Old token `getMe` fails; new token `/start` works; only one poller |
| `JWT_SECRET` | Host env only (`openssl rand -base64 48`) | Restart API; old JWTs get `401`; users re-auth via Telegram |
| `MONGODB_URI` / DB password | Atlas Database Access (or self-hosted users) | Old URI auth fails; app connects with new URI; backups still work |
| `ADMIN_PANEL_BOOTSTRAP_*` | Host env for **first** seed only; afterward change password via panel/DB | Bootstrap env vars removed after seed; login with new creds; old password fails |
| `PAYMENT_WEBHOOK_SECRET` | Host env | Callers using old secret fail auth |
| `TON_*` keys / mnemonics | Discard or regenerate offline; update env if still needed for testnet | Old keys cannot sign; funds moved off any compromised wallets (**owner**) |
| `TONCENTER_API_KEY` | Toncenter dashboard | Old key rejected |
| Render / VPS / GitHub | Platform account passwords + 2FA (**owner**) | Session revoke; confirm deploy hooks still work |

### After rotation

1. Update host secret store only.
2. Restart API; run `./scripts/deploy/healthcheck.sh`.
3. Soft-launch smoke: `/start`, Mini App open, one admin panel login.
4. Never commit the new values; never paste them into PR descriptions.

---

## Helper scripts

| Script | Purpose |
| --- | --- |
| [`scripts/deploy/preflight.sh`](../scripts/deploy/preflight.sh) | Hard-fails on missing bot token / required env, weak `JWT_SECRET`, or `ALLOW_DEV_AUTH` / `USE_MEMORY_MONGO` / `TON_CHAIN_MOCK`; then `check-duplicate-wallets` + optional health |
| [`scripts/deploy/healthcheck.sh`](../scripts/deploy/healthcheck.sh) | `GET /health`; hard-fails if `status≠ok`, `devAuthEnabled`, or missing bot config |
| [`scripts/deploy/README.md`](../scripts/deploy/README.md) | Usage |

---

## Related docs

- Soft-launch on-device QA: [`docs/SOFT_LAUNCH_CHECKLIST.md`](./SOFT_LAUNCH_CHECKLIST.md)
- Local development: [`documents/LOCAL_DEV.md`](../documents/LOCAL_DEV.md)
- Backend README guardrails: [`backend/README.md`](../backend/README.md)
