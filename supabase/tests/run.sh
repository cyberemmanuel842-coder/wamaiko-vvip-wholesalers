#!/usr/bin/env bash
# Applies stubs + migrations + seed to a throwaway DB and runs the flow tests.
# Usage: PGHOST=/path/to/socket PGPORT=5432 PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${TEST_DB:-wamaiko_test}
psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
for f in tests/supabase_stubs.sql migrations/*.sql seed.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null 2>&1 || { echo "FAILED applying $f"; psql -v ON_ERROR_STOP=1 -d "$DB" -f "$f"; exit 1; }
done
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/flows_test.sql 2>&1 | grep -v -E '^\s*(act|-+|\(1 row\))?\s*$' | grep -v NOTICE
