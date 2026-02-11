# rosctl

RouterOS fleet management controller - manage your MikroTik devices from a centralized web interface.

## Features

- **Device Management** - Add, edit, remove RouterOS devices with encrypted credential storage
- **Saved Credentials** - Store reusable credential sets (API/SSH) for quick device onboarding
- **Three Connection Modes**:
  - **Direct Mode** - Controller connects to routers via API/SSH (routers must be reachable)
  - **MQTT Agent** - Routers connect to controller via MQTT (works behind NAT/CGNAT, requires `iot` package)
  - **Container Agent** - Go agent runs inside RouterOS container (full features, requires `container` package)
- **SSH Terminal** - Browser-based terminal via xterm.js (Direct mode and Container Agent mode)
- **Configuration Backups** - Export RouterOS configs with database storage and optional GitHub sync
- **Firmware Version Tracking** - Check latest RouterOS versions and see which devices need updates
- **Dashboard** - Fleet overview with total devices, online/offline counts, connection mode breakdown, and firmware update status
- **Real-time Status** - See which devices are online/offline with live "Updated Xs ago" indicator
- **Background Health Checks** - SNMP-based monitoring for direct-mode devices, agent timeout detection
- **Sites** - Organize devices by physical location or logical grouping
- **RouterOS API Integration** - Execute commands and view device info
- **Configuration Management** - CRUD operations for VLANs, bridges, IP addresses, firewall rules, and more with safety guards
- **Neighbors Topology** - Interactive network topology view showing discovered LLDP/CDP neighbors with React Flow
- **Configuration Staging** - Stage changes for review before applying to devices. Supports bulk approve/reject/execute with dependency-aware ordering
- **Permission Sets** - Granular action-based permissions beyond roles. Assign specific write capabilities (e.g., PVID changes, interface comments) to users
- **Inline Interface Editing** - Edit interface comments and PVID directly from the interfaces table with popover UI
- **Role-Based Access Control** - Three user roles: Superuser, Admin, Viewer with optional permission set overrides
- **Section Overviews** - Quick summary dashboards for Interfaces, IP, Firewall, Routing, VPN, Tools, Switch, and Hotspot menus
- **System Operations** - Reboot and shutdown devices directly from the UI
- **Device Enrollment** - Self-registration flow for agent mode devices
- **NetBox Integration** - Import devices from NetBox DCIM with automatic sync and default credential assignment
- **Global Search** - Quick device search with Cmd+K command palette
- **Session Management** - Automatic logout on token expiry with toast notifications
- **Full-Height UI** - Terminal, logs, and topology views use full available screen space
- **System Logs** - Track connection errors, health check failures, command execution, auth events with 7-day retention
- **MAC Vendor Lookup** - Identify device manufacturers with hover tooltips using local IEEE OUI database
- **VPN Support** - View WireGuard, IPsec, ZeroTier, L2TP, and PPP configurations
- **Smart API Caching** - Request deduplication and tiered caching (static 5min, structural 120s, dynamic live) for faster UI

## Security

- **Encrypted Credentials** - Device passwords are encrypted at rest using Fernet symmetric encryption
- **Sanitized Error Messages** - API errors are sanitized to prevent credential leakage in error responses
- **Role-Based Access** - Viewers cannot access terminal or modify devices
- **JWT Authentication** - Secure token-based auth with configurable expiry
- **Rate Limiting** - API endpoints are rate-limited to prevent abuse (login: 5/min, register: 3/min, commands: 300/min)
- **CRUD Safety Guards** - Device identity verification (serial + hostname) before any configuration changes
- **Resource Whitelist** - Only approved RouterOS resources can be modified via CRUD operations
- **Staging Approval** - Optionally require a different superuser to approve staged changes (peer review)
- **Audit Logging** - All CRUD operations are logged with device ID, action, and parameters

## Architecture

rosctl supports three connection modes:

### Direct Mode
The controller connects TO your routers via SSH/API. Works with any RouterOS device with SSH enabled - no agent software required. Best for routers on the same network or with public IPs.

### MQTT Agent Mode
Routers connect TO the controller via MQTT for heartbeats and HTTP for command polling. Works with devices behind NAT/CGNAT where inbound connections aren't possible. Requires the RouterOS `iot` package. Supports on-demand data fetching with the same UI experience as direct mode.

### Container Agent Mode
A lightweight Go agent (~5MB) runs inside a RouterOS container, maintaining a persistent WebSocket connection to the controller. Provides full bidirectional communication, real-time metrics, and SSH terminal proxy. Terminal access works even for devices behind NAT/firewalls - the agent proxies SSH connections locally. Requires RouterOS 7.4+ with the `container` package enabled.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CONTROLLER HOST                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  ┌───────────────────┐  │
│  │   Frontend   │  │   Backend    │  │   NanoMQ    │  │   SSH Sessions    │  │
│  │   (Next.js)  │  │   (FastAPI)  │  │   (MQTT)    │  │    (asyncssh)     │  │
│  │              │  │              │  │             │  │                   │  │
│  │  • Devices   │  │  • REST API  │  │  • Broker   │  │  • 1 per terminal │  │
│  │  • Terminal  │  │  • WS proxy  │  │  • :1883    │  │  • Direct mode    │  │
│  │  • Enrollment│  │  • MQTT sub  │  │             │  │                   │  │
│  │  • Settings  │  │  • Agent WS  │  │             │  │                   │  │
│  └──────────────┘  └──────────────┘  └─────────────┘  └───────────────────┘  │
│                                                                               │
│  ┌──────────────┐                                                             │
│  │  PostgreSQL  │                                                             │
│  │  • Devices   │                                                             │
│  │  • Users     │                                                             │
│  │  • Enrollment│                                                             │
│  └──────────────┘                                                             │
└───────────────────────────────────────────────────────────────────────────────┘
          │                       │                         │
          │ Direct Mode           │ MQTT Agent              │ Container Agent
          │ (API/SSH)             │ (outbound MQTT)         │ (WebSocket)
          │                       │                         │
    ┌─────┴─────┐           ┌─────┴─────┐            ┌──────┴──────┐
    │           │           │           │            │             │
┌───┴───┐   ┌───┴───┐   ┌───┴───┐   ┌───┴───┐   ┌────┴────┐  ┌─────┴─────┐
│CCR2004│   │RB5009 │   │hAP ax³│   │ hEX S │   │ CCR2004 │  │    CHR    │
│:22 SSH│   │:22 SSH│   │ IoT   │   │ IoT   │   │Container│  │ Container │
│:8728  │   │:8728  │   │ Pkg   │   │ Pkg   │   │  Agent  │  │   Agent   │
└───────┘   └───────┘   └───────┘   └───────┘   └─────────┘  └───────────┘
  On-prem / Reachable      Behind NAT/CGNAT           Behind NAT/CGNAT
                           (Limited features)         (Full features)
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full details.

## Quick Start

### Prerequisites

- Docker & Docker Compose

### Start the Stack

```bash
# Clone the repo
git clone https://github.com/vivek-dodia/rosctl.git
cd rosctl

# Start all services
docker compose up -d

# Backend API: http://localhost:8000
# Frontend: http://localhost:3200
```

### Default Admin Account

On first startup, rosctl creates an `admin` superuser account. The password is set by the `ADMIN_PASSWORD` environment variable in `docker-compose.yml`. If not set, a secure random password is auto-generated and printed to the backend logs:

```bash
docker compose logs backend | grep "Password:"
```

To set a custom password, edit the `ADMIN_PASSWORD` value in `docker-compose.yml` under the backend service environment, then recreate the stack with `docker compose up -d`.

### Configuration

The `docker-compose.yml` file is the source of truth for Docker deployments. Key environment variables on the backend service:

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql+asyncpg://rosctl:rosctl@db:5432/rosctl` | PostgreSQL connection string |
| `SECRET_KEY` | `dev-secret-key-change-in-production` | JWT signing key (change in production) |
| `AUTH_DISABLED` | `false` | Set to `true` to skip login (single-user mode) |
| `ADMIN_PASSWORD` | `admin` | Initial admin password (only used on first startup) |
| `MQTT_BROKER_HOST` | `mqtt` | Internal MQTT broker hostname |
| `LOG_LEVEL` | `DEBUG` | Logging level |

For local development without Docker, copy `backend/.env.example` to `backend/.env` and edit as needed.

## Usage

### Adding Devices

#### Option 1: Direct Mode (API Connection)

Click "Add Device" → "Direct API" tab and enter:
- **Host**: IP or hostname of your RouterOS device
- **API Credentials**: Select from saved credential sets or enter manually
- **Enable SSH Terminal** (optional): Check to enable browser terminal, with option to use saved SSH credentials

**Tip**: Save frequently-used credentials in **Settings** → **Saved Credentials** to speed up device onboarding.

#### Option 2: MQTT Agent Mode

For devices behind NAT/CGNAT using the lightweight MQTT-based agent:

1. Go to **Settings** and configure the MQTT Broker Address (the IP/hostname that routers can reach)
2. Go to **Enrollment** and create an Enrollment Key
3. Click "Add Device" → "via MQTT" tab
4. Copy the generated RouterOS script
5. Paste it into your RouterOS terminal (requires `iot` package)
6. The device will appear on the **Enrollment** page
7. Click "Adopt" to add it to your fleet

#### Option 3: Container Agent Mode

For full-featured agent support on RouterOS devices with container capability:

1. Go to **Enrollment** and create an Enrollment Key
2. Click "Add Device" → "Container Agent" tab
3. Configure the rosctl URL (WebSocket endpoint that routers can reach)
4. Copy the generated RouterOS script
5. Paste it into your RouterOS terminal (requires `container` package enabled)
6. The device will appear on the **Enrollment** page
7. Click "Adopt" to add it to your fleet

**Note**: Container agent requires RouterOS 7.4+ with the container package. You may need to enable device-mode for containers:
```routeros
/system/device-mode/update container=yes
```
This requires physical confirmation (power cycle or reset button press) on the device.

#### Option 4: NetBox Import

For organizations using NetBox for DCIM:

1. Go to **Settings** → **NetBox Integration**
2. Enable NetBox and configure:
   - **NetBox URL**: Your NetBox instance URL
   - **API Token**: NetBox API token with read access to devices
   - **Status Filter**: Comma-separated statuses to import (e.g., "active")
   - **Platform Filter**: Optional platform name filter (e.g., "mikrotik")
   - **Sync Interval**: Minutes between automatic syncs (default: 30)
3. Configure default credentials for adopted devices:
   - **Default API Credential**: Saved credential set for RouterOS API access
   - **Default SSH Credential**: Saved credential set for SSH terminal access
4. Click **Test Connection** to verify NetBox API access
5. Click **Fetch Now** to immediately sync devices
6. Go to **Enrollment** - NetBox devices appear with a purple badge
7. Click **Adopt** to add a device to your fleet with the configured defaults

**Note**: NetBox devices are imported as direct-mode devices. The device's primary IP from NetBox is used as the host address. Device info (version, board, identity) is automatically fetched from the device upon adoption.

### View Device Details

Click any device to see:
- **Section Overviews** - Summary dashboards with stats cards and quick navigation:
  - Interfaces Overview: Total interfaces, Ethernet, VLANs, Bonding, Bridges, Wireless
  - IP Overview: Addresses, DHCP Leases, Routes, ARP entries, DNS, IP Pools
  - Firewall Overview: Filter rules, NAT rules, Mangle, Connections, Address Lists
  - Routing Overview: BGP peers, OSPF neighbors, BFD sessions, Tables, MPLS
  - VPN Overview: WireGuard peers, IPsec tunnels, PPP sessions, L2TP server
  - Tools Overview: Netwatch hosts, Traffic Flow, E-mail config, Graphing
  - Switch Overview: Switch chips, ports, VLANs (hardware switching)
  - Hotspot Overview: Servers, users, active sessions, walled garden rules
- System resources (CPU, memory, uptime)
- Interfaces and IP addresses
- Firewall rules, routes, ARP table
- DHCP leases and more
- Neighbors topology (interactive graph of LLDP/CDP discovered devices)

### Open SSH Terminal

The Terminal tab provides a full xterm.js terminal session to the router:

- **Direct Mode**: rosctl connects directly to the device's SSH port (must be reachable)
- **Container Agent Mode**: The agent proxies SSH connections locally on the device (works behind NAT)
- **MQTT Mode**: Terminal is not available (consider using Container Agent instead)

## RouterOS Device Setup

### Direct Mode Setup

On each router you want to manage via direct mode:

```routeros
# Enable API
/ip/service/set api disabled=no port=8728

# Enable SSH (for terminal access)
/ip/service/set ssh disabled=no port=22

# Create a user for rosctl (or use existing admin)
/user/add name=rosctl group=full password="your-strong-password"

# (Optional) Restrict access to controller IP only
/ip/firewall/filter/add chain=input src-address=<controller-ip> \
    dst-port=22,8728 protocol=tcp action=accept \
    comment="rosctl: Allow controller" place-before=0
```

### MQTT Agent Mode Setup

For devices behind NAT/CGNAT, the `iot` package must be installed:

```routeros
# Check if iot package is installed
/system/package/print where name=iot

# If not installed, download from mikrotik.com for your architecture
# Upload to router and reboot
```

Then use the generated script from the "Add Device" → "via MQTT" dialog.

### Container Agent Mode Setup

For full-featured agent support, the `container` package must be installed and device-mode enabled:

```routeros
# Check if container package is installed
/system/package/print where name=container

# If not installed, download from mikrotik.com for your architecture
# Upload to router and reboot

# Enable device-mode for containers (requires physical confirmation)
/system/device-mode/update container=yes
# After running this, physically power cycle the router or press reset button

# Verify container support is enabled
/system/device-mode/print
```

Then use the generated script from the "Add Device" → "Container Agent" dialog.

**Supported Hardware for Container Agent:**
- x86/CHR (Cloud Hosted Router)
- CCR2xxx series (ARM64)
- RB5009 series (ARM64)
- Other ARM64 devices with sufficient resources

## Project Structure

```
rosctl/
├── backend/              # FastAPI backend
│   ├── app/
│   │   ├── api/          # REST endpoints (devices, auth, firmware, terminal, sites, etc.)
│   │   ├── core/         # Security, SSH manager, MQTT client, Agent manager, SNMP client, Health scheduler
│   │   ├── models/       # SQLAlchemy models
│   │   └── schemas/      # Pydantic schemas
│   └── alembic/          # Database migrations
├── frontend/             # Next.js 15 frontend
│   ├── app/              # App router pages
│   │   ├── devices/      # Device list, details (/devices/[id]), and staging (/devices/[id]/staging)
│   │   ├── docs/         # Built-in documentation pages
│   │   ├── enrollment/   # Device enrollment page
│   │   └── settings/     # Settings and user management
│   ├── components/       # React components (shadcn/ui)
│   │   └── sections/     # 100+ device detail section components
│   └── lib/              # API client, utilities
├── agent/                # Go container agent
│   ├── main.go           # Agent entry point
│   ├── routeros/         # RouterOS API client
│   ├── Dockerfile        # Multi-arch container image
│   └── Makefile          # Build targets
├── docker-compose.yml    # Full stack deployment
└── ARCHITECTURE.md       # Technical specification
```

## API Documentation

Once the backend is running:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

### Key Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/devices` | List all devices |
| POST | `/api/v1/devices` | Add new device (direct mode) |
| GET | `/api/v1/devices/{id}` | Get device details |
| PUT | `/api/v1/devices/{id}` | Update device |
| DELETE | `/api/v1/devices/{id}` | Delete device |
| POST | `/api/v1/devices/{id}/test` | Test API connection |
| POST | `/api/v1/devices/{id}/command` | Execute RouterOS command |
| POST | `/api/v1/devices/{id}/resource` | CRUD operations (add/set/remove/enable/disable) |
| POST | `/api/v1/devices/{id}/system/reboot` | Reboot device (admin+) |
| POST | `/api/v1/devices/{id}/system/shutdown` | Shutdown device (admin+) |
| WS | `/api/v1/devices/{id}/terminal` | SSH terminal WebSocket |
| GET | `/api/v1/devices/{id}/backups` | List device backups |
| POST | `/api/v1/devices/{id}/backups` | Create new backup |
| GET | `/api/v1/backups/{id}` | Get backup with config |
| GET | `/api/v1/backups/{id}/download` | Download as .rsc file |
| POST | `/api/v1/backups/{id}/push-github` | Push to GitHub |
| POST | `/api/v1/backups/{id}/restore` | Restore backup to device |
| DELETE | `/api/v1/backups/{id}` | Delete backup |
| GET | `/api/v1/enrollment/keys` | List enrollment keys |
| POST | `/api/v1/enrollment/keys` | Create enrollment key |
| GET | `/api/v1/enrollment/pending` | List pending devices |
| POST | `/api/v1/enrollment/adopt/{serial}` | Adopt pending device |
| GET | `/api/v1/agent/poll/{serial}` | MQTT agent polls for commands |
| POST | `/api/v1/agent/heartbeat/{serial}` | MQTT agent submits heartbeat |
| POST | `/api/v1/agent/response/{serial}` | MQTT agent submits command result |
| WS | `/api/v1/agent/ws` | Container agent WebSocket |
| GET | `/api/v1/agent/ws/status` | Connected container agents |
| POST | `/api/v1/agent/ws/send/{serial}` | Send command to connected container agent |
| GET | `/api/v1/settings` | Get system settings |
| GET | `/api/v1/settings/public` | Get public settings (no auth required) |
| PUT | `/api/v1/settings` | Update settings (admin+) |
| GET | `/api/v1/users` | List users (superuser only) |
| POST | `/api/v1/users` | Create user (superuser only) |
| GET | `/api/v1/firmware` | Get latest RouterOS versions |
| POST | `/api/v1/firmware/check` | Check if update available for version |
| GET | `/api/v1/credentials` | List saved credential sets (admin+) |
| POST | `/api/v1/credentials` | Create credential set (admin+) |
| DELETE | `/api/v1/credentials/{id}` | Delete credential set (admin+) |
| GET | `/api/v1/sites` | List all sites |
| POST | `/api/v1/sites` | Create site (admin+) |
| PUT | `/api/v1/sites/{id}` | Update site (admin+) |
| DELETE | `/api/v1/sites/{id}` | Delete site (admin+) |
| GET | `/api/v1/devices/status` | Get device statuses (lightweight, DB only) |
| POST | `/api/v1/devices/status/check` | Live bulk device status check |
| GET | `/api/v1/devices/dashboard` | Get dashboard stats (counts, modes, firmware) |
| GET | `/api/v1/settings/logs` | List system logs with filtering and pagination |
| GET | `/api/v1/settings/logs/stats` | Get log statistics (counts by level/category) |
| DELETE | `/api/v1/settings/logs` | Clear all system logs (superuser only) |
| POST | `/api/v1/settings/netbox/test` | Test NetBox connection |
| POST | `/api/v1/settings/netbox/fetch` | Trigger manual NetBox sync |
| GET | `/api/v1/mac-vendor/lookup` | Look up vendor for a MAC address |
| POST | `/api/v1/mac-vendor/lookup/batch` | Batch lookup (max 100 MACs) |
| GET | `/api/v1/mac-vendor/stats` | OUI database statistics |
| POST | `/api/v1/mac-vendor/update` | Update OUI database from IEEE |
| GET | `/api/v1/devices/{id}/staging` | Get device staging settings |
| PUT | `/api/v1/devices/{id}/staging` | Update staging settings |
| GET | `/api/v1/devices/{id}/staging/changes` | List staged changes (filterable by status) |
| POST | `/api/v1/devices/{id}/staging/changes` | Create a staged change |
| PATCH | `/api/v1/devices/{id}/staging/changes/{cid}` | Update a pending staged change |
| DELETE | `/api/v1/devices/{id}/staging/changes/{cid}` | Delete a staged change |
| POST | `/api/v1/devices/{id}/staging/approve` | Bulk approve staged changes (superuser) |
| POST | `/api/v1/devices/{id}/staging/reject` | Bulk reject staged changes (superuser) |
| POST | `/api/v1/devices/{id}/staging/execute` | Execute approved changes with dependency ordering |
| GET | `/api/v1/users/me` | Get current user info with permissions |
| PATCH | `/api/v1/users/{id}` | Update user (superuser only) |
| DELETE | `/api/v1/users/{id}` | Delete user (superuser only) |
| GET | `/api/v1/permission-sets` | List permission sets (superuser) |
| POST | `/api/v1/permission-sets` | Create permission set (superuser) |
| PATCH | `/api/v1/permission-sets/{id}` | Update permission set (superuser) |
| DELETE | `/api/v1/permission-sets/{id}` | Delete permission set (superuser) |
| GET | `/api/v1/permission-sets/actions` | List all available permission actions |
| POST | `/api/v1/devices/{id}/dns/flush` | Flush device DNS cache |
| POST | `/api/v1/devices/{id}/packages/check` | Check for package updates |
| POST | `/api/v1/devices/{id}/packages/install` | Install package updates |
| GET | `/api/v1/devices/{id}/interface/{name}/traffic` | Real-time interface traffic stats |

## Development

### Local Development (without Docker)

**Backend:**
```bash
cd backend
python -m venv venv
source venv/bin/activate  # or venv\Scripts\activate on Windows
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
pnpm install
pnpm dev
```

### Production Deployment with `docker-compose.override.yml`

For production or remote deployments, create a `docker-compose.override.yml` (gitignored) to override environment variables without modifying the tracked `docker-compose.yml`. Docker Compose automatically merges the override file.

```yaml
# docker-compose.override.yml
services:
  backend:
    environment:
      CORS_ORIGINS: http://localhost:3200,http://127.0.0.1:3200,https://your-domain.com
      ADMIN_PASSWORD: "your-secure-password"

  frontend:
    environment:
      NEXT_PUBLIC_API_URL: https://your-domain.com/api/v1
```

This keeps the main `docker-compose.yml` clean for development while allowing host-specific configuration. To update after new releases:

```bash
git pull
docker compose pull
docker compose up -d
```

The override file persists across pulls since it's gitignored.

### Docker Development Notes

The Docker Compose stack uses pre-built images from `ghcr.io`. There are no volume mounts for live reloading — the code is baked into the images.

### Updating After New Releases

After a new release, pull the latest images and recreate the containers:

```bash
docker compose pull
docker compose up -d
```

### Database Migrations

If the pull includes database schema changes (new tables, columns, etc.), run migrations:

```bash
# Run Alembic migrations inside the backend container
docker compose exec backend alembic upgrade head
```

You'll know migrations are needed if you see SQLAlchemy errors about missing columns/tables in the backend logs.

```bash
# View logs
docker compose logs -f backend
docker compose logs -f frontend
```

## Tech Stack

### Backend
- FastAPI 0.115+
- PostgreSQL 16 + asyncpg
- SQLAlchemy 2.0 (async)
- asyncssh for SSH terminal
- aiomqtt for MQTT client
- pysnmp for SNMP health checks
- slowapi for rate limiting
- Pydantic v2

### Frontend
- Next.js 15 (App Router)
- React 19
- shadcn/ui + Tailwind CSS
- xterm.js for terminal emulation

### Infrastructure
- NanoMQ MQTT broker
- Docker Compose

## License

MIT
