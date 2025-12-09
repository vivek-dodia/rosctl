Let's lock it in. Here's the finalized architecture spec for **rosctl**:

---

# rosctl Architecture Specification
### v0.1 - Phase 1 (Vertical Slice)

---

## Project Identity

| | |
|---|---|
| **Name** | rosctl |
| **Tagline** | Agent-based RouterOS controller |
| **License** | MIT (or Apache 2.0) |
| **Repo** | `github.com/resibridge/rosctl` (or personal) |

---

## Core Architecture

### Design Principles

| Principle | Implementation |
|-----------|----------------|
| **Agent-initiated** | Router connects OUT to controller via WebSocket |
| **Zero inbound ports** | Works behind NAT, CGNAT, carrier firewalls |
| **Real-time** | Persistent WebSocket, not polling |
| **Native terminal** | SSH proxy through agent (not REST API) |
| **Config via ENV** | No hardcoded values in agent image |

---

### System Topology

```
                         ZDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD?
                         3            CONTROLLER HOST                  3
                         3  ZDDDDDDDDDDDDD?    ZDDDDDDDDDDDDDDDDDDDDD? 3
                         3  3  Frontend   3    3  Backend (FastAPI)  3 3
                         3  3  (Next.js)  3                         3  3             3    3  3 Connection    3  3 3
                         3  3  r       3  3 3
                         3  3  rminal 3    3  3 (WS registry) 3  3 3
                         3  3  vices  3    3  @DDDDDDDDDDDDDDDY  3 3
                         3  @DDDDDDDDDDDDDY    @DDDDDDDDDDBDDDDDDDDDDY 3
                         3                                3            3
                         3  ZDDDDDDDDDDDDD?    ZDDDDDDDDDDADDDDDDDDDD? 3
                         3  3 PostgreSQL  3    3       Redis         3 3
                         3  3 vices   3    3  ssion cache    3 3
                         3  3 rs     3    3  )  3 3
                         3  3 rs
                                                     3
             ZDDDDDDDDDDDDDDDDDDDBDDDDDDDDDDDDDDDDDDDEDDDDDDDDDDDDDDDDDDD?
             3                   3                   3                   3
                 ZDDDDDDDDDDDDDDDDD? ZDDDDDDDDDDDDDDDDD? ZDDDDDDDDDDDDDDDDD? ZDDDDDDDDDDDDDDDDD?
    3   RouterOS 7    3 3   RouterOS 7    3 3   RouterOS 7    3 3   RouterOS 7    3
    3 ZDDDDDDDDDDDDD? 3 3 ZDDDDDDDDDDDDD? 3 3 ZDDDDDDDDDDDDD? 3 3 ZDDDDDDDDDDDDD? 3
    3 3   rosctl    3 3 3 3   rosctl    3 3 3 3   rosctl    3 3 3 3   rosctl    3 3
    3 3   agent     3 3 3 3   agent     3 3 3 3   agent     3 3 3 3   agent     3 3
    3 3 (container) 3 3 3 3 (container) 3 3 3 3 (container) 3 3 3 3 (container) 3 3
    3 @DDDDDDBDDDDDDY 3 3 @DDDDDDBDDDDDDY 3 3 @DDDDDDBDDDDDDY 3 3 @DDDDDDBDDDDDDY 3
    3        3 SSH    3 3        3 SSH    3 3        3 SSH    3 3        3 SSH    3
    3            3   RouterOS CLI  3 3   RouterOS CLI  3 3   RouterOS CLI  3 3   RouterOS CLI  3
    @DDDDDDDDDDDDDDDDDY @DDDDDDDDDDDDDDDDDY @DDDDDDDDDDDDDDDDDY @DDDDDDDDDDDDDDDDDY
       hAP ax}             RB5009             CCR2004            hAP ac3
       (NAT)              (CGNAT)            (Direct)           (Double NAT)
```

---

## Component Specifications

### 1. Agent (rosctl-agent)

**Runtime Environment:**
| Spec | Value |
|------|-------|
| Platform | RouterOS 7.x container |
| Base image | `python:3.12-alpine` |
| Target size | < 50MB |
| RAM usage | < 30MB |
| Language | Python 3.12 (Go rewrite candidate for Phase 2) |

**Environment Variables (Required):**
```bash
CONTROLLER_URL=wss://ctrl.example.com/api/v1/agent/ws
ENROLLMENT_KEY=org_xxxxxxxxxxxx        # For initial registration
DEVICE_TOKEN=                          # Populated after adoption
ROUTER_HOST=172.17.0.1                 # RouterOS host IP (veth gateway)
ROUTER_USER=rosctl                     # SSH user on RouterOS
ROUTER_SSH_PORT=22
```

**Agent Responsibilities:**
```
ZDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD?
3                      rosctl-agent                           3
CDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD4
3  1. CONNECT     3 Establish WSS to controller              3
3  2. REGISTER    3 Send device identity, await adoption     3
3  3. HEARTBEAT   3 Periodic ping to maintain connection     3
3  4. TERMINAL    3 Proxy SSH sessions to RouterOS CLI       3
3  5. METRICS     3 Collect and push system stats (Phase 2)  3
3  6. RECONNECT   3 Exponential backoff on disconnect        3
@DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDY
```

**SSH Key Authentication:**
```
Agent startup:
CDD Check for /data/ssh/id_ed25519
CDD If missing: generate keypair
CDD Public key must be imported to RouterOS:
3   @DD /user ssh-keys import user=rosctl public-key-file=agent.pub
@DD Agent connects: asyncssh.connect(client_keys=['/data/ssh/id_ed25519'])
```

---

### 2. Controller Backend (rosctl-server)

**Tech Stack:**
| Component | Technology |
|-----------|------------|
| Framework | FastAPI 0.110+ |
| ASGI | Uvicorn |
| Database | PostgreSQL 16 + asyncpg |
| ORM | SQLAlchemy 2.0 (async) |
| Cache | Redis 7 |
| Auth | JWT (PyJWT) |
| Validation | Pydantic v2 |

**API Endpoints:**
```
Authentication:
POST   /api/v1/auth/login              # Admin login  JWT

Agent Communication:
WS     /api/v1/agent/ws                # Agent WebSocket (with token auth)

Device Management:
GET    /api/v1/devices                 # List all devices
GET    /api/v1/devices/pending         # Devices awaiting adoption
POST   /api/v1/devices/{id}/adopt      # Approve pending device
GET    /api/v1/devices/{id}            # Device detail
DELETE /api/v1/devices/{id}            # Remove device

Terminal:
WS     /api/v1/devices/{id}/terminal   # Admin terminal session
```

**Connection Manager:**
```python
class ConnectionManager:
    """
    Tracks all connected agents and routes messages.
    
    Structure:
    {
        "device_uuid": {
            "websocket": WebSocket,
            "device_id": int,
            "connected_at": datetime,
            "last_heartbeat": datetime,
            "terminal_sessions": {
                "session_id": WebSocket  # Admin WS connections
            }
        }
    }
    """
```

---

### 3. Controller Frontend (rosctl-web)

**Tech Stack:**
| Component | Technology |
|-----------|------------|
| Framework | Next.js 14 (App Router) |
| UI | shadcn/ui + Tailwind CSS |
| Terminal | xterm.js + xterm-addon-fit |
| State | Zustand |
| Data fetching | TanStack Query |

**Pages (Phase 1):**
```
/                       # Dashboard (device count, online/offline)
/devices                # Device list with status indicators
/devices/pending        # Adoption queue
/devices/[id]           # Device detail
/devices/[id]/terminal  # Full-screen terminal
/login                  # Admin login
```

---

## Message Protocol

All WebSocket communication uses JSON with strict typing.

### Envelope Structure
```typescript
interface Message {
  type: MessageType;
  id: string;           // UUID for request/response correlation
  timestamp: string;    // ISO 8601
  payload: object;
}

type MessageType =
  | "register"          // Agent  Server: Initial registration
  | "register_ack"      // Server  Agent: Registration accepted
  | "adopt"             // Server  Agent: Device adopted, here's your token
  | "heartbeat"         // Bidirectional: Keep-alive
  | "terminal_open"     // Server  Agent: Start SSH session
  | "terminal_data"     // Bidirectional: Terminal I/O bytes
  | "terminal_resize"   // Server  Agent: Window size change
  | "terminal_close"    // Bidirectional: End session
  | "error";            // Bidirectional: Error response
```

### Message Examples

**Registration (Agent  Server):**
```json
{
  "type": "register",
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "timestamp": "2025-01-15T10:30:00Z",
  "payload": {
    "enrollment_key": "org_xxxxxxxxxxxx",
    "identity": "RB5009-CORE",
    "board": "RB5009UG+S+",
    "version": "7.16.2",
    "architecture": "arm64",
    "serial": "HF12345678"
  }
}
```

**Terminal Data (Bidirectional):**
```json
{
  "type": "terminal_data",
  "id": "session_abc123",
  "timestamp": "2025-01-15T10:31:05Z",
  "payload": {
    "data": "L2ludGVyZmFjZSBwcmludA=="  // Base64 encoded
  }
}
```

**Heartbeat:**
```json
{
  "type": "heartbeat",
  "id": "hb_001",
  "timestamp": "2025-01-15T10:31:00Z",
  "payload": {
    "uptime": 86400,
    "cpu": 12,
    "memory_free": 234567890
  }
}
```

---

## Data Models

### Device
```sql
CREATE TABLE devices (
    id              SERIAL PRIMARY KEY,
    uuid            UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    token           VARCHAR(64) UNIQUE,          -- Null until adopted
    enrollment_key  VARCHAR(64) NOT NULL,
    
    -- Identity (from agent)
    identity        VARCHAR(255),
    board           VARCHAR(100),
    serial          VARCHAR(100),
    version         VARCHAR(50),
    architecture    VARCHAR(20),
    
    -- State
    status          VARCHAR(20) DEFAULT 'pending',  -- pending, online, offline
    adopted_at      TIMESTAMP,
    last_seen       TIMESTAMP,
    
    -- Metadata
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);

-- Status: pending  (adopt)  online  offline
```

### Audit Log
```sql
CREATE TABLE audit_logs (
    id              SERIAL PRIMARY KEY,
    device_id       INT REFERENCES devices(id),
    user_id         INT REFERENCES users(id),
    action          VARCHAR(50) NOT NULL,        -- terminal_open, terminal_cmd, adopt, etc.
    detail          JSONB,                       -- Command executed, etc.
    ip_address      INET,
    created_at      TIMESTAMP DEFAULT NOW()
);
```

---

## RouterOS Setup (Per Device)

### 1. Create VETH Interface
```routeros
/interface veth add name=veth-rosctl address=172.17.0.2/24 gateway=172.17.0.1
/ip address add address=172.17.0.1/24 interface=veth-rosctl
```

### 2. Firewall Rule (Allow Agent  Router)
```routeros
/ip firewall filter add chain=input src-address=172.17.0.0/24 action=accept \
    comment="rosctl: Allow agent container access" place-before=0
```

### 3. Create Agent User + SSH Key
```routeros
/user add name=rosctl group=full password="<random>"
# After agent generates key, import public key:
/user ssh-keys import user=rosctl public-key-file=rosctl-agent.pub
```

### 4. Deploy Container
```routeros
/container/envs
add name=rosctl-env key=CONTROLLER_URL value="wss://ctrl.example.com/api/v1/agent/ws"
add name=rosctl-env key=ENROLLMENT_KEY value="org_xxxxxxxxxxxx"
add name=rosctl-env key=ROUTER_HOST value="172.17.0.1"
add name=rosctl-env key=ROUTER_USER value="rosctl"

/container/mounts
add name=rosctl-data src=/rosctl dst=/data

/container
add remote-image=ghcr.io/resibridge/rosctl-agent:latest \
    interface=veth-rosctl \
    envlist=rosctl-env \
    mounts=rosctl-data \
    start-on-boot=yes \
    logging=yes
```

---

## Project Structure

```
rosctl/
CDD README.md
CDD LICENSE
CDD docker-compose.yml              # Local dev stack
CDD docker-compose.prod.yml
3
CDD agent/
3   CDD Dockerfile
3   CDD requirements.txt
3   @DD src/
3       CDD main.py                 # Entry point
3       CDD config.py               # ENV loading
3       CDD connection.py           # WebSocket client
3       CDD terminal.py             # SSH proxy logic
3       CDD protocol.py             # Message types
3       @DD utils.py
3
CDD backend/
3   CDD Dockerfile
3   CDD requirements.txt
3   CDD alembic/                    # DB migrations
3   @DD app/
3       CDD main.py                 # FastAPI app
3       CDD config.py
3       CDD api/
3       3   CDD __init__.py
3       3   CDD deps.py             # Dependencies (DB, auth)
3       3   CDD agents.py           # Agent WS endpoint
3       3   CDD devices.py          # Device CRUD
3       3   @DD terminal.py         # Terminal proxy
3       CDD core/
3       3   CDD security.py         # JWT handling
3       3   @DD connection_manager.py
3       CDD models/
3       3   CDD device.py
3       3   CDD user.py
3       3   @DD audit.py
3       @DD schemas/
3           CDD device.py
3           @DD messages.py         # Pydantic models for WS
3
CDD frontend/
3   CDD Dockerfile
3   CDD package.json
3   CDD next.config.js
3   CDD tailwind.config.js
3   @DD src/
3       CDD app/
3       3   CDD layout.tsx
3       3   CDD page.tsx            # Dashboard
3       3   CDD login/
3       3   @DD devices/
3       3       CDD page.tsx
3       3       @DD [id]/
3       3           CDD page.tsx
3       3           @DD terminal/
3       3               @DD page.tsx
3       CDD components/
3       3   CDD Terminal.tsx
3       3   CDD DeviceList.tsx
3       3   @DD DeviceCard.tsx
3       @DD lib/
3           CDD api.ts
3           @DD ws.ts
3
@DD docs/
    CDD ARCHITECTURE.md             # This document
    CDD SETUP.md                    # RouterOS setup guide
    @DD DEVELOPMENT.md
```

---

## Phase 1 Milestones

| Day | Milestone | Success Criteria |
|-----|-----------|------------------|
| 1-2 | **WebSocket Handshake** | Agent connects to backend, exchanges ping/pong |
| 3-4 | **Container Deployment** | Agent runs in RouterOS container, connects from behind NAT |
| 5-6 | **Terminal Proxy** | Type in browser  see output from router CLI |
| 7 | **Device Management** | List devices, adopt pending, show online/offline |
| 8+ | **Polish** | Reconnect handling, basic error states, cleanup |

---

## Open Questions for Phase 2+

1. **Multi-tenancy:** Organizations/teams with separate device pools?
2. **RBAC:** Role-based access (viewer, operator, admin)?
3. **Metrics:** Push to Prometheus/VictoriaMetrics or internal storage?
4. **Config backup:** Store in DB or Git integration?
5. **Bulk operations:** Run command across N devices?
6. **Native script fallback:** Polling agent for non-container devices?
7. **NetBox integration:** Sync device inventory?

---

## Summary

**rosctl** is an agent-based RouterOS controller where:

1. Agent (container) runs ON the router
2. Agent connects OUT to controller via WebSocket
3. Controller never needs to reach into routers
4. Terminal is real SSH proxied through the agent
5. Works behind any NAT/firewall with outbound HTTPS

**Phase 1 goal:** Prove the WebSocket connection from a containerized agent, then wire up a working terminal session.

---

Architecture locked. Ready to start coding the vertical slice when you are. ??
