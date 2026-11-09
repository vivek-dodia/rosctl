#!/bin/sh
# Apply pending database migrations, then start the API.
#
# Startup `create_all` only creates tables that are missing; it never adds columns to tables
# that already exist, so an upgraded image on an existing database needs `alembic upgrade head`
# before the app touches new columns. Set SKIP_MIGRATIONS=1 to run the API without migrating
# (e.g. when several replicas share one database and a job runs the migration instead).
set -e

if [ "${SKIP_MIGRATIONS:-0}" != "1" ]; then
    # Refuse to replay migration 001 onto a database that create_all built without Alembic;
    # the guard prints what to do (alembic stamp, or SKIP_MIGRATIONS=1).
    python -m app.core.migration_guard
    echo "Applying database migrations..."
    alembic upgrade head
fi

exec uvicorn app.main:app --host 0.0.0.0 --port 8000 "$@"
