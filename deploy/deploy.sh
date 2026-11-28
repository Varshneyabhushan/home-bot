#!/bin/sh
# Copy the source and .env to DEPLOY_HOST and build the image there.
# Pass "up" to (re)start the bot too.
set -eu
cd "$(dirname "$0")/.."
host=${DEPLOY_HOST:-$(sed -n 's/^DEPLOY_HOST=//p' .env)}
[ -n "$host" ] || { echo "set DEPLOY_HOST in .env" >&2; exit 1; }
rsync -a --delete --exclude node_modules --exclude dist --exclude .git --exclude secrets \
   ./ "$host:build/home-bot/"
ssh "$host" "cd build/home-bot && docker compose build --quiet"
if [ "${1:-}" = up ]; then
   ssh "$host" "cd build/home-bot && docker compose up -d && docker compose ps"
fi
