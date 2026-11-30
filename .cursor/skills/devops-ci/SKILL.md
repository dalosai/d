---
name: devops-ci
description: Change Docker Compose, Dockerfiles, or GitHub Actions for the CryptoARM admin console.
---

# DevOps

- `docker-compose.yml` is the admin stack only. `docker-compose.server.yml` merges the `cryptoarm.server` service onto network `internal`.
- CI smoke must keep using the base file. Do not build or pull the КриптоАРМ Server image in GitHub Actions.
- Combined config sets `CRYPTOARM_SERVER_URL=http://cryptoarm.server:3037` and `MANAGEMENT_URL=http://api:3000` with one `MANAGEMENT_TOKEN`.
- Standalone mode sets those admin variables from the environment and does not start `cryptoarm.server`.
- API image: `apps/api/Dockerfile`, multi-stage. Startup runs `node dist/database/migrate.js` (Umzug), then the API. Web image serves the Vite build with nginx and proxies `/api`.
- Workflow `.github/workflows/ci.yml` runs lint, typecheck, unit tests, integration tests on a Postgres service, build, docker smoke, and Playwright. Image publish to GHCR is only on `main`.
