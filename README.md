# rosctl

RouterOS fleet management controller - manage your MikroTik devices from a single dashboard.

## Features

- **Device Management** - Add, edit, remove RouterOS devices with encrypted credential storage
- **Two Connection Modes**:
  - **Direct Mode** - Controller connects to routers via API/SSH (routers must be reachable)
  - **Agent Mode** - Routers connect to controller via MQTT (works behind NAT/CGNAT)
- **SSH Terminal** - Browser-based terminal to any managed device via xterm.js
- **Fleet Overview** - Dashboard showing device status at a glance
- **Real-time Status** - See which devices are online/offline
- **RouterOS API Integration** - Execute commands and view device info
- **Role-Based Access Control** - Three user roles: Superuser, Admin, Viewer
- **System Operations** - Reboot and shutdown devices directly from the UI
- **Device Enrollment** - Self-registration flow for agent mode devices
- **Session Management** - Automatic logout on token expiry with toast notifications

## Architecture

rosctl supports two connection modes:

### Direct Mode
The controller connects TO your routers via SSH/API. Works with any RouterOS device with SSH enabled - no agent software required. Best for routers on the same network or with public IPs.

### Agent Mode (MQTT + HTTP)
Routers connect TO the controller via MQTT for heartbeats and HTTP for command polling. Works with devices behind NAT/CGNAT where inbound connections aren't possible. Requires the RouterOS `iot` package. Supports on-demand data fetching with the same UI experience as direct mode.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           CONTROLLER HOST                                │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  ┌──────────────┐  │
│  │   Frontend   │  │   Backend    │  │   NanoMQ    │  │ SSH Sessions │  │
│  │   (Next.js)  │  │   (FastAPI)  │  │   (MQTT)    │  │  (asyncssh)  │  │
│  │              │  │              │  │             │  │              │  │
│  │  • Dashboard │  │  • REST API  │  │  • Broker   │  │  • 1 per     │  │
│  │  • Devices   │  │  • WS proxy  │  │  • :1883    │  │    terminal  │  │
│  │  • Terminal  │  │  • MQTT sub  │  │             │  │              │  │
│  │  • Enrollment│  │              │  │             │  │              │  │
│  └──────────────┘  └──────────────┘  └─────────────┘  └──────────────┘  │
│                                                                          │
│  ┌──────────────┐                                                        │
│  │  PostgreSQL  │                                                        │
│  │  • Devices   │                                                        │
│  │  • Users     │                                                        │
│  │  • Enrollment│                                                        │
│  └──────────────┘                                                        │
└─────────────────────────────────────────────────────────────────────────┘
          │                                    │
          │ Direct Mode                        │ Agent Mode
          │ (API/SSH)                          │ (MQTT outbound)
          │                                    │
    ┌─────┴─────┐                        ┌─────┴─────┐
    │           │                        │           │
┌───┴───┐   ┌───┴───┐               ┌────┴────┐  ┌───┴────┐
│CCR2004│   │RB5009 │               │ hAP ax³ │  │ hEX S  │
│:22 SSH│   │:22 SSH│               │ behind  │  │ behind │
│:8728  │   │:8728  │               │   NAT   │  │ CGNAT  │
└───────┘   └───────┘               └─────────┘  └────────┘
  On-prem / Reachable                  Remote / Unreachable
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

# Copy environment files
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local

# Start all services
docker compose up -d

# Backend API: http://localhost:8000
# Frontend: http://localhost:3000
```

### Configuration

Edit `backend/.env`:

```bash
# Database (auto-configured by docker-compose)
DATABASE_URL=postgresql+asyncpg://rosctl:rosctl@db:5432/rosctl

# Security
SECRET_KEY=change-this-in-production
AUTH_DISABLED=true  # Set to false for multi-user with login

# Server
HOST=0.0.0.0
PORT=8000
LOG_LEVEL=DEBUG

# MQTT Broker (internal connection)
MQTT_BROKER_HOST=mqtt
MQTT_BROKER_PORT=1883
```

When `AUTH_DISABLED=true`, no login is required - useful for local/single-user deployments.

## Usage

### Adding Devices

#### Option 1: Direct Mode (API Connection)

Click "Add Device" → "Direct API" tab and enter:
- **Host**: IP or hostname of your RouterOS device
- **API Username/Password**: RouterOS user credentials
- **Enable SSH Terminal** (optional): Check to enable browser terminal

#### Option 2: Agent Mode (MQTT)

For devices behind NAT/CGNAT:

1. Go to **Settings** and configure the MQTT Broker Address (the IP/hostname that routers can reach)
2. Go to **Enrollment** and create an Enrollment Key
3. Click "Add Device" → "via MQTT" tab
4. Copy the generated RouterOS script
5. Paste it into your RouterOS terminal (requires `iot` package)
6. The device will appear on the **Enrollment** page
7. Click "Adopt" to add it to your fleet

### View Device Details

Click any device to see:
- System resources (CPU, memory, uptime)
- Interfaces and IP addresses
- Firewall rules, routes, ARP table
- DHCP leases and more

### Open SSH Terminal

If SSH is enabled for the device (direct mode only), the Terminal tab provides a full xterm.js terminal session directly to the router.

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

### Agent Mode Setup

For devices behind NAT/CGNAT, the `iot` package must be installed:

```routeros
# Check if iot package is installed
/system/package/print where name=iot

# If not installed, download from mikrotik.com for your architecture
# Upload to router and reboot
```

Then use the generated script from the "Add Device" → "via MQTT" dialog.

## Project Structure

```
rosctl/
├── backend/              # FastAPI backend
│   ├── app/
│   │   ├── api/          # REST endpoints + WebSocket terminal
│   │   ├── core/         # Security, SSH manager, MQTT client
│   │   ├── models/       # SQLAlchemy models
│   │   └── schemas/      # Pydantic schemas
│   └── alembic/          # Database migrations
├── frontend/             # Next.js 15 frontend
│   ├── app/              # App router pages
│   │   ├── devices/      # Device list and details
│   │   ├── enrollment/   # Device enrollment page
│   │   └── settings/     # Settings and user management
│   ├── components/       # React components (shadcn/ui)
│   └── lib/              # API client, utilities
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
| POST | `/api/v1/devices/{id}/system/reboot` | Reboot device (admin+) |
| POST | `/api/v1/devices/{id}/system/shutdown` | Shutdown device (admin+) |
| WS | `/api/v1/devices/{id}/terminal` | SSH terminal WebSocket |
| GET | `/api/v1/enrollment/keys` | List enrollment keys |
| POST | `/api/v1/enrollment/keys` | Create enrollment key |
| GET | `/api/v1/enrollment/pending` | List pending devices |
| POST | `/api/v1/enrollment/adopt/{serial}` | Adopt pending device |
| GET | `/api/v1/agent/poll/{serial}` | Agent polls for commands |
| POST | `/api/v1/agent/heartbeat/{serial}` | Agent submits heartbeat |
| GET | `/api/v1/settings` | Get system settings |
| PUT | `/api/v1/settings` | Update settings (admin+) |
| GET | `/api/v1/users` | List users (superuser only) |
| POST | `/api/v1/users` | Create user (superuser only) |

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

### Rebuild After Changes

```bash
# Rebuild specific service
docker compose up -d --build backend
docker compose up -d --build frontend

# View logs
docker compose logs -f backend
```

## Tech Stack

### Backend
- FastAPI 0.115+
- PostgreSQL 16 + asyncpg
- SQLAlchemy 2.0 (async)
- asyncssh for SSH terminal
- aiomqtt for MQTT client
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
