#!/usr/bin/env bash
# Export the Readora database with pg_dump (custom format) into api/backups/.
#
# Neon Free keeps only a 6-hour history window, so run this regularly and copy
# the files somewhere outside Neon. Book files in Object Storage are not part
# of this export.
#
# Usage:
#   set -a; source api/.env; set +a      # provides DATABASE_URL_DIRECT
#   api/scripts/backup.sh
#
# Environment:
#   DATABASE_URL_DIRECT  Neon direct (non-pooled) connection string. Required.
#   BACKUP_DIR           Output directory (default: api/backups).
#   BACKUP_KEEP          Number of newest dumps to keep (default: 14).
#
# pg_dump must be at least the major version of the Neon Postgres server.
set -euo pipefail

: "${DATABASE_URL_DIRECT:?Set DATABASE_URL_DIRECT (Neon direct connection string)}"

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
backup_dir="${BACKUP_DIR:-$script_dir/../backups}"
keep="${BACKUP_KEEP:-14}"

umask 077
mkdir -p "$backup_dir"
file="$backup_dir/readora-$(date -u +%Y%m%dT%H%M%SZ).dump"

pg_dump --format=custom --no-owner --no-privileges \
  --dbname="$DATABASE_URL_DIRECT" --file="$file"

echo "Backup written: $file"

# Remove the oldest dumps beyond BACKUP_KEEP.
ls -1t "$backup_dir"/readora-*.dump | tail -n +"$((keep + 1))" | while read -r old; do
  rm -f -- "$old"
done
