# rosctl Architecture

## Overview

rosctl is a RouterOS fleet manager that supports two connection modes:
- **Direct Mode**: Controller connects TO routers via API/SSH
- **Agent Mode**: Routers connect TO controller via MQTT (for NAT/CGNAT scenarios)

## System Topology

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CONTROLLER HOST                                 │
│                                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  ┌───────────────────┐ │
│  │   Frontend   │  │   Backend    │  │   NanoMQ    │  │   SSH Sessions    │ │
│  │   (Next.js)  │  │   (FastAPI)  │  │   (MQTT)    │  │    (asyncssh)     │ │
│  │              │  │              │  │             │  │                   │ │
│  │  • Dashboard │  │  • REST API  │  │  • Broker   │  │  • 1 per terminal │ │
│  │  • Devices   │  │  • WS proxy  │  │  • :1883    │  │  • Direct mode    │ │
│  │  • Terminal  │  │  • MQTT sub  │  │             │  │    only           │ │
│  │  • Enrollment│  │  • Handlers  │  │             │  │                   │ │
│  │  • Settings  │  │              │  │             │  │                   │ │
│  └──────────────┘  └──────────────┘  └─────────────┘  └───────────────────┘ │
│         │                 │                 │                               │
│         └────────┬────────┘                 │                               │
│                  │                          │                               │
│         ┌────────┴────────┐                 │                               │
│         │   PostgreSQL    │                 │                               │
│         │   • Devices     │                 │                               │
│         │   • Users       │                 │                               │
│         │   • Enrollment  │                 │                               │
│         │   • Settings    │                 │                               │
│         └─────────────────┘                 │                               │
└─────────────────────────────────────────────┼───────────────────────────────┘
                      │                       │
                      │ Direct Mode           │ Agent Mode
                      │ (API/SSH inbound)     │ (MQTT outbound from router)
                      │                       │
                ┌─────┴─────┐           ┌─────┴─────┐
                │           │           │           │
           ┌────┴────┐ ┌────┴────┐ ┌────┴────┐ ┌────┴────┐
           │ CCR2004 │ │ RB5009  │ │ hAP ax³ │ │ hEX S   │
           │ :22 SSH │ │ :22 SSH │ │ behind  │ │ behind  │
           │ :8728   │ │ :8728   │ │   NAT   │ │  CGNAT  │
           └─────────┘ └─────────┘ └─────────┘ └─────────┘
             Reachable              Unreachable (outbound only)
```

## Connection Modes

### Direct Mode

Traditional controller-to-device connectivity:

1. Controller stores device IP, API port, SSH port, credentials
2. Controller initiates connections to devices
3. Works for devices with reachable IPs (same network, VPN, public IP)
4. Supports full SSH terminal via WebSocket proxy
5. Status checked by polling API connection

### Agent Mode (MQTT)

For devices behind NAT/CGNAT where inbound connections aren't possible:

1. Device runs a lightweight agent script (RouterOS `iot` package)
2. Agent connects outbound to MQTT broker on controller
3. Heartbeats sent every 30 seconds to maintain status
4. Commands sent via MQTT topics (future: command execution)
5. No direct SSH terminal (device not reachable)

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
| MQTT | aiomqtt |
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

### Infrastructure

| Component | Technology |
|-----------|------------|
| MQTT Broker | NanoMQ |
| Database | PostgreSQL 16 |
| Container | Docker Compose |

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
POST   /api/v1/devices                 # Add new device (direct mode)
GET    /api/v1/devices/{id}            # Device detail
PUT    /api/v1/devices/{id}            # Update device
DELETE /api/v1/devices/{id}            # Remove device
POST   /api/v1/devices/{id}/test       # Test connection (direct mode)
POST   /api/v1/devices/{id}/command    # Execute RouterOS command
POST   /api/v1/devices/{id}/terminal   # Execute terminal command
POST   /api/v1/devices/{id}/system/reboot    # Reboot device (admin+)
POST   /api/v1/devices/{id}/system/shutdown  # Shutdown device (admin+)
POST   /api/v1/devices/status/check    # Bulk status check
```

### Enrollment (Agent Mode)

```
GET    /api/v1/enrollment/keys         # List enrollment keys
POST   /api/v1/enrollment/keys         # Create enrollment key
DELETE /api/v1/enrollment/keys/{id}    # Delete enrollment key
GET    /api/v1/enrollment/pending      # List pending devices
POST   /api/v1/enrollment/adopt/{serial}   # Adopt pending device
DELETE /api/v1/enrollment/reject/{serial}  # Reject pending device
```

### Settings

```
GET    /api/v1/settings/public         # Public settings (no auth)
GET    /api/v1/settings                # Get settings (auth required)
PUT    /api/v1/settings                # Update settings (admin+)
```

### Terminal

```
WS     /api/v1/devices/{id}/terminal   # SSH proxy WebSocket (direct mode)
```

## MQTT Topics

Agent mode devices communicate via MQTT:

### Registration (Device → Controller)

```
rosctl/{org_id}/pending/{serial}
```

Payload:
```json
{
  "enrollment_key": "enroll_xxx...",
  "system": {
    "serial": "HGJ09SE8NZF",
    "identity": "router-name",
    "board": "CCR2004-1G-12S+2XS",
    "version": "7.14.2 (stable)",
    "architecture": "arm64"
  }
}
```

### Heartbeat (Device → Controller)

```
rosctl/{org_id}/devices/{serial}/status
```

Payload: `online:{serial}` (simple format for RouterOS compatibility)

### Commands (Controller → Device) - Future

```
rosctl/{org_id}/devices/{serial}/commands
```

### Responses (Device → Controller) - Future

```
rosctl/{org_id}/devices/{serial}/responses
```

## WebSocket Protocol

The terminal uses WebSocket to proxy SSH I/O between browser and RouterOS.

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

    -- Connection mode
    connection_mode VARCHAR(20) DEFAULT 'direct',  -- 'direct' or 'agent'

    -- Direct mode connection info
    host            VARCHAR(255),
    api_port        INT DEFAULT 8728,
    api_ssl         BOOLEAN DEFAULT false,
    api_user        VARCHAR(100),
    api_password    VARCHAR(255),           -- Encrypted
    ssh_port        INT DEFAULT 22,
    ssh_user        VARCHAR(100),
    ssh_password    VARCHAR(255),           -- Encrypted

    -- Agent mode info
    mqtt_client_id  VARCHAR(255),
    org_id          VARCHAR(100),
    adopted_at      TIMESTAMP,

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
    agent_metrics   JSONB,

    -- Metadata
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);
```

### Enrollment Key

```sql
CREATE TABLE enrollment_keys (
    id          SERIAL PRIMARY KEY,
    key         VARCHAR(255) UNIQUE NOT NULL,  -- enroll_xxx...
    org_id      VARCHAR(100) NOT NULL,
    description VARCHAR(255),
    uses        INT DEFAULT 0,
    max_uses    INT,                           -- NULL = unlimited
    created_at  TIMESTAMP DEFAULT NOW(),
    expires_at  TIMESTAMP                      -- NULL = never
);
```

### Pending Device

```sql
CREATE TABLE pending_devices (
    id              SERIAL PRIMARY KEY,
    serial          VARCHAR(100) UNIQUE NOT NULL,
    enrollment_key  VARCHAR(255) NOT NULL,
    org_id          VARCHAR(100) NOT NULL,
    board           VARCHAR(100),
    version         VARCHAR(50),
    identity        VARCHAR(255),
    architecture    VARCHAR(20),
    payload         JSONB,
    first_seen      TIMESTAMP DEFAULT NOW(),
    last_seen       TIMESTAMP DEFAULT NOW()
);
```

### System Settings

```sql
CREATE TABLE system_settings (
    id      SERIAL PRIMARY KEY,
    key     VARCHAR(100) UNIQUE NOT NULL,
    value   TEXT NOT NULL
);
```

Current settings:
- `mqtt_public_host` - MQTT broker address for agent scripts
- `mqtt_public_port` - MQTT broker port (default: 1883)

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
| **superuser** | Full access: manage users, devices, settings, system operations |
| **admin** | Manage devices, execute commands, reboot/shutdown, update settings |
| **viewer** | Read-only: view devices and data, no modifications |

## Agent Script Flow

When a user adds a device via MQTT:

1. User creates an enrollment key in the UI
2. User copies generated RouterOS script from "Add Device" → "via MQTT"
3. Script is pasted into RouterOS terminal
4. Script:
   - Configures MQTT broker connection (using `iot` package)
   - Creates heartbeat script and scheduler (every 30s)
   - Sends registration message with enrollment key and system info
5. Backend receives registration via MQTT subscription
6. Device appears in "Pending Devices" on Enrollment page
7. Admin clicks "Adopt" to add device to fleet
8. Device record created with `connection_mode = 'agent'`
9. Heartbeats update device status to "online"

## SSH Session Management

The `SSHSessionManager` class handles SSH connections (direct mode only):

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

Device passwords are encrypted using Fernet symmetric encryption:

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
                        #   - Terminal (SSH) - direct mode only
/enrollment             # Device enrollment (agent mode)
                        #   - Enrollment keys management
                        #   - Pending devices list
                        #   - Adopt/reject actions
/login                  # Login page (when auth enabled)
/settings               # System settings
                        #   - MQTT broker configuration
/settings/users         # User management (superuser only)
```

## Project Structure

```
rosctl/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py              # FastAPI app, lifespan
│   │   ├── config.py            # Settings from ENV
│   │   ├── database.py          # Async SQLAlchemy
│   │   ├── api/
│   │   │   ├── auth.py          # Login/register
│   │   │   ├── devices.py       # Device CRUD + commands
│   │   │   ├── enrollment.py    # Agent enrollment
│   │   │   ├── settings.py      # System settings
│   │   │   ├── terminal.py      # WebSocket SSH proxy
│   │   │   ├── users.py         # User management
│   │   │   └── deps.py          # Dependencies
│   │   ├── core/
│   │   │   ├── security.py      # JWT, encryption
│   │   │   ├── ssh_manager.py   # SSH sessions
│   │   │   ├── mqtt_client.py   # MQTT connection
│   │   │   └── mqtt_handlers.py # Message handlers
│   │   ├── models/              # SQLAlchemy models
│   │   └── schemas/             # Pydantic schemas
│   ├── Dockerfile
│   └── requirements.txt
│
├── frontend/
│   ├── app/
│   │   ├── page.tsx             # Dashboard
│   │   ├── devices/             # Device pages
│   │   ├── enrollment/          # Enrollment page
│   │   ├── settings/            # Settings pages
│   │   └── login/               # Login page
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

# MQTT (internal broker connection)
MQTT_BROKER_HOST=mqtt
MQTT_BROKER_PORT=1883
MQTT_CLIENT_ID=rosctl-controller
MQTT_BASE_TOPIC=rosctl
```

### Frontend

```bash
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

## Future Considerations

1. **Command execution via MQTT** - Send commands to agent mode devices
2. **Background poller** - Periodic health checks, metric collection
3. **Config backup** - Store and diff router configurations
4. **Bulk operations** - Run commands across multiple devices
5. ~~**RBAC** - Role-based access (admin, operator, viewer)~~ ✅ Implemented
6. ~~**Agent mode** - MQTT-based for NAT/CGNAT devices~~ ✅ Implemented
7. **Multi-tenancy** - Organizations with separate device pools
8. **Audit logging** - Track all actions for compliance
9. **SSH key auth** - Support key-based authentication
10. **Firmware management** - Track and update RouterOS versions
