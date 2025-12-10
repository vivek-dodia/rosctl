# rosctl Architecture

## Overview

rosctl is a controller-direct RouterOS fleet manager. The controller connects TO routers (not the other way around), making it work with any RouterOS device that has SSH enabled - no agent software required.

## System Topology

```
                    CONTROLLER HOST
    ┌─────────────────────────────────────────────────────────┐
    │  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐  │
    │  │   Frontend   │  │   Backend    │  │ SSH Sessions  │  │
    │  │   (Next.js)  │  │   (FastAPI)  │  │  (asyncssh)   │  │
    │  │              │  │              │  │               │  │
    │  │  • Dashboard │  │  • REST API  │  │  • 1 per      │  │
    │  │  • Devices   │  │  • WS proxy  │  │    terminal   │  │
    │  │  • Terminal  │  │              │  │               │  │
    │  └──────────────┘  └──────────────┘  └───────────────┘  │
    │                                                         │
    │  ┌──────────────┐                                       │
    │  │  PostgreSQL  │                                       │
    │  │  • Devices   │                                       │
    │  │  • Users     │                                       │
    │  │  • Audit     │                                       │
    │  └──────────────┘                                       │
    └─────────────────────────────────────────────────────────┘
                              │
                    Management Network
                              │
         ┌────────────────────┼────────────────────┐
         │                    │                    │
    ┌────┴────┐          ┌────┴────┐          ┌────┴────┐
    │ CCR2004 │          │ RB5009  │          │ hAP ax³ │
    │ :22 SSH │          │ :22 SSH │          │ :22 SSH │
    │ :8728 API│         │ :8728 API│         │ :8728 API│
    └─────────┘          └─────────┘          └─────────┘
```

## Tech Stack

### Backend

| Component | Technology |
|-----------|------------|
| Framework | FastAPI 0.115+ |
| ASGI | Uvicorn |
| Database | PostgreSQL 16 + asyncpg |
| ORM | SQLAlchemy 2.0 (async) |
| SSH | asyncssh |
| RouterOS API | librouteros |
| Auth | JWT (PyJWT) |
| Validation | Pydantic v2 |

### Frontend

| Component | Technology |
|-----------|------------|
| Framework | Next.js 15 (App Router) |
| React | React 19 |
| UI | shadcn/ui + Tailwind CSS |
| Terminal | xterm.js + xterm-addon-fit |
| Icons | Lucide React |

## API Endpoints

### Authentication

```
POST   /api/v1/auth/login              # Login → JWT token
POST   /api/v1/auth/register           # Register new user (first user only)
GET    /api/v1/users/me                # Get current user info
```

### User Management (Superuser only)

```
GET    /api/v1/users                   # List all users
POST   /api/v1/users                   # Create new user
PATCH  /api/v1/users/{id}              # Update user
DELETE /api/v1/users/{id}              # Delete user
```

### Device Management

```
GET    /api/v1/devices                 # List all devices
POST   /api/v1/devices                 # Add new device
GET    /api/v1/devices/{id}            # Device detail
PUT    /api/v1/devices/{id}            # Update device
DELETE /api/v1/devices/{id}            # Remove device
POST   /api/v1/devices/{id}/test       # Test connection
POST   /api/v1/devices/{id}/command    # Execute RouterOS command
POST   /api/v1/devices/{id}/terminal   # Execute terminal command (raw output)
POST   /api/v1/devices/{id}/system/reboot    # Reboot device (admin+)
POST   /api/v1/devices/{id}/system/shutdown  # Shutdown device (admin+)
```

### Terminal

```
WS     /api/v1/devices/{id}/terminal   # SSH proxy WebSocket
```

## WebSocket Protocol

The terminal uses a WebSocket connection to proxy SSH I/O between the browser and RouterOS device.

### Client → Server

```json
// Send keyboard input (base64 encoded)
{"type": "input", "data": "bHM="}

// Resize terminal
{"type": "resize", "cols": 120, "rows": 40}

// Keepalive ping
{"type": "ping"}
```

### Server → Client

```json
// Terminal output (base64 encoded)
{"type": "output", "data": "W2FkbWluQHJvdXRlcl0gPiA="}

// Connection status
{"type": "status", "connected": true}

// Error message
{"type": "error", "message": "SSH connection failed"}

// Ping response
{"type": "pong"}
```

## Data Models

### Device

```sql
CREATE TABLE devices (
    id              SERIAL PRIMARY KEY,
    uuid            UUID UNIQUE NOT NULL,

    -- Connection info
    host            VARCHAR(255) NOT NULL,
    api_port        INT DEFAULT 8728,
    api_ssl         BOOLEAN DEFAULT false,
    api_user        VARCHAR(100) NOT NULL,
    api_password    VARCHAR(255),           -- Encrypted
    ssh_port        INT DEFAULT 22,
    ssh_user        VARCHAR(100),
    ssh_password    VARCHAR(255),           -- Encrypted

    -- Identity (discovered)
    identity        VARCHAR(255),
    board           VARCHAR(100),
    serial          VARCHAR(100),
    version         VARCHAR(50),
    architecture    VARCHAR(20),

    -- Organizational
    name            VARCHAR(255),
    tags            TEXT[],
    "group"         VARCHAR(100),
    notes           TEXT,

    -- State
    status          VARCHAR(20) DEFAULT 'unknown',
    last_seen       TIMESTAMP,

    -- Metadata
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);
```

### User

```sql
CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    uuid            UUID UNIQUE NOT NULL,
    username        VARCHAR(100) UNIQUE NOT NULL,
    email           VARCHAR(255) UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(20) DEFAULT 'viewer',  -- superuser, admin, viewer
    is_active       BOOLEAN DEFAULT true,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);
```

### User Roles

| Role | Permissions |
|------|-------------|
| **superuser** | Full access: manage users, devices, system operations |
| **admin** | Manage devices, execute commands, reboot/shutdown |
| **viewer** | Read-only: view devices and data, no modifications |

## SSH Session Management

The `SSHSessionManager` class handles SSH connections:

```python
class SSHSessionManager:
    """
    Manages SSH connections to RouterOS devices.
    One SSH connection per active terminal session.
    """

    sessions: dict[str, SSHSession] = {}

    async def create_session(device_id, host, port, username, password, websocket):
        # 1. Connect via asyncssh
        conn = await asyncssh.connect(host, port, username, password)

        # 2. Create PTY with xterm-256color, raw bytes mode
        process = await conn.create_process(
            term_type="xterm-256color",
            term_size=(120, 40),
            encoding=None  # Raw bytes for binary escape sequences
        )

        # 3. Start background task to read SSH output
        # 4. Return session_id

    async def send_input(session_id, data):
        # Decode base64, write to SSH stdin

    async def resize_terminal(session_id, cols, rows):
        # Change PTY size

    async def close_session(session_id):
        # Cancel read task, close SSH, notify WebSocket
```

## Security

### Credential Encryption

Device passwords are encrypted using Fernet symmetric encryption before storage:

```python
from cryptography.fernet import Fernet

# Key derived from SECRET_KEY
cipher = Fernet(key)

# Encrypt before saving to DB
encrypted = cipher.encrypt(password.encode())

# Decrypt when needed
decrypted = cipher.decrypt(encrypted).decode()
```

### Authentication

When `AUTH_DISABLED=false`:
- JWT tokens required for all API endpoints
- Tokens include user_id and expiration
- WebSocket terminal requires token in query param

When `AUTH_DISABLED=true`:
- No authentication required
- Suitable for local/single-user deployments

## Frontend Pages

```
/                       # Dashboard - fleet overview
/devices                # Device list with status
/devices/[id]           # Device detail with sections:
                        #   - Interfaces (with traffic charts)
                        #   - IP Addresses, Routes, ARP, DNS
                        #   - DHCP Server/Client
                        #   - Firewall rules
                        #   - System Resources, Identity, Users
                        #   - Backup, Reboot (admin+)
                        #   - Terminal (SSH)
                        #   - etc.
/login                  # Login page (when auth enabled)
/settings               # User settings page
/settings/users         # User management (superuser only)
```

## Project Structure

```
rosctl/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py              # FastAPI app
│   │   ├── config.py            # Settings from ENV
│   │   ├── database.py          # Async SQLAlchemy
│   │   ├── api/
│   │   │   ├── auth.py          # Login/register
│   │   │   ├── devices.py       # Device CRUD
│   │   │   ├── terminal.py      # WebSocket SSH proxy
│   │   │   └── deps.py          # Dependencies
│   │   ├── core/
│   │   │   ├── security.py      # JWT, encryption
│   │   │   └── ssh_manager.py   # SSH sessions
│   │   ├── models/              # SQLAlchemy models
│   │   └── schemas/             # Pydantic schemas
│   ├── alembic/                 # Migrations
│   ├── Dockerfile
│   └── requirements.txt
│
├── frontend/
│   ├── app/                     # Next.js pages
│   ├── components/
│   │   ├── terminal.tsx         # xterm.js component
│   │   ├── add-device-dialog.tsx
│   │   ├── edit-device-dialog.tsx
│   │   ├── sections/            # Device detail sections
│   │   └── ui/                  # shadcn/ui components
│   ├── lib/
│   │   └── api.ts               # API client
│   ├── Dockerfile
│   └── package.json
│
├── docker-compose.yml
├── README.md
└── ARCHITECTURE.md
```

## Environment Variables

### Backend

```bash
# Database
DATABASE_URL=postgresql+asyncpg://rosctl:password@localhost:5432/rosctl

# Security
SECRET_KEY=your-secret-key-here
ACCESS_TOKEN_EXPIRE_MINUTES=60
AUTH_DISABLED=true              # Skip auth for local dev

# Server
HOST=0.0.0.0
PORT=8000
LOG_LEVEL=DEBUG

# CORS
CORS_ORIGINS=http://localhost:3000
```

### Frontend

```bash
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

## Future Considerations

1. **Background poller** - Periodic health checks, metric collection
2. **Config backup** - Store and diff router configurations
3. **Bulk operations** - Run commands across multiple devices
4. ~~**RBAC** - Role-based access (admin, operator, viewer)~~ ✅ Implemented
5. **Multi-tenancy** - Organizations with separate device pools
6. **Audit logging** - Track all actions for compliance
7. **SSH key auth** - Support key-based authentication
8. **Firmware management** - Track and update RouterOS versions
