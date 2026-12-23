#!/usr/bin/env bash
# YORZA API health probe — read-only. Never prints secrets.
#
# Hard-fails when /health reports unsafe production signals:
#   - status != ok
#   - auth.devAuthEnabled == true
#   - auth.botTokenConfigured == false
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
    raise SystemExit(f"ERROR: status={status!r}, expected 'ok'")
auth = data.get("auth") or {}
errors = []
if auth.get("devAuthEnabled") is True:
    errors.append("auth.devAuthEnabled is true (forbidden in production)")
if auth.get("botTokenConfigured") is False:
    errors.append("auth.botTokenConfigured is false (bot will not poll)")
if errors:
    for e in errors:
        print(f"ERROR: {e}", file=sys.stderr)
    raise SystemExit(1)
print("OK: health status=ok; bot configured; devAuth disabled")
PY
  else
    if ! grep -q '"status"[[:space:]]*:[[:space:]]*"ok"' "$TMP"; then
      printf 'ERROR: response missing status ok\n' >&2
      exit 1
    fi
    if grep -q '"devAuthEnabled"[[:space:]]*:[[:space:]]*true' "$TMP"; then
      printf 'ERROR: auth.devAuthEnabled is true (forbidden in production)\n' >&2
      exit 1
    fi
    if grep -q '"botTokenConfigured"[[:space:]]*:[[:space:]]*false' "$TMP"; then
      printf 'ERROR: auth.botTokenConfigured is false (bot will not poll)\n' >&2
      exit 1
    fi
    printf 'OK: health status=ok (grep fallback)\n'
  fi
}

assert_ok
exit 0
