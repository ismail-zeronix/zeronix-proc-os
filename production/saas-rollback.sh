#!/usr/bin/env bash
# Puts the previous SaaS build back (zidran:previous, or a commit tag given as the argument):
#   /srv/zidran/app/production/saas-rollback.sh [tag]
# Migrations are not undone: they only ever add, so the older build runs on the newer database.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
TARGET="${1:-previous}"
COMPOSE=(docker compose -f "$ROOT/docker-compose.saas.yml" --env-file "$ROOT/.env.saas")
docker image inspect "zidran:$TARGET" >/dev/null 2>&1 || { echo "image zidran:$TARGET not found" >&2; exit 1; }
echo "switching to zidran:$TARGET"
docker tag "zidran:$TARGET" zidran:latest
"${COMPOSE[@]}" up -d --no-build --no-deps zidran-app zidran-worker
for _ in $(seq 1 40); do
  STATUS="$(docker inspect --format '{{.State.Health.Status}}' zidran-app 2>/dev/null || echo missing)"
  [ "$STATUS" = "healthy" ] && break
  sleep 3
done
echo "zidran-app is $STATUS"
