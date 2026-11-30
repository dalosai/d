#!/usr/bin/env bash
set -euo pipefail
BASE="${1:-http://127.0.0.1:3000}"
EMAIL="${ADMIN_EMAIL:-admin@example.com}"
PASSWORD="${ADMIN_PASSWORD:-ChangeMe123!}"

for _ in $(seq 1 40); do
  if curl -sf "$BASE/health" | grep -q '"db":"up"'; then
    break
  fi
  sleep 1
done
curl -sf "$BASE/health" | grep -q '"db":"up"'

body="$(mktemp)"
code="$(curl -s -o "$body" -w '%{http_code}' -X POST "$BASE/api/auth/login" \
  -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")"
if [[ "$code" != "200" && "$code" != "201" ]]; then
  echo "login failed: HTTP $code" >&2
  cat "$body" >&2
  exit 1
fi
grep -q accessToken "$body"
echo "smoke ok"
