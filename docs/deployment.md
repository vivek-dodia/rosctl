# Deployment

## Docker Compose

`docker-compose.yml` is the only compose file and is the source of truth for a Docker deployment. It pulls pre-built images from GitHub Container Registry; nothing is built locally and there are no bind mounts for live reload.

| Service | Image | Host port | Limits | Notes |
|---------|-------|-----------|--------|-------|
| `db` | `postgres:16-alpine` | 5432 | 512 MB, 1 CPU | Volume `postgres_data`; `pg_isready` healthcheck |
| `mqtt` | `emqx/nanomq:latest` | 1883, 8083 | 256 MB, 0.5 CPU | Config bind-mounted from `mqtt/nanomq.conf` |
| `backend` | `ghcr.io/vivek-dodia/rosctl-backend:latest` | 8000 | 1 GB, 2 CPU, nofile 65536 | Waits for `db` and `mqtt` healthchecks |
| `frontend` | `ghcr.io/vivek-dodia/rosctl-frontend:latest` | 3200 → 3000 | 1 GB, 1 CPU | `BACKEND_URL=http://backend:8000` |
| `vikunja` | `vikunja/vikunja:2.8.0` | 3456 | 256 MB, 0.5 CPU | Ticket store ([setup](customers-calls-tickets.md#setting-up-vikunja)); SQLite in volume `vikunja_db`, attachments in `vikunja_files`; registration off |
| `vikunja-init` | `postgres:16-alpine` | none | | Runs once and exits: gives the two Vikunja volumes to uid 1000, which Vikunja runs as |

```bash
git clone https://github.com/vivek-dodia/rosctl.git && cd rosctl
docker compose up -d
# Frontend: http://localhost:3200   Backend API: http://localhost:8000
```

### Default admin account

On first start the backend creates an `admin` superuser. The password is `ADMIN_PASSWORD` if set (the compose file sets `admin`); otherwise a random password is generated and printed:

```bash
docker compose logs backend | grep "Password:"
```

`ADMIN_PASSWORD` is only read when the users table is empty.

### Production overrides

Create `docker-compose.override.yml` (gitignored) rather than editing the tracked file. Compose merges it automatically.

```yaml
services:
  backend:
    environment:
      SECRET_KEY: "<32+ random bytes>"
      ADMIN_PASSWORD: "<strong password>"
      CORS_ORIGINS: https://rosctl.example.com
      LOG_LEVEL: INFO
    ports: []                      # reach the backend only through the proxy
  db:
    ports: []
  vikunja:
    environment:
      VIKUNJA_SERVICE_SECRET: "<32+ random bytes>"
      VIKUNJA_SERVICE_PUBLICURL: https://tickets.example.com/
  mqtt:
    ports:
      - "1883:1883"                # routers using the MQTT agent need this reachable
```

The frontend proxies `/api/*` to `BACKEND_URL` through Next.js rewrites, so a reverse proxy only needs to forward the frontend port. If your proxy routes `/api` to the backend directly instead, that also works; the rewrite is simply never hit. Do not set `NEXT_PUBLIC_API_URL` at build time unless you want an absolute API URL baked into the bundle.

### Updating

```bash
git pull
docker compose pull
docker compose up -d
# Schema migrations run automatically when the backend container starts (docker-entrypoint.sh);
# set SKIP_MIGRATIONS=1 on the backend service to run them yourself instead:
# docker compose exec backend alembic upgrade head
#
# A database that was created by an older release's startup create_all (never migrated with
# Alembic) has no alembic_version table; the entrypoint refuses to start and tells you to stamp
# it first:  docker compose exec backend alembic stamp <revision matching your schema>
# then restart. Databases that have run `alembic upgrade head` at least once need nothing.
```

Startup runs `create_all`, which creates new tables but does not alter existing ones. If the backend logs SQLAlchemy errors about missing columns, run the migration command above.

### Logs

```bash
docker compose logs -f backend
docker compose logs -f frontend
```

The backend also writes `rosctl.log` in its working directory, rotated at 50 MB with five backups (300 MB worst case). The `app` loggers follow `LOG_LEVEL`; the compose default `DEBUG` also enables SQL echo, so set `LOG_LEVEL=INFO` in production. Application events (health, auth, device changes, staging, Kea) are stored in the database and viewable under **Settings → System Logs**, with retention controlled by `system_log_retention_days`.

### Scaling note

The backend keeps connected agents, terminal sessions, schedulers and rate-limit state in process memory. Run exactly one backend container with one Uvicorn worker.

## Environment variables

### Backend (`backend/app/config.py`)

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql+asyncpg://rosctl:rosctl@localhost:5432/rosctl` | |
| `SECRET_KEY` | `change-me-…` | Signs JWTs and derives the Fernet key. Rotating it invalidates all stored credentials |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | |
| `ALGORITHM` | `HS256` | |
| `AUTH_DISABLED` | `false` | `true` disables authentication entirely |
| `ADMIN_PASSWORD` | unset | Initial admin password, first start only |
| `HOST`, `PORT` | `0.0.0.0`, `8000` | |
| `LOG_LEVEL` | `INFO` (`DEBUG` in compose) | `DEBUG` also enables SQLAlchemy echo |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated |
| `MQTT_BROKER_HOST`, `MQTT_BROKER_PORT` | `mqtt`, `1883` | Internal broker connection |
| `MQTT_CLIENT_ID` | `rosctl-controller` | |
| `MQTT_BASE_TOPIC` | `rosctl` | |
| `MQTT_PUBLIC_HOST` | unset | Seed for the `mqtt_public_host` setting |
| `BUILD_VERSION`, `GIT_COMMIT` | `dev`, `unknown` | Set by the Docker build; shown at `/api/v1/version` |

For local development copy `backend/.env.example` to `backend/.env`.

### Frontend

| Variable | When | Description |
|----------|------|-------------|
| `BACKEND_URL` | runtime | Target of the `/api/*` rewrite (default `http://backend:8000`) |
| `NEXT_PUBLIC_API_URL` | build time | Optional absolute API base; overrides the relative `/api/v1` default |
| `NEXT_PUBLIC_BUILD_VERSION`, `NEXT_PUBLIC_GIT_COMMIT` | build time | Set from the `BUILD_VERSION`/`GIT_COMMIT` build args; shown in Settings |

### Container agent

See [agent/README.md](../agent/README.md#environment-variables).

## CI/CD

`.github/workflows/docker-build.yml` is the only workflow.

| Trigger | Behaviour |
|---------|-----------|
| Push to `main` | Build and push all three images |
| Pull request to `main` | Build only; merging it pushes to `main`, which builds and pushes |
| Manual dispatch | Build and push |

A matrix builds `backend`, `frontend` and `agent` once per architecture, each on a runner of that architecture (`ubuntu-24.04` for `linux/amd64`, `ubuntu-24.04-arm` for `linux/arm64`), using Buildx and a per-image, per-architecture GitHub Actions cache. There is no QEMU emulation: `next build` crashed or hung under it. Each build job has a 20-minute timeout. A newer commit on the same branch or pull request cancels a run still in progress for an older one; tags are only written by the final job, so a cancelled run changes nothing in the registry, but that older commit never gets a short-SHA tag of its own. A `merge` job then joins the two per-architecture digests into one multi-arch manifest, and only runs when every build succeeded, so the three images are always tagged from the same commit. Images are pushed to `ghcr.io/vivek-dodia/rosctl-{backend,frontend,agent}` tagged with the branch, PR number, short SHA, and `latest` on `main`. `BUILD_VERSION` is `0.1.<commit count>` and `GIT_COMMIT` the 7-character SHA; the backend and frontend images embed them, the agent image does not.

There are no automated tests or lint steps in CI.

## Local development

**Backend**

```bash
cd backend
python -m venv venv && source venv/bin/activate   # venv\Scripts\activate on Windows
pip install -r requirements.txt
cp .env.example .env                               # edit DATABASE_URL etc.
uvicorn app.main:app --reload --port 8000
```

Needs a reachable PostgreSQL and, for MQTT agents, a broker (`docker compose up -d db mqtt` works).

**Frontend**

```bash
cd frontend
pnpm install
pnpm dev            # http://localhost:3000, proxies /api to BACKEND_URL or http://backend:8000
```

Set `BACKEND_URL=http://localhost:8000` in `.env.local` when the backend runs outside Docker. The build has `typescript.ignoreBuildErrors` enabled, so type errors surface in the editor rather than at build time — run the checks yourself before pushing:

```bash
pnpm run typecheck   # tsc --noEmit
pnpm lint            # eslint (Next core-web-vitals + TypeScript); warnings are the legacy baseline, errors fail CI
pnpm test            # vitest unit tests for lib/ and pure component helpers
```

pnpm is pinned through `packageManager` in `package.json` (corepack picks it up), and the same three commands plus `pytest` in `backend/` gate the image build in CI.

**Agent**

```bash
cd agent
export ROSCTL_URL=ws://localhost:8000/api/v1/agent/ws ENROLLMENT_KEY=enroll_… \
       ROUTEROS_HOST=192.168.1.1 ROUTEROS_USER=admin ROUTEROS_PASS=…
go run .
```

**Backend tests** live in `backend/tests/` and run with `pytest` from `backend/`. They need no database, router or network: pure logic is tested directly, and `test_api_security.py` drives the real ASGI app with a stub database session to check which requests are let through. That file also requests every route without credentials and fails if anything outside its explicit public list answers with something other than 401, so a new endpoint cannot ship unauthenticated by accident.
