#!/bin/sh
set -eu
cd /repo/apps/api
node ./node_modules/prisma/build/index.js migrate deploy
exec node dist/main.js
