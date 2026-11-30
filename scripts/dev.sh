#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi
export DATABASE_URL="${DATABASE_URL:-postgresql://cryptoarm:cryptoarm@localhost:5432/cryptoarm}"
export JWT_SECRET="${JWT_SECRET:-dev-only-jwt-secret-change-me-32b}"
export ADMIN_EMAIL="${ADMIN_EMAIL:-admin@example.com}"
export ADMIN_PASSWORD="${ADMIN_PASSWORD:-ChangeMe123!}"
pnpm --filter @cryptoarm/contracts build
pnpm --filter @cryptoarm/api exec prisma migrate deploy
pnpm --filter @cryptoarm/api dev &
pnpm --filter @cryptoarm/web dev
