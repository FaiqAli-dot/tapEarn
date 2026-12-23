#!/usr/bin/env bash
# YORZA deploy preflight — read-only checks. Never prints secret values.
#
# Intended for production / soft-launch deploy gates. Hard-fails (exit 1) on
# missing required env, weak JWT_SECRET, missing bot token, or unsafe flags.
#
# Usage (from repo root):
#   set -a; source /path/to/backend.env; set +a   # load secrets (do not commit)
#   export HEALTH_URL=https://host/health        # optional
#   ./scripts/deploy/preflight.sh
#
# Env knobs:
#   SKIP_WALLET_CHECK=1   skip check-duplicate-wallets (not recommended)
#   SKIP_HEALTH=1         skip optional health probe even if HEALTH_URL is set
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

require_set() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    fail "required env var unset or empty: ${name}"
    return 1
  fi
  ok "env present: ${name}"
}

# Placeholder / weak JWT values that must never ship to production.
is_weak_jwt_secret() {
  local s="${1:-}"
  local lower
  lower="$(printf '%s' "$s" | tr '[:upper:]' '[:lower:]')"

  if [[ -z "$s" ]]; then
    return 0
  fi

  # Known placeholders from env.example / docs / local templates.
  case "$lower" in
    change-me-to-a-long-random-string|change-me-local-only|change-me|changeme| \
    local-dev-jwt-secret-not-for-production|secret|password|jwt_secret| \
    your-secret|your_jwt_secret|todo|replace-me|replace_me)
      return 0
      ;;
  esac

  # Too short for production (openssl rand -base64 48 is ~64 chars).
  if [[ ${#s} -lt 32 ]]; then
    return 0
  fi

  return 1
}

info "YORZA preflight (repo: ${ROOT})"

# --- Required production env (presence only — values never echoed) ---
for var in MONGODB_URI JWT_SECRET FRONTEND_URL STARS_SUBSCRIPTION_AMOUNT; do
  require_set "$var" || true
done

# Bot token: accept TELEGRAM_BOT_TOKEN or BOT_TOKEN; both empty → hard-fail.
BOT_VAL="${TELEGRAM_BOT_TOKEN:-${BOT_TOKEN:-}}"
if [[ -z "$BOT_VAL" ]]; then
  fail "required bot token unset or empty: set TELEGRAM_BOT_TOKEN (or BOT_TOKEN)"
elif [[ "$BOT_VAL" == "your_bot_token_here" || "$BOT_VAL" == "change-me" || "$BOT_VAL" == "changeme" ]]; then
  fail "TELEGRAM_BOT_TOKEN/BOT_TOKEN looks like a placeholder — use a real BotFather token"
else
  if [[ -n "${TELEGRAM_BOT_TOKEN:-}" ]]; then
    ok "env present: TELEGRAM_BOT_TOKEN"
  else
    ok "env present: BOT_TOKEN (alias for TELEGRAM_BOT_TOKEN)"
  fi
fi

# --- JWT strength ---
if [[ -n "${JWT_SECRET:-}" ]]; then
  if is_weak_jwt_secret "$JWT_SECRET"; then
    fail "JWT_SECRET is missing, placeholder, or too short (<32 chars) — generate with: openssl rand -base64 48"
  else
    ok "JWT_SECRET looks non-placeholder and length>=32"
  fi
fi

# --- Unsafe flags: always hard-fail (deploy preflight is production-oriented) ---
for bad in ALLOW_DEV_AUTH USE_MEMORY_MONGO TON_CHAIN_MOCK; do
  val="${!bad:-}"
  val_lc="$(printf '%s' "$val" | tr '[:upper:]' '[:lower:]')"
  if [[ "$val_lc" == "true" || "$val_lc" == "1" || "$val_lc" == "yes" ]]; then
    fail "${bad}=${val} is forbidden for production deploy (must be unset or false)"
  fi
done

# Soft reminders for feature flags (informational only).
info "Feature flag reminders (unset → code defaults in featureFlags.js):"
info "  FEATURE_STARS_AUTO_RENEW should be false until on-device renewal QA"
info "  FEATURE_DISABLE_VIDEO_EARN should be true for soft-launch"
info "  FEATURE_WEEKLY_LEAGUES / FEATURE_BOSS_EVENTS / FEATURE_STARS_REFUND typically true"

if [[ "${STARS_SUBSCRIPTION_AMOUNT:-}" != "" && "${STARS_SUBSCRIPTION_AMOUNT}" != "100" ]]; then
  info "STARS_SUBSCRIPTION_AMOUNT is set but not 100 (soft-launch expects 100)"
fi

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
    red "healthcheck failed for HEALTH_URL"
    exit 1
  fi
elif [[ -z "${HEALTH_URL:-}" ]]; then
  info "HEALTH_URL unset — skip live health probe (run healthcheck.sh after deploy)"
fi

ok "preflight complete"
exit 0
