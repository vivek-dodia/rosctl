# rosctl Future Roadmap

## Overview

This document outlines the planned architecture for rosctl's agent-based device management, designed to support both self-hosted ISP deployments and future SaaS offerings.

## Current State

### Connection Modes

| Mode | Description | Status |
|------|-------------|--------|
| **Direct** | Controller connects to router via API/SSH | ✅ Implemented |
| **MQTT Agent** | Router connects to controller via MQTT | ✅ Implemented |
| **Container Agent** | Go agent runs in RouterOS container via WebSocket | ✅ Implemented |

### Direct Mode Capabilities
- Full RouterOS API access
- SSH terminal via WebSocket proxy
- Real-time metrics and command execution
- Works when router is reachable (same network, VPN, ZeroTier)

### MQTT Agent Mode Capabilities
- MQTT-based heartbeat with rich telemetry (every 10s)
- HTTP polling for command execution (every 3s)
- On-demand data fetching for: interfaces, IP addresses, routes, ARP, firewall, NAT, DHCP leases, neighbors
- Device enrollment flow with adoption confirmation
- Same UI experience as direct mode devices
- Requires `iot` package only

### Container Agent Mode Capabilities
- Persistent WebSocket connection to controller
- Real-time bidirectional communication
- Full RouterOS API access via local connection
- Auto-reconnect with exponential backoff
- Device token authentication after adoption
- Multi-architecture support (ARM64, AMD64)
- Docker image: `ghcr.io/vivek-dodia/rosctl-agent:latest`
- Requires `container` package and device-mode enabled

---

## Proposed Architecture

### Two-Tier Agent Support

To support both simple and advanced use cases:

```
┌─────────────────────────────────────────────────────────────────────┐
│                        rosctl Controller                             │
│                                                                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌────────────┐  │
│  │   Backend   │  │    MQTT     │  │  WebSocket  │  │  Database  │  │
│  │   (API)     │  │   Broker    │  │   Server    │  │            │  │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘  └────────────┘  │
└─────────┼────────────────┼────────────────┼──────────────────────────┘
          │                │                │
          │         ┌──────┴──────┐  ┌──────┴──────┐
          │         │             │  │             │
       Direct      MQTT         MQTT    WebSocket
        Mode     (Basic)      (Basic)  (Advanced)
          │         │             │         │
    ┌─────┴─────┐   │             │   ┌─────┴─────┐
    │           │   │             │   │           │
┌───┴───┐  ┌────┴───┴┐  ┌────────┴┐  ┌┴──────────┐
│Router │  │  Router │  │  Router │  │   Router  │
│  via  │  │  hAP    │  │  hEX    │  │   x86/CHR │
│ZeroTier│  │  ARM    │  │  MIPS   │  │  ┌──────┐ │
│       │  │         │  │         │  │  │ Go   │ │
│Direct │  │  Basic  │  │  Basic  │  │  │Agent │ │
│ Mode  │  │  Agent  │  │  Agent  │  │  └──────┘ │
└───────┘  └─────────┘  └─────────┘  └───────────┘
  Full       Limited      Limited        Full
Features    Features     Features      Features
```

### Tier Comparison

| Feature | Direct Mode | MQTT Agent | Container Agent |
|---------|-------------|------------|-----------------|
| Online/Offline Status | ✅ | ✅ | ✅ |
| Device Info | ✅ | ✅ | ✅ |
| Live System Resources | ✅ | ✅ (on-demand) | ✅ (real-time) |
| Interface List | ✅ | ✅ (on-demand) | ✅ (real-time) |
| IP/Routes/ARP/Firewall | ✅ | ✅ (on-demand) | ✅ (real-time) |
| Traffic Metrics | ✅ | ❌ | ✅ (planned) |
| Command Execution | ✅ | ✅ (fetch/exec) | ✅ (full) |
| Terminal Access | ✅ | ❌ | ✅ |
| Config Backup | ✅ | ❌ | ✅ |
| Firmware Version Check | ✅ | ✅ | ✅ |
| Works Behind NAT | ❌ | ✅ | ✅ |
| RouterOS Version | Any | 7.x + IoT pkg | 7.4+ + Container |
| Hardware Support | Any | Any | ARM64/x86 only |
| Status | ✅ Implemented | ✅ Implemented | ✅ Implemented |

---

## Basic Agent (Enhanced MQTT)

### Current Implementation
- Simple heartbeat: `online:{serial}`
- Registration with device info
- 30-second heartbeat interval

### Proposed Enhancements

#### Rich Heartbeat Payload
```json
{
  "type": "heartbeat",
  "serial": "HGJ09SE8NZF",
  "timestamp": "2024-01-15T10:30:00Z",
  "system": {
    "identity": "core-router-1",
    "board": "CCR2004-1G-12S+2XS",
    "version": "7.14.2",
    "architecture": "arm64",
    "uptime": "5d12h30m",
    "cpu_load": 15,
    "memory_used": 45,
    "memory_total": 1073741824,
    "disk_used": 12582912,
    "disk_total": 134217728
  },
  "interfaces": [
    {"name": "ether1", "type": "ether", "running": true, "disabled": false},
    {"name": "sfp1", "type": "ether", "running": false, "disabled": false}
  ]
}
```

#### MQTT Command Execution

**Topic Structure:**
```
rosctl/{org}/devices/{serial}/commands    # Controller → Device
rosctl/{org}/devices/{serial}/responses   # Device → Controller
```

**Command Message:**
```json
{
  "id": "cmd-abc123",
  "type": "cli",
  "command": "/interface print",
  "timeout": 30
}
```

**Response Message:**
```json
{
  "id": "cmd-abc123",
  "success": true,
  "output": "...",
  "duration_ms": 150
}
```

#### RouterOS Script Changes

```routeros
# Subscribe to command topic
/iot mqtt subscribe broker=rosctl topic=("rosctl/" . $orgId . "/devices/" . $serial . "/commands") qos=1

# Command polling scheduler (every 3 seconds)
/system scheduler add name="rosctl-cmd-poll" interval=3s on-event="/system script run rosctl-command-handler"

# Command handler script
:global rosctlHandleCommand do={
    # Check for pending messages
    # Parse command JSON
    # Execute command
    # Publish response
}
```

### Limitations
- Polling-based (3-5 second latency for commands)
- No streaming output
- No terminal/PTY support
- Limited error handling in RouterOS scripts

---

## Advanced Agent (Go Container)

### Overview

A lightweight Go binary (~5-10MB) that runs as a container inside RouterOS (x86/CHR only). Provides full bidirectional communication via WebSocket.

### Architecture

```
┌─────────────────────────────────────────────────────┐
│                  RouterOS (x86/CHR)                  │
│                                                      │
│  ┌────────────────────────────────────────────────┐ │
│  │              Go Agent Container                 │ │
│  │                                                 │ │
│  │  ┌─────────────┐  ┌─────────────────────────┐  │ │
│  │  │  WebSocket  │  │    RouterOS Client      │  │ │
│  │  │   Client    │  │  ┌─────────┐ ┌───────┐  │  │ │
│  │  │             │  │  │   API   │ │  SSH  │  │  │ │
│  │  │  Connects   │  │  │ :8728   │ │  :22  │  │  │ │
│  │  │  to rosctl  │  │  └─────────┘ └───────┘  │  │ │
│  │  └─────────────┘  └─────────────────────────┘  │ │
│  │         │                     │                 │ │
│  │         │              ┌──────┴──────┐         │ │
│  │         │              │  127.0.0.1  │         │ │
│  │         │              └─────────────┘         │ │
│  └─────────┼──────────────────────────────────────┘ │
│            │                                         │
└────────────┼─────────────────────────────────────────┘
             │
             │ WebSocket (outbound, persistent)
             ▼
      ┌─────────────┐
      │   rosctl    │
      │  Controller │
      └─────────────┘
```

### Features

#### Core Functionality
- Persistent WebSocket connection with auto-reconnect
- Local RouterOS API client (127.0.0.1:8728)
- Local SSH client for terminal proxy
- Heartbeat with full system metrics

#### Command Execution
- Full CLI command support
- Structured API queries
- Streaming output for long-running commands
- Timeout and cancellation support

#### Terminal Proxy
- Bidirectional PTY over WebSocket
- xterm.js compatible
- Resize support
- Multiple concurrent sessions

#### Metrics Collection
- System resources (CPU, memory, disk)
- Interface traffic (real-time)
- Health data (temperature, voltage)
- Configurable collection intervals

#### Configuration Management
- Config backup on schedule
- Config diff detection
- Export/import support

### WebSocket Protocol

**Connection:**
```
wss://rosctl.example.com/agent/ws?token=<agent-token>
```

**Message Types:**

```typescript
// Agent → Controller
interface AgentMessage {
  type: "heartbeat" | "response" | "terminal_output" | "metrics" | "log";
  payload: any;
}

// Controller → Agent
interface ControllerMessage {
  type: "command" | "terminal_input" | "terminal_resize" | "config";
  payload: any;
}
```

**Command Flow:**
```json
// Controller sends
{"type": "command", "payload": {"id": "123", "command": "/interface print"}}

// Agent responds
{"type": "response", "payload": {"id": "123", "success": true, "data": [...]}}
```

**Terminal Flow:**
```json
// Controller sends
{"type": "terminal_input", "payload": {"session": "abc", "data": "bHM="}}

// Agent responds
{"type": "terminal_output", "payload": {"session": "abc", "data": "Li4u"}}
```

### Deployment

#### Container Image
```dockerfile
FROM scratch
COPY rosctl-agent /rosctl-agent
ENTRYPOINT ["/rosctl-agent"]
```

#### RouterOS Deployment
```routeros
# Pull and import container image
/tool fetch url="https://releases.rosctl.io/agent/latest/rosctl-agent-amd64.tar" dst-path="rosctl-agent.tar"
/container add file=rosctl-agent.tar interface=veth-agent \
    envlist=rosctl-env root-dir=rosctl-agent

# Environment configuration
/container envs add name=rosctl-env key=ROSCTL_URL value="wss://app.rosctl.io/agent/ws"
/container envs add name=rosctl-env key=ROSCTL_TOKEN value="agent_xxxxx"
/container envs add name=rosctl-env key=ROUTEROS_API value="127.0.0.1:8728"
/container envs add name=rosctl-env key=ROUTEROS_USER value="rosctl-agent"
/container envs add name=rosctl-env key=ROUTEROS_PASS value="xxxxx"

# Start container
/container start [find tag~"rosctl"]
```

### Agent Token System

Each agent gets a unique token for authentication:
- Generated when device is adopted
- Stored in device record
- Used for WebSocket authentication
- Can be rotated from UI

---

## Implementation Phases

### Phase 1: Enhanced MQTT Agent (Basic Tier) ✅ COMPLETED
**Goal:** Improve current MQTT implementation for basic functionality

- [x] Rich heartbeat with system resources
- [x] Interface list in heartbeat
- [x] HTTP command polling (alternative to MQTT subscription)
- [x] Command polling scheduler (3s interval)
- [x] Basic command execution (CLI via exec)
- [x] Structured data fetch (via fetch command type)
- [x] Response publishing via MQTT
- [x] UI updates for agent device detail page
- [x] On-demand data fetching for agent devices
- [x] Unified UI between direct and agent modes

**Completed:** December 2024

### Phase 2: Go Agent Foundation (Advanced Tier) ✅ COMPLETED
**Goal:** Build core Go agent with WebSocket connectivity

- [x] Go agent project structure
- [x] WebSocket client with auto-reconnect
- [x] RouterOS API client integration
- [x] Heartbeat with full metrics
- [x] Command execution
- [x] Agent token authentication
- [x] Backend WebSocket server for agents
- [x] Container image build pipeline
- [x] Multi-arch Docker image (ARM64/AMD64)
- [x] UI integration (Container Agent tab in Add Device dialog)
- [x] Connection type badge display (Container vs MQTT vs API)

**Completed:** December 2024

**Docker Image:** `ghcr.io/vivek-dodia/rosctl-agent:latest`

**Note:** Container deployment requires RouterOS 7.4+ with `container` package and device-mode enabled. Device-mode requires physical confirmation (power cycle or reset button press).

### Phase 3: Terminal Proxy ✅ COMPLETED
**Goal:** Enable terminal access for agent devices

- [x] SSH client in Go agent (`terminal.go`)
- [x] PTY session management with concurrent session support
- [x] WebSocket terminal protocol (terminal_start, terminal_input, terminal_output, terminal_resize, terminal_close)
- [x] Backend terminal session routing via AgentManager
- [x] Frontend terminal component with agent mode support
- [x] Auto-configuration of SSH service permissions in setup script

**Completed:** December 2024

**How it works:** The Go agent proxies SSH connections locally on the RouterOS device. When a user opens the Terminal tab, the frontend connects to the backend via WebSocket, which routes messages to the agent. The agent establishes a local SSH session to RouterOS (127.0.0.1:22) and proxies I/O bidirectionally.

### Phase 4: Advanced Features
**Goal:** Full feature parity with direct mode

- [ ] Real-time traffic metrics
- [x] Config backup (with GitHub integration)
- [ ] Config restore
- [x] Firmware update notifications (version tracking with update indicators)
- [ ] Log streaming
- [ ] Bulk operations for agent devices

**Partially Completed:** December 2024 (Config Backup, Firmware Tracking)

### Phase 5: SaaS Readiness
**Goal:** Multi-tenant production deployment

- [ ] Organization/tenant isolation
- [ ] Agent provisioning portal
- [ ] Usage metering
- [ ] Rate limiting
- [ ] Audit logging
- [ ] High availability (agent reconnection, failover)

**Estimated Effort:** 3-4 weeks

---

## SaaS Considerations

### Multi-Tenancy
- Each organization has isolated devices
- Org-scoped MQTT topics: `rosctl/{org_id}/...`
- Org-scoped WebSocket endpoints
- Separate agent tokens per org

### Onboarding Flow
1. Customer signs up for rosctl SaaS
2. Creates organization
3. Generates enrollment key
4. Downloads agent script (MQTT) or container image (Go)
5. Deploys to their routers
6. Devices appear in pending list
7. Customer adopts devices

### Pricing Tiers (Conceptual)
| Tier | Devices | Features | Agent Type |
|------|---------|----------|------------|
| Free | 5 | Basic monitoring | MQTT only |
| Pro | 50 | Full features | MQTT + Go |
| Enterprise | Unlimited | Full + support | MQTT + Go |

### Security
- TLS everywhere (MQTT, WebSocket, API)
- Agent tokens with expiration
- IP allowlisting option
- Audit logs for all actions
- SOC2 compliance considerations

---

## Technical Decisions

### Why WebSocket over MQTT for Advanced Agent?
- Bidirectional streaming (terminal)
- Lower latency for commands
- Easier protocol for complex interactions
- MQTT still used for basic tier (simpler router-side implementation)

### Why Go for Agent?
- Single static binary
- Cross-compilation (linux/amd64, linux/arm64)
- Excellent networking libraries
- Small memory footprint
- RouterOS container compatible

### Why Keep Basic MQTT Tier?
- Works on ANY RouterOS 7.x with IoT package
- No container support needed
- Lower barrier to entry
- Good enough for monitoring-focused use cases

---

## Open Questions

1. **ARM64 Container Support**: RouterOS container support for ARM64 is available on CCR2xxx and RB5009 series. Multi-arch Docker image built for both ARM64 and AMD64.

2. **Device-Mode Requirement**: RouterOS 7.17+ requires physical confirmation (power cycle or reset button) to enable container mode. This is a security feature that cannot be bypassed via software. Users without physical access should use the MQTT agent instead.

3. **Agent Update Mechanism**: How to update Go agent on deployed devices? Options:
   - Pull new image from registry
   - Self-update via signed binary
   - Manual update

4. **Offline Handling**: How long to cache commands when device is offline? Immediate fail vs queue?

5. **Resource Limits**: What are safe polling intervals for basic agent to avoid impacting router performance? Current: MQTT agent heartbeat every 10s, container agent heartbeat every 30s (configurable via `HEARTBEAT_INTERVAL`).

6. **Terminal Security**: Should terminal access require additional authentication step?

---

## References

- [RouterOS Container Documentation](https://help.mikrotik.com/docs/display/ROS/Container)
- [RouterOS IoT MQTT](https://help.mikrotik.com/docs/display/ROS/MQTT)
- [librouteros (Go)](https://github.com/go-routeros/routeros)
- [gorilla/websocket](https://github.com/gorilla/websocket)
