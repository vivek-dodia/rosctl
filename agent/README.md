# rosctl-agent

Lightweight Go agent for managing RouterOS devices behind NAT/CGNAT. Runs as a container inside RouterOS and maintains a persistent WebSocket connection to the rosctl controller.

## Docker Image

```
ghcr.io/vivek-dodia/rosctl-agent:latest
```

Multi-architecture support: ARM64 and AMD64.

## Requirements

- RouterOS 7.4+ with container package installed
- Device-mode enabled for containers (requires physical confirmation)
- ARM64 or x86_64 device (CCR2xxx, RB5009, CHR, etc.)
- Network connectivity to rosctl controller

### Enabling Container Support

Container support requires device-mode to be enabled, which is a security feature introduced in RouterOS 7.17:

```routeros
# Check current device-mode
/system/device-mode/print

# Enable container mode (requires physical confirmation)
/system/device-mode/update container=yes
```

After running this command, you must physically power cycle the router or press the reset button to confirm. This cannot be done via software reboot.

## Features

- **Persistent WebSocket connection** - Real-time bidirectional communication
- **Auto-reconnect** - Reconnects one second after a dropped connection; stale connections are detected with a 120-second read deadline
- **RouterOS API integration** - Command execution and data fetching via local API
- **Minimal footprint** - ~5MB binary, ~7MB Docker image, low memory usage
- **Device enrollment** - Automatic registration with enrollment key
- **Device adoption** - Receives device token after admin adoption
- **System metrics** - Reports CPU, memory, disk, and interface status
- **Terminal proxy** - Full SSH terminal access through the agent
- **Configuration backup** - Export RouterOS configuration via SSH for backup storage

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `ROSCTL_URL` | Yes | - | WebSocket URL of rosctl controller |
| `ENROLLMENT_KEY` | Yes | - | Enrollment key for device registration |
| `DEVICE_IDENTITY` | No | (from RouterOS) | Device identity override |
| `ROUTEROS_HOST` | No | `172.17.0.1` | RouterOS API host |
| `ROUTEROS_PORT` | No | `8728` | RouterOS API port |
| `ROUTEROS_USER` | No | `admin` | RouterOS API username |
| `ROUTEROS_PASS` | Yes | - | RouterOS API password |
| `HEARTBEAT_INTERVAL` | No | `30` | Heartbeat interval in seconds |
| `DATA_DIR` | No | `/data` | Persistent data directory |

## Building

```bash
# Build for current platform
make build

# Build for RouterOS targets
make build-arm64
make build-amd64

# Build multi-arch Docker image
make docker

# Check binary size
make size
```

## Local Development

```bash
# Set environment variables
export ROSCTL_URL="ws://localhost:8000/api/v1/agent/ws"
export ENROLLMENT_KEY="your_enrollment_key"
export ROUTEROS_HOST="192.168.1.1"
export ROUTEROS_USER="admin"
export ROUTEROS_PASS="your_password"

# Run locally
go run .
```

## Message Protocol

### Agent → Controller

```json
// Registration
{"type": "register", "payload": {"serial": "...", "identity": "...", ...}}

// Heartbeat (every 30s, configurable via HEARTBEAT_INTERVAL)
{"type": "heartbeat", "payload": {"serial": "...", "system": {...}}}

// Command response
{"type": "response", "id": "cmd-123", "payload": {"success": true, "output": [...]}}
```

### Controller → Agent

```json
// Adoption (device token issued)
{"type": "adopted", "payload": {"device_token": "tok_xxx", "device_id": 123}}

// Execute command
{"type": "command", "payload": {"id": "cmd-123", "command": "/interface/print"}}

// Fetch data
{"type": "fetch", "payload": {"id": "fetch-456", "resource": "/ip/address"}}
```

## Quick Start (via rosctl UI)

The easiest way to deploy the agent is through the rosctl web interface:

1. Ensure your RouterOS device has the `container` package installed and device-mode enabled
2. In rosctl, go to **Enrollment** and create an Enrollment Key (if you don't have one)
3. Click **Add Device** → **Container Agent** tab
4. Enter the rosctl URL that your router can reach (e.g., `ws://your-server:8000`)
5. Copy the generated RouterOS script
6. Paste it into your RouterOS terminal
7. The device will appear in **Enrollment** → **Pending Devices**
8. Click **Adopt** to add the device to your fleet

The agent will automatically reconnect if the connection is lost.

## Manual Deployment

If the generated script doesn't work, follow these steps manually:

### Step 1: Configure Container Registry

```routeros
/container/config/set registry-url=https://ghcr.io tmpdir=disk1/tmp
```

### Step 2: Create Network Interface

```routeros
# Create veth interface for container
/interface/veth/add name=veth-rosctl address=172.17.0.2/24 gateway=172.17.0.1

# Add IP to veth so container can reach RouterOS API
/ip/address/add address=172.17.0.1/24 interface=veth-rosctl

# Add NAT for outbound connectivity
/ip/firewall/nat/add chain=srcnat src-address=172.17.0.0/24 action=masquerade comment="rosctl-agent NAT"
```

### Step 3: Create API User

```routeros
/user/add name=rosctl-agent password=your-secure-password group=full
```

### Step 4: Configure Environment Variables

Replace the values with your actual rosctl URL and enrollment key:

```routeros
/container/envs/add name=rosctl-envs key=ROSCTL_URL value="ws://your-rosctl-server:8000/api/v1/agent/ws"
/container/envs/add name=rosctl-envs key=ENROLLMENT_KEY value="your-enrollment-key"
/container/envs/add name=rosctl-envs key=ROUTEROS_HOST value=172.17.0.1
/container/envs/add name=rosctl-envs key=ROUTEROS_PORT value=8728
/container/envs/add name=rosctl-envs key=ROUTEROS_USER value=rosctl-agent
/container/envs/add name=rosctl-envs key=ROUTEROS_PASS value=your-secure-password
```

### Step 5: Create and Start Container

```routeros
# Create container (will download image)
/container/add remote-image=ghcr.io/vivek-dodia/rosctl-agent:latest interface=veth-rosctl root-dir=rosctl-agent envlist=rosctl-envs logging=yes start-on-boot=yes

# Check download progress
/container/print

# Once status shows "stopped", start it
/container/start [find tag~"rosctl-agent"]

# Verify it's running
/log/print where topics~"container"
```

### Step 6: Adopt in rosctl

1. Go to **Enrollment** → **Pending Devices**
2. Find your device and click **Adopt**
3. The device will now appear in your fleet

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                  RouterOS Device                             │
│  ┌─────────────────────────────────────────────────────────┐│
│  │              Container: rosctl-agent                     ││
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  ││
│  │  │  WebSocket  │  │  RouterOS   │  │  SSH Client     │  ││
│  │  │  Client     │  │  API Client │  │  (terminal)     │  ││
│  │  └──────┬──────┘  └──────┬──────┘  └────────┬────────┘  ││
│  │         │                │                   │           ││
│  └─────────┼────────────────┼───────────────────┼───────────┘│
│            │         localhost:8728             │            │
└────────────┼────────────────────────────────────┼────────────┘
             │ WebSocket (outbound, persistent)   │
             ▼                                    │
      ┌──────────────┐                           │
      │   rosctl     │ ◄─────────────────────────┘
      │  controller  │
      └──────────────┘
```

## Device Token Persistence

After adoption, the agent receives a unique `device_token` that is saved to `/data/device_token` inside the container. This token:

- Persists across container restarts and router reboots
- Allows the agent to reconnect as the same device without re-adoption
- Is stored in the container's `root-dir` on the router's storage

The token is invalidated if you:
- Delete the device from rosctl
- Delete the container AND its root-dir folder on RouterOS

## Troubleshooting

### "failure: not allowed by device-mode"

This error means the container feature is not enabled. You need to:

1. Run `/system/device-mode/update container=yes`
2. **Physically** power cycle the router or press the reset button
3. A software reboot (`/system/reboot`) will NOT work

This is a RouterOS security feature introduced in RouterOS 7.17 that requires physical presence to enable certain features.

### "no route to host" when connecting to RouterOS API

The container cannot reach the RouterOS API at 172.17.0.1. Add an IP address to the veth interface:

```routeros
/ip/address/add address=172.17.0.1/24 interface=veth-rosctl
```

### "invalid user name or password"

The API user doesn't have a password set, or the password is incorrect. Set the password:

```routeros
/user/set [find name="rosctl-agent"] password=your-password
```

Make sure the password matches the `ROUTEROS_PASS` environment variable in the container.

### "not ok registry auth response: 401"

The container registry URL is not set. Configure it before pulling the image:

```routeros
/container/config/set registry-url=https://ghcr.io tmpdir=disk1/tmp
```

### Agent not connecting

Check the following:

1. **Network connectivity**: Ensure the router can reach the rosctl server
   ```routeros
   /ping your-rosctl-server-ip
   ```
2. **WebSocket URL**: Verify the URL is correct (should start with `ws://` or `wss://`)
3. **Enrollment key**: Ensure the enrollment key is valid and not expired
4. **Container status**: Check `/container/print` to see if the container is running
5. **Container logs**: Check `/log/print where topics~"container"` for errors

### Updating the Agent

To pull a new version of the agent:

```routeros
# Stop and remove old container
/container/stop [find tag~"rosctl-agent"]
/container/remove [find tag~"rosctl-agent"]

# Optional: Remove old image layers to force fresh download
/file/remove [find name~"rosctl-agent"]

# Create new container (will pull latest image)
/container/add remote-image=ghcr.io/vivek-dodia/rosctl-agent:latest interface=veth-rosctl root-dir=rosctl-agent envlist=rosctl-envs logging=yes start-on-boot=yes

# Wait for download, then start
/container/start [find tag~"rosctl-agent"]
```

**Note**: If you keep the same `root-dir`, the device token is preserved and the agent will reconnect as the same device.

### Alternative: Use MQTT Agent

If you cannot enable device-mode (e.g., no physical access), use the MQTT agent instead:

1. Install the `iot` package on RouterOS
2. In rosctl, click **Add Device** → **via MQTT** tab
3. Follow the MQTT agent setup instructions

The MQTT agent has fewer features but works without requiring container support.

## License

MIT
