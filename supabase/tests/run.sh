#!/usr/bin/env bash
# Runs the migrations and privacy tests in a throwaway database on a local Postgres.
# Uses the usual PG* variables, for example: PGHOST=/tmp PGUSER=postgres npm run test:db
set -euo pipefail
cd "$(dirname "$0")/.."
db="readora_test_$$"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
export PGOPTIONS='-c client_min_messages=notice'
psql -qX -v ON_ERROR_STOP=1 -d "$db" -f tests/setup.sql
for f in migrations/*.sql; do psql -qX -v ON_ERROR_STOP=1 -d "$db" -f "$f"; done
for t in privacy community tutor; do
  psql -qXAt -v ON_ERROR_STOP=1 -d "$db" -f "tests/$t.sql" 2>&1 | grep -E 'ok:|FAILED|ERROR' | sed 's/^.*NOTICE: *//'
done
echo "Privacy tests passed"
