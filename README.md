# rosctl

RouterOS fleet management controller - manage your MikroTik devices from a single dashboard.

## Features

- **Device Management** - Add, edit, remove RouterOS devices with encrypted credential storage
- **SSH Terminal** - Browser-based terminal to any managed device via xterm.js
- **Fleet Overview** - Dashboard showing device status at a glance
- **Real-time Status** - See which devices are online/offline
- **RouterOS API Integration** - Execute commands and view device info
- **Role-Based Access Control** - Three user roles: Superuser, Admin, Viewer
- **System Operations** - Reboot and shutdown devices directly from the UI
- **Session Management** - Automatic logout on token expiry with toast notifications

## Screenshots

The dashboard provides a clean overview of your fleet:
- Device list with status indicators (online/offline)
- Click any device to view details and open SSH terminal
- Edit device credentials, enable/disable SSH terminal access

## Architecture

Controller-direct mode: the rosctl server connects TO your routers via SSH/API. Works with any RouterOS device with SSH enabled - no agent software required.

```
┌─────────────────────────────────────────────────────────┐
│                    CONTROLLER HOST                       │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐  │
│  │   Frontend   │  │   Backend    │  │ SSH Sessions  │  │
│  │   (Next.js)  │  │   (FastAPI)  │  │  (asyncssh)   │  │
│  │              │  │              │  │               │  │
│  │  • Dashboard │  │  • REST API  │  │  • 1 per      │  │
│  │  • Devices   │  │  • WS proxy  │  │    terminal   │  │
│  │  • Terminal  │  │              │  │               │  │
│  └──────────────┘  └──────────────┘  └───────────────┘  │
│                                                          │
│  ┌──────────────┐                                        │
│  │  PostgreSQL  │                                        │
│  │  • Devices   │                                        │
│  │  • Users     │                                        │
│  └──────────────┘                                        │
└─────────────────────────────────────────────────────────┘
                            │
                  Management Network
                            │
       ┌────────────────────┼────────────────────┐
       │                    │                    │
  ┌────┴────┐          ┌────┴────┐          ┌────┴────┐
  │ CCR2004 │          │ RB5009  │          │ hAP ax³ │
  │ :22 SSH │          │ :22 SSH │          │ :22 SSH │
  └─────────┘          └─────────┘          └─────────┘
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
```

When `AUTH_DISABLED=true`, no login is required - useful for local/single-user deployments.

## Usage

### 1. Add a Device

Click "Add Device" and enter:
- **Host**: IP or hostname of your RouterOS device
- **API Username/Password**: RouterOS user credentials
- **Enable SSH Terminal** (optional): Check to enable browser terminal
  - SSH credentials (defaults to API credentials if not specified)

### 2. View Device Details

Click any device to see:
- System resources (CPU, memory, uptime)
- Interfaces and IP addresses
- Firewall rules, routes, ARP table
- DHCP leases and more

### 3. Open SSH Terminal

If SSH is enabled for the device, the Terminal tab provides a full xterm.js terminal session directly to the router.

## RouterOS Device Setup

On each router you want to manage:

```routeros
# Enable SSH (if not already)
/ip/service/set ssh disabled=no port=22

# Create a user for rosctl (or use existing admin)
/user/add name=rosctl group=full password="your-strong-password"

# (Optional) Restrict access to controller IP only
/ip/firewall/filter/add chain=input src-address=<controller-ip> \
    dst-port=22 protocol=tcp action=accept \
    comment="rosctl: Allow controller SSH" place-before=0
```

## Project Structure

```
rosctl/
├── backend/              # FastAPI backend
│   ├── app/
│   │   ├── api/          # REST endpoints + WebSocket terminal
│   │   ├── core/         # Security, SSH manager
│   │   ├── models/       # SQLAlchemy models
│   │   └── schemas/      # Pydantic schemas
│   └── alembic/          # Database migrations
├── frontend/             # Next.js 15 frontend
│   ├── app/              # App router pages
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
| POST | `/api/v1/devices` | Add new device |
| GET | `/api/v1/devices/{id}` | Get device details |
| PUT | `/api/v1/devices/{id}` | Update device |
| DELETE | `/api/v1/devices/{id}` | Delete device |
| POST | `/api/v1/devices/{id}/test` | Test SSH/API connection |
| POST | `/api/v1/devices/{id}/command` | Execute RouterOS command |
| POST | `/api/v1/devices/{id}/system/reboot` | Reboot device (admin+) |
| POST | `/api/v1/devices/{id}/system/shutdown` | Shutdown device (admin+) |
| WS | `/api/v1/devices/{id}/terminal` | SSH terminal WebSocket |
| GET | `/api/v1/users` | List users (superuser only) |
| POST | `/api/v1/users` | Create user (superuser only) |
| PATCH | `/api/v1/users/{id}` | Update user (superuser only) |

## Development

### Local Development (without Docker)

**Backend:**
```bash
cd backend
python -m venv venv
venv\Scripts\activate  # Windows
pip install -r requirements.txt
alembic upgrade head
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
- Pydantic v2

### Frontend
- Next.js 15 (App Router)
- React 19
- shadcn/ui + Tailwind CSS
- xterm.js for terminal emulation

## License

MIT
