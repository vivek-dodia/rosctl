# rosctl

RouterOS fleet management controller — manage your MikroTik devices from one web interface, whether they are on your network or behind NAT.

**Documentation:** [docs/](docs/README.md) · [Architecture](docs/architecture.md) · [Connection Modes](docs/connection-modes.md) · [Customers, Calls and Tickets](docs/customers-calls-tickets.md) · [API](docs/api.md) · [Deployment](docs/deployment.md) · [Security](docs/security.md) · [Container Agent](agent/README.md)

## What it does

- **Three ways to reach a router** — direct API/SSH from the controller; a RouterOS-script agent over MQTT for routers behind NAT that only have the `iot` package; or a ~5 MB Go agent running in a RouterOS container with a persistent WebSocket for full features. [Details →](docs/connection-modes.md)
- **Device inventory** with sites, tags, encrypted credentials, saved credential sets, NetBox import (with Kea DHCP resolving addresses for DHCP-addressed access points), and a Cmd+K global search.
- **Live device workspace** — 100+ sections covering interfaces, bridges, VLANs, IP, firewall, routing, VPN, hotspot, switch, system and tools, each with overview dashboards and auto-refresh. Neighbor topology graph, MAC trace across DHCP/ARP/bridge/neighbor tables, MAC vendor lookup.
- **Configuration management** — add/set/remove/enable/disable on a whitelist of RouterOS resources, with device-identity verification before every write.
- **Configuration staging** — queue changes for review; superusers approve, reject and execute in dependency order, optionally requiring a different approver.
- **Browser SSH terminal** (xterm.js) for direct-mode devices and through the container agent; **RoMON** peer discovery and SSH-over-RoMON from a gateway router.
- **Device roles and a Simple view** — devices are classified as router, switch, access point or CPE (from NetBox, the board name, or by hand). Access points and CPEs open in an eero-style dashboard — radios, SSIDs, connected clients with signal, uplink, health — with one toggle to the full RouterOS view. The dashboard filters the whole fleet by role. WiFi data covers the RouterOS 7 `wifi` package (hAP ax / cAP ax) including live channel, TX power and peer counts.
- **Backups** — `/export` stored in the database, downloadable as `.rsc`, optional push to a GitHub repo.
- **Monitoring** — ping and optional SNMP health checks, agent heartbeat timeouts, dashboard with online/offline counts and firmware-outdated devices, system log viewer with 7-day retention.
- **Customers, calls and tickets** — units and their contacts from NetBox tenants, the support lines' call log from JustCall matched to units, and support tickets stored in a bundled Vikunja; a ticket is opened from a call or a call is added to an open one. [Details →](docs/customers-calls-tickets.md)
- **Access control** — superuser/admin/viewer roles plus permission sets for granular write rights; JWT auth with rate limiting.

## Quick start

Requires Docker and Docker Compose.

```bash
git clone https://github.com/vivek-dodia/rosctl.git
cd rosctl
docker compose up -d
```

- Frontend: http://localhost:3200
- Backend API and Swagger UI: http://localhost:8000 and http://localhost:8000/docs

Log in as `admin`. The password is the `ADMIN_PASSWORD` value in `docker-compose.yml` (`admin` by default); if that variable is unset a random password is printed to the backend log (`docker compose logs backend | grep "Password:"`).

Before exposing an instance beyond a trusted network, work through the [Security → Hardening checklist](docs/security.md#hardening-checklist) — the compose defaults are for development.

## Adding your first router

1. **Direct mode** — on the router, enable the API (`/ip/service/set api disabled=no`) and SSH, then **Add Device → Direct API**.
2. **MQTT agent** — set the broker address under **Settings**, create an enrollment key under **Enrollment**, then paste the script from **Add Device → via MQTT** into the router. Adopt it from the Enrollment page.
3. **Container agent** — create an enrollment key, paste the script from **Add Device → Container Agent** into a router with the `container` package and device-mode enabled, then adopt it.

Router-side commands and the full enrollment flow are in [Connection Modes](docs/connection-modes.md).

## Repository layout

```
backend/     FastAPI + SQLAlchemy (async) + Alembic — REST API, WebSockets, MQTT client, schedulers
frontend/    Next.js 16 (App Router) + React 19 + shadcn/ui + Tailwind v4
agent/       Go container agent and the RouterOS-script MQTT agent (rosctl-agent.rsc)
mqtt/        NanoMQ broker configuration
docs/        Technical documentation
```

## Development

```bash
# Backend
cd backend && python -m venv venv && source venv/bin/activate
pip install -r requirements.txt && cp .env.example .env
uvicorn app.main:app --reload --port 8000

# Frontend
cd frontend && pnpm install && pnpm dev
```

See [Deployment](docs/deployment.md) for environment variables, production overrides, migrations and CI.

## License

Copyright (c) 2025-2026 Vivek Dodia.

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may use, modify and share the code for noncommercial purposes, provided every copy or derivative keeps the copyright notice and a reference to this repository.

Commercial use, including building a commercial product or service on any part of this code, requires a paid commercial license. Contact: https://vivek.engineer
