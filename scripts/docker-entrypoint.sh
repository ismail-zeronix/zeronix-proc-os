#!/bin/sh
# Container entrypoint. MIGRATE_ON_START=true applies migrations before the server starts; the SaaS stack leaves it off and
# runs them in its own container (zxsaas-migrate).
set -e
if [ "$MIGRATE_ON_START" = "true" ]; then
  node scripts/migrate.js
fi
exec "$@"
