#!/usr/bin/env bash
# Runs schema + seed + RLS tests against a Postgres given by PG* env vars (or local defaults).
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${PGDATABASE:-logix_test}
psql -q -c "drop database if exists $DB" -d postgres
psql -q -c "create database $DB" -d postgres
for f in supabase/tests/auth_stub.sql supabase/schema.sql supabase/migrations/*.sql supabase/seed.sql supabase/tests/rls_test.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1 | grep -E "ok:|FAILED|ERROR|PASSED" || true
  test "${PIPESTATUS[0]}" -eq 0
done
