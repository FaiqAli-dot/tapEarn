#!/usr/bin/env bash
# YORZA deploy preflight — read-only checks. Never prints secret values.
#
# Production / soft-launch gate. Hard-fails (exit 1) unless the environment is
# safe to boot as NODE_ENV=production with bot polling enabled.
#
# Usage (from repo root — prefer systemd EnvironmentFile over interactive source):
#   # as root/systemd: EnvironmentFile=/etc/yorza/backend.env already loaded into the unit
#   # for a manual check as an operator with the file already exported into the shell:
#   SKIP_WALLET_CHECK=1 ./scripts/deploy/preflight.sh
#
# Env knobs:
#   SKIP_WALLET_CHECK=1              skip check-duplicate-wallets (not recommended)
#   SKIP_HEALTH=1                    skip optional health probe even if HEALTH_URL is set
#   ALLOW_STARS_AUTO_RENEW=1         permit FEATURE_STARS_AUTO_RENEW=true (owner override;
#                                    soft-launch default is hard-fail)
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

red() { printf 'ERROR: %s\n' "$*" >&2; }
ok() { printf 'OK: %s\n' "$*"; }
info() { printf 'INFO: %s\n' "$*"; }

FAILED=0

fail() {
  red "$1"
  FAILED=1
}

is_truthy() {
  local v
  v="$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
  [[ "$v" == "true" || "$v" == "1" || "$v" == "yes" ]]
}

is_falsey() {
  local v
  v="$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
  [[ "$v" == "false" || "$v" == "0" || "$v" == "no" ]]
}

trim() {
  # strip leading/trailing whitespace without echoing secrets beyond caller scope
  local s="${1-}"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

require_set() {
  local name="$1"
  local val
  val="$(trim "${!name-}")"
  if [[ -z "$val" ]]; then
    fail "required env var unset or empty/whitespace: ${name}"
    return 1
  fi
  ok "env present: ${name}"
}

is_weak_secret() {
  # return 0 if weak/placeholder
  local s
  s="$(trim "${1-}")"
  local lower
  lower="$(printf '%s' "$s" | tr '[:upper:]' '[:lower:]')"

  if [[ -z "$s" ]]; then
    return 0
  fi
  # whitespace-only already trimmed to empty above

  case "$lower" in
    change-me-to-a-long-random-string|change-me-local-only|change-me|changeme| \
    change_me_before_boot|change-me-before-boot|change_me| \
    local-dev-jwt-secret-not-for-production|secret|password|jwt_secret| \
    your-secret|your_jwt_secret|todo|replace-me|replace_me|admin|administrator| \
    change-me-payment-webhook-secret)
      return 0
      ;;
  esac

  if [[ ${#s} -lt 32 ]]; then
    return 0
  fi

  return 1
}

is_weak_bootstrap_password() {
  local s
  s="$(trim "${1-}")"
  local lower
  lower="$(printf '%s' "$s" | tr '[:upper:]' '[:lower:]')"
  if [[ -z "$s" ]]; then
    return 0
  fi
  case "$lower" in
    change_me_before_boot|change-me-before-boot|change-me|changeme|change_me| \
    password|admin|administrator|secret|123456|12345678|yorza|tapearn)
      return 0
      ;;
  esac
  if [[ ${#s} -lt 12 ]]; then
    return 0
  fi
  return 1
}

# Classify every host in the URL held by env var $1: ok | loopback | invalid.
# Uses Node's URL parser so equivalent spellings ([0::1], 127.1, localhost.) are
# normalized. The value is read from the environment, never argv, and never printed.
# Anything unparseable is "invalid", so callers fail closed.
classify_url_hosts() {
  URL_VAR="$1" node -e '
    const net = require("net");
    const raw = (process.env[process.env.URL_VAR] || "").trim();
    const blocked = new net.BlockList();
    blocked.addSubnet("127.0.0.0", 8, "ipv4");
    blocked.addSubnet("0.0.0.0", 8, "ipv4");
    blocked.addAddress("::1", "ipv6");
    blocked.addAddress("::", "ipv6");
    blocked.addSubnet("::ffff:127.0.0.0", 104, "ipv6");
    blocked.addSubnet("::ffff:0.0.0.0", 104, "ipv6");
    let result = "ok";
    try {
      const authority = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[\/?#]/)[0];
      for (const entry of authority.slice(authority.lastIndexOf("@") + 1).split(",")) {
        if (!entry) throw new Error("empty host");
        const host = new URL("https://" + entry).hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
        const family = net.isIP(host);
        if (host === "localhost" || host.endsWith(".localhost") ||
            (family && blocked.check(host, family === 6 ? "ipv6" : "ipv4"))) result = "loopback";
      }
    } catch { result = "invalid"; }
    process.stdout.write(result);
  ' 2>/dev/null || printf 'invalid'
}

info "YORZA preflight (repo: ${ROOT})"

# --- NODE_ENV must be production ---
NODE_ENV_TRIM="$(trim "${NODE_ENV-}")"
if [[ "$NODE_ENV_TRIM" != "production" ]]; then
  fail "NODE_ENV must be 'production' for deploy preflight (got '${NODE_ENV_TRIM:-<unset>}')"
else
  ok "NODE_ENV=production"
fi

# --- Unfilled runbook placeholders (names only) ---
while IFS= read -r name; do
  if [[ "${!name-}" == *"<OWNER_FILL"* ]]; then
    fail "${name} still contains an <OWNER_FILL> placeholder"
  fi
done < <(compgen -e)

# --- Required names ---
for var in MONGODB_URI JWT_SECRET FRONTEND_URL STARS_SUBSCRIPTION_AMOUNT TELEGRAM_BOT_TOKEN; do
  require_set "$var" || true
done

# Reject BOT_TOKEN-only setups — the app and /health only read TELEGRAM_BOT_TOKEN.
if [[ -z "$(trim "${TELEGRAM_BOT_TOKEN-}")" && -n "$(trim "${BOT_TOKEN-}")" ]]; then
  fail "BOT_TOKEN is set but TELEGRAM_BOT_TOKEN is empty — the bot only reads TELEGRAM_BOT_TOKEN; rename the var"
fi
if [[ -n "$(trim "${BOT_TOKEN-}")" && "$(trim "${BOT_TOKEN-}")" != "$(trim "${TELEGRAM_BOT_TOKEN-}")" ]]; then
  info "BOT_TOKEN is set but ignored by the app; only TELEGRAM_BOT_TOKEN is used"
fi

TOKEN_TRIM="$(trim "${TELEGRAM_BOT_TOKEN-}")"
if [[ -n "$TOKEN_TRIM" ]]; then
  case "$TOKEN_TRIM" in
    your_bot_token_here|change-me|changeme|todo|replace-me)
      fail "TELEGRAM_BOT_TOKEN looks like a placeholder — use a real BotFather token"
      ;;
  esac
fi

# --- JWT strength (whitespace-only / placeholder / short) ---
if [[ -n "$(trim "${JWT_SECRET-}")" ]]; then
  if is_weak_secret "$JWT_SECRET"; then
    fail "JWT_SECRET is missing, whitespace-only, placeholder, or too short (<32 chars) — generate with: openssl rand -base64 48"
  else
    ok "JWT_SECRET looks non-placeholder and length>=32"
  fi
fi

# --- Admin bootstrap if present ---
if [[ -n "$(trim "${ADMIN_PANEL_BOOTSTRAP_USERNAME-}")" || -n "$(trim "${ADMIN_PANEL_BOOTSTRAP_PASSWORD-}")" ]]; then
  if [[ -z "$(trim "${ADMIN_PANEL_BOOTSTRAP_USERNAME-}")" || -z "$(trim "${ADMIN_PANEL_BOOTSTRAP_PASSWORD-}")" ]]; then
    fail "ADMIN_PANEL_BOOTSTRAP_USERNAME and ADMIN_PANEL_BOOTSTRAP_PASSWORD must both be set or both omitted"
  elif is_weak_bootstrap_password "$ADMIN_PANEL_BOOTSTRAP_USERNAME" || is_weak_bootstrap_password "$ADMIN_PANEL_BOOTSTRAP_PASSWORD"; then
    fail "ADMIN_PANEL_BOOTSTRAP_* looks weak/placeholder — use a strong unique username/password (password >=12 chars), then omit after seed"
  else
    ok "ADMIN_PANEL_BOOTSTRAP_* present and not a known placeholder"
  fi
fi

# --- FRONTEND_URL: https, non-loopback (incl. IPv6 [::1] / ::1) ---
FRONTEND_TRIM="$(trim "${FRONTEND_URL-}")"
if [[ -n "$FRONTEND_TRIM" ]]; then
  if [[ "$FRONTEND_TRIM" != https://* ]]; then
    fail "FRONTEND_URL must use https:// (got a non-https value)"
  elif [[ "$FRONTEND_TRIM" =~ ^https://[^/]*@ ]]; then
    fail "FRONTEND_URL must not embed credentials (userinfo)"
  else
    case "$(classify_url_hosts FRONTEND_URL)" in
      ok) ok "FRONTEND_URL is https and non-loopback" ;;
      loopback) fail "FRONTEND_URL must not point at localhost/loopback (incl. [::1] / ::1) in production" ;;
      *) fail "FRONTEND_URL host could not be parsed" ;;
    esac
  fi
fi

# --- MONGODB_URI: non-loopback (incl. IPv6 [::1] / ::1) ---
MONGO_TRIM="$(trim "${MONGODB_URI-}")"
if [[ -n "$MONGO_TRIM" ]]; then
  case "$MONGO_TRIM" in
    mongodb://*|mongodb+srv://*)
      case "$(classify_url_hosts MONGODB_URI)" in
        ok) ok "MONGODB_URI scheme OK and all hosts are non-loopback" ;;
        loopback) fail "MONGODB_URI must not target localhost/loopback (incl. [::1] / ::1) in production" ;;
        *) fail "MONGODB_URI host could not be parsed (value not shown)" ;;
      esac
      ;;
    *)
      fail "MONGODB_URI must start with mongodb:// or mongodb+srv://"
      ;;
  esac
fi

# --- STARS_SUBSCRIPTION_AMOUNT: strict positive integer ---
STARS_TRIM="$(trim "${STARS_SUBSCRIPTION_AMOUNT-}")"
if [[ -n "$STARS_TRIM" ]]; then
  if [[ ! "$STARS_TRIM" =~ ^[1-9][0-9]*$ ]]; then
    fail "STARS_SUBSCRIPTION_AMOUNT must be a strict positive integer (got a non-integer or non-positive value)"
  else
    ok "STARS_SUBSCRIPTION_AMOUNT is a positive integer"
    if [[ "$STARS_TRIM" != "100" ]]; then
      info "STARS_SUBSCRIPTION_AMOUNT is not 100 (soft-launch product price is 100 Stars)"
    fi
  fi
fi

# --- Bot polling must not be disabled ---
if is_falsey "${TELEGRAM_BOT_POLLING-}"; then
  fail "TELEGRAM_BOT_POLLING=false is forbidden for the soft-launch/API+bot deploy path (bot would silently no-op)"
else
  ok "TELEGRAM_BOT_POLLING is not false (polling enabled in production by default)"
fi

# --- Unsafe boot flags ---
for bad in ALLOW_DEV_AUTH USE_MEMORY_MONGO TON_CHAIN_MOCK; do
  if is_truthy "${!bad-}"; then
    fail "${bad}=${!bad} is forbidden for production deploy (must be unset or false)"
  fi
done

# --- FEATURE_STARS_AUTO_RENEW: hard-fail unless explicit override ---
if is_truthy "${FEATURE_STARS_AUTO_RENEW-}"; then
  if [[ "${ALLOW_STARS_AUTO_RENEW:-}" == "1" ]]; then
    info "FEATURE_STARS_AUTO_RENEW=true allowed via ALLOW_STARS_AUTO_RENEW=1 (owner override)"
  else
    fail "FEATURE_STARS_AUTO_RENEW=true is forbidden for soft-launch preflight (pass ALLOW_STARS_AUTO_RENEW=1 only after on-device Go)"
  fi
else
  ok "FEATURE_STARS_AUTO_RENEW is not true"
fi

# --- FEATURE_CLANS: keep false until PR #29 is fixed, reviewed, and merged ---
if is_truthy "${FEATURE_CLANS-}"; then
  if [[ "${ALLOW_FEATURE_CLANS:-}" == "1" ]]; then
    info "FEATURE_CLANS=true allowed via ALLOW_FEATURE_CLANS=1 (only after PR #29 merge)"
  else
    fail "FEATURE_CLANS=true is forbidden until PR #29 is fixed/reviewed/merged (or pass ALLOW_FEATURE_CLANS=1)"
  fi
else
  ok "FEATURE_CLANS is not true (launch default false)"
fi

info "Feature flag reminders (unset → code defaults in featureFlags.js):"
info "  FEATURE_DISABLE_VIDEO_EARN should be true for soft-launch"
info "  FEATURE_WEEKLY_LEAGUES / FEATURE_BOSS_EVENTS / FEATURE_STARS_REFUND typically true"
info "  FEATURE_CLANS should stay false until PR #29 lands"

if [[ "$FAILED" -ne 0 ]]; then
  red "preflight env checks failed"
  exit 1
fi

if [[ "${SKIP_WALLET_CHECK:-}" == "1" ]]; then
  info "SKIP_WALLET_CHECK=1 — skipping check-duplicate-wallets"
else
  info "Running check-duplicate-wallets (exit 0 required before wallet partial unique index)"
  if ! npm run check-duplicate-wallets --prefix backend; then
    red "check-duplicate-wallets failed — resolve duplicates before deploy"
    exit 1
  fi
  ok "check-duplicate-wallets passed"
fi

if [[ "${SKIP_HEALTH:-}" != "1" && -n "${HEALTH_URL:-}" ]]; then
  info "Probing HEALTH_URL"
  if ! "$ROOT/scripts/deploy/healthcheck.sh" "$HEALTH_URL"; then
    red "healthcheck failed"
    exit 1
  fi
elif [[ -z "${HEALTH_URL:-}" ]]; then
  info "HEALTH_URL unset — skip live health probe (run healthcheck.sh after deploy)"
fi

ok "preflight complete"
exit 0
