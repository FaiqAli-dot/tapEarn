#!/usr/bin/env bash
# YORZA API health probe — read-only. Never prints secrets.
#
# Usage:
#   ./scripts/deploy/healthcheck.sh https://yorza.onrender.com
#   ./scripts/deploy/healthcheck.sh https://yorza.onrender.com/health
#   HEALTH_URL=https://yorza.onrender.com/health ./scripts/deploy/healthcheck.sh
#
set -euo pipefail

TARGET="${1:-${HEALTH_URL:-}}"
if [[ -z "$TARGET" ]]; then
  printf 'ERROR: pass a base URL or /health URL, or set HEALTH_URL\n' >&2
  printf 'Usage: %s https://yorza.onrender.com\n' "$0" >&2
  exit 2
fi

# Normalize to .../health
if [[ "$TARGET" != */health && "$TARGET" != */health/ ]]; then
  TARGET="${TARGET%/}/health"
fi

# Basic URL shape check (no credential sniffing beyond rejecting userinfo).
if [[ "$TARGET" == *"://*@"* ]]; then
  printf 'ERROR: refuse URLs with embedded userinfo (credentials)\n' >&2
  exit 2
fi

if ! command -v curl >/dev/null 2>&1; then
  printf 'ERROR: curl is required\n' >&2
  exit 2
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

HTTP_CODE="$(curl -fsS -o "$TMP" -w '%{http_code}' --connect-timeout 10 --max-time 30 "$TARGET" || true)"

if [[ "$HTTP_CODE" != "200" ]]; then
  printf 'ERROR: health HTTP %s for %s\n' "${HTTP_CODE:-000}" "$TARGET" >&2
  exit 1
fi

# Prefer python for JSON; fall back to grep if unavailable.
assert_ok() {
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$TMP" <<'PY'
import json, sys
path = sys.argv[1]
with open(path, encoding="utf-8") as f:
    data = json.load(f)
status = data.get("status")
if status != "ok":
    raise SystemExit(f"status={status!r}, expected 'ok'")
auth = data.get("auth") or {}
# Soft warnings only — do not fail soft-launch health on these alone.
if auth.get("devAuthEnabled") is True:
    print("WARN: auth.devAuthEnabled is true (must be false in production)", file=sys.stderr)
if auth.get("botTokenConfigured") is False:
    print("WARN: auth.botTokenConfigured is false (bot will not poll)", file=sys.stderr)
print("OK: health status=ok")
PY
  else
    if ! grep -q '"status"[[:space:]]*:[[:space:]]*"ok"' "$TMP"; then
      printf 'ERROR: response missing status ok\n' >&2
      exit 1
    fi
    printf 'OK: health status=ok (grep fallback)\n'
  fi
}

assert_ok
exit 0
