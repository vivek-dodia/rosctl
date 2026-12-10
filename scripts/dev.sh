#!/usr/bin/env bash
# Local development stack: PostgreSQL and the MQTT broker in Docker, the backend (uvicorn --reload)
# and the frontend (pnpm dev) on this machine. Ctrl-C stops the two dev servers; the containers
# keep running (docker compose stop db mqtt).
#
#   scripts/dev.sh            start everything
#   scripts/dev.sh --seed     also load demo data and a dev/dev login (backend/scripts/seed_dev.py)
#
# ROSCTL_DB_PORT picks the host port for PostgreSQL; by default the first free one from 5432 up,
# so another project's database on 5432 is left alone.
set -euo pipefail
cd "$(dirname "$0")/.."

seed=0
[ "${1:-}" = "--seed" ] && seed=1

port_free() { ! lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

# Reuse the port of a rosctl-db container that already exists; otherwise find a free one
db_port="${ROSCTL_DB_PORT:-}"
if [ -z "$db_port" ]; then
  db_port="$(docker port rosctl-db 5432/tcp 2>/dev/null | head -1 | sed 's/.*://')"
fi
if [ -z "$db_port" ]; then
  db_port=5432
  while ! port_free "$db_port"; do db_port=$((db_port + 1)); done
fi
export ROSCTL_DB_PORT="$db_port"
export DATABASE_URL="postgresql+asyncpg://rosctl:rosctl@localhost:${db_port}/rosctl"
export MQTT_BROKER_HOST=localhost

echo "==> PostgreSQL on localhost:${db_port}, MQTT on localhost:1883"
docker compose up -d db mqtt
until [ "$(docker inspect -f '{{.State.Health.Status}}' rosctl-db 2>/dev/null)" = "healthy" ]; do sleep 1; done

cd backend
[ -f .env ] || cp .env.example .env
if [ ! -x .venv/bin/python ]; then
  echo "==> Creating backend/.venv"
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt -r requirements-dev.txt
fi
echo "==> Applying database migrations"
.venv/bin/python -m app.core.migration_guard
.venv/bin/alembic upgrade head
if [ "$seed" = 1 ]; then
  echo "==> Loading demo data"
  PYTHONPATH=. .venv/bin/python scripts/seed_dev.py
fi

echo "==> Backend on http://localhost:8000, frontend on http://localhost:3000"
.venv/bin/uvicorn app.main:app --reload --port 8000 &
backend_pid=$!
trap 'kill "$backend_pid" 2>/dev/null || true' EXIT
cd ../frontend
[ -d node_modules ] || pnpm install --frozen-lockfile
pnpm dev
