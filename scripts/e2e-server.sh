#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_ENV="${NODE_ENV:-test}"
export DATABASE_URL="${DATABASE_URL:-postgresql://cryptoarm:cryptoarm@127.0.0.1:5432/cryptoarm_test}"
export JWT_SECRET="${JWT_SECRET:-ci-test-jwt-secret-32chars-minimum}"
export ADMIN_EMAIL="${ADMIN_EMAIL:-admin@example.com}"
export ADMIN_PASSWORD="${ADMIN_PASSWORD:-ChangeMe123!}"
export CORS_ORIGIN="${CORS_ORIGIN:-http://127.0.0.1:4173}"
export PORT="${PORT:-3000}"

pnpm --filter @cryptoarm/contracts build
pnpm --filter @cryptoarm/api build
node apps/api/dist/database/migrate.js
node apps/api/scripts/seed-e2e-operator.cjs
pnpm --filter @cryptoarm/web build
node apps/api/dist/main.js &
api_pid=$!
cleanup() { kill "$api_pid" 2>/dev/null || true; }
trap cleanup EXIT

for _ in $(seq 1 40); do
  if curl -sf "http://127.0.0.1:${PORT}/health" >/dev/null; then
    break
  fi
  sleep 0.5
done
curl -sf "http://127.0.0.1:${PORT}/health" >/dev/null
pnpm --filter @cryptoarm/web preview --host 127.0.0.1 --port 4173
