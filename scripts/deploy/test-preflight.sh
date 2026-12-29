#!/usr/bin/env bash
# Offline dry-run cases for preflight.sh. Fake values only; no network or database.
# Usage: ./scripts/deploy/test-preflight.sh
set -uo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PASS=0
BAD=0
JWT="$(openssl rand -base64 48)"

# check <expected exit> <text expected in output> <label> [VAR=value ...]
check() {
  local want="$1" text="$2" label="$3" out code
  shift 3
  out="$(env -i PATH="$PATH" HOME="${HOME:-/tmp}" SKIP_WALLET_CHECK=1 SKIP_HEALTH=1 \
    NODE_ENV=production STARS_SUBSCRIPTION_AMOUNT=100 JWT_SECRET="$JWT" \
    TELEGRAM_BOT_TOKEN=123456789:AA-FAKE-TEST-ONLY \
    FRONTEND_URL=https://faiqali-dot.github.io/tapEarn/ \
    MONGODB_URI=mongodb+srv://u:p@cluster0.example.mongodb.net/yorza \
    "$@" "$DIR/preflight.sh" 2>&1)"
  code=$?
  if [[ "$code" == "$want" && "$out" == *"$text"* ]]; then
    PASS=$((PASS + 1)); printf 'ok   %s\n' "$label"
  else
    BAD=$((BAD + 1)); printf 'FAIL %s (exit %s, want %s)\n%s\n' "$label" "$code" "$want" "$out"
  fi
}

check 0 'preflight complete' 'happy path'
check 0 'preflight complete' 'public multi-host Mongo' \
  'MONGODB_URI=mongodb://u:p@db1.example.com:27017,db2.example.com:27017/yorza?replicaSet=rs0'
check 0 'preflight complete' 'public IPv6 Mongo' 'MONGODB_URI=mongodb://[2606:4700::1111]:27017/yorza'

for h in '[::1]' '[0::1]' '[0000::1]' '[0:0:0:0:0:0:0:1]' '[::]' '[::ffff:127.0.0.1]' \
         localhost LOCALHOST localhost. app.localhost 127.0.0.1 127.0.0.2 127.1 0.0.0.0; do
  check 1 'FRONTEND_URL must not point' "FRONTEND_URL $h" "FRONTEND_URL=https://$h/tapEarn/"
  check 1 'FRONTEND_URL must not point' "FRONTEND_URL $h:443" "FRONTEND_URL=https://$h:443/"
  check 1 'MONGODB_URI must not target' "MONGODB_URI $h" "MONGODB_URI=mongodb://$h:27017/yorza"
  check 1 'MONGODB_URI must not target' "MONGODB_URI userinfo@$h" "MONGODB_URI=mongodb://u:p@$h/yorza"
done
check 1 'FRONTEND_URL must not point' 'FRONTEND_URL localhost?query' 'FRONTEND_URL=https://localhost?x=1'
check 1 'MONGODB_URI must not target' 'MONGODB_URI localhost?query' 'MONGODB_URI=mongodb://localhost?replicaSet=rs0'
check 1 'MONGODB_URI must not target' 'MONGODB_URI second host [::1]' \
  'MONGODB_URI=mongodb://db1.example.com:27017,[::1]:27017/yorza'
check 1 'MONGODB_URI host could not be parsed' 'MONGODB_URI unbracketed ::1' 'MONGODB_URI=mongodb://::1:27017/yorza'
check 1 'FRONTEND_URL host could not be parsed' 'FRONTEND_URL unbracketed ::1' 'FRONTEND_URL=https://::1/'

check 1 'FRONTEND_URL must use https' 'FRONTEND_URL http' FRONTEND_URL=http://example.com
check 1 'NODE_ENV must be' 'NODE_ENV=development' NODE_ENV=development
check 1 'NODE_ENV must be' 'NODE_ENV empty' NODE_ENV=
check 1 'BOT_TOKEN is set but' 'BOT_TOKEN only' TELEGRAM_BOT_TOKEN= BOT_TOKEN=x
check 1 'TELEGRAM_BOT_POLLING=false' 'polling off' TELEGRAM_BOT_POLLING=false
check 1 'FEATURE_STARS_AUTO_RENEW=true' 'auto-renew on' FEATURE_STARS_AUTO_RENEW=true
check 1 'FEATURE_CLANS=true' 'clans on' FEATURE_CLANS=true
check 1 'STARS_SUBSCRIPTION_AMOUNT must be' 'Stars amount abc' STARS_SUBSCRIPTION_AMOUNT=abc
check 1 'JWT_SECRET' 'whitespace JWT' 'JWT_SECRET=   '
check 1 'JWT_SECRET is missing' 'placeholder JWT' JWT_SECRET=change-me-to-a-long-random-string
check 1 'ADMIN_PANEL_BOOTSTRAP_' 'weak bootstrap' ADMIN_PANEL_BOOTSTRAP_USERNAME=admin ADMIN_PANEL_BOOTSTRAP_PASSWORD=password
for f in ALLOW_DEV_AUTH USE_MEMORY_MONGO TON_CHAIN_MOCK; do
  check 1 "$f=true is forbidden" "$f=true" "$f=true"
done
check 1 'JWT_SECRET still contains' 'unfilled JWT placeholder' 'JWT_SECRET=<OWNER_FILL:openssl_rand_base64_48>'
check 1 'TELEGRAM_BOT_TOKEN still contains' 'unfilled bot token' 'TELEGRAM_BOT_TOKEN=<OWNER_FILL:NEW_ROTATED_BOTFATHER_TOKEN>'

printf '\n%s passed, %s failed\n' "$PASS" "$BAD"
[[ "$BAD" -eq 0 ]]
