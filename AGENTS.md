# CryptoARM Server admin

Control plane for one КриптоАРМ Server installation: settings, certificates, journal. The server itself stays in `git.digtlab.ru/trusted/cryptoarm/server` and has no database. Read `docs/PLAN.md` before changing domain behavior. Pick work from `docs/BACKLOG.md`.

## Layout

- `apps/api` — NestJS, Prisma, PostgreSQL
- `apps/web` — React, Vite, Russian and English, light and dark theme
- `packages/contracts` — roles, permissions, settings catalog, management-module types
- `docker-compose.yml` — admin only (Postgres, API, web)
- `docker-compose.server.yml` — adds `cryptoarm.server` on the shared `internal` network

## Commands

```bash
pnpm install
docker compose up -d postgres
pnpm --filter @cryptoarm/api exec prisma migrate deploy
pnpm dev
pnpm lint && pnpm typecheck && pnpm test && pnpm test:integration
```

Standalone server link: set both `CRYPTOARM_SERVER_URL` and `MANAGEMENT_TOKEN`. Combined stack:

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml up -d --build
```

Do not build the КриптоАРМ Server image in this repo. CI smoke uses the base compose file only.

## Conventions

- TypeScript, English identifiers. User-facing copy in `apps/web/src/i18n`.
- Authorize with `hasPermission` from `@cryptoarm/contracts`. Do not compare role names in handlers.
- Roles are `ADMIN` and `OPERATOR`. Operator may read settings (secrets masked), view and export certificates, import root and user certificates, and read the journal. Delete, revoke, settings edits, secret reveal, and user management are admin-only. Every certificate import writes a journal row or it is not successful.
- Lists use cursor pagination (`items`, `nextCursor`). No page numbers in the UI.
- Settings keys live in `SERVER_SETTINGS`. Do not invent env keys the server does not read.
- Tests of the server boundary use a mock of `ServerManagement`. Do not require CryptoPro.

## Branches and PRs

One backlog ID per branch and PR. Branch names stay lowercase. Describe the user-visible change and how it was tested. Do not mix a `server-integration` patch plan with application code in the same PR.

## Definition of done

- Acceptance criteria of the backlog ID are true.
- `pnpm lint`, `pnpm typecheck`, and `pnpm test` pass.
- API behavior changes include an integration test against Postgres when they touch the database.
- UI changes keep Russian, English, both themes, and a narrow viewport usable.
- New settings or permissions are added in `packages/contracts` and mentioned in `docs/PLAN.md` only when the owner-facing rule changes.

## How to pick a task

Take the first `## [ID]` whose `Depends on` IDs are already on `main`. Skip `server-integration` unless the task asks for a markdown patch plan under `docs/patches/`. Leave unrelated files alone.
