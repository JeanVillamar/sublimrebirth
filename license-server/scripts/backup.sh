#!/bin/sh
# Timestamped online backup of the license DB into $BACKUP_DIR (default /backups).
# Verifies PRAGMA integrity_check and keeps 14 days. Run inside the container:
#   docker compose run --rm admin backup   (equivalent)  or  docker compose run --rm --entrypoint sh admin scripts/backup.sh
set -eu
exec python -m app.backup create
