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
| API + bot polling | Node process (`backend`: `npm start` → `node src/index.js`) | Long-polls Telegram when `NODE_ENV=production` (unless `TELEGRAM_BOT_POLLING=false` — **forbidden** for soft-launch) |
| MongoDB | Atlas **M10** (recommended) **or** self-hosted | Required in production (`USE_MEMORY_MONGO` refused). **Flex** is OK only with clear backup limits (see tiers) |
| Health | `GET /health` | Returns `{ status: 'ok', auth: { botTokenConfigured, devAuthEnabled } }` |

Boot **fails** in production if any of these are true ([`productionGuardrails.js`](../backend/src/config/productionGuardrails.js)):

- `JWT_SECRET` missing / empty
- `ALLOW_DEV_AUTH=true`
- `USE_MEMORY_MONGO=true`
- `TON_CHAIN_MOCK=true`

`scripts/deploy/preflight.sh` additionally requires `NODE_ENV=production`, a real `TELEGRAM_BOT_TOKEN`, https non-localhost `FRONTEND_URL`, non-localhost `MONGODB_URI`, and hard-fails other soft-launch-unsafe settings.

### CORS note (`FRONTEND_URL`)

[`backend/src/app.js`](../backend/src/app.js) builds the CORS allowlist from:

1. Built-in defaults: `http://localhost:3000`, `http://127.0.0.1:3000`, `https://faiqali-dot.github.io`
2. Optional `CORS_ORIGINS` (comma-separated)
3. The **origin** derived from `FRONTEND_URL`

**Implication:** even in production, `localhost` origins are allowed by default unless you change app code (out of scope here) or stop using browsers against prod from localhost. Set `FRONTEND_URL` to the real https Mini App URL so its origin is also allowed. Treat open localhost CORS as an accepted soft-launch risk; tightening it needs an app-code change (**request to other agents** if required).

---

## Owner-only decisions (do not automate)

1. **Hosting billing** — VPS **or** Render (always-on compute). Dedicated outbound IPs on Render need **Pro+ workspace + paid IP set** (see costs below).
2. **MongoDB Atlas** org / project billing, Network Access, backup tier (M10+ for Continuous Backup / private endpoints).
3. **BotFather** — rotate `@YORZAEARNBOT` token; set Mini App URL; register bot commands.
4. **Legal operator & jurisdiction** — Dubai trade licence / terms operator name; `/terms` + `/privacy` (**owner legal review**).
5. **`FEATURE_STARS_AUTO_RENEW=true`** — only after on-device renewal Go/No-Go (preflight hard-fails unless `ALLOW_STARS_AUTO_RENEW=1`).
6. **`PUBLIC_TON_TREASURY_ADDRESS`** — official mainnet treasury (optional until set).
7. **Public launch announcement** — soft-launch friends first.

---

## Realistic hosting tiers & monthly cost (order-of-magnitude)

Prices move; confirm on vendor dashboards before committing. Figures are **USD / month**, soft-launch scale.

### Option A — Small VPS (typical)

| Item | Typical cost | Notes |
| --- | --- | --- |
| 2 vCPU / 4 GB VPS | ~$20–40 | Hetzner/DO/Linode-class |
| Domain + DNS | ~$0–15/yr | |
| Let’s Encrypt via Caddy/Nginx | $0 | |
| **Subtotal compute** | **~$20–40** | Plus Atlas below |

### Option B — Render

| Item | Typical cost | Notes |
| --- | --- | --- |
| Web Service (Starter, always-on) | ~$7+ | Stops free-tier sleep; **not** enough alone for dedicated outbound IPs |
| **Workspace Pro** (required for Dedicated IPs) | **$25 / mo** + compute | Hobby cannot buy Dedicated IPs |
| **Dedicated outbound IP set** | **~$100 / mo** | 3 static IPv4 in one region; allowlist these in Atlas. **Starter instance alone cannot enable them.** |
| Soft-launch Render+Atlas allowlist path | **~$132+** | Pro workspace ($25) + IP set ($100) + Starter compute (~$7) — before Atlas |

Without Dedicated IPs, Render egress uses **shared regional CIDR ranges** that change and are a poor Atlas allowlist. Prefer Dedicated IPs, Atlas private networking, or a VPS with a stable egress IP.

### MongoDB Atlas

| Tier | Soft-launch fit | Continuous Backup | Private Endpoint | Typical cost |
| --- | --- | --- | --- | --- |
| **Flex** | Dev / tiny traffic only | **No** | **No** | Low / usage-based — **do not** rely on Flex for prod backup/DR |
| **M10** (recommended soft-launch) | Yes | **Yes** (Cloud/Continuous Backup) | Available (region-dependent; owner networking) | Often ~$60+ depending on region/provider |
| Self-hosted on VPS | Possible | Your `mongodump` + off-box | N/A (private bind) | Included in VPS; ops burden higher |

**Owner pick:** prefer **Atlas M10 + VPS** *or* **Atlas M10 + Render Pro + Dedicated IPs** for allowlisted production. Flex is not a substitute when you need Continuous Backup or private endpoints.

---

## Option A — Small VPS (2 vCPU / 4 GB RAM)

Target: Ubuntu 22.04/24.04 LTS, single API+bot process, reverse proxy with automatic HTTPS.

### 1. Baseline OS (as root / sudoer — not inside the app user shell)

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git ufw fail2ban unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https

# Enable fail2ban + unattended security upgrades
sudo systemctl enable --now fail2ban
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

# Node.js 20 LTS (matches CI)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # v20.x

# Caddy (official apt repo) — automatic HTTPS
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
  | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
  | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install -y caddy
```

### 2. App user + checkout

Run **privileged** steps first, then drop to the app user (do **not** run `sudo …` after `sudo -u yorza -i` — that session is already `yorza`).

```bash
# --- as your sudoer ---
sudo useradd -m -s /bin/bash yorza || true
sudo mkdir -p /opt/yorza /etc/yorza /var/backups/yorza
sudo chown yorza:yorza /opt/yorza

sudo install -m 600 -o root -g root /dev/null /etc/yorza/backend.env
sudo $EDITOR /etc/yorza/backend.env
# Fill from the Env Checklist — placeholders only in docs. Never commit this file.

# --- as yorza (no sudo inside this block) ---
sudo -u yorza -i
cd /opt/yorza
git clone https://github.com/FaiqAli-dot/tapEarn.git app
cd app/backend
npm ci --omit=dev
exit
# --- back to sudoer ---
```

### 3. Process manager — systemd only

Use a single systemd unit. Do **not** use PM2. systemd loads secrets via `EnvironmentFile` (read as root, then drop to `User=yorza`) — **do not** `source` the root `0600` env file in an interactive shell for day-to-day ops.

Preflight is wired as `ExecStartPre` so the unit refuses to start on unsafe env. The service inherits env from `EnvironmentFile`; operators should **not** need to manually `source /etc/yorza/backend.env`.

Unit `/etc/systemd/system/yorza-api.service`:

```ini
[Unit]
Description=YORZA API + Telegram bot
After=network.target

[Service]
Type=simple
User=yorza
Group=yorza
WorkingDirectory=/opt/yorza/app/backend
EnvironmentFile=/etc/yorza/backend.env
Environment=NODE_ENV=production
# Preflight sees the same EnvironmentFile vars via the unit environment.
ExecStartPre=/opt/yorza/app/scripts/deploy/preflight.sh
# Wallet check talks to Mongo; keep it on. For emergencies only:
# Environment=SKIP_WALLET_CHECK=1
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
# as sudoer
sudo chown root:root /etc/yorza/backend.env
sudo chmod 600 /etc/yorza/backend.env
sudo systemctl daemon-reload
sudo systemctl enable --now yorza-api
sudo systemctl status yorza-api
journalctl -u yorza-api -f
```

Manual preflight (same env the unit would see) without sourcing secrets into your login shell:

```bash
# --wait returns the script's exit code; --pipe shows its output here.
sudo systemd-run --wait --pipe --collect --uid=yorza \
  --property=EnvironmentFile=/etc/yorza/backend.env \
  --property=Environment=NODE_ENV=production \
  --working-directory=/opt/yorza/app \
  /opt/yorza/app/scripts/deploy/preflight.sh
```

Reboot restore: `systemctl enable` is enough.

### 4. Reverse proxy + automatic HTTPS (Caddy)

`/etc/caddy/Caddyfile`:

```caddy
api.example.com {
  encode gzip
  reverse_proxy 127.0.0.1:3001
}
```

```bash
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

**Nginx + certbot alternative** (if you prefer not to use Caddy):

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
# … site config proxy_pass http://127.0.0.1:3001 …
sudo certbot --nginx -d api.example.com
```

Point DNS `A`/`AAAA` for `api.example.com` at the VPS before requesting certs.  
If the API hostname changes from `yorza.onrender.com`, rebuild Pages with the new `VITE_API_BASE_URL`.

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

App file logs use `LOG_FILE_PATH` (default `./logs/app.log`). Prefer journald; rotate file logs with logrotate `/etc/logrotate.d/yorza`:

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
journalctl -u yorza-api -n 200 --no-pager
```

### 7. VPS capacity notes

- **2 vCPU / 4 GB** is enough for soft-launch (5–10 friends) + Atlas-hosted Mongo.
- Keep **one** Node process for bot polling.
- Season rollover + boss settlement schedulers run **inside** the same process.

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
| Workspace (if Atlas IP allowlist needed) | **Pro or higher** + **Dedicated IP set (~$100/mo)** |
| Env | Paste from Env Checklist via Render Dashboard → Environment (secret values never in git) |

### Persistent worker / polling considerations

- Bot polling starts when `NODE_ENV=production` and `TELEGRAM_BOT_POLLING` is not `false`. Soft-launch: leave polling **on**; preflight hard-fails `TELEGRAM_BOT_POLLING=false`.
- **Do not** run a second Render service (or local machine) with the same `TELEGRAM_BOT_TOKEN` and polling enabled.
- Season / boss schedulers start in-process.
- Manual one-shots: use Render Shell with env already injected by the platform (do not paste URIs into shell history). Prefer Dashboard “Environment” + one-off jobs over `export MONGODB_URI=…` on the command line.

### Sleep avoidance

- Confirm paid always-on. Poll `/health` for several minutes and confirm Telegram `/start` still responds.

### Custom domain (optional)

Attach a custom domain in Render and update `FRONTEND_URL` (CORS + bot links) + Pages `VITE_API_BASE_URL` if the public API host changes.

---

## MongoDB (Atlas M10 recommended, or self-hosted)

### Connection string security & DB identities

- Store URIs only in the host secret store (`/etc/yorza/*.conf` or Render Environment).
- Prefer `mongodb+srv://…` with **two** dedicated users:

| Identity | Privileges | Used by |
| --- | --- | --- |
| **App user** | `readWrite` on the **app DB only** | API process (`MONGODB_URI`) |
| **Backup/restore user** | Privileges to dump the app DB **and** create/drop a scratch restore DB (e.g. `restoreAnyDatabase` / `backup`+`restore` roles, or `readWrite` on app DB **plus** `readWrite` on `${DB_NAME}_restore_test`) | `mongodump` / `mongorestore` only |

The soft-launch **app** user must **not** be the only credential used for restore drills — a `readWrite`-only app user **cannot** create `*_restore_test` on many Atlas setups.

- Enable TLS (Atlas default). Rotate passwords as part of secret rotation.
- Never log the full URI; never put it on process argv (`ps` / shell history).

### IP allowlist (VPS vs Render)

**VPS:** Atlas → Network Access → allow **only** that server’s stable egress IPv4/IPv6.

**Render + Atlas:**

| Approach | When | Notes |
| --- | --- | --- |
| **Dedicated outbound IPs** | Pro+ workspace + paid IP set (~$100/mo) | Copy the **exact** three IPs from Render → Networking → Dedicated IPs into Atlas Network Access. Shared regional CIDRs are not a substitute. |
| **Atlas Private Endpoint** | M10+ (not Flex) | Preferred longer-term; **owner** networking/billing. |
| **`0.0.0.0/0`** | Break-glass only | Owner-approved, short-lived, strong DB auth, remove immediately. |

Misleading: “allow all Render IPs for the region,” or pinning one `curl ifconfig.me` address from a dynamic Starter service.

**Self-hosted Mongo:** private bind; firewall deny public `27017`.

### Automated backups

- **Atlas M10+:** enable Continuous / Cloud Backup; retention ≥ 7 days; monthly restore into a **scratch** cluster.
- **Atlas Flex:** **no** Continuous Backup and **no** private endpoints — schedule encrypted off-box `mongodump` yourself or upgrade.
- **Never delete** a local backup until the **remote** object’s integrity is verified (path-independent checksum).

### Backup procedure (`mongodump`) — paper-tested

**Rules:**

1. Credentials only in root-owned `0600` **config files** (`mongodump --config`), never `--uri=…` on argv.
2. Work in `mktemp -d` mode `0700`; archives mode `0600`.
3. Encrypt archives (`age`, `gpg`, or OpenSSL symmetric) with a key from a protected file — do not leave plaintext dumps world-readable.
4. Upload encrypted archive + a **basename-only** checksum; verify the **remote** object before deleting local data.
5. Parameterize `DB_NAME` (do not hardcode `tapearn`).
6. Use the **backup/restore** DB identity, not the app `readWrite` user, for dump/restore drills.

```bash
# --- as sudoer; values never committed ---
# /etc/yorza/mongodump.conf        → uri: <backup-user URI>   (0600)
# /etc/yorza/backup.env            → DB_NAME=your_db_name
#                                    BACKUP_AGE_RECIPIENT=…  or BACKUP_OPENSSL_KEY_FILE=/etc/yorza/backup.key
# /etc/yorza/backup.key            → symmetric key material   (0600)  [if using openssl]

set -euo pipefail
set -a
# shellcheck disable=SC1091
source /etc/yorza/backup.env
set +a

# Required under set -u (fail fast if backup.env omitted them)
: "${DB_NAME:?DB_NAME must be set in /etc/yorza/backup.env}"
: "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT must be set (or switch to openssl path)}"

WORKDIR="$(mktemp -d /var/backups/yorza/yorza-backup.XXXXXX)"
chmod 700 "$WORKDIR"
DUMP_DIR="${WORKDIR}/dump"
mkdir -m 700 "$DUMP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARCHIVE_BASENAME="yorza-${DB_NAME}-${STAMP}.tar.gz.age"   # or .tar.gz.enc
ARCHIVE="${WORKDIR}/${ARCHIVE_BASENAME}"
SUM_FILE="${WORKDIR}/${ARCHIVE_BASENAME}.sha256"

# Dump (credentials in config — not argv)
mongodump --config /etc/yorza/mongodump.conf --db="$DB_NAME" --out="$DUMP_DIR"

# Pack then encrypt (example: age; swap for gpg/openssl as preferred)
tar -C "$DUMP_DIR" -czf - "$DB_NAME" \
  | age -r "$BACKUP_AGE_RECIPIENT" -o "$ARCHIVE"
chmod 600 "$ARCHIVE"

# Checksum of the encrypted object by basename (path-independent)
(
  cd "$WORKDIR"
  sha256sum "$ARCHIVE_BASENAME" > "${ARCHIVE_BASENAME}.sha256"
  chmod 600 "${ARCHIVE_BASENAME}.sha256"
)

# PLACEHOLDER upload — replace `remote:yorza-backups/` with YOUR rclone remote/path
# (or use aws/gsutil/scp). These lines are NOT copy-paste production until adapted.
#   rclone copy "$ARCHIVE" remote:yorza-backups/
#   rclone copy "$SUM_FILE" remote:yorza-backups/

# --- Remote integrity gate (REQUIRED before deleting local copies) ---
VERIFY_DIR="$(mktemp -d /var/backups/yorza/yorza-verify.XXXXXX)"
chmod 700 "$VERIFY_DIR"
# PLACEHOLDER download — same remote the operator configured above:
#   rclone copy remote:yorza-backups/"$ARCHIVE_BASENAME" "$VERIFY_DIR"/
#   rclone copy remote:yorza-backups/"${ARCHIVE_BASENAME}.sha256" "$VERIFY_DIR"/
(
  cd "$VERIFY_DIR"
  # sha256sum -c reads the filename INSIDE the .sha256 file (basename), not an absolute path
  sha256sum -c "${ARCHIVE_BASENAME}.sha256"
)

# Only after remote checksum passes, wipe local workdirs recursively:
find "$WORKDIR" "$VERIFY_DIR" -type f -exec shred -u {} \;
rm -rf "$WORKDIR" "$VERIFY_DIR"
```

OpenSSL symmetric alternative (if `age` is unavailable):

```bash
tar -C "$DUMP_DIR" -czf - "$DB_NAME" \
  | openssl enc -aes-256-cbc -pbkdf2 -pass file:/etc/yorza/backup.key -out "$ARCHIVE"
```

If upload or checksum verification fails, **keep** local encrypted archives and alert the owner.

### Restore procedure (`mongorestore`)

Prefer a disposable DB name `${DB_NAME}_restore_test`. Restoring over production is destructive. Use the **backup/restore** URI config (not the app user).

Under `set -u`, **`ARCHIVE_BASENAME` must be set explicitly** (it is not inherited from the backup script). Pass the exact basename you uploaded (or export it before running).

```bash
set -euo pipefail
set -a
# shellcheck disable=SC1091
source /etc/yorza/backup.env
set +a

# Required under set -u
: "${DB_NAME:?DB_NAME must be set in /etc/yorza/backup.env}"
# Exact encrypted object name previously uploaded (example only — replace):
: "${ARCHIVE_BASENAME:?Set ARCHIVE_BASENAME to the remote object basename, e.g. yorza-DB-20261228T060000Z.tar.gz.age}"

VERIFY_DIR="$(mktemp -d /var/backups/yorza/yorza-restore.XXXXXX)"
chmod 700 "$VERIFY_DIR"

# PLACEHOLDER download — adapt remote to your storage tool:
#   rclone copy remote:yorza-backups/"$ARCHIVE_BASENAME" "$VERIFY_DIR"/
#   rclone copy remote:yorza-backups/"${ARCHIVE_BASENAME}.sha256" "$VERIFY_DIR"/

(
  cd "$VERIFY_DIR"
  sha256sum -c "${ARCHIVE_BASENAME}.sha256"
)

RESTORE_ROOT="${VERIFY_DIR}/plain"
mkdir -m 700 "$RESTORE_ROOT"
age -d -i /etc/yorza/backup_age_identity -o - "${VERIFY_DIR}/${ARCHIVE_BASENAME}" \
  | tar -C "$RESTORE_ROOT" -xzf -

# /etc/yorza/mongorestore.conf → backup/restore user URI (can create ${DB_NAME}_restore_test)
mongorestore \
  --config /etc/yorza/mongorestore.conf \
  --nsFrom="${DB_NAME}.*" \
  --nsTo="${DB_NAME}_restore_test.*" \
  "${RESTORE_ROOT}/${DB_NAME}"

# Smoke-check counts in ${DB_NAME}_restore_test, then drop that DB.
# Production cutover only in a maintenance window with owner approval:
# mongorestore --config /etc/yorza/mongorestore.conf --drop "${RESTORE_ROOT}/${DB_NAME}"

find "$VERIFY_DIR" -type f -exec shred -u {} \;
rm -rf "$VERIFY_DIR"
```

Record: timestamp, operator, `DB_NAME`, `ARCHIVE_BASENAME`, remote checksum result, restore drill pass/fail.

---

## Complete environment checklist

Aligned with [`backend/env.example`](../backend/env.example) and [`featureFlags.js`](../backend/src/config/featureFlags.js).  
Values are **recommended production defaults** — not secrets.

### Required core

| Variable | Prod recommendation | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | **Required** by `preflight.sh` |
| `PORT` | `3001` (or host-assigned) | Render sets `PORT` automatically |
| `JWT_SECRET` | Fresh `openssl rand -base64 48` | Hard-fail if placeholder / whitespace / &lt;32 chars |
| `JWT_EXPIRES_IN` | `7d` | Session lifetime |
| `TELEGRAM_BOT_TOKEN` | **NEW** BotFather token | **Only** this name — do not use `BOT_TOKEN` |
| `TELEGRAM_BOT_USERNAME` | `YORZAEARNBOT` (no `@`) | Public username |
| `TELEGRAM_BOT_POLLING` | unset (on in prod) | `false` **hard-fails** preflight (soft-launch) |
| `MONGODB_URI` | Atlas M10 / self-hosted | Non-localhost; app `readWrite` user |
| `FRONTEND_URL` | `https://faiqali-dot.github.io/tapEarn/` | https, non-localhost; feeds bot links **and** CORS origin |
| `STARS_SUBSCRIPTION_AMOUNT` | `100` | Strict positive integer; product price 100 |
| `ADMIN_TELEGRAM_IDS` | Owner Telegram numeric IDs | Comma-separated |

### Admin panel bootstrap (env-only)

| Variable | Prod recommendation | Notes |
| --- | --- | --- |
| `ADMIN_PANEL_BOOTSTRAP_USERNAME` | Strong unique, ≥12 chars; once on empty DB | Omit after seed; preflight rejects placeholders if set |
| `ADMIN_PANEL_BOOTSTRAP_PASSWORD` | ≥12 chars, non-placeholder | Same; never in frontend/docs/git |

### Forbidden in production

| Variable | Must be |
| --- | --- |
| `ALLOW_DEV_AUTH` | unset / not true |
| `USE_MEMORY_MONGO` | unset / not true |
| `TON_CHAIN_MOCK` | unset / not true |
| `FEATURE_STARS_AUTO_RENEW` | `false` until Go (or preflight `ALLOW_STARS_AUTO_RENEW=1`) |

### Feature flags

| Flag | Prod soft-launch default |
| --- | --- |
| `FEATURE_STARS_AUTO_RENEW` | **`false`** |
| `FEATURE_STARS_REFUND` | `true` |
| `FEATURE_REFERRAL_MILESTONES` | `true` |
| `FEATURE_REFERRAL_VELOCITY_LIMIT` | `true` |
| `FEATURE_DISABLE_VIDEO_EARN` | **`true`** |
| `FEATURE_WEEKLY_LEAGUES` | `true` |
| `FEATURE_BOSS_EVENTS` | `true` |
| `FEATURE_CLANS` | **`false`** until [PR #29](https://github.com/FaiqAli-dot/tapEarn/pull/29) is fixed, reviewed, and merged (`true` only then; preflight hard-fails otherwise unless `ALLOW_FEATURE_CLANS=1`) |

Related tunables (defaults OK): `STARS_REFUND_PROCESSING_STALE_MS`, `SEASON_ROLLOVER_STALE_MS`, `SEASON_ROLLOVER_INTERVAL_MS`, `BOSS_SETTLEMENT_STALE_MS`, `BOSS_SETTLEMENT_INTERVAL_MS`, `REFERRAL_VELOCITY_PER_HOUR=3`, `REFERRAL_VELOCITY_PER_DAY=10`.

### Server / logging / rate limits

| Variable | Prod recommendation | Notes |
| --- | --- | --- |
| `LOG_LEVEL` | `info` | |
| `LOG_FILE_PATH` | `./logs/app.log` | Ensure writable |
| `ENABLE_ANALYTICS` | `false` | |
| `ENABLE_DEBUG_MODE` | `false` | Do not enable in prod |
| `TAP_RATE_LIMIT_MAX` | `120` | Per authenticated user |
| `TAP_RATE_LIMIT_WINDOW_MS` | `60000` | Optional; falls back to general window |
| `RATE_LIMIT_WINDOW_MS` | `900000` | General API window |
| `RATE_LIMIT_MAX_REQUESTS` | `100` | General API max |
| `CORS_ORIGINS` | optional extras | Comma-separated; localhost still in default allowlist |
| `REDIS_URL` | optional / unset | Only if Redis features are wired |
| `PAYMENT_WEBHOOK_SECRET` | Fresh random | Legacy YP referral webhook |

### TON / affiliate-trust (Stars checkout is primary)

| Variable | Prod recommendation | Notes |
| --- | --- | --- |
| `PUBLIC_TON_TREASURY_ADDRESS` | Owner mainnet treasury or empty | Invite + `/terms` |
| `PUBLIC_TONVIEWER_BASE` | default `https://tonviewer.com` | Optional |
| `TON_CONNECT_DOMAIN` | `faiqali-dot.github.io` | Matches Pages host |
| `TON_NETWORK` | `testnet` (tooling) | Live Mini App checkout is Stars |
| `TON_SUBSCRIPTION_AMOUNT` | `0.1` | Testnet tooling only |
| `TON_SUBSCRIPTION_DURATION_DAYS` | `30` | Testnet tooling |
| `TON_TESTNET_TREASURY_ADDRESS` | unset in prod unless testnet ops | |
| `TON_TESTNET_REFERRAL_CONTRACT_ADDRESS` | unset unless testnet ops | |
| `TON_TESTNET_RPC_URL` | `https://testnet.toncenter.com/api/v2` | |
| `TON_TESTNET_FWD_FEE_NANOTON` | optional override | |
| `TONCENTER_API_KEY` | unset or rotated if used | |
| `TON_PAYMENT_SIGNER_PRIVATE_KEY` | **unset** in prod Stars path | Rotate if ever set |
| `TON_PAYMENT_SIGNER_PUBLIC_KEY` | unset unless needed | |
| `TON_DEPLOYER_MNEMONIC` | unset | Testnet scripts only |
| `TON_TREASURY_MNEMONIC` | unset | Testnet scripts only |
| `TON_DEPLOY_SKIP_SMOKE` | unset | |
| `TON_SWEEP_MIN_LEAVE_NANOTON` | unset | |
| `TON_SWEEP_MSG_VALUE_NANOTON` | unset | |

### Frontend (GitHub Pages build)

| Variable | Soft-launch value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://yorza.onrender.com/api` or VPS `https://api.example.com/api` |
| `GITHUB_PAGES` | `true` (workflow) |
| `VITE_TELEGRAM_BOT_USERNAME` | bot username without `@` |
| `VITE_PUBLIC_TON_TREASURY_ADDRESS` | optional mirror |
| `VITE_TON_CONNECT_MANIFEST_URL` | Pages manifest URL |
| `VITE_TON_NETWORK` | `testnet` (tooling hint) |
| `VITE_ENABLE_ANALYTICS` / `VITE_ENABLE_DEBUG_MODE` | `false` |

---

## Pre-deploy & deploy steps

### A. Pre-deploy gates

1. Secret rotation complete (BotFather token + `JWT_SECRET` + Mongo users).
2. Duplicate wallet check via preflight (preferred) or:

   ```bash
   # Load MONGODB_URI from EnvironmentFile / secret store — do NOT paste the URI on the shell line.
   sudo systemd-run --wait --pipe --collect --uid=yorza \
     --property=EnvironmentFile=/etc/yorza/backend.env \
     --working-directory=/opt/yorza/app/backend \
     npm run check-duplicate-wallets
   ```

3. Full preflight (unit `ExecStartPre` or `systemd-run` as above). Soft-launch expects exit `0` only when `NODE_ENV=production` and all hard-fail rules pass.

### B. Index creation verification

After boot, in `mongosh` against the **app** DB (`DB_NAME`):

```javascript
db.users.getIndexes().filter(i => i.name === 'walletAddress_partial_unique')
db.payments.getIndexes().filter(i => i.name === 'telegram_payment_charge_id_unique')
db.seasons.getIndexes()
db.bossevents.getIndexes()
```

### C. BotFather Mini App + commands (**owner**)

Mini App URL: `https://faiqali-dot.github.io/tapEarn/`

```
start - Open YORZA
help - Help and commands
paysupport - Payment and refund help
terms - Terms of use
privacy - Privacy policy
```

### D. Deploy API

**VPS:** as `yorza`, `git fetch && git checkout <release-sha>` → `npm ci --omit=dev` in `backend` → as sudoer `sudo systemctl restart yorza-api`.  
**Render:** deploy from `main` (or pinned release).

### E. Bot polling verification

1. `./scripts/deploy/healthcheck.sh https://<api-host>` → strict auth booleans.
2. `/start` → welcome + Open YORZA.
3. **Single-poller attestation:** no second host/service with the same token (document who owns the poller).

### F. Frontend rebuild + GitHub Pages

1. Confirm workflow `VITE_API_BASE_URL`.
2. **Before any merge to `main`:** snapshot `gh-pages` to a rollback branch (commands in the Launch-Morning Extract §0b).
3. Push to `main` or `workflow_dispatch` on **current** `main` — workflow_dispatch does **not** rebuild an arbitrary older SHA by itself; to roll back Pages you must re-run a workflow from a commit that still has the good frontend (or restore the snapshot branch, Extract §5).
4. Open the Mini App inside Telegram WebView.

### G. Post-deploy health + logs

```bash
./scripts/deploy/healthcheck.sh https://yorza.onrender.com
```

| Host | Log location |
| --- | --- |
| systemd VPS | `journalctl -u yorza-api -f` |
| Render | Dashboard → Logs |
| App file log | `LOG_FILE_PATH` |

### H. Rollback procedure

1. **API (VPS):** checkout last-known-good SHA → `npm ci --omit=dev` → `systemctl restart yorza-api` → healthcheck + `/start`.
2. **API (Render):** redeploy previous successful deploy.
3. **Frontend (GitHub Pages):**
   - Restore the pre-deploy snapshot branch (§F); exact commands are in the Launch-Morning Extract §5.
   - `workflow_dispatch` alone **cannot** target an arbitrary older commit; either re-run the Pages workflow from a good `main` commit (revert/forward-fix on `main`) or restore the snapshot under owner control.
4. Feature kill-switches: `FEATURE_BOSS_EVENTS=false`, `FEATURE_WEEKLY_LEAGUES=false`, keep `FEATURE_STARS_AUTO_RENEW=false`, restart.
5. **Data:** restore from verified encrypted backup using the backup/restore identity; prefer scratch DB first.
6. Record rollback SHAs (API + `gh-pages`), time (UTC), symptom.

---

## Secret-rotation checklist

### What appeared in git history (variable **names** / files only — **no values**)

| Artifact | Evidence (names/paths only) | Action |
| --- | --- | --- |
| `backend/.env` | Early commits (`d37f5be`); removed (`029d8a4`) | Treat keys as potentially exposed |
| Historical key names | `TELEGRAM_BOT_TOKEN`, `JWT_SECRET`, `MONGODB_URI`, `REDIS_URL`, `TON_WALLET_MNEMONIC`, … | Rotate if ever real |
| Admin bootstrap | Hardcoded defaults removed `6d88541` | Rotate any legacy password |
| TON signer / mnemonics | `TON_PAYMENT_SIGNER_PRIVATE_KEY`, `TON_DEPLOYER_MNEMONIC`, `TON_TREASURY_MNEMONIC`, `TONCENTER_API_KEY` | Rotate/discard |

### Where to rotate

| Secret | Rotate at | Verify old is dead |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | BotFather revoke/regenerate | Old `getMe` fails; single poller |
| `JWT_SECRET` | Host env | Old JWTs `401` |
| Mongo app + backup users | Atlas Database Access | Old URI auth fails |
| `ADMIN_PANEL_BOOTSTRAP_*` | Host env once; then panel password | Old password fails |
| `PAYMENT_WEBHOOK_SECRET` | Host env | Old secret rejected |
| `TON_*` keys / mnemonics | Offline regenerate | Old keys useless; move funds (**owner**) |

---

## Helper scripts

| Script | Purpose |
| --- | --- |
| [`scripts/deploy/preflight.sh`](../scripts/deploy/preflight.sh) | Requires `NODE_ENV=production`, `TELEGRAM_BOT_TOKEN`, https `FRONTEND_URL`, non-loopback Mongo (incl. `[::1]`), integer Stars amount; hard-fails unsafe flags / auto-renew / clans / polling off |
| [`scripts/deploy/healthcheck.sh`](../scripts/deploy/healthcheck.sh) | https-only; rejects URL userinfo; requires strict boolean auth fields |
| [`scripts/deploy/test-preflight.sh`](../scripts/deploy/test-preflight.sh) | Offline negative + happy-path cases for `preflight.sh` |
| [`scripts/deploy/README.md`](../scripts/deploy/README.md) | Usage |

---

## Launch-Morning Runbook Extract (2026-12-28, Asia/Dubai)

Self-contained cutover checklist for tomorrow morning. **Secrets stay as `<OWNER_FILL>` — never paste real values into chat, git, or this file.**

### 0. Owner accounts / payment (flag every paid step)

| # | Step | Owner account / payment? |
| --- | --- | --- |
| 0.1 | Choose host: **A) VPS** (~$20–40/mo) **or B) Render** always-on | **Yes — billing** |
| 0.2 | If Render + Atlas IP allowlist: upgrade to **Pro workspace (~$25/mo)** + **Dedicated IP set (~$100/mo)** | **Yes — Pro + IP set** |
| 0.3 | Atlas **M10** (not Flex) for Continuous Backup / optional private endpoint | **Yes — Atlas billing** |
| 0.4 | BotFather: revoke old token; mint **new** `TELEGRAM_BOT_TOKEN` | **Yes — BotFather** |
| 0.5 | Set Mini App URL + bot commands in BotFather | Owner |
| 0.6 | DNS for API hostname (VPS) or Render custom domain (optional) | Owner |
| 0.7 | Legal/licence + terms already reviewed | Owner / legal |

### 0b. Snapshot Pages BEFORE merging anything to `main` (**owner**)

Every push to `main`, including merging this PR, redeploys Pages and replaces `gh-pages` with a single new commit (`force_orphan`). A recorded SHA alone may not be fetchable afterwards, so keep a branch on it:

```bash
# Run from a clone with push access. Does not change the live site.
git fetch origin gh-pages
git rev-parse FETCH_HEAD    # record this SHA
git push origin FETCH_HEAD:refs/heads/gh-pages-rollback-20261228
```

### 1. Host choice steps

**Path A — VPS (recommended if you want a stable egress IP without Render Dedicated IPs)**

1. Provision 2 vCPU / 4 GB Ubuntu (**owner payment**).
2. As sudoer: install `git`, Node 20, Caddy, fail2ban, unattended-upgrades, ufw (see Option A above).
3. Create `yorza` user; clone repo; `npm ci --omit=dev` in `backend`.
4. Write `/etc/yorza/backend.env` (`0600`) from §2 below.
5. Install systemd unit + Caddyfile from §3; `systemctl enable --now yorza-api caddy`.

**Path B — Render**

1. Paid Web Service, root `backend`, build `npm ci --omit=dev`, start `npm start`, health `/health` (**owner payment**).
2. If Atlas allowlist needed: Pro workspace + Dedicated IPs (**owner payment**); paste the three IPs into Atlas Network Access.
3. Paste §2 env into Render Environment; deploy from release SHA on `main` after merge of this PR / launch commit.

### 2. Complete production env (`/etc/yorza/backend.env` or Render Environment)

Copy exactly; replace only `<OWNER_FILL>` placeholders (`preflight.sh` fails if any remain). Leave forbidden vars **unset** (do not set them to empty strings if your host treats empty as set — omit the keys).

```env
NODE_ENV=production
PORT=3001

# --- Secrets (owner fills; never commit) ---
TELEGRAM_BOT_TOKEN=<OWNER_FILL:NEW_ROTATED_BOTFATHER_TOKEN>
TELEGRAM_BOT_USERNAME=YORZAEARNBOT
TELEGRAM_BOT_POLLING=true
JWT_SECRET=<OWNER_FILL:openssl_rand_base64_48>
JWT_EXPIRES_IN=7d
MONGODB_URI=<OWNER_FILL:atlas_app_readWrite_uri>
PAYMENT_WEBHOOK_SECRET=<OWNER_FILL:fresh_random>
ADMIN_TELEGRAM_IDS=<OWNER_FILL:comma_separated_numeric_ids>
# First boot only — omit after AdminPanelUser exists:
ADMIN_PANEL_BOOTSTRAP_USERNAME=<OWNER_FILL:unique_username_ge_12_chars>
ADMIN_PANEL_BOOTSTRAP_PASSWORD=<OWNER_FILL:strong_password_ge_12_chars>

# --- Public / product ---
FRONTEND_URL=https://faiqali-dot.github.io/tapEarn/
STARS_SUBSCRIPTION_AMOUNT=100
CORS_ORIGINS=https://faiqali-dot.github.io
PUBLIC_TON_TREASURY_ADDRESS=<OWNER_FILL_or_leave_empty>
TON_CONNECT_DOMAIN=faiqali-dot.github.io
LOG_LEVEL=info
LOG_FILE_PATH=./logs/app.log
ENABLE_ANALYTICS=false
ENABLE_DEBUG_MODE=false
TAP_RATE_LIMIT_MAX=120
TAP_RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# --- Feature gates (launch morning) ---
FEATURE_STARS_AUTO_RENEW=false
FEATURE_STARS_REFUND=true
FEATURE_REFERRAL_MILESTONES=true
FEATURE_REFERRAL_VELOCITY_LIMIT=true
REFERRAL_VELOCITY_PER_HOUR=3
REFERRAL_VELOCITY_PER_DAY=10
FEATURE_DISABLE_VIDEO_EARN=true
FEATURE_WEEKLY_LEAGUES=true
FEATURE_BOSS_EVENTS=true
FEATURE_CLANS=false

# --- Must remain UNSET (omit keys): ---
# ALLOW_DEV_AUTH
# USE_MEMORY_MONGO
# TON_CHAIN_MOCK
# BOT_TOKEN   (alias does not count — only TELEGRAM_BOT_TOKEN)
```

**Frontend / Pages (CI, not backend.env):**

| Gate | Exact action |
| --- | --- |
| `VITE_API_BASE_URL` | Set in `.github/workflows/deploy-github-pages.yml` (or workflow `env`) to `https://<PRODUCTION_API_HOST>/api` |
| Rebuild + redeploy | Push/workflow_dispatch so `gh-pages` publishes the new bundle |
| Snapshot | Do §0b **before** any merge to `main` |

### 3. systemd + TLS + Mongo pre-cutover

**systemd** — `/etc/systemd/system/yorza-api.service` (VPS only):

```ini
[Unit]
Description=YORZA API + Telegram bot
After=network.target

[Service]
Type=simple
User=yorza
Group=yorza
WorkingDirectory=/opt/yorza/app/backend
EnvironmentFile=/etc/yorza/backend.env
Environment=NODE_ENV=production
# Preflight sees the same EnvironmentFile vars via the unit environment.
ExecStartPre=/opt/yorza/app/scripts/deploy/preflight.sh
# Wallet check talks to Mongo; keep it on. For emergencies only:
# Environment=SKIP_WALLET_CHECK=1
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
sudo systemctl daemon-reload
sudo systemctl enable --now yorza-api
```

**Caddy** (preferred):

```caddy
api.example.com {
  encode gzip
  reverse_proxy 127.0.0.1:3001
}
```

**Nginx + certbot** alternative: proxy to `127.0.0.1:3001`, then `sudo certbot --nginx -d api.example.com`.

**Mongo:**

1. Atlas M10 (or self-hosted); app user `readWrite` on `DB_NAME`; separate backup/restore user.
2. Network Access: VPS egress **or** Render Dedicated IPs (not `0.0.0.0/0`).
3. Pre-cutover duplicate-wallet check (exit 0 required):

```bash
sudo systemd-run --wait --pipe --collect --uid=yorza \
  --property=EnvironmentFile=/etc/yorza/backend.env \
  --working-directory=/opt/yorza/app/backend \
  npm run check-duplicate-wallets
```

4. Initial encrypted backup + restore drill into `${DB_NAME}_restore_test` (see Backup/Restore sections). Set `ARCHIVE_BASENAME` explicitly on restore under `set -u`. Adapt **rclone PLACEHOLDER** lines to your remote.

### 4. Preflight + healthcheck (exact)

```bash
# Preflight via the same EnvironmentFile the unit uses
sudo systemd-run --wait --pipe --collect --uid=yorza \
  --property=EnvironmentFile=/etc/yorza/backend.env \
  --property=Environment=NODE_ENV=production \
  --working-directory=/opt/yorza/app \
  /opt/yorza/app/scripts/deploy/preflight.sh

# After API is up (replace host):
./scripts/deploy/healthcheck.sh https://<PRODUCTION_API_HOST>
# Expect: OK … botTokenConfigured=true; devAuthEnabled=false
# Equivalent probe:
# curl -fsS https://<PRODUCTION_API_HOST>/health
# → "status":"ok", auth.botTokenConfigured true, auth.devAuthEnabled false
```

**Render** (no systemd). In the service's Render Shell, where the env is already injected, after this PR is on `main`:

```bash
npm run check-duplicate-wallets   # from the backend root; exit 0 required
git clone --depth 1 https://github.com/FaiqAli-dot/tapEarn.git /tmp/yorza-preflight
SKIP_WALLET_CHECK=1 /tmp/yorza-preflight/scripts/deploy/preflight.sh
```

Also: Telegram `/start` works; **single poller** only (no laptop/`TELEGRAM_BOT_POLLING` second process).

### 5. Exact rollback

1. **Backend (VPS):**  
   `sudo -u yorza bash -lc 'cd /opt/yorza/app && git fetch && git checkout <LAST_GOOD_SHA> && cd backend && npm ci --omit=dev'`  
   → `sudo systemctl restart yorza-api` → re-run healthcheck + `/start`.
   `<LAST_GOOD_SHA>` must include `scripts/deploy/` (this PR's merge or later); otherwise `ExecStartPre` cannot find `preflight.sh` and the unit will not start.
2. **Backend (Render):** Dashboard → redeploy previous successful deploy / prior commit.
3. **GitHub Pages (owner; force-pushes `gh-pages` only):** restore the §0b snapshot:

```bash
git fetch origin gh-pages-rollback-20261228
git push --force origin FETCH_HEAD:refs/heads/gh-pages
```

   The next push to `main` overwrites this, so revert the bad commit on `main` as well. The restored bundle calls the API URL it was built with (today `https://yorza.onrender.com/api`), so that API must be running. If you moved to a VPS, stop its bot before restarting Render's: one poller only.
4. Kill-switches if needed: keep `FEATURE_STARS_AUTO_RENEW=false`, `FEATURE_CLANS=false`; optionally `FEATURE_BOSS_EVENTS=false` / `FEATURE_WEEKLY_LEAGUES=false` + restart.
5. Data: restore verified encrypted backup via backup/restore user into scratch first.

---

## Related docs

- Soft-launch QA: [`docs/SOFT_LAUNCH_CHECKLIST.md`](./SOFT_LAUNCH_CHECKLIST.md)
- Local development: [`documents/LOCAL_DEV.md`](../documents/LOCAL_DEV.md)
- Backend README: [`backend/README.md`](../backend/README.md)
