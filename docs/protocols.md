# Protocols

Wire formats for the three agent paths and the browser WebSockets. Endpoint paths and auth are in the [API Reference](api.md).

## MQTT topics

Base topic is `rosctl` (`MQTT_BASE_TOPIC`). The broker is NanoMQ with anonymous access.

### Registration (device → controller)

`rosctl/{org_id}/pending/{serial}`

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

Creates or updates a `pending_devices` row. If the serial is already an adopted device, the adoption message is re-published instead.

### Heartbeat (device → controller)

`rosctl/{org_id}/devices/{serial}/status`, every 30 seconds after adoption.

```json
{
  "type": "heartbeat",
  "system": {
    "serial": "HGJ09SE8NZF", "identity": "router-name",
    "board": "CCR2004-1G-12S+2XS", "version": "7.14.2", "architecture": "arm64",
    "uptime": "5d12h30m", "cpu_load": 15,
    "memory_free": 536870912, "memory_total": 1073741824,
    "interfaces": [{"name": "ether1", "type": "ether", "running": true}],
    "ip_addresses": [{"address": "192.168.1.1/24", "interface": "ether1"}],
    "route_count": 15, "firewall_filter_count": 25,
    "firewall_nat_count": 5, "dhcp_lease_count": 10
  }
}
```

Matched to a device by serial or `mqtt_client_id`; sets the device online and stores the payload in `agent_metrics`.

### Adoption (controller → device)

`rosctl/{org_id}/devices/{serial}/adoption`

```json
{"device_id": "<uuid>", "device_token": "...", "adopted": true, "name": "router-name"}
```

### Command responses (device → controller)

`rosctl/{org_id}/devices/{serial}/responses`

```json
{"id": "cmd-abc123", "success": true, "output": [{"name": "ether1", "running": true}]}
```

`output` is a JSON array for `fetch` commands and a string (truncated to 4000 characters by the script) for CLI commands. The handler updates the matching `device_commands` row.

## HTTP command polling (MQTT agent)

Commands are not published over MQTT. The router polls:

```
GET /api/v1/agent/poll/{serial}?token=<device_token>
→ 200 text/plain:  {command_id}|{type}|{command}
→ 200 with an empty body when nothing is pending
```

Each poll also refreshes the device's `last_seen` and marks it online.

Types: `fetch` (structured data, the script maps the path to a `/print` and returns JSON) and `cli`/`script` (executed with `:execute`, text output). The row moves to `delivered` on poll and to `completed`/`failed` when the response arrives over MQTT or `POST /api/v1/agent/response/{serial}`.

## Container agent WebSocket

```
ws://controller:8000/api/v1/agent/ws?enrollment_key=<key>     # before adoption
ws://controller:8000/api/v1/agent/ws?device_token=<token>     # after adoption
```

Frames are JSON with `type` and `payload`; responses carry a top-level `id`. Frames larger than 64 KB are rejected.

### Agent → controller

```json
{"type": "register", "payload": {
  "serial": "HGJ09SE8NZF", "identity": "router-name", "board": "CCR2004-1G-12S+2XS",
  "version": "7.14.2", "architecture": "arm64", "agent_version": "1.2.1"}}
```
Must be the first frame. With a device token the serial must match the device; with an enrollment key, expiry and `max_uses` are checked and a pending device is created (or an existing agent device is re-adopted and sent `adopted` immediately).

```json
{"type": "heartbeat", "payload": {
  "serial": "HGJ09SE8NZF", "identity": "router-name",
  "system": {"uptime": "5d12h30m", "cpu_load": 15,
             "memory_free": 536870912, "memory_total": 1073741824, "memory_percent": 50.0,
             "disk_free": 100000000, "disk_total": 134217728},
  "interfaces": {"total": 12, "running": 8}}}
```
Every `HEARTBEAT_INTERVAL` seconds (default 30). Stored in `agent_metrics`.

```json
{"type": "response", "id": "cmd-abc123", "payload": {"success": true, "output": [...]}}
{"type": "terminal_output", "payload": {"session_id": "...", "data": "<base64>"}}
{"type": "terminal_status", "payload": {"session_id": "...", "connected": true, "error": "<only on failure>"}}
```

### Controller → agent

```json
{"type": "adopted",  "payload": {"device_id": 123, "device_token": "..."}}
{"type": "command",  "payload": {"id": "cmd-abc123", "command": "/interface/print"}}
{"type": "fetch",    "payload": {"id": "fetch-456", "resource": "/ip/address", "timeout": 30}}
{"type": "backup",   "payload": {"id": "bk-789"}}
{"type": "terminal_start",  "payload": {"session_id": "...", "cols": 120, "rows": 40}}
{"type": "terminal_input",  "payload": {"session_id": "...", "data": "<base64>"}}
{"type": "terminal_resize", "payload": {"session_id": "...", "cols": 120, "rows": 40}}
{"type": "terminal_close",  "payload": {"session_id": "..."}}
```

- `command` is split on whitespace and run as a RouterOS API sentence on the agent's shared API connection.
- `fetch` maps known resources to `<path>/print` and runs on a small per-agent connection pool so responses are not interleaved with heartbeats.
- `backup` runs `/export` over local SSH (120 s timeout) and returns the text in a `response`.
- The agent also understands `romon_terminal_start`/`input`/`resize`/`close`, but the backend does not currently send them; RoMON terminals are only chained from direct-mode gateways.

Keep-alive: the agent sends a WebSocket ping on every heartbeat tick and closes the connection if nothing is read for 120 seconds. On disconnect the backend removes the agent from `agent_manager`, cancels its pending futures and marks the device offline.

## Browser terminal WebSocket

Used by `/devices/{id}/terminal` (direct SSH), `/agent/terminal/{id}` (via container agent) and `/devices/{id}/romon/terminal/{mac}`.

Authentication: the frontend sends `Sec-WebSocket-Protocol: access_token, <jwt>` and the server echoes `access_token`. `?token=<jwt>` is also accepted.

### Client → server

```json
{"type": "input",  "data": "<base64>"}
{"type": "resize", "cols": 120, "rows": 40}
{"type": "ping"}                              // every 30 s from the frontend
```

### Server → client

```json
{"type": "output", "data": "<base64>"}
{"type": "status", "connected": true}
{"type": "error",  "message": "SSH connection failed"}
{"type": "pong"}
```

Direct mode: the backend opens an asyncssh connection with an `xterm-256color` PTY in raw-bytes mode and relays both directions. Agent mode: the backend creates a session id and bridges the browser frames to `terminal_*` frames on the agent socket.

### RoMON terminal additions

After the socket opens the client must send, within 30 seconds:

```json
{"type": "romon_auth", "credential_id": 3}
{"type": "romon_auth", "user": "admin", "password": "..."}
```

The backend SSHes to the gateway, sends `/tool/romon/ssh address=<mac> user=<user>`, answers the `password:` prompt, and reports progress before `status.connected`:

```json
{"type": "progress", "step": "gateway_prompt" | "romon_chain" | "authenticating", "message": "..."}
```

A second `password:` prompt is treated as an authentication failure. The MAC and username are validated with regular expressions before being placed in the command.
