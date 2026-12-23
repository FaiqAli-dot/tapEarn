#!/usr/bin/env bash
# YORZA API health probe — read-only. Never prints secrets.
#
# Hard-fails unless /health returns:
#   status === "ok"
#   auth.devAuthEnabled === false   (strict boolean)
#   auth.botTokenConfigured === true (strict boolean)
#
# Also: https only; reject/redact URL userinfo; curl -- before the URL.
#
# Usage:
#   ./scripts/deploy/healthcheck.sh https://yorza.onrender.com
#   ./scripts/deploy/healthcheck.sh https://yorza.onrender.com/health
#   HEALTH_URL=https://yorza.onrender.com/health ./scripts/deploy/healthcheck.sh
#
set -euo pipefail

redact_url() {
  # Strip userinfo (user:pass@) before any log/error output.
  local u="${1-}"
  if [[ "$u" =~ ^(https://)([^/@]+)@(.+)$ ]]; then
    printf '%s***@%s' "${BASH_REMATCH[1]}" "${BASH_REMATCH[3]}"
  elif [[ "$u" =~ ^(http://)([^/@]+)@(.+)$ ]]; then
    printf '%s***@%s' "${BASH_REMATCH[1]}" "${BASH_REMATCH[3]}"
  else
    printf '%s' "$u"
  fi
}

TARGET="${1:-${HEALTH_URL:-}}"
if [[ -z "$TARGET" ]]; then
  printf 'ERROR: pass a base URL or /health URL, or set HEALTH_URL\n' >&2
  printf 'Usage: %s https://yorza.onrender.com\n' "$0" >&2
  exit 2
fi

SAFE_TARGET="$(redact_url "$TARGET")"

# https only (before normalizing path).
case "$TARGET" in
  https://*)
    ;;
  http://*)
    printf 'ERROR: health URL must use https:// (refusing http)\n' >&2
    exit 2
    ;;
  *)
    printf 'ERROR: health URL must start with https://\n' >&2
    exit 2
    ;;
esac

# Reject embedded credentials (userinfo). Match scheme://userinfo@host…
if [[ "$TARGET" =~ ^https://[^/]*@ ]]; then
  printf 'ERROR: refuse URLs with embedded userinfo (credentials); use a clean https host\n' >&2
  exit 2
fi

# Normalize to .../health
if [[ "$TARGET" != */health && "$TARGET" != */health/ ]]; then
  TARGET="${TARGET%/}/health"
  SAFE_TARGET="$(redact_url "$TARGET")"
fi

if ! command -v curl >/dev/null 2>&1; then
  printf 'ERROR: curl is required\n' >&2
  exit 2
fi

if ! command -v python3 >/dev/null 2>&1; then
  printf 'ERROR: python3 is required for strict JSON auth checks\n' >&2
  exit 2
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

# -- prevents URL being parsed as curl options; never log unredacted TARGET.
HTTP_CODE="$(curl -fsS -o "$TMP" -w '%{http_code}' --connect-timeout 10 --max-time 30 -- "$TARGET" || true)"

if [[ "$HTTP_CODE" != "200" ]]; then
  printf 'ERROR: health HTTP %s for %s\n' "${HTTP_CODE:-000}" "$SAFE_TARGET" >&2
  exit 1
fi

python3 - "$TMP" <<'PY'
import json, sys

path = sys.argv[1]
with open(path, encoding="utf-8") as f:
    data = json.load(f)

status = data.get("status")
if status != "ok":
    raise SystemExit(f"ERROR: status={status!r}, expected 'ok'")

auth = data.get("auth")
if not isinstance(auth, dict):
    raise SystemExit(
        "ERROR: auth object missing or not an object "
        "(require auth.devAuthEnabled===false and auth.botTokenConfigured===true)"
    )

dev = auth.get("devAuthEnabled")
bot = auth.get("botTokenConfigured")

errors = []
if dev is not False:
    errors.append(
        f"auth.devAuthEnabled must be boolean false (got {dev!r})"
    )
if bot is not True:
    errors.append(
        f"auth.botTokenConfigured must be boolean true (got {bot!r})"
    )

if errors:
    for e in errors:
        print(f"ERROR: {e}", file=sys.stderr)
    raise SystemExit(1)

print("OK: health status=ok; botTokenConfigured=true; devAuthEnabled=false")
PY

exit 0
