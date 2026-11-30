#!/bin/sh
set -eu
cd /repo/apps/api
node dist/database/migrate.js
exec node dist/main.js
