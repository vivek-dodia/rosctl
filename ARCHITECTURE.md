# rosctl Architecture

## Overview

rosctl is a RouterOS fleet manager that supports three connection modes:
- **Direct Mode**: Controller connects TO routers via API/SSH
- **MQTT Agent Mode**: Routers connect TO controller via MQTT (for NAT/CGNAT scenarios)
- **Container Agent Mode**: Go agent runs in RouterOS container with WebSocket connection (full features)

## System Topology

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
│  │  • Enrollment│  │  • MQTT sub  │  │             │  │    only           │        │
│  │  • Settings  │  │  • Agent WS  │  │             │  │                   │        │
│  └──────────────┘  └──────────────┘  └─────────────┘  └───────────────────┘        │
│         │                 │                 │                                       │
│         └────────┬────────┘                 │                                       │
│                  │                          │                                       │
│         ┌────────┴────────┐                 │                                       │
│         │   PostgreSQL    │                 │                                       │
│         │   • Devices     │                 │                                       │
│         │   • Users       │                 │                                       │
│         │   • Enrollment  │                 │                                       │
│         │   • Settings    │                 │                                       │
│         └─────────────────┘                 │                                       │
└─────────────────────────────────────────────┼───────────────────────────────────────┘
          │                       │           │                     │
          │ Direct Mode           │ MQTT Agent                      │ Container Agent
          │ (API/SSH)             │ (MQTT outbound)                 │ (WebSocket outbound)
          │                       │                                 │
    ┌─────┴─────┐           ┌─────┴─────┐                    ┌──────┴──────┐
    │           │           │           │                    │             │
┌───┴───┐   ┌───┴───┐   ┌───┴───┐   ┌───┴───┐         ┌──────┴─────┐  ┌────┴────┐
│CCR2004│   │RB5009 │   │hAP ax³│   │ hEX S │         │  CCR2004   │  │   CHR   │
│:22 SSH│   │:22 SSH│   │ IoT   │   │ IoT   │         │ Container  │  │Container│
│:8728  │   │:8728  │   │ Pkg   │   │ Pkg   │         │   Agent    │  │  Agent  │
└───────┘   └───────┘   └───────┘   └───────┘         └────────────┘  └─────────┘
  Reachable              Unreachable (MQTT)                Unreachable (WebSocket)
                         Limited features                  Full features
```

## Connection Modes

### Direct Mode

Traditional controller-to-device connectivity:

1. Controller stores device IP, API port, SSH port, credentials
2. Controller initiates connections to devices
3. Works for devices with reachable IPs (same network, VPN, public IP)
4. Supports full SSH terminal via WebSocket proxy
5. Status checked by polling API connection

### MQTT Agent Mode (IoT Package)

For devices behind NAT/CGNAT where inbound connections aren't possible:

1. Device runs a lightweight agent script (RouterOS `iot` package)
2. Agent connects outbound to MQTT broker on controller for heartbeats
3. Agent polls HTTP endpoint for pending commands (every 3 seconds)
4. Rich heartbeats sent every 10 seconds with full telemetry
5. Commands executed and responses sent via MQTT
6. Supports on-demand data fetching for: interfaces, IP addresses, routes, ARP, firewall, NAT, DHCP leases, neighbors
7. SSH terminal available if direct connection possible (e.g., via ZeroTier)

### Container Agent Mode (Go Agent)

For full-featured agent support with persistent WebSocket connection:

1. Lightweight Go binary (~5MB) runs as a container inside RouterOS
2. Maintains persistent WebSocket connection to controller
3. Connects to local RouterOS API (127.0.0.1:8728) for command execution
4. Proxies SSH terminal connections locally (127.0.0.1:22)
5. Real-time bidirectional communication
6. Full feature parity with direct mode
7. Requires RouterOS 7.4+ with container package and device-mode enabled

**Container Agent Features:**
- Auto-reconnect with exponential backoff
- Device token authentication after adoption
- Enrollment key validation for new devices
- System metrics collection (CPU, memory, disk, interfaces)
- RouterOS API command execution
- SSH terminal proxy via WebSocket
- Multi-architecture support (ARM64, AMD64)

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
| SNMP | pysnmp-lextudio |
| HTTP Client | httpx (for NetBox API) |
| Rate Limiting | slowapi |
| Auth | JWT (PyJWT) |
| Validation | Pydantic v2 |

### Frontend

| Component | Technology |
|-----------|------------|
| Framework | Next.js 15 (App Router) |
| React | React 19 |
| UI | shadcn/ui + Tailwind CSS |
| Terminal | xterm.js + xterm-addon-fit |
| Topology | React Flow (@xyflow/react) |
| Icons | Lucide React |
| API Caching | Custom tiered cache with request deduplication |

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

### Permission Sets (Superuser only)

```
GET    /api/v1/permission-sets              # List all permission sets
POST   /api/v1/permission-sets              # Create permission set
GET    /api/v1/permission-sets/{id}         # Get permission set details
PATCH  /api/v1/permission-sets/{id}         # Update permission set
DELETE /api/v1/permission-sets/{id}         # Delete permission set
GET    /api/v1/permission-sets/actions      # List all available permission actions
```

Permission sets provide granular action-based permissions beyond the three basic roles. A user can be assigned a permission set that grants specific write capabilities (e.g., `bridge-ports:write` for PVID changes, `interfaces:write` for comment editing). Pre-seeded sets: **Superuser** (all actions) and **CX Tech** (bridge-ports:write, interfaces:write).

### Device Management

```
GET    /api/v1/devices                 # List all devices
POST   /api/v1/devices                 # Add new device (direct mode)
GET    /api/v1/devices/{id}            # Device detail
PUT    /api/v1/devices/{id}            # Update device
DELETE /api/v1/devices/{id}            # Remove device
POST   /api/v1/devices/{id}/test       # Test connection (direct mode)
POST   /api/v1/devices/{id}/command    # Execute RouterOS command
POST   /api/v1/devices/{id}/resource   # CRUD operations on RouterOS resources
POST   /api/v1/devices/{id}/terminal   # Execute terminal command
POST   /api/v1/devices/{id}/system/reboot    # Reboot device (admin+)
POST   /api/v1/devices/{id}/system/shutdown  # Shutdown device (admin+)
POST   /api/v1/devices/{id}/dns/flush        # Flush DNS cache
POST   /api/v1/devices/{id}/packages/check   # Check for package updates
POST   /api/v1/devices/{id}/packages/install # Install package updates
GET    /api/v1/devices/{id}/interface/{name}/traffic  # Real-time interface traffic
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

### Agent API (Device → Controller)

**MQTT Agent (HTTP Polling):**
```
GET    /api/v1/agent/poll/{serial}     # Poll for pending commands (returns plain text)
POST   /api/v1/agent/heartbeat/{serial}    # Submit rich heartbeat data
POST   /api/v1/agent/response/{serial}     # Submit command response (alternative to MQTT)
```

**Container Agent (WebSocket):**
```
WS     /api/v1/agent/ws                # WebSocket endpoint for container agents
GET    /api/v1/agent/ws/status         # Get connected container agents
POST   /api/v1/agent/ws/send/{serial}  # Send command to connected agent
```

### Settings

```
GET    /api/v1/settings/public         # Public settings (no auth)
GET    /api/v1/settings                # Get settings (auth required)
PUT    /api/v1/settings                # Update settings (admin+)
POST   /api/v1/settings/netbox/test    # Test NetBox connection
POST   /api/v1/settings/netbox/fetch   # Trigger manual NetBox sync
```

### System Logs

```
GET    /api/v1/settings/logs           # List logs with filtering (level, category, device_id, search)
GET    /api/v1/settings/logs/stats     # Get log statistics (counts by level/category)
DELETE /api/v1/settings/logs           # Clear all logs (superuser only)
```

### Credential Sets (Admin only)

```
GET    /api/v1/credentials             # List saved credential sets
POST   /api/v1/credentials             # Create credential set
GET    /api/v1/credentials/{id}        # Get credential set
DELETE /api/v1/credentials/{id}        # Delete credential set
```

Saved credentials allow admins to store reusable username/password pairs for quick device onboarding. Passwords are encrypted at rest using Fernet encryption.

### Firmware

```
GET    /api/v1/firmware                # Get latest RouterOS versions (stable + LTS)
POST   /api/v1/firmware/check          # Check if update available for a version
```

### MAC Vendor Lookup

```
GET    /api/v1/mac-vendor/lookup       # Look up vendor for a MAC address (query: mac)
POST   /api/v1/mac-vendor/lookup/batch # Batch lookup (body: {"macs": [...]}, max 100)
GET    /api/v1/mac-vendor/stats        # Get OUI database statistics
POST   /api/v1/mac-vendor/update       # Download/update OUI database from IEEE
```

MAC vendor lookup uses a local IEEE OUI database downloaded on backend startup. The database is cached in memory for fast lookups. Used in UI sections: ARP table, DHCP leases, bridge hosts, neighbors, bonding interfaces.

### Sites

```
GET    /api/v1/sites                   # List all sites
POST   /api/v1/sites                   # Create site (admin+)
GET    /api/v1/sites/{id}              # Get site details
PUT    /api/v1/sites/{id}              # Update site (admin+)
DELETE /api/v1/sites/{id}              # Delete site (admin+)
```

### Status (Lightweight)

```
GET    /api/v1/devices/status          # Get all device statuses from DB (no live API calls)
```

This endpoint is used for fast status polling in the UI (15-second interval, paused when tab is hidden). It reads cached status from the database rather than making live connections to devices.

### Configuration Staging

```
GET    /api/v1/devices/{id}/staging              # Get staging settings and pending count
PUT    /api/v1/devices/{id}/staging              # Update staging settings (admin+)
GET    /api/v1/devices/{id}/staging/changes      # List staged changes (filter by status)
POST   /api/v1/devices/{id}/staging/changes      # Stage a new change
GET    /api/v1/devices/{id}/staging/changes/{id} # Get change details
PATCH  /api/v1/devices/{id}/staging/changes/{id} # Update pending change (admin+)
DELETE /api/v1/devices/{id}/staging/changes/{id} # Delete staged change (admin+)
POST   /api/v1/devices/{id}/staging/approve      # Approve changes (bulk, superuser only)
POST   /api/v1/devices/{id}/staging/reject       # Reject changes (bulk, superuser only)
POST   /api/v1/devices/{id}/staging/execute      # Execute approved changes (superuser only)
```

Configuration staging allows queueing changes for review before execution. When staging is enabled on a device, CRUD operations for VLANs, bridges, interfaces, and other resources are staged instead of immediately applied. Staging approval is restricted to superusers, with an optional "require different approver" setting for peer review.

### Dashboard

```
GET    /api/v1/devices/dashboard       # Get fleet statistics and firmware status
```

Returns aggregated dashboard data:
- Total device count with online/offline/unknown breakdown
- Online percentage
- Connection mode breakdown (direct vs agent)
- Devices needing firmware updates (compared against latest stable/LTS)
- List of outdated devices with current and latest versions

### Terminal

```
WS     /api/v1/devices/{id}/terminal   # SSH proxy WebSocket (direct mode)
WS     /api/v1/agent/terminal/{id}     # SSH proxy via agent (container agent mode)
```

## MQTT Topics

Agent mode devices communicate via MQTT for heartbeats and responses:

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

Payload (rich telemetry):
```json
{
  "type": "heartbeat",
  "system": {
    "serial": "HGJ09SE8NZF",
    "identity": "router-name",
    "board": "CCR2004-1G-12S+2XS",
    "version": "7.14.2",
    "architecture": "arm64",
    "uptime": "5d12h30m",
    "cpu_load": 15,
    "memory_free": 536870912,
    "memory_total": 1073741824,
    "interfaces": [
      {"name": "ether1", "type": "ether", "running": true},
      {"name": "sfp1", "type": "ether", "running": false}
    ],
    "ip_addresses": [
      {"address": "192.168.1.1/24", "interface": "ether1"}
    ],
    "route_count": 15,
    "firewall_filter_count": 25,
    "firewall_nat_count": 5,
    "dhcp_lease_count": 10
  }
}
```

### Commands (Controller → Device)

Commands are delivered via HTTP polling (`GET /api/v1/agent/poll/{serial}`).

Response format (plain text): `{command_id}|{type}|{command}`

Command types:
- `exec` - Execute CLI command, return text output
- `fetch` - Fetch structured data, return JSON array

### Responses (Device → Controller)

```
rosctl/{org_id}/devices/{serial}/responses
```

Payload:
```json
{
  "id": "cmd-abc123",
  "success": true,
  "output": [{"name": "ether1", "type": "ether", "running": true}]
}
```

For `fetch` commands, `output` contains a JSON array. For `exec` commands, `output` is a string.

## WebSocket Protocols

### Terminal WebSocket (Browser ↔ Controller)

The terminal uses WebSocket to proxy SSH I/O between browser and RouterOS.

**Client → Server:**
```json
// Send keyboard input (base64 encoded)
{"type": "input", "data": "bHM="}

// Resize terminal
{"type": "resize", "cols": 120, "rows": 40}

// Keepalive ping
{"type": "ping"}
```

**Server → Client:**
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

### Container Agent WebSocket (Agent ↔ Controller)

Container agents maintain persistent WebSocket connections for bidirectional communication.

**Connection:**
```
ws://rosctl:8000/api/v1/agent/ws?enrollment_key=xxx  # New device
ws://rosctl:8000/api/v1/agent/ws?device_token=xxx   # Adopted device
```

**Agent → Controller:**
```json
// Registration (first message after connection)
{
  "type": "register",
  "payload": {
    "serial": "HGJ09SE8NZF",
    "identity": "router-name",
    "board": "CCR2004-1G-12S+2XS",
    "version": "7.14.2",
    "architecture": "arm64",
    "agent_version": "1.0.0"
  }
}

// Heartbeat (every 30 seconds, configurable via HEARTBEAT_INTERVAL env var)
{
  "type": "heartbeat",
  "payload": {
    "serial": "HGJ09SE8NZF",
    "system": {
      "uptime": "5d12h30m",
      "cpu_load": 15,
      "memory_free": 536870912,
      "memory_total": 1073741824,
      "memory_percent": 50.0
    },
    "interfaces": [
      {"name": "ether1", "type": "ether", "running": true}
    ]
  }
}

// Command response
{
  "type": "response",
  "id": "cmd-abc123",
  "payload": {
    "success": true,
    "output": [{"name": "ether1", "type": "ether", "running": true}]
  }
}
```

**Controller → Agent:**
```json
// Adoption confirmation (after admin adopts device)
{
  "type": "adopted",
  "payload": {
    "device_id": 123,
    "device_token": "tok_xxx..."
  }
}

// Execute command
{
  "type": "command",
  "payload": {
    "id": "cmd-abc123",
    "command": "/interface/print"
  }
}

// Fetch data
{
  "type": "fetch",
  "payload": {
    "id": "fetch-456",
    "resource": "/ip/address"
  }
}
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
    api_ssl_verify  BOOLEAN DEFAULT true,   -- Verify SSL certificates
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
    location        VARCHAR(255),           -- Physical location (rack/room)
    tags            TEXT[],
    "group"         VARCHAR(100),
    notes           TEXT,

    -- SNMP settings (optional per-device override)
    snmp_enabled        BOOLEAN DEFAULT false,
    snmp_use_custom     BOOLEAN DEFAULT false,  -- If false, use global settings
    snmp_version        VARCHAR(10),            -- 'v1' or 'v2c'
    snmp_community      VARCHAR(255),           -- Encrypted
    snmp_port           INT DEFAULT 161,

    -- Site assignment
    site_id             INT REFERENCES sites(id),

    -- NetBox integration
    netbox_id           INT UNIQUE,         -- NetBox device ID
    device_role         VARCHAR(100),       -- Device role from NetBox

    -- Staging settings
    staging_enabled                     BOOLEAN DEFAULT true,   -- Enabled by default
    staging_require_different_approver  BOOLEAN DEFAULT false,

    -- State
    status          VARCHAR(20) DEFAULT 'unknown',
    last_seen       TIMESTAMP,
    agent_metrics   JSONB,

    -- Metadata
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);
```

### Site

```sql
CREATE TABLE sites (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(100) UNIQUE NOT NULL,
    description     VARCHAR(255),
    address         VARCHAR(255),
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);
```

Sites allow organizing devices by physical location or logical grouping. Devices can be filtered by site in the device list.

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
    last_seen       TIMESTAMP DEFAULT NOW(),

    -- NetBox integration fields
    source          VARCHAR(20) DEFAULT 'agent',     -- 'agent' or 'netbox'
    netbox_id       INT UNIQUE,                      -- NetBox device ID
    netbox_url      VARCHAR(500),                    -- Link to device in NetBox
    ip_address      VARCHAR(45),                     -- Primary IP from NetBox
    platform        VARCHAR(100),                    -- Platform name from NetBox
    netbox_site_name    VARCHAR(100),               -- Site name from NetBox
    netbox_location     VARCHAR(100),               -- Location (rack/room) from NetBox
    device_role         VARCHAR(100)                -- Device role from NetBox
);
```

Pending devices can come from two sources:
- **agent**: Registered via MQTT or Container Agent enrollment
- **netbox**: Imported from NetBox DCIM during sync

### Device Command (Agent Mode Command Queue)

```sql
CREATE TABLE device_commands (
    id              SERIAL PRIMARY KEY,
    command_id      UUID UNIQUE NOT NULL,     -- Unique ID for tracking
    serial          VARCHAR(100) NOT NULL,    -- Target device serial
    command_type    VARCHAR(20) NOT NULL,     -- 'exec' or 'fetch'
    command         TEXT NOT NULL,            -- Command or resource path
    status          VARCHAR(20) DEFAULT 'pending',  -- pending/delivered/completed/failed/timeout
    output          TEXT,                     -- Command output (JSON for fetch)
    error           TEXT,                     -- Error message if failed
    timeout         INT DEFAULT 30,           -- Timeout in seconds
    created_at      TIMESTAMP DEFAULT NOW(),
    delivered_at    TIMESTAMP,                -- When polled by agent
    completed_at    TIMESTAMP                 -- When response received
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
- `github_enabled` - Enable GitHub backup sync
- `github_repo` - GitHub repository (owner/repo format)
- `github_token` - GitHub personal access token (encrypted)
- `snmp_enabled` - Enable SNMP health checks globally
- `snmp_version` - Default SNMP version (v1 or v2c)
- `snmp_community` - Default community string (encrypted)
- `snmp_port` - Default SNMP port (default: 161)
- `health_check_interval` - Minutes between health checks (default: 5)
- `agent_timeout_threshold` - Minutes before marking agent devices offline (default: 2)
- `system_log_retention_days` - Days to retain system logs (default: 7)
- `netbox_enabled` - Enable NetBox integration
- `netbox_url` - NetBox instance URL
- `netbox_token` - NetBox API token (encrypted)
- `netbox_status_filter` - Device status filter (comma-separated)
- `netbox_platform_filter` - Platform name filter
- `netbox_sync_interval` - Minutes between syncs (default: 30)
- `netbox_default_api_credential_id` - Default API credential for adopted devices
- `netbox_default_ssh_credential_id` - Default SSH credential for adopted devices
- `netbox_default_snmp_enabled` - Enable SNMP on adopted NetBox devices
- `netbox_default_terminal_enabled` - Enable terminal on adopted NetBox devices

### System Log

```sql
CREATE TABLE system_logs (
    id          SERIAL PRIMARY KEY,
    level       VARCHAR(20) NOT NULL,     -- debug, info, warning, error, critical
    category    VARCHAR(50) NOT NULL,     -- health_check, connection, command, agent, auth, device, backup, enrollment, settings, user
    message     TEXT NOT NULL,            -- Human-readable message
    details     JSONB,                    -- Structured data (error traces, request details, etc.)
    device_id   INT REFERENCES devices(id) ON DELETE SET NULL,
    user_id     INT REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMP DEFAULT NOW()
);

-- Indexes for efficient querying
CREATE INDEX ix_system_logs_created_at ON system_logs (created_at DESC);
CREATE INDEX ix_system_logs_level ON system_logs (level, created_at);
CREATE INDEX ix_system_logs_category ON system_logs (category, created_at);
CREATE INDEX ix_system_logs_device_id ON system_logs (device_id, created_at);
```

Log categories:
- `health_check` - Device status changes, SNMP/ping failures, timeout errors
- `connection` - API/SSH connection tests, credential errors
- `command` - RouterOS command execution success/failure
- `agent` - Agent connect/disconnect, registration, heartbeats
- `auth` - Login attempts, token validation
- `device` - Device add/update/delete, resource CRUD operations
- `backup` - Backup creation, deletion, GitHub push
- `enrollment` - Device adoption, rejection
- `settings` - System configuration changes
- `user` - User management operations
- `staging` - Configuration staging mode changes, approvals, rejections, executions
- `netbox` - NetBox sync operations, connection tests

### Staged Change

```sql
CREATE TABLE staged_changes (
    id                  SERIAL PRIMARY KEY,
    uuid                UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),

    -- Context
    device_id           INT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    created_by_id       INT REFERENCES users(id) ON DELETE SET NULL,

    -- Change definition
    resource            VARCHAR(200) NOT NULL,          -- "/interface/vlan"
    action              VARCHAR(20) NOT NULL,           -- add, set, remove, enable, disable
    resource_item_id    VARCHAR(50),                    -- RouterOS .id for set/remove
    data                JSONB,                          -- Data for add/set operations

    -- For conflict detection
    original_state      JSONB,                          -- Snapshot at staging time

    -- Status tracking
    status              VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending, approved, rejected, executed, failed
    priority            INT NOT NULL DEFAULT 0,         -- Execution order (lower = first)

    -- Approval info
    reviewed_by_id      INT REFERENCES users(id),
    reviewed_at         TIMESTAMP WITH TIME ZONE,
    review_comment      TEXT,

    -- Execution info
    executed_at         TIMESTAMP WITH TIME ZONE,
    execution_result    JSONB,

    -- Human-readable
    description         TEXT,                           -- "Add VLAN 100 on ether1"

    created_at          TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at          TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX ix_staged_changes_device_status ON staged_changes(device_id, status);
```

Staged changes queue configuration modifications for review before execution. Changes are sorted by dependency order when executed (bridges before ports, VLANs before VLAN table entries).

### Credential Set

```sql
CREATE TABLE credential_sets (
    id                  SERIAL PRIMARY KEY,
    name                VARCHAR(100) UNIQUE NOT NULL,
    username            VARCHAR(100) NOT NULL,
    encrypted_password  VARCHAR(500) NOT NULL,  -- Fernet encrypted
    credential_type     VARCHAR(20) DEFAULT 'api',  -- 'api' or 'ssh'
    description         VARCHAR(255),
    created_at          TIMESTAMP DEFAULT NOW(),
    updated_at          TIMESTAMP DEFAULT NOW()
);
```

Credential sets allow reusing credentials when adding devices. When creating a device, you can reference a credential set by ID instead of entering credentials manually.

### User

```sql
CREATE TABLE users (
    id                  SERIAL PRIMARY KEY,
    uuid                UUID UNIQUE NOT NULL,
    username            VARCHAR(100) UNIQUE NOT NULL,
    email               VARCHAR(255) UNIQUE,
    password_hash       VARCHAR(255) NOT NULL,
    role                VARCHAR(20) DEFAULT 'viewer',  -- superuser, admin, viewer
    is_active           BOOLEAN DEFAULT true,
    permission_set_id   INT REFERENCES permission_sets(id),  -- Optional granular permissions
    password_changed_at TIMESTAMP,
    created_at          TIMESTAMP DEFAULT NOW(),
    updated_at          TIMESTAMP DEFAULT NOW()
);
```

### Permission Set

```sql
CREATE TABLE permission_sets (
    id          SERIAL PRIMARY KEY,
    uuid        UUID UNIQUE NOT NULL,
    name        VARCHAR(100) UNIQUE NOT NULL,
    description VARCHAR(255),
    actions     JSONB NOT NULL DEFAULT '[]',  -- List of permission action strings
    created_at  TIMESTAMP DEFAULT NOW(),
    updated_at  TIMESTAMP DEFAULT NOW()
);
```

Permission sets define granular write capabilities as a list of action strings (e.g., `["bridge-ports:write", "interfaces:write"]`). When a user has a permission set assigned, the `canWrite(action)` check returns true for those specific actions. This allows non-admin users to perform specific write operations without full admin privileges.

Pre-seeded permission sets:
- **Superuser**: All available actions
- **CX Tech**: `bridge-ports:write` (PVID changes), `interfaces:write` (comment editing)

### User Roles

| Role | Permissions |
|------|-------------|
| **superuser** | Full access: manage users, devices, settings, staging approval, system operations |
| **admin** | Manage devices, execute commands, reboot/shutdown, update settings |
| **viewer** | Read-only: view devices and data, no modifications |

Roles can be augmented with permission sets. For example, a viewer with the "CX Tech" permission set can edit PVID and interface comments, with all changes routed through staging for superuser approval.

## Agent Script Flow

When a user adds a device via MQTT:

1. User creates an enrollment key in the UI
2. User copies generated RouterOS script from "Add Device" → "via MQTT"
3. Script is pasted into RouterOS terminal
4. Script sets up:
   - Global variables (serial, org ID, API URL, enrollment key)
   - MQTT broker connection (using `iot` package)
   - `rosctlFetchData` function for structured data retrieval
   - Heartbeat script with rich telemetry (every 10s)
   - Poll script for command execution (every 3s via HTTP)
   - MQTT subscription for adoption confirmation
5. Script sends registration message with enrollment key and system info
6. Backend receives registration via MQTT subscription
7. Device appears in "Pending Devices" on Enrollment page
8. Admin clicks "Adopt" to add device to fleet
9. Backend publishes adoption confirmation to MQTT
10. Agent receives confirmation, sets `rosctlAdopted = true`
11. Heartbeats and polling begin, device shows as "online"

### Command Execution Flow (Agent Mode)

1. UI requests data (e.g., user views Interfaces page)
2. Backend creates `DeviceCommand` record with `status = 'pending'`
3. Agent polls `GET /api/v1/agent/poll/{serial}`, receives command
4. Backend marks command as `delivered`
5. Agent executes command:
   - For `fetch`: Calls `rosctlFetchData` function, returns JSON
   - For `exec`: Runs CLI command, returns output
6. Agent publishes response to MQTT topic
7. Backend receives response, updates command record
8. Frontend receives data via polling or WebSocket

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

## System Logging

The `SystemLogger` class provides internal logging for tracking system events:

```python
class SystemLogger:
    """
    Async logging service that writes to both Python logger and database.
    Captures connection errors, health check failures, command results, etc.
    Log entries are buffered and flushed in batches (every 5s or 50 entries)
    to reduce database round-trips.
    """

    async def debug(category, message, details=None, device_id=None, user_id=None): ...
    async def info(category, message, details=None, device_id=None, user_id=None): ...
    async def warning(category, message, details=None, device_id=None, user_id=None): ...
    async def error(category, message, details=None, device_id=None, user_id=None): ...
    async def critical(category, message, details=None, device_id=None, user_id=None): ...
    async def flush(): ...  # Flush buffered entries to DB

# Singleton instance
system_logger = SystemLogger()
```

**Integration Points:**
- `health_scheduler.py` - Device offline events, health check summaries
- `devices.py` - Connection tests, command execution, resource CRUD
- `backups.py` - Backup creation, deletion, GitHub push
- `enrollment.py` - Device adoption, rejection
- `auth.py` - Login success/failure
- `settings.py` - Configuration changes
- `users.py` - User management operations
- `terminal.py` - SSH connection failures
- `staging.py` - Staging mode changes, approvals, rejections, executions

**Log Retention:**
- Cleanup task runs hourly during health check cycle
- Logs older than `system_log_retention_days` (default: 7) are deleted

## Background Health Checks

The `HealthScheduler` class runs periodic health checks on all devices:

```python
class HealthScheduler:
    """
    Background task that periodically checks device health.
    - Direct mode: SNMP poll (if enabled) or API ping
    - Agent mode: Check last_seen against timeout threshold
    - Checks run in parallel (up to 20 concurrent) using asyncio.gather + Semaphore
    - Settings are cached in memory with 60s TTL to reduce DB queries
    - Log cleanup runs as a separate async task (decoupled from health check loop)
    """

    async def start():
        # Start background task at configured interval (default 5 min)

    async def check_all_devices():
        # Parallel check all devices (semaphore-limited to 20 concurrent):
        # - Direct: SNMP get sysName/sysUpTime or API test (via asyncio.to_thread)
        # - Agent: Compare last_seen with agent_timeout_threshold

    async def stop():
        # Cancel background task
```

### SNMP Health Checks

For direct-mode devices with SNMP enabled:

1. Global SNMP settings configurable in Settings page
2. Per-device override via "Use custom SNMP settings" toggle
3. Fetches sysName, sysDescr, sysUpTime to verify device is reachable
4. Updates device status to online/offline based on response

### Agent Timeout Detection

For agent-mode devices (MQTT and Container):

1. Checks `last_seen` timestamp against `agent_timeout_threshold` setting
2. Marks device offline if no heartbeat received within threshold (default 2 min)
3. Agent heartbeats reset `last_seen` timestamp

## NetBox Integration

The `NetBoxScheduler` class provides periodic device synchronization with NetBox DCIM:

```python
class NetBoxScheduler:
    """
    Background task that periodically syncs devices from NetBox.
    - Fetches devices matching status/platform filters
    - Creates/updates PendingDevice records with source="netbox"
    - Deduplicates by netbox_id
    """

    async def start():
        # Start background task at configured interval (default 30 min)

    async def sync_now() -> dict:
        # Perform immediate sync, return counts (created, updated, unchanged)

    async def stop():
        # Cancel background task
```

### NetBox Client

The `NetBoxClient` class handles API communication with NetBox:

```python
class NetBoxClient:
    """
    Async HTTP client for NetBox API.
    """

    async def test_connection() -> dict:
        # Verify credentials, return NetBox version

    async def fetch_devices(status_filter, platform_filter) -> list:
        # Fetch devices from /api/dcim/devices/
        # Returns list of NetBoxDevice dataclass objects
```

### NetBox Device Mapping

| NetBox Field | PendingDevice Field |
|--------------|---------------------|
| id | netbox_id |
| name | identity |
| device_type.display | board |
| primary_ip.address | ip_address |
| site.name | netbox_site_name |
| location.name | netbox_location |
| platform.name | platform |
| url | netbox_url |

### NetBox Adoption Flow

1. NetBox scheduler syncs devices to `pending_devices` table with `source="netbox"`
2. Admin views pending devices on Enrollment page (NetBox devices show purple badge)
3. Admin clicks "Adopt" on a NetBox device
4. Backend creates `Device` record with:
   - `connection_mode="direct"`
   - `host=ip_address` from NetBox
   - Default credentials from settings
   - SNMP/terminal settings from defaults
   - Site created/mapped from `netbox_site_name`
   - Location from `netbox_location`
5. Device info (version, board, identity) is fetched from the device via RouterOS API
6. Device appears in fleet with full direct-mode capabilities

## Smart API Caching

The frontend implements intelligent client-side caching to reduce API calls and improve responsiveness.

### Request Deduplication

When multiple UI components request the same data simultaneously, only one API call is made. This is especially useful when switching between device sections where multiple components may need the same data.

### Tiered TTL Caching

Different types of data have different cache durations based on volatility:

| Category | TTL | Examples |
|----------|-----|----------|
| Static | 5 minutes | RouterBoard info, license, identity, packages, users |
| Structural | 120 seconds | Interfaces, firewall rules, routes, DHCP config, BGP/OSPF config |
| Dynamic | No cache | CPU/memory, connections, leases, ARP, logs, any `monitor`/`active` commands |

### Cache Invalidation

- **Automatic**: After any successful `resourceAction` (add/set/remove/enable/disable)
- **Manual**: Refresh buttons bypass cache and fetch fresh data
- **Per-device**: Cache is scoped by device ID

### Implementation

```typescript
// frontend/lib/api-cache.ts
class ApiCache {
  private inFlight: Map<string, Promise<any>>  // Request deduplication
  private cache: Map<string, { data: any, expires: number }>  // TTL cache

  getTTL(command: string): number  // 300000 | 120000 | 0
  async get(key, fetcher, bypassCache): Promise<any>
  invalidateDevice(deviceId: number): void
}

// Usage in api.ts
async executeCommand(deviceId, command, bypassCache = false) {
  const cacheKey = `cmd:${deviceId}:${command}`
  return apiCache.get(cacheKey, () => this.request(...), bypassCache)
}
```

## Rate Limiting

API endpoints are protected with rate limiting using slowapi:

```python
RATE_LIMITS = {
    "login": "5/minute",
    "register": "3/minute",
    "device_command": "300/minute",
    "device_create": "10/minute",
    "device_test": "30/minute",
}
```

## Configuration Management (CRUD)

The resource endpoint (`POST /api/v1/devices/{id}/resource`) provides CRUD operations for RouterOS configuration with multiple safety layers.

### Supported Actions

| Action | Description | Required Fields |
|--------|-------------|-----------------|
| `add` | Create new resource | `resource`, `data` |
| `set` | Update existing resource | `resource`, `id`, `data` |
| `remove` | Delete resource | `resource`, `id` |
| `enable` | Enable disabled resource | `resource`, `id` |
| `disable` | Disable resource | `resource`, `id` |

### Request Format

```json
{
  "resource": "/interface/vlan",
  "action": "add",
  "id": "*1E",
  "data": {
    "name": "vlan100",
    "vlan_id": "100",
    "interface": "ether1"
  }
}
```

### Whitelisted Resources

Only approved resources can be modified for security:

```python
WRITABLE_RESOURCES = [
    "/interface",
    "/interface/vlan",
    "/interface/bridge",
    "/interface/bridge/port",
    "/interface/bridge/vlan",
    "/interface/bonding",
    "/interface/list",
    "/interface/list/member",
    "/ip/address",
    "/ip/route",
    "/ip/pool",
    "/ip/firewall/filter",
    "/ip/firewall/nat",
    "/ip/firewall/mangle",
    "/ip/firewall/raw",
    "/ip/firewall/address-list",
    "/ip/dns/static",
    "/ip/dhcp-server",
    "/ip/dhcp-server/network",
    "/ip/dhcp-server/lease",
    "/queue/simple",
    "/queue/tree",
    "/system/scheduler",
    "/system/script",
    "/ppp/secret",
    "/ppp/profile",
    "/ip/traffic-flow/target",
    "/tool/netwatch",
]
```

### Safety Guards

Before executing any CRUD operation, the backend performs device identity verification:

1. **Serial Number Check** - Query `/system/routerboard` and compare serial with database
2. **Identity Check (fallback)** - Query `/system/identity` for CHR/x86 devices without routerboard
3. **Abort on Mismatch** - If connected device doesn't match expected identity, operation is aborted

```
INFO: Resource action on device 2: add /interface/vlan
INFO: Target device: Router1 (host=192.168.1.1, serial=ABC123)
INFO: Device identity verified via serial: ABC123
INFO: RouterOS add command: /interface/vlan with data: {'name': 'vlan100', 'vlan-id': '100', 'interface': 'ether1'}
INFO: Resource action completed successfully: Resource created successfully
```

### Logging

All CRUD operations are logged to `rosctl.log` with:
- Device ID and name
- Target host and serial
- Action and resource path
- Request data (sanitized)
- Verification status
- Success/failure result

## Security

### Credential Encryption

Device passwords are encrypted using Fernet symmetric encryption. The cipher instance is cached at module level (derived once from `SECRET_KEY` via SHA256) to avoid repeated key derivation on every encrypt/decrypt call.

```python
from cryptography.fernet import Fernet

# Key derived from SECRET_KEY (cached, not re-derived per call)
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

### Error Message Sanitization

API error messages are sanitized to prevent credential leakage:

```python
def sanitize_error_message(error: str) -> str:
    # Remove passwords from error messages
    sanitized = re.sub(r'=password=[^\s\'"]+', '=password=***', error)

    # Simplify auth errors
    if "invalid user name or password" in sanitized.lower():
        return "Authentication failed: invalid user name or password"

    return sanitized
```

This prevents RouterOS API errors (which include the full login command) from exposing credentials in responses.

## Frontend Pages

```
/                       # Landing page
/devices                # Device list with status (default after login)
/devices/[id]           # Device detail page with staging toggle in header
/devices/[id]/staging   # Staged changes review page
                        #   - Pending/Approved/History tabs
                        #   - Expandable rows with change details
                        #   - Bulk approve/reject/execute actions
/devices/[id]/vlans/*   # VLAN CRUD pages (create, edit)
/devices/[id]/bridge/*  # Bridge CRUD pages (create, edit, ports)
                        #
                        # Bridge sidebar submenu:
                        #   - Overview: stats dashboard with bridges, ports, VLANs, hosts
                        #   - Bridges: bridge interface management
                        #   - Ports: bridge port assignments (interface → bridge)
                        #   - VLANs: bridge VLAN table (tagged/untagged per VLAN)
                        #   - Hosts: MAC address table (FDB) with type filtering
                        #
                        # Device detail sidebar menu sections:
                        #
                        #   Overview Sections (summary dashboards):
                        #   - Interfaces Overview: stats for all interface types
                        #   - IP Overview: addresses, DHCP, routes, ARP, DNS, pools
                        #   - Firewall Overview: filter, NAT, mangle, connections
                        #   - Routing Overview: BGP, OSPF, BFD, tables, MPLS
                        #   - VPN Overview: WireGuard, IPsec, PPP, L2TP
                        #   - Tools Overview: Netwatch, Traffic Flow, Email, Graphing
                        #   - Switch Overview: chips, ports, VLANs (hardware)
                        #   - Bridge Overview: bridges, ports, VLANs, hosts
                        #   - Hotspot Overview: servers, users, active, walled garden
                        #
                        #   Detailed Sections:
                        #   - Interfaces (with traffic charts, inline comment editing, PVID dropdown)
                        #   - IP Addresses, Routes, ARP, DNS
                        #   - DHCP Server/Client/Leases
                        #   - Firewall rules, NAT, Mangle, Raw, Connections, Address Lists
                        #   - VPN: WireGuard, IPsec, L2TP, SSTP, OpenVPN, PPP, ZeroTier
                        #   - Routing: BGP, OSPF, Tables, Filters
                        #   - System Resources, Identity, Users, Clock, NTP, Scheduler
                        #   - Certificates (read-only display)
                        #   - Neighbors (topology view with React Flow)
                        #   - Logs (full-height scrollable view)
                        #   - Backup, Reboot (admin+)
                        #   - Terminal (SSH, full-height xterm.js)
                        #   - Hotspot: Servers, Users, Walled Garden, Active sessions
                        #   - Switch: Chips, Ports, VLANs (hardware switching)
                        #   - Tools: Netwatch, Graphing, Sniffer, Email, SMS, Files
                        #   - Containers, Packages, Health
/enrollment             # Device enrollment (agent mode)
                        #   - Enrollment keys management
                        #   - Pending devices list
                        #   - Adopt/reject actions
/login                  # Login page (when auth enabled)
/settings               # System settings (superuser only)
                        #   - MQTT broker configuration
                        #   - GitHub backup integration
                        #   - SNMP health check settings
                        #   - NetBox integration settings
                        #   - Visible menus configuration
                        #   - Saved credentials
                        #   - User management with permission set assignment
                        #   - Permission sets management
                        #   - System logs viewer (filterable, auto-refresh)
/docs                   # Built-in documentation
                        #   - Getting Started (installation, quick start)
                        #   - Connection Modes (direct, MQTT, container agent)
                        #   - Features (device management, staging, terminal, backups, etc.)
                        #   - API Reference (auth, devices, staging, sites, commands, backups)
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
│   │   │   ├── agent.py         # Agent polling/response + WebSocket
│   │   │   ├── firmware.py      # Firmware version checking
│   │   │   ├── settings.py      # System settings
│   │   │   ├── terminal.py      # WebSocket SSH proxy
│   │   │   ├── users.py         # User management
│   │   │   ├── sites.py         # Site management
│   │   │   ├── staging.py       # Configuration staging workflow
│   │   │   ├── backups.py       # Device backup management
│   │   │   ├── credentials.py  # Saved credential sets
│   │   │   ├── mac_vendor.py   # MAC vendor/OUI lookup
│   │   │   ├── permission_sets.py  # Permission set CRUD
│   │   │   └── deps.py          # Dependencies
│   │   ├── core/
│   │   │   ├── security.py      # JWT, encryption
│   │   │   ├── ssh_manager.py   # SSH sessions
│   │   │   ├── mqtt_client.py   # MQTT connection
│   │   │   ├── mqtt_handlers.py # Message handlers
│   │   │   ├── agent_manager.py # Container agent connections
│   │   │   ├── snmp_client.py   # SNMP health checks
│   │   │   ├── health_scheduler.py # Background health monitoring
│   │   │   ├── system_logger.py # Internal system logging
│   │   │   ├── rate_limiter.py  # API rate limiting config
│   │   │   ├── netbox_client.py # NetBox API client
│   │   │   ├── netbox_scheduler.py # Background NetBox sync
│   │   │   └── permissions.py # Permission action definitions
│   │   ├── models/              # SQLAlchemy models (device, user, staged_change, etc.)
│   │   └── schemas/             # Pydantic schemas (staging.py, etc.)
│   ├── Dockerfile
│   └── requirements.txt
│
├── frontend/
│   ├── app/
│   │   ├── page.tsx             # Landing page
│   │   ├── devices/             # Device list and detail pages
│   │   ├── docs/                # Built-in documentation (23 pages)
│   │   ├── enrollment/          # Enrollment page
│   │   ├── settings/            # Settings pages
│   │   ├── sites/               # Sites management page
│   │   └── login/               # Login page
│   ├── components/
│   │   ├── terminal.tsx         # xterm.js component
│   │   ├── device-sidebar.tsx   # Device menu sidebar with sections
│   │   ├── add-device-dialog.tsx    # Device add dialog (3 tabs)
│   │   ├── edit-device-dialog.tsx
│   │   ├── settings-logs-section.tsx # System logs viewer
│   │   ├── sections/            # Device detail sections
│   │   │   ├── *-overview-section.tsx     # Overview dashboards
│   │   │   ├── bridge-overview-section.tsx  # Bridge stats dashboard
│   │   │   ├── bridge-ports-section.tsx     # Bridge port management
│   │   │   ├── bridge-vlans-section.tsx     # Bridge VLAN table
│   │   │   ├── bridge-hosts-section.tsx     # MAC address table (FDB)
│   │   │   ├── neighbors-section.tsx      # Neighbors list/topology toggle
│   │   │   ├── neighbors-topology.tsx     # React Flow topology graph
│   │   │   └── ...              # Other section components
│   │   └── ui/                  # shadcn/ui components
│   ├── contexts/
│   │   ├── staging-context.tsx  # Staging mode state management
│   │   └── auth-context.tsx     # Auth state, roles, permission checks
│   ├── lib/
│   │   ├── api.ts               # API client (includes staging methods)
│   │   └── api-cache.ts         # Smart caching with request deduplication
│   ├── Dockerfile
│   └── package.json
│
├── agent/                       # Go container agent
│   ├── main.go                  # Agent entry point
│   ├── routeros/                # RouterOS API client
│   │   └── client.go            # API connection and commands
│   ├── Dockerfile               # Multi-arch container build
│   ├── Makefile                 # Build targets
│   └── README.md                # Agent documentation
│
├── docker-compose.yml
├── README.md
├── ARCHITECTURE.md
└── FUTURE.md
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

## Docker Deployment

### Container Setup

The `docker-compose.yml` pulls pre-built images from GitHub Container Registry (GHCR):

```yaml
services:
  backend:
    image: ghcr.io/vivek-dodia/rosctl-backend:latest

  frontend:
    image: ghcr.io/vivek-dodia/rosctl-frontend:latest
```

Images are automatically built and pushed to GHCR on every push to `main` via GitHub Actions.

### Running

```bash
# Pull latest images and start
docker compose pull
docker compose up -d

# View logs
docker compose logs -f

# Rebuild after code changes (pushes trigger CI/CD)
git push origin main  # Wait for GitHub Actions to complete
docker compose pull
docker compose up -d
```

### Ports

| Service | Container Port | Host Port |
|---------|---------------|-----------|
| Frontend | 3000 | 3200 |
| Backend | 8000 | 8000 |
| PostgreSQL | 5432 | 5432 |
| MQTT | 1883 | 1883 |
| MQTT WebSocket | 8083 | 8083 |

## CI/CD

### GitHub Actions

The project uses GitHub Actions for automated Docker image builds.

**Workflow:** `.github/workflows/docker-build.yml`

| Trigger | Action |
|---------|--------|
| Push to `main` | Build and push images to GHCR |
| Pull request | Build only (no push) |

**Images Built:**

| Image | Registry | Description |
|-------|----------|-------------|
| `rosctl-backend` | `ghcr.io/vivek-dodia/rosctl-backend` | FastAPI backend |
| `rosctl-frontend` | `ghcr.io/vivek-dodia/rosctl-frontend` | Next.js frontend |
| `rosctl-agent` | `ghcr.io/vivek-dodia/rosctl-agent` | Go container agent |

**Tags:**
- `latest` - Latest main branch build
- `main` - Main branch
- `<sha>` - Commit SHA

**Caching:** Uses GitHub Actions cache (`type=gha`) for faster rebuilds.

## Future Considerations

1. ~~**Command execution via MQTT** - Send commands to agent mode devices~~ ✅ Implemented
2. **Background poller** - Periodic health checks, metric collection
3. ~~**Config backup** - Store and diff router configurations~~ ✅ Implemented (with GitHub sync)
4. **Bulk operations** - Run commands across multiple devices
5. ~~**RBAC** - Role-based access (admin, operator, viewer)~~ ✅ Implemented
6. ~~**MQTT Agent mode** - MQTT-based for NAT/CGNAT devices~~ ✅ Implemented
7. ~~**Container Agent** - Go agent with WebSocket for full features~~ ✅ Implemented
8. ~~**Terminal proxy via agent** - SSH terminal through container agent~~ ✅ Implemented
9. **Multi-tenancy** - Organizations with separate device pools
10. ~~**Audit logging** - Track all actions for compliance~~ ✅ Implemented (System Logs)
11. **SSH key auth** - Support key-based authentication
12. ~~**Firmware management** - Track and update RouterOS versions~~ ✅ Implemented (version tracking)
13. ~~**Configuration staging** - Review and approve changes before execution~~ ✅ Implemented
