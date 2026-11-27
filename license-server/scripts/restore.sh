#!/bin/sh
# Restore a backup file over $DATABASE_PATH. STOP THE API FIRST (docker compose stop api).
# The previous DB is kept as <db>.pre-restore. Usage: restore.sh /backups/license-YYYYMMDDTHHMMSSZ.db
set -eu
if [ "$#" -ne 1 ]; then
  echo "usage: restore.sh <backup-file>" >&2
  exit 2
fi
exec python -m app.backup restore "$1"
