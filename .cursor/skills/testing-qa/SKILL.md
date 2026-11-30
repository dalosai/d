---
name: testing-qa
description: Add unit, Postgres integration, smoke, and Playwright tests for the CryptoARM admin console.
---

# Testing

- Unit tests do not open a database. Integration tests in `apps/api/test` run `prisma migrate deploy` and use the real Postgres from `DATABASE_URL`.
- Cover both roles when an endpoint checks a permission. Operator import of a certificate must assert a journal row. Operator delete and settings write expect 403.
- OIDC tests stub discovery and the token endpoint. Do not call `id.cryptoarm.ru`.
- Certificate tests use a mock of `ServerManagement`, not CryptoPro.
- Playwright lives in `e2e/` and drives the built web app plus the API. Include a 390px viewport when layout changes.
- Smoke is `bash scripts/smoke.sh` against a running API: `/health` and login.
