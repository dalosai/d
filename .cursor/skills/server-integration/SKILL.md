---
name: server-integration
description: Write a patch plan for the КриптоАРМ Server GitLab repo. Use for management module, ConfigService, certmgr, and event ingest tasks.
---

# Server integration

Do not change the server checkout from this GitHub repo. Write the plan under `docs/patches/` for the current КриптоАРМ Server tree at `git.digtlab.ru/trusted/cryptoarm/server` (no fixed product version in this repo).

- The process reads settings once at startup (`src/config.ts` and a few `process.env` reads). Hot keys must move to getters. Licenses are applied by the container CMD before Node.
- Certificates live in `/var/opt/cprocsp`. The entrypoint installs `/certs/root` into `mroot` and user PFX into `uMy`.
- Management enablement is `MANAGEMENT_URL` plus `MANAGEMENT_TOKEN`. In the shared compose those are `http://api:3000` and the admin's token.
- Admin tests mock this module. A patch plan names files and does not claim a merge here.
