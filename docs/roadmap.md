# Roadmap

Where rosctl stands and what is planned. Implementation details for finished items live in the other pages.

## Done

| Area | Status |
|------|--------|
| Direct mode (API + SSH) | ✅ |
| MQTT agent for `iot`-only routers: registration, rich heartbeat, HTTP command polling, on-demand fetches | ✅ |
| Container agent (Go): WebSocket, token auth after adoption, heartbeats, fetch/exec, multi-arch image | ✅ |
| Terminal proxy through the container agent | ✅ |
| Browser SSH terminal (direct mode) | ✅ |
| Config backup with GitHub push (direct and container agent) | ✅ |
| Firmware version tracking against the MikroTik feed | ✅ |
| RBAC (superuser/admin/viewer) and permission sets | ✅ |
| Configuration staging with approval and dependency-ordered execution | ✅ |
| System logs as audit trail | ✅ |
| SNMP and ping health checks | ✅ |
| NetBox import | ✅ |
| Sites, saved credentials, MAC vendor lookup, neighbor topology | ✅ |
| RoMON peer discovery and SSH-over-RoMON (direct-mode gateways) | ✅ |
| WiFi summary endpoint and section for the RouterOS 7 `wifi` package (hAP ax, cAP ax) with live `monitor` state | ✅ |
| Normalized device roles (manual / NetBox / inferred from board) with startup backfill | ✅ |
| Simple (eero-style) device view for access points and CPEs, switchable to the full Advanced view | ✅ |
| Dashboard role filter with fleet composition chips | ✅ |
| Kea DHCP integration: addresses for NetBox access points without a primary IP, lease-following for adopted APs, hostname-pattern discovery for non-NetBox hosts | ✅ (pending test against production Kea) |
| Kea DHCP Leases page: per-site CGNAT prefix usage from NetBox prefixes × Kea leases | ✅ basic version (usage only) |
| Server-side enforcement of `staging_enabled` and permission-set `*:write` actions on `/resource` and staging | ✅ |
| Authenticated agent relay, device-token checks on the device-side HTTP endpoints, authenticated MAC vendor and permission catalog endpoints | ✅ |
| RouterOS API session reuse for read paths | ✅ |
| Settings switches that close the container-agent and MQTT-agent connection methods | ✅ |
| WiFi health on the access point Simple view: signal distribution, per-band averages, weak and stuck clients, weak-signal trend | ✅ |
| Switch Simple view: the front panel drawn port by port with link, PoE, optics, VLANs and what is connected (LLDP neighbours, DHCP leases, managed devices), verified against CRS326 and CRS112 units | ✅ |
| Router Simple view: active and standby uplinks with throughput, OSPF and BGP state, busiest interfaces, DHCP pools and relays, connection table, hardware health; verified against two CCR2004 units (BGP mapped from documentation only) | ✅ |
| Dashboard WiFi usage for access-point roles: connected now, distinct clients over 24 hours and 7 days, busiest AP | ✅ |
| `oob` role class with an LTE Simple view: modem registration and signal, uplink path, WireGuard tunnel state, RoMON neighbours, month-to-date LTE / WireGuard usage | ✅ (LTE `monitor` field mapping not yet verified against a live modem) |
| Customers, Calls and Tickets: units from NetBox tenants with contacts, the JustCall call log matched to units, tickets stored in Vikunja and opened from calls | ✅ ([details](customers-calls-tickets.md)) |

## Planned

### Support desk

- Email intake for tickets (a support mailbox turned into tickets).
- Ticket status beyond open and closed, follow-up dates and categories.
- A callback queue for missed calls and voicemails that were never returned.
- Vikunja accounts per rosctl user, so assignees and comment authors show in Vikunja too.
- Import of customers and ticket history from the previous CRM.

### Access points and CPEs

- Kea: TLS / client certificates if ever enabled (HTTP Basic auth is supported); Kea 3.x direct HTTP control socket (bare result object instead of a list) is tolerated by the client but untested
- Kea DHCP Leases page: lease list per site (hostname, IP, MAC, vendor, age), "Adopt as CPE" from a lease, churn (new / gone in 24 h), dashboard CPE count
- Periodic WiFi snapshot collector for `ap`-role devices (clients per SSID, signal distribution) feeding fleet-wide WiFi tiles on the dashboard's Access Points filter
- Role-tiered health-check intervals and server-side device-list pagination before high-volume CPE rollout
- CPE-specific Simple view once the CPE uplink type (PPPoE / LTE / wireless station) is settled
- Verify the connected-clients list against a busy AP; it has only been exercised with zero registrations

### Agent feature parity

- Real-time traffic metrics for agent devices
- Config restore (apply a stored backup)
- Log streaming from agent devices
- Bulk operations across agent devices
- Configuration writes (`/resource`, staging execute) for container-agent devices
- RoMON discovery and RoMON terminal through container-agent gateways (the agent already implements the `romon_terminal_*` frames; the backend does not send them yet)

### Agent robustness

- Exponential backoff on reconnect (currently a fixed 1-second delay)
- Re-establish the agent's RouterOS API connection after the router restarts the API service
- Non-blocking message handling so long backups do not stall the read loop
- Build-time version injection (`AgentVersion` is currently a constant)
- Unit tests and a Go test step in CI

### Backend

- Conflict detection for staged changes (`original_state` is stored; comparison is not implemented)
- Extend RouterOS session reuse beyond `/command` and interface traffic (WiFi summary, schedulers); move the remaining blocking API calls (`/resource`, reboot, package operations) off the event loop
- Prune `device_commands`; use or drop `audit_logs`
- Log rotation for `rosctl.log`
- Scheduled backups and config diffs
- Enrollment key expiry in the API
- Self-service password change; SSH key authentication for devices
- Token rotation for agents

### MQTT agent script

- Persist the adopted state across router reboots
- Proper JSON escaping of identity and comments
- Broker authentication and TLS

### Multi-tenancy / SaaS readiness

Not started. Would require organization-scoped devices, users, MQTT topics and WebSocket endpoints; a provisioning portal; usage metering; per-tenant rate limits; high availability (which first requires moving agent and terminal state out of process memory); and TLS everywhere with agent-token expiry and IP allowlisting.

## Technical decisions

**WebSocket for the container agent, MQTT for the script agent.** WebSocket gives bidirectional streaming (terminal) and low-latency commands. MQTT plus HTTP polling is what a RouterOS script can implement with only the `iot` package.

**Go for the agent.** Single static binary, trivial cross-compilation to linux/amd64 and linux/arm64, small footprint, runs in a RouterOS container.

**Keep the MQTT tier.** It works on any RouterOS 7.x device with the `iot` package and needs no container support or physical device-mode confirmation. Good enough for monitoring.

## Open questions

1. **Agent updates.** Pull a new image from the registry, signed self-update, or manual? Currently manual (`/container/remove` and re-add; the device token survives if `root-dir` is kept).
2. **Offline command handling.** Fail immediately or queue? Today: WebSocket fetches fail if the agent is not connected; MQTT-agent commands wait in `device_commands` until polled or the 30-second wait times out.
3. **Polling intervals.** Current defaults are 30 s heartbeats for both agents and a 3 s command poll for the MQTT agent. No measurements yet on low-end hardware.
4. **Terminal access.** Should opening a terminal require a second authentication step?

## References

- [RouterOS Container](https://help.mikrotik.com/docs/display/ROS/Container)
- [RouterOS IoT MQTT](https://help.mikrotik.com/docs/display/ROS/MQTT)
- [RouterOS-api (Python, used by the backend)](https://github.com/socialwifi/RouterOS-api)
- [go-routeros (Go, used by the agent)](https://github.com/go-routeros/routeros)
- [gorilla/websocket](https://github.com/gorilla/websocket)
