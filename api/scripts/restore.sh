#!/usr/bin/env bash
# Restore a Readora dump made by backup.sh into a target database.
#
# This DROPS and recreates the objects in the target database, so the target
# must be named explicitly and is never taken from DATABASE_URL_DIRECT.
#
# Usage:
#   RESTORE_DATABASE_URL=<target connection string> \
#     api/scripts/restore.sh <dump file> --yes
set -euo pipefail

: "${RESTORE_DATABASE_URL:?Set RESTORE_DATABASE_URL (target database connection string)}"

dump="${1:-}"
confirm="${2:-}"

if [[ -z "$dump" || ! -f "$dump" ]]; then
  echo "Usage: RESTORE_DATABASE_URL=... $0 <dump file> --yes" >&2
  exit 2
fi
if [[ "$confirm" != "--yes" ]]; then
  echo "Refusing to restore without --yes (existing data in the target is replaced)." >&2
  exit 2
fi

pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction \
  --dbname="$RESTORE_DATABASE_URL" "$dump"

echo "Restore complete from: $dump"
