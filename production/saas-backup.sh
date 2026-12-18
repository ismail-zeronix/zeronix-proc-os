#!/usr/bin/env bash
# Back up the SaaS database and uploaded files. Safe any time, also from cron:
#   /srv/zidran/app/production/saas-backup.sh
# Writes <BACKUP_DIR>/zidran-db-YYYYMMDD-HHMMSS.dump (pg_dump custom format) and zidran-files-*.tar.gz. The dump runs
# inside the postgres container as its owner, so no password is passed or printed. Old backups are removed only after
# a successful run. Then, when OFFSITE_* is set (production/saas-offsite.sh), both are encrypted and copied to Object
# Storage, so a server failure does not take them too; a failed copy makes the script fail (the cron log shows it).
#   BACKUP_DIR        /srv/zidran/backups   (or BACKUP_DIR in .env.saas)
#   BACKUP_KEEP_DAYS  14
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
env_value() { [ -f "$ROOT/.env.saas" ] && grep -E "^$1=" "$ROOT/.env.saas" | tail -n 1 | cut -d= -f2- || true; }
BACKUP_DIR="${BACKUP_DIR:-$(env_value BACKUP_DIR)}"; BACKUP_DIR="${BACKUP_DIR:-/srv/zidran/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-$(env_value BACKUP_KEEP_DAYS)}"; KEEP_DAYS="${KEEP_DAYS:-14}"
case "$KEEP_DAYS" in ''|*[!0-9]*) echo "BACKUP_KEEP_DAYS must be a number" >&2; exit 1 ;; esac

mkdir -p "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.backup.lock"
flock -n 9 || { echo "another backup is running" >&2; exit 1; }
STAMP="$(date +%Y%m%d-%H%M%S)"
DB_FILE="$BACKUP_DIR/zidran-db-$STAMP.dump"
trap 'rm -f "$BACKUP_DIR"/zidran-*-"$STAMP".*.partial' EXIT

[ "$(docker inspect --format '{{.State.Running}}' zidran-postgres 2>/dev/null)" = "true" ] || { echo "zidran-postgres is not running" >&2; exit 1; }
docker exec zidran-postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$DB_FILE.partial"
docker exec -i zidran-postgres pg_restore --list < "$DB_FILE.partial" >/dev/null || { echo "the dump does not read back" >&2; exit 1; }
mv "$DB_FILE.partial" "$DB_FILE"
echo "database: $DB_FILE ($(du -h "$DB_FILE" | cut -f1))"

if [ "$(docker inspect --format '{{.State.Running}}' zidran-app 2>/dev/null)" = "true" ]; then
  FILES="$BACKUP_DIR/zidran-files-$STAMP.tar.gz"
  docker exec zidran-app tar -czf - -C /app/data files > "$FILES.partial"
  mv "$FILES.partial" "$FILES"
  echo "files: $FILES ($(du -h "$FILES" | cut -f1))"
fi

if [ "$KEEP_DAYS" -gt 0 ]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'zidran-db-*.dump' -o -name 'zidran-files-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
fi

# the copy off this server: encrypted here, streamed to Object Storage
. "$ROOT/production/saas-offsite.sh"
if offsite_ready; then
  offsite_encrypt < "$DB_FILE" | offsite_put "$(basename "$DB_FILE").enc" || { echo "ERROR: the off-server copy of the database failed" >&2; exit 1; }
  if [ -n "${FILES:-}" ] && [ -f "$FILES" ]; then
    offsite_encrypt < "$FILES" | offsite_put "$(basename "$FILES").enc" || { echo "ERROR: the off-server copy of the files failed" >&2; exit 1; }
  fi
  offsite_prune "$OFFSITE_KEEP_DAYS" || echo "warning: old off-server copies could not be pruned" >&2
  echo "off-server copy: $OFFSITE_S3_BUCKET/$(basename "$DB_FILE").enc (encrypted)"
else
  echo "no off-server copy yet: set OFFSITE_* in .env.saas (production/SAAS.md, Off-server backups)"
fi
