#!/usr/bin/env bash
# YORZA deploy preflight — read-only checks. Never prints secret values.
#
# Usage (from repo root):
#   set -a; source /path/to/backend.env; set +a   # optional
#   export MONGODB_URI=...                       # required for wallet check
#   export HEALTH_URL=https://host/health        # optional
#   ./scripts/deploy/preflight.sh
#
# Env knobs:
#   REQUIRE_BOT_TOKEN=1   also require TELEGRAM_BOT_TOKEN to be set
#   SKIP_WALLET_CHECK=1   skip check-duplicate-wallets (not recommended)
#   SKIP_HEALTH=1         skip optional health probe even if HEALTH_URL is set
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

red() { printf 'ERROR: %s\n' "$*" >&2; }
ok() { printf 'OK: %s\n' "$*"; }
info() { printf 'INFO: %s\n' "$*"; }

require_set() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    red "required env var unset or empty: ${name}"
    return 1
  fi
  ok "env present: ${name}"
}

info "YORZA preflight (repo: ${ROOT})"

FAILED=0

# Core production-bound names (presence only — values never echoed).
for var in MONGODB_URI JWT_SECRET FRONTEND_URL; do
  require_set "$var" || FAILED=1
done

if [[ "${REQUIRE_BOT_TOKEN:-}" == "1" ]]; then
  require_set TELEGRAM_BOT_TOKEN || FAILED=1
fi

# Soft reminders for feature flags (do not fail if unset — code defaults apply).
info "Feature flag reminders (unset → code defaults in featureFlags.js):"
info "  FEATURE_STARS_AUTO_RENEW should be false until on-device renewal QA"
info "  FEATURE_DISABLE_VIDEO_EARN should be true for soft-launch"
info "  FEATURE_WEEKLY_LEAGUES / FEATURE_BOSS_EVENTS / FEATURE_STARS_REFUND typically true"

# Refuse obvious unsafe combos if someone exported them into this shell.
if [[ "${NODE_ENV:-}" == "production" ]]; then
  for bad in ALLOW_DEV_AUTH USE_MEMORY_MONGO TON_CHAIN_MOCK; do
    if [[ "${!bad:-}" == "true" ]]; then
      red "${bad}=true is forbidden when NODE_ENV=production"
      FAILED=1
    fi
  done
fi

if [[ "${STARS_SUBSCRIPTION_AMOUNT:-}" != "" && "${STARS_SUBSCRIPTION_AMOUNT}" != "100" ]]; then
  info "STARS_SUBSCRIPTION_AMOUNT=${STARS_SUBSCRIPTION_AMOUNT} (soft-launch expects 100)"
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
  info "Probing HEALTH_URL (value not printed beyond host path check)"
  if ! "$ROOT/scripts/deploy/healthcheck.sh" "$HEALTH_URL"; then
    red "healthcheck failed for HEALTH_URL"
    exit 1
  fi
elif [[ -z "${HEALTH_URL:-}" ]]; then
  info "HEALTH_URL unset — skip live health probe (run healthcheck.sh after deploy)"
fi

ok "preflight complete"
exit 0
