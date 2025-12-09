# rosctl Architecture Specification
### v0.1 - Controller-Direct Mode

---

## Project Identity

| | |
|---|---|
| **Name** | rosctl |
| **Tagline** | RouterOS fleet management controller |
| **License** | MIT |

---

## Core Architecture

### Design Principles

| Principle | Implementation |
|-----------|----------------|
| **Controller-initiated** | Controller connects TO routers via SSH/API |
| **Zero agent software** | Works with native RouterOS - no containers needed |
| **Real-time terminal** | SSH proxy through controller to browser via WebSocket |
| **Works everywhere** | Any RouterOS device with SSH/API enabled |
| **Config via ENV** | No hardcoded values in deployment |

---

### System Topology

```
                    CONTROLLER HOST
    ┌─────────────────────────────────────────────────────────┐
    │  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐  │
    │  │   Frontend   │  │   Backend    │  │ SSH Sessions  │  │
    │  │   (Next.js)  │  │   (FastAPI)  │  │  (asyncssh)   │  │
    │  │              │  │              │  │               │  │
    │  │  • Dashboard │  │  • REST API  │  │  • 1 per      │  │
    │  │  • Devices   │  │  • WS proxy  │  │    terminal   │  │
    │  │  • Terminal  │  │  • Poller    │  │               │  │
    │  └──────────────┘  └──────────────┘  └───────────────┘  │
    │                                                         │
    │  ┌──────────────┐  ┌──────────────┐                     │
    │  │  PostgreSQL  │  │    Redis     │                     │
    │  │  • Devices   │  │  • Sessions  │                     │
    │  │  • Users     │  │  • Cache     │                     │
    │  │  • Audit     │  │  (optional)  │                     │
    │  └──────────────┘  └──────────────┘                     │
    └─────────────────────────────────────────────────────────┘
                              │
                    Management Network
                              │
         ┌────────────────────┼────────────────────┐
         │                    │                    │
    ┌────┴────┐          ┌────┴────┐          ┌────┴────┐
    │ CCR2004 │          │ RB5009  │          │ hAP ax³ │
    │ :22 SSH │          │ :22 SSH │          │ :22 SSH │
    │ :443 API│          │ :443 API│          │ :443 API│
    └─────────┘          └─────────┘          └─────────┘
```

---

## Component Specifications

### 1. Backend (rosctl-server)

**Tech Stack:**

| Component | Technology |
|-----------|------------|
| Framework | FastAPI 0.115+ |
| ASGI | Uvicorn |
| Database | PostgreSQL 16 + asyncpg |
| ORM | SQLAlchemy 2.0 (async) |
| SSH | asyncssh |
| Auth | JWT (PyJWT) |
| Validation | Pydantic v2 |

**API Endpoints:**

```
Authentication:
POST   /api/v1/auth/login              # Admin login → JWT

Device Management:
GET    /api/v1/devices                 # List all devices
POST   /api/v1/devices                 # Add new device
GET    /api/v1/devices/{id}            # Device detail
PUT    /api/v1/devices/{id}            # Update device
DELETE /api/v1/devices/{id}            # Remove device
POST   /api/v1/devices/{id}/test       # Test connection

Terminal:
WS     /api/v1/devices/{id}/terminal   # SSH proxy WebSocket
```

**SSH Session Manager:**

```python
class SSHSessionManager:
    """
    Manages SSH connections to RouterOS devices.
    One SSH connection per active terminal session.
    """

    sessions: dict[str, SSHSession] = {}

    async def create_session(
        self,
        device: Device,
        admin_ws: WebSocket
    ) -> str:
        """
        Opens SSH to device, returns session_id.
        Bridges SSH I/O ↔ WebSocket.
        """
        conn = await asyncssh.connect(
            device.host,
            port=device.ssh_port,
            username=device.ssh_user,
            password=decrypt(device.ssh_password),  # or client_keys
            known_hosts=None  # TODO: proper host key verification
        )

        process = await conn.create_process(term_type="xterm-256color")

        session_id = str(uuid.uuid4())
        self.sessions[session_id] = SSHSession(
            conn=conn,
            process=process,
            admin_ws=admin_ws,
            device_id=device.id
        )

        # Start bidirectional bridge
        asyncio.create_task(self._bridge_io(session_id))

        return session_id

    async def _bridge_io(self, session_id: str):
        """Bridges SSH stdout → WebSocket"""
        session = self.sessions[session_id]
        try:
            async for data in session.process.stdout:
                await session.admin_ws.send_json({
                    "type": "terminal_data",
                    "payload": {"data": base64.b64encode(data).decode()}
                })
        except Exception:
            await self.close_session(session_id)
```

---

### 2. Frontend (rosctl-web)

**Tech Stack:**

| Component | Technology |
|-----------|------------|
| Framework | Next.js 14+ (App Router) |
| UI | shadcn/ui + Tailwind CSS |
| Terminal | xterm.js + xterm-addon-fit |
| State | Zustand (if needed) |
| Data fetching | TanStack Query |

**Pages:**

```
/                       # Dashboard (device count, fleet health)
/devices                # Device list with status indicators
/devices/[id]           # Device detail (interfaces, IPs, firewall)
/devices/[id]/terminal  # Full-screen terminal (or embedded)
/login                  # Admin login
```

**Existing Components (from current frontend):**

- `DevicesTable` - Device list with filtering, bulk select
- `DeviceHeader` / `DeviceStats` - Device detail header
- `TerminalSection` - Mock terminal (needs xterm.js upgrade)
- `InterfacesSection` / `IpAddressesSection` / `IpFirewallSection` - Data views
- Full shadcn/ui component library

---

## WebSocket Protocol

### Terminal Messages

**Client → Server:**
```typescript
// Send input to terminal
{ "type": "input", "data": "L2lwIGFkZHJlc3MgcHJpbnQ=" }  // base64

// Resize terminal
{ "type": "resize", "cols": 120, "rows": 40 }
```

**Server → Client:**
```typescript
// Terminal output
{ "type": "output", "data": "W2FkbWluQFJCNDAxMV0gPiA=" }  // base64

// Connection status
{ "type": "status", "connected": true }

// Error
{ "type": "error", "message": "SSH connection failed" }
```

---

## Data Models

### Device

```sql
CREATE TABLE devices (
    id              SERIAL PRIMARY KEY,
    uuid            UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),

    -- Connection info (controller connects TO device)
    host            VARCHAR(255) NOT NULL,       -- IP or hostname
    ssh_port        INT DEFAULT 22,
    ssh_user        VARCHAR(100) NOT NULL,
    ssh_password    VARCHAR(255),                -- Encrypted (or use keys)

    -- Identity (discovered via SSH/API)
    identity        VARCHAR(255),                -- RouterOS identity
    board           VARCHAR(100),                -- e.g., "CCR2004-1G-12S+2XS"
    serial          VARCHAR(100),
    version         VARCHAR(50),                 -- e.g., "7.16.2"
    architecture    VARCHAR(20),                 -- e.g., "arm64"

    -- Organizational
    name            VARCHAR(255),                -- User-defined display name
    tags            TEXT[],                      -- e.g., ["core", "datacenter"]
    "group"         VARCHAR(100),                -- e.g., "Production"
    notes           TEXT,

    -- State
    status          VARCHAR(20) DEFAULT 'unknown',  -- online, offline, unknown
    last_seen       TIMESTAMP,

    -- Metadata
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_devices_status ON devices(status);
CREATE INDEX idx_devices_group ON devices("group");
```

### User

```sql
CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    uuid            UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    username        VARCHAR(100) UNIQUE NOT NULL,
    email           VARCHAR(255) UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(20) DEFAULT 'operator',  -- admin, operator, viewer
    is_active       BOOLEAN DEFAULT true,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);
```

### Audit Log

```sql
CREATE TABLE audit_logs (
    id              SERIAL PRIMARY KEY,
    device_id       INT REFERENCES devices(id) ON DELETE SET NULL,
    user_id         INT REFERENCES users(id) ON DELETE SET NULL,
    action          VARCHAR(50) NOT NULL,        -- terminal_open, terminal_close, device_add, etc.
    detail          JSONB,                       -- Additional context
    ip_address      INET,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_device ON audit_logs(device_id);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);
```

---

## RouterOS Setup (Per Device)

### 1. Enable SSH (if not already)
```routeros
/ip/service/set ssh disabled=no port=22
```

### 2. Create API User
```routeros
/user/add name=rosctl group=full password="<strong-password>"
```

### 3. (Optional) SSH Key Auth
```routeros
# Generate key on controller, then import public key:
/user/ssh-keys/import user=rosctl public-key-file=rosctl.pub
```

### 4. Firewall Rule (allow controller)
```routeros
/ip/firewall/filter/add chain=input src-address=<controller-ip> \
    dst-port=22 protocol=tcp action=accept \
    comment="rosctl: Allow controller SSH" place-before=0
```

---

## Project Structure

```
rosctl/
├── ARCHITECTURE.md              # This document
├── README.md                    # Quick start guide
├── docker-compose.yml           # Local dev stack
├── .gitignore
│
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env                     # Local dev config (gitignored)
│   ├── .env.example             # Template
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py
│   │   ├── script.py.mako
│   │   └── versions/
│   │       └── 001_initial.py   # Initial migration
│   └── app/
│       ├── __init__.py
│       ├── main.py              # FastAPI app entry point
│       ├── config.py            # Settings from ENV
│       ├── database.py          # Async SQLAlchemy setup
│       ├── api/
│       │   ├── __init__.py
│       │   ├── deps.py          # Auth dependencies, DB session
│       │   ├── auth.py          # Login/register endpoints
│       │   ├── devices.py       # Device CRUD + test connection
│       │   └── terminal.py      # WebSocket SSH proxy
│       ├── core/
│       │   ├── __init__.py
│       │   ├── security.py      # JWT, password hash, encryption
│       │   └── ssh_manager.py   # SSH session manager
│       ├── models/
│       │   ├── __init__.py
│       │   ├── device.py
│       │   ├── user.py
│       │   └── audit.py
│       └── schemas/
│           ├── __init__.py
│           ├── device.py
│           ├── user.py
│           └── terminal.py
│
├── frontend/
│   ├── Dockerfile
│   ├── package.json             # Includes xterm.js deps
│   ├── .env.local               # Local dev config
│   ├── .env.example
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx             # Dashboard
│   │   ├── devices/
│   │   │   ├── page.tsx         # Device list
│   │   │   └── [id]/
│   │   │       └── page.tsx     # Device detail + terminal
│   │   ├── bulk-config/
│   │   └── firmware/
│   ├── components/
│   │   ├── terminal.tsx         # xterm.js WebSocket component
│   │   ├── devices-table.tsx
│   │   ├── sections/
│   │   │   └── terminal-section.tsx  # Mock terminal (original)
│   │   └── ui/                  # shadcn/ui components
│   └── lib/
│       ├── api.ts               # Full API client with types
│       ├── mock-data.ts         # Mock data (still used by pages)
│       └── utils.ts
│
└── future-maybe-idea.md         # Agent-based architecture (for later)
```

---

## Phase 1 Milestones

| # | Milestone | Status | Notes |
|---|-----------|--------|-------|
| 1 | **Backend scaffold** | DONE | FastAPI running, DB connected, migrations ready |
| 2 | **Device CRUD** | DONE | Full CRUD + connection testing via API |
| 3 | **SSH Terminal** | DONE | WebSocket endpoint with asyncssh bridge |
| 4 | **Frontend API client** | DONE | `lib/api.ts` with full type definitions |
| 5 | **xterm.js terminal** | DONE | `components/terminal.tsx` with WebSocket |
| 6 | **Auth backend** | DONE | Login/register endpoints, JWT tokens |
| 7 | **Frontend API integration** | TODO | Replace mock data with real API calls |
| 8 | **Login page** | TODO | Frontend auth flow |
| 9 | **Polish** | TODO | Error handling, reconnect logic, audit logging |

---

## Environment Variables

### Backend
```bash
# Database
DATABASE_URL=postgresql+asyncpg://rosctl:password@localhost:5432/rosctl

# Security
SECRET_KEY=your-secret-key-here
ACCESS_TOKEN_EXPIRE_MINUTES=30

# Optional
REDIS_URL=redis://localhost:6379
LOG_LEVEL=INFO
```

### Frontend
```bash
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

---

## Future Considerations (Phase 2+)

1. **RouterOS REST API integration** - Pull metrics, config backup via `/rest` endpoint
2. **Background poller** - Periodic health checks, metric collection
3. **Multi-tenancy** - Organizations with separate device pools
4. **RBAC** - Role-based access (admin, operator, viewer)
5. **Bulk operations** - Run command across N devices
6. **Config backup** - Store/diff router configs
7. **Agent mode** - For NAT traversal scenarios (see `future-maybe-idea.md`)

---

## Summary

**rosctl** is a controller-direct RouterOS fleet manager where:

1. Controller connects TO routers (not the other way around)
2. SSH terminal proxied through WebSocket to browser
3. Works on ANY RouterOS device with SSH enabled
4. Zero software to deploy on routers
5. Simple, fast to build, easy to maintain

**Phase 1 goal:** Working terminal session from browser to any RouterOS device.
