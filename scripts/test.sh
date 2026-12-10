#!/usr/bin/env bash
# Everything CI checks, locally: backend tests (with the database tests when the rosctl-db
# container is running), then the frontend type-check, lint and tests.
#
#   scripts/test.sh
set -euo pipefail
cd "$(dirname "$0")/.."

db_port="$(docker port rosctl-db 5432/tcp 2>/dev/null | head -1 | sed 's/.*://' || true)"
if [ -n "$db_port" ]; then
  # A scratch database next to the development one; the tests drop and recreate its tables
  docker exec rosctl-db psql -U rosctl -d postgres -Atc "select 1 from pg_database where datname = 'rosctl_test'" | grep -q 1 \
    || docker exec rosctl-db psql -U rosctl -d postgres -qc "create database rosctl_test"
  export TEST_DATABASE_URL="postgresql+asyncpg://rosctl:rosctl@localhost:${db_port}/rosctl_test"
else
  echo "==> rosctl-db is not running: the database tests will be skipped (start it with scripts/dev.sh)"
fi

echo "==> Backend tests"
(cd backend && .venv/bin/python -m pytest)

cd frontend
echo "==> Frontend type-check"
pnpm run typecheck
echo "==> Frontend lint"
pnpm run lint
echo "==> Frontend tests"
pnpm test
