---
name: backend-nestjs
description: Implement CryptoARM admin API tasks in apps/api. Use for NestJS modules, Sequelize, auth, settings, certificates, and the journal.
---

# Backend

Work in `apps/api`. Share request and response types through `@cryptoarm/contracts`.

- Config is validated in `src/config/env.ts`. Add env vars there and in `.env.example`.
- `CRYPTOARM_SERVER_URL` and `MANAGEMENT_TOKEN` are optional and must be set together. Empty means the server is not attached.
- Check `hasPermission(role, permission)`. Operator has `certificates.import` and does not have delete, revoke, `settings.write`, `settings.secrets.reveal`, or `users.manage`.
- A certificate import persists a journal row in the same operation. If the journal write fails, the import response is not successful.
- Cursor lists return `{ items, nextCursor }`. Clamp `limit` with `clampPageLimit`.
- Secrets are masked. Do not log passwords, API keys, or license values.
- Models are sequelize-typescript classes. Schema changes go through Umzug migrations in `src/database/migrations`, not `synchronize`.
- `audit_events` is append-only. The trigger is in `20261130120100-audit-events-immutable`; do not add an update path.
- Integration tests use `DATABASE_URL` and `runMigrations`. Do not mock the database in those tests.
- Run `pnpm --filter @cryptoarm/api test` and `pnpm --filter @cryptoarm/api test:integration`.
