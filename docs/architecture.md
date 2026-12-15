# Architecture

rosctl is a RouterOS fleet controller. A FastAPI backend and a Next.js frontend run on a controller host alongside PostgreSQL and a NanoMQ MQTT broker. Routers are reached in one of three ways (see [Connection Modes](connection-modes.md)): the controller connects to them directly, they phone home over MQTT, or a Go agent inside a RouterOS container holds a WebSocket open to the controller.

## System topology

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│                                CONTROLLER HOST                                      │
│                                                                                     │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  ┌───────────────────┐        │
│  │   Frontend   │  │   Backend    │  │   NanoMQ    │  │   SSH Sessions    │        │
│  │   (Next.js)  │  │   (FastAPI)  │  │   (MQTT)    │  │    (asyncssh)     │        │
│  │              │  │              │  │             │  │                   │        │
│  │  • Devices   │  │  • REST API  │  │  • Broker   │  │  • 1 per terminal │        │
│  │  • Terminal  │  │  • WS proxy  │  │  • :1883    │  │  • Direct mode    │        │
│  │  • Enrollment│  │  • MQTT sub  │  │  • :8083 WS │  │    and RoMON      │        │
│  │  • Settings  │  │  • Agent WS  │  │             │  │                   │        │
│  └──────────────┘  └──────────────┘  └─────────────┘  └───────────────────┘        │
│         │                 │                 │                                       │
│         └────────┬────────┘                 │                                       │
│         ┌────────┴────────┐                 │                                       │
│         │   PostgreSQL    │                 │                                       │
│         └─────────────────┘                 │                                       │
└─────────────────────────────────────────────┼───────────────────────────────────────┘
          │                       │           │                     │
          │ Direct Mode           │ MQTT Agent                      │ Container Agent
          │ (API/SSH)             │ (MQTT outbound + HTTP poll)     │ (WebSocket outbound)
          │                       │                                 │
    ┌─────┴─────┐           ┌─────┴─────┐                    ┌──────┴──────┐
┌───┴───┐   ┌───┴───┐   ┌───┴───┐   ┌───┴───┐         ┌──────┴─────┐  ┌────┴────┐
│CCR2004│   │RB5009 │   │hAP ax³│   │ hEX S │         │  CCR2004   │  │   CHR   │
│:22 SSH│   │:22 SSH│   │ IoT   │   │ IoT   │         │ Container  │  │Container│
│:8728  │   │:8728  │   │ Pkg   │   │ Pkg   │         │   Agent    │  │  Agent  │
└───────┘   └───────┘   └───────┘   └───────┘         └────────────┘  └─────────┘
  Reachable              Behind NAT (limited)             Behind NAT (full features)
```

## Components

| Component | Technology | Notes |
|-----------|------------|-------|
| Backend | FastAPI 0.115+, Uvicorn, Python 3.12 | Single process; all background services are in-process singletons |
| Database | PostgreSQL 16, SQLAlchemy 2.0 async, asyncpg, Alembic | Pool size 10, max overflow 5, 30-min recycle, pre-ping |
| RouterOS API | `RouterOS-api` (Python) | Reads through `/command` and the interface traffic endpoint reuse idle sessions from `core/routeros_pool.py` (up to 4 idle per device, closed after 30 s idle, one retry on a fresh session if a reused one is dead). Writes, connection tests and the schedulers open their own connection per call |
| SSH | asyncssh | Terminal proxy, config export (`/export`), RoMON discovery and chaining |
| MQTT client | aiomqtt | Subscribes to registration, heartbeat and response topics; reconnects every 5s |
| SNMP | pysnmp-lextudio | Optional health checks; a single module-level `SnmpEngine` is reused |
| HTTP client | httpx | NetBox API, GitHub Contents API, MikroTik firmware RSS, JustCall API, Vikunja API |
| Auth | PyJWT (HS256), passlib/bcrypt, Fernet | See [Security](security.md) |
| Rate limiting | slowapi plus a custom WebSocket limiter | See [API Reference](api.md#rate-limits) |
| Frontend | Next.js 16 (App Router), React 19, TypeScript | Standalone output; all pages are client components |
| UI | shadcn/ui (Radix), Tailwind CSS v4, Lucide icons, Geist font | |
| Terminal | @xterm/xterm with fit and web-links addons | |
| Topology | @xyflow/react | Neighbor graph |
| Charts | recharts | Interface traffic |
| MQTT broker | NanoMQ (`emqx/nanomq`) | TCP 1883, WebSocket 8083; anonymous access enabled |
| Container agent | Go 1.22, gorilla/websocket, go-routeros/routeros v3, x/crypto/ssh | ~5 MB static binary on `alpine:3.21` |

## Backend layout

```
backend/app/
├── main.py              # App factory, middleware, lifespan, router mounting
├── config.py            # pydantic-settings, read from environment
├── database.py          # Async engine, session factory, Base
├── api/                 # One router per area; business logic lives here
│   ├── auth.py          users.py        permission_sets.py
│   ├── devices.py       # Device CRUD, /command, /resource, system ops (largest file)
│   ├── staging.py       # Change review workflow
│   ├── terminal.py      # SSH terminal WebSocket (direct mode)
│   ├── romon.py         # RoMON discovery and RoMON terminal WebSocket
│   ├── wifi.py          # One-call WiFi summary (wifi/wireless detection, monitor, clients, uplink)
│   ├── kea.py           # Kea DHCP pages: prefix/site snapshot, lease history, lease table, vendor split
│   ├── units.py         calls.py        tickets.py     # Customers, Calls and Tickets pages
│   ├── backups.py       credentials.py  sites.py       firmware.py
│   ├── enrollment.py    # Enrollment keys, pending devices, adoption
│   ├── agent.py         # MQTT-agent HTTP endpoints and container-agent WebSocket
│   ├── settings.py      # System settings and system logs
│   ├── mac_vendor.py    # IEEE OUI lookup
│   └── deps.py          # Auth dependencies (CurrentUser, CurrentAdmin, ...)
├── core/                # Singletons and integrations
│   ├── agent_manager.py     # Connected container agents, pending-command futures, terminal routing
│   ├── mqtt_client.py       mqtt_handlers.py
│   ├── health_scheduler.py  snmp_client.py
│   ├── ssh_manager.py       # Direct-mode terminal sessions
│   ├── netbox_client.py     netbox_scheduler.py
│   ├── kea_client.py        kea_scheduler.py   # Kea DHCP: AP addresses, per-prefix usage + history, lease table
│   ├── units.py             units_sync.py      # Units from NetBox tenants; phone and account-name helpers
│   ├── justcall.py          calls_sync.py      # JustCall call log: client, upsert, matching calls to units
│   ├── vikunja.py           tickets_sync.py    # Tickets stored as Vikunja tasks: client, copy-back sync
│   ├── github.py            mac_vendor.py
│   ├── permissions.py       # Catalog of permission-set action strings
│   ├── device_roles.py      # Normalized device role: board inference, NetBox mapping, startup backfill
│   ├── rate_limiter.py      security.py
│   └── system_logger.py     # Batched writes to system_logs
├── models/              # SQLAlchemy models (see Data Model)
├── schemas/             # Pydantic request/response models
└── data/oui.txt         # IEEE OUI database
backend/alembic/versions/001 … 027
```

There is no separate services layer. Route handlers in `api/` call the RouterOS API, SSH, and the `core/` singletons directly.

### Startup sequence (`main.py` lifespan)

1. `Base.metadata.create_all` — creates missing tables. It does **not** add columns to existing tables, so Alembic migrations are still required after upgrades.
2. Create the default `admin` superuser if no users exist (password from `ADMIN_PASSWORD`, otherwise random and printed to the log).
3. Backfill `devices.role` for devices that have a board name but no role yet (idempotent; see [Data Model → Device roles](data-model.md#device-roles-devicesrole)).
4. Register MQTT handlers and start the MQTT client.
5. Start the health scheduler.
6. Start the NetBox scheduler, the Kea scheduler, the JustCall scheduler and the ticket scheduler.
7. Load the OUI database (downloaded from IEEE if missing).
8. Start the WebSocket rate-limiter cleanup task.

### Middleware

- Security headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, Referrer-Policy, and `Cache-Control: no-store` on `/api/*`.
- Request body limit: 10 MB.
- CORS from `CORS_ORIGINS`.
- slowapi rate limiting.

## Background services

All of these run inside the single backend process. Running more than one Uvicorn worker or replica would duplicate the schedulers and break agent routing and terminal sessions, which are held in process memory.

### Health scheduler (`core/health_scheduler.py`)

- **Ping checks at a per-role cadence** for direct-mode devices: the loop ticks every 30 s and pings each device when its role's interval has elapsed — routers 30 s, switches 60 s, access points 120 s, CPEs 300 s, OOB boxes 120 s, other 120 s by default (`health_ping_interval_<role>` settings, minimum 30 s; devices without a role use the router tier). `ping -c 1 -W 3 <host>` as a subprocess, up to 20 concurrent. A device is marked offline after 3 consecutive failures (2 for APs and CPEs, whose intervals are longer) and online on the first success.
- **SNMP check every `health_check_interval` minutes** (default 5) for direct-mode devices with SNMP enabled globally and per device. Reads sysName, sysDescr and sysUpTime using either the device's custom community/version/port or the global defaults.
- **Agent timeout**: agent-mode devices are marked offline when `last_seen` is older than `agent_timeout_threshold` minutes (default 2). Heartbeats reset `last_seen`.
- **Log retention**: deletes `system_logs` rows older than `system_log_retention_days` (default 7), run every 360 ping cycles (about 3 hours).
- Settings are cached in memory for 60 seconds, so a settings change takes effect within a minute.
- Status changes are written to `system_logs` under the `health_check` category.

### NetBox scheduler (`core/netbox_scheduler.py`)

When `netbox_enabled` is on, fetches `/api/dcim/devices/` (paginated) every `netbox_sync_interval` minutes (default 30), filtered by status and platform, and upserts `pending_devices` rows with `source="netbox"` and serial `netbox_<id>`. Adopting one creates a direct-mode device using the configured default credentials, with its role from the `netbox_role_map` setting or the built-in name patterns in `core/device_roles.py`. See [Connection Modes](connection-modes.md#netbox-import).

### WiFi collector (`core/wifi_scheduler.py`)

Every `wifi_collect_interval` minutes (default 5, `wifi_collect_enabled`) it reads the registration table and interface list of every online direct-mode device with role `ap` (one API connection each, at most 4 in flight), stamps the matching `kea_leases` rows with the AP / interface / SSID / signal / time, writes one `wifi_ap_samples` row per AP for the clients-over-time chart, and refreshes `devices.interface_macs`. It never changes device status; an unreachable AP is skipped. `GET /devices/{id}/wifi` enriches each client with its Kea lease (IP, hostname, vendor class, option-82 port, linked CPE device) on the way out.

### Kea scheduler (`core/kea_scheduler.py`)

When `kea_enabled` is on, every `kea_sync_interval` minutes (default 15) it resolves addresses for NetBox access points that have no primary IP (active NetBox devices with the configured role only) from active Kea leases by hostname, keeps adopted ones following their lease by MAC, optionally discovers non-NetBox hosts by hostname pattern, and measures active leases per NetBox CGNAT prefix into `kea_prefixes` for the Kea DHCP Leases page — against the pool size read from the Kea configuration (`config-get`) with Kea's own counters (`statistic-get-all`) as a cross-check. Each sync also appends one `kea_prefix_samples` row per prefix (90-day history for the graphs), upserts every active lease into `kea_leases` (MAC, OUI vendor class, first/last seen, linked device), logs pools crossing 80 % and infrastructure leases found inside customer pools, and records its outcome in `kea_last_success_at` / `kea_last_failure_at` / `kea_last_error` for the page's health banner. It skips the Kea call entirely when nothing needs resolving. Details in [Connection Modes](connection-modes.md#kea-dhcp-addresses-for-access-points).

### JustCall scheduler (`core/calls_sync.py`)

When `justcall_enabled` is on, every `justcall_sync_interval` minutes (default 5) it reads the call log (30 days on the first run, the last 3 days afterwards, since notes are added after a call ends), upserts `calls`, matches calls whose number is recorded at exactly one unit, and records which unit or missing account each agent note names. Calls a person assigned are never changed. The NetBox scheduler runs the units sync (`core/units_sync.py`) after each device sync.

### Ticket scheduler (`core/tickets_sync.py`)

When `vikunja_enabled` is on, every 5 minutes it reads the tasks of the configured Vikunja project that changed since the last run (everything on the first run) and copies title, state, priority and dates onto `tickets`, creating rows for tasks made in Vikunja directly. Writes go the other way at request time: the tickets API changes Vikunja first and then its own copy. See [Customers, Calls and Tickets](customers-calls-tickets.md).

### MQTT client (`core/mqtt_client.py`, `core/mqtt_handlers.py`)

Subscribes to `rosctl/+/pending/#`, `rosctl/+/devices/+/status` and `rosctl/+/devices/+/responses`. Handlers create pending devices, update heartbeats and resolve command responses. Reconnects every 5 seconds on failure; pending command futures are cancelled on reconnect. Topic formats are in [Protocols](protocols.md#mqtt-topics).

### Agent manager (`core/agent_manager.py`)

Holds the map `serial → AgentConnection` for connected container agents, each with its WebSocket, a dict of pending-command futures keyed by command id, and its terminal sessions. `send_command` creates a future, sends the frame, and waits with a timeout. Futures are cancelled when the agent disconnects or is replaced.

### System logger (`core/system_logger.py`)

Writes to both the Python logger and the `system_logs` table. Entries are buffered and flushed every 5 seconds or every 50 entries. Categories: `health_check`, `connection`, `command`, `agent`, `auth`, `device`, `backup`, `enrollment`, `settings`, `user`, `staging`, `netbox`, `kea`, `romon`.

The Python logger also writes `backend/rosctl.log`, rotated at 50 MB with five backups kept. The `app` loggers follow `LOG_LEVEL`; see [Deployment](deployment.md#logs).

## Frontend layout

Checks: `pnpm run typecheck`, `pnpm lint` (`eslint.config.mjs`: Next core-web-vitals + TypeScript; the pre-existing `set-state-in-effect`, `no-explicit-any` and `no-unescaped-entities` findings are warnings so they stay visible without blocking CI) and `pnpm test` (vitest, `*.test.ts` next to `lib/` and `components/kea/`). All three run in the `frontend-checks` CI job before images are built.

```
frontend/
├── app/
│   ├── page.tsx                 # Public landing page
│   ├── login/                   dashboard/        sites/        enrollment/
│   ├── customers/               # Units and contacts; [id]/ one unit with its contacts, tickets and calls
│   ├── calls/                   # Call log and the queue of calls needing a unit
│   ├── tickets/                 # Ticket list; [id]/ one ticket with comments and linked calls
│   ├── kea-leases/              # Kea DHCP: per-site CGNAT prefix usage; [id]/ prefix, site/[name]/ site, relays/ switch ports
│   ├── devices/
│   │   ├── page.tsx             # Device list (server-side paging/sorting/role filter, 15s status polling)
│   │   └── [id]/
│   │       ├── page.tsx         # Device workspace: sidebar + one lazy-loaded section
│   │       ├── staging/         # Staged-change review queue
│   │       ├── vlans/           # Full-page VLAN create/edit
│   │       └── bridge/          # Full-page bridge and bridge-port create/edit
│   ├── settings/page.tsx        # All system settings, users, permission sets, logs
│   └── docs/                    # Built-in end-user documentation
├── components/
│   ├── sections/                # ~110 device sections, one per RouterOS menu
│   ├── sections/flows/          # MAC trace
│   ├── simple-view/             # Role dashboards for the Simple view (ap-dashboard.tsx)
│   ├── customers/  calls/  tickets/   # Tables and dialogs for the support pages (unit picker, assign and ticket dialogs)
│   ├── kea/                     # Kea DHCP pages: lease history chart, lease table, vendor breakdown, shared tiles
│   ├── forms/                   # VLAN, bridge, bridge-port forms (staging-aware)
│   ├── terminal.tsx             # xterm.js SSH terminal
│   ├── device-sidebar.tsx       # Section tree (separate lists for direct and agent mode)
│   ├── add-device-dialog.tsx    # Direct / MQTT / container-agent tabs, generates RouterOS scripts
│   └── ui/                      # shadcn primitives
├── contexts/
│   ├── auth-context.tsx         # Token, user, roles, canWrite(action), redirect guard
│   ├── staging-context.tsx      # Per-device staging state and stageChange()
│   └── settings-context.tsx     # visible_menus
├── hooks/use-auto-refresh.ts    # Polling used by nearly every section
└── lib/
    ├── api.ts                   # Singleton API client (REST + WebSocket URL helpers)
    ├── api-cache.ts             # TTL cache with request de-duplication
    └── device-roles.ts          # Role labels, which roles get the Simple view, per-device view-mode persistence
```

### Simple and Advanced device views

`devices/[id]/page.tsx` renders one of two layouts. **Advanced** is the sidebar plus one lazy-loaded section. **Simple** drops the sidebar and renders a role dashboard — currently `components/simple-view/ap-dashboard.tsx` for access points and CPEs: status hero, tiles (clients, radios, uplink, load), WiFi networks grouped by SSID, connected devices joined with the device's own DHCP leases, health. Devices whose `role` is `ap` or `cpe` open in Simple by default; the toggle in the header persists the choice per device in `localStorage` (`rosctl_view_mode_<id>`). Every "Details" link switches to Advanced at the matching section. The dashboard polls `GET /devices/{id}/wifi` plus `/system/resource`, `/ip/dhcp-server/lease` and `/system/health` through the normal `/command` path every 10 s.

### Data flow in the device workspace

1. `devices/[id]/page.tsx` loads the device and renders the sidebar and the active section (`?section=` query parameter).
2. Each section calls `api.executeCommand(deviceId, "/path/print")`, which posts to `POST /api/v1/devices/{id}/command`. The backend runs it over the RouterOS API (direct mode) or relays it to the agent.
3. Results pass through `lib/api-cache.ts`:

| Tier | TTL | Examples |
|------|-----|----------|
| Static | 5 min | routerboard, license, identity, packages, users, certificates |
| Structural | 120 s | interfaces, IP, firewall, routing, queues, PPP, IPsec |
| Dynamic | none | resource, health, clock, connections, leases, ARP, neighbors, logs, anything containing `monitor` or `active` |

   Identical in-flight requests are de-duplicated. Any successful `resourceAction` invalidates the device's cache; refresh buttons bypass it.

4. Sections poll with `useAutoRefresh` (1 s for clock and traffic charts, 5 s for health/logs/connections, 10–60 s otherwise). All polling — device status and sections alike — pauses while the tab is hidden and refreshes once when it becomes visible again.

### Staging in the UI

CRUD components call `useStagingOptional()`. When staging is enabled on the device they call `staging.stageChange(...)` instead of `api.resourceAction(...)`, and buttons read "Stage …". `getStagedResources(type)` lets a form reference a bridge or VLAN that is only staged so far. Staging is enforced by the frontend; the backend `/resource` endpoint applies changes immediately regardless of the device's staging setting (see [Security](security.md#what-is-enforced-server-side)).

### Networking

The API base URL defaults to the relative path `/api/v1`. In Docker Compose, `next.config.mjs` rewrites `/api/*` to `BACKEND_URL` (default `http://backend:8000`). Behind a reverse proxy, route `/api` to the backend and the rewrite is never used. WebSocket URLs are derived from `window.location`. Setting `NEXT_PUBLIC_API_URL` at build time overrides this and bakes an absolute URL into the bundle.
