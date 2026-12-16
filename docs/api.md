# API Reference

Base path: `/api/v1`. Interactive docs are served at `/docs` (Swagger) and `/redoc` on the backend port.

**Auth column legend**

| Code | Meaning |
|------|---------|
| — | No authentication |
| U | Any active authenticated user |
| A | Role `admin` or `superuser` |
| S | Role `superuser` |
| P(`x`) | Permission-set action `x` (superusers always pass; admins pass unless they have a restricting permission set; viewers need the action in their set) |

With `AUTH_DISABLED=true` every dependency returns no user and all endpoints are open.

## Root

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/` | — | Version banner |
| GET | `/health` | — | Liveness |
| GET | `/api/v1/version` | — | `BUILD_VERSION` and `GIT_COMMIT` |

## Auth and users

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| POST | `/auth/login` | — (5/min) | Returns JWT and user |
| GET | `/users/me` | U | Current user with `effective_actions` |
| GET | `/users` | S | List users |
| POST | `/users` | S | Create user; superusers get the "Superuser" permission set automatically |
| GET | `/users/{id}` | S | |
| PATCH | `/users/{id}` | S | Role, active flag, password, permission set. Cannot demote or deactivate yourself |
| DELETE | `/users/{id}` | S (10/min) | |

There is no self-service password change and no refresh token; tokens expire after `ACCESS_TOKEN_EXPIRE_MINUTES` (default 60).

## Permission sets

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/permission-sets/actions` | U | Catalog of action strings |
| GET | `/permission-sets` | S | |
| POST | `/permission-sets` | S | |
| GET | `/permission-sets/{id}` | S | |
| PATCH | `/permission-sets/{id}` | S | |
| DELETE | `/permission-sets/{id}` | S | |

## Devices

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/devices` | U | One page: `skip`, `limit` (default 50, ≤ 200), `status_filter`, `group`, `site_id`, `search` (name, host, identity, serial, board), `role` (display role: the device's exact NetBox role name, case-insensitive; a normalized class for devices without one; or `unassigned`), `sort` (`name\|host\|status\|last_seen\|created_at\|role\|board\|version\|site\|location`), `order`. Returns `{devices, total, role_counts}`; `role_counts` ignores `role` so the dropdown can list every role in the view. `status_filter` takes `online`, `offline`, `unknown` (each limited to devices in service) or `inactive` (devices whose NetBox status is not `active`) |
| POST | `/devices` | A (10/min) | Create direct-mode device; may reference credential sets and set `role`. Fetches identity/version/board and infers the role when not given |
| GET | `/devices/dashboard` | U | Counts, mode breakdown, firmware-outdated list. `?role=<display role>` (exact NetBox role name, a normalized class for devices without one, or `unassigned`) scopes every figure; `role_counts` in the response is always fleet-wide and keyed the same way. A device whose NetBox status is anything but `active` (planned, staged, decommissioning, …) is counted in `inactive_count` only: it is left out of `online_count`, `offline_count`, `unknown_count` and the `online_percentage` denominator, so it never shows as an outage. Devices without a NetBox status count as in service |
| GET | `/devices/status` | U | Statuses from the DB only (used for 15 s polling) |
| POST | `/devices/status/check` | U | Live API check of every direct device |
| GET | `/devices/{id}` | U | |
| PUT | `/devices/{id}` | P(`device:edit`) | `role` sets a manual role (`role_source=manual`); `""` clears it and re-infers from the board |
| DELETE | `/devices/{id}` | P(`device:delete`) (10/min) | |
| POST | `/devices/{id}/test` | U (30/min) | Test connection, refresh identity/version/board |
| POST | `/devices/{id}/command` | U (300/min) | Read-only command execution (see below) |
| POST | `/devices/{id}/resource` | U + the resource's `*:write` action (300/min) | CRUD on whitelisted resources (see below). 403 without the action, 409 while staging is enabled for the device |
| GET | `/devices/{id}/interface/{name}/traffic` | U | rx/tx counters |
| GET | `/devices/{id}/wifi` | U (300/min) | WiFi summary (see below) |
| POST | `/devices/{id}/terminal` | A | Pseudo-CLI: converts CLI syntax to an API call. Agent devices use the command queue |
| POST | `/devices/{id}/system/reboot` | A | |
| POST | `/devices/{id}/system/shutdown` | A | |
| POST | `/devices/{id}/dns/flush` | A | |
| POST | `/devices/{id}/packages/check` | A | Direct mode only |
| POST | `/devices/{id}/packages/install` | A | Direct mode only |

### `/command` restrictions

Only read-only commands are accepted: paths ending in `/print`, and `/tool/*` and `/ping` commands. Results are cached client-side by tier (see [Architecture](architecture.md#data-flow-in-the-device-workspace)).

### `/resource` (configuration CRUD)

```json
{
  "resource": "/interface/vlan",
  "action": "add",            // add | set | remove | enable | disable
  "id": "*1E",                // RouterOS .id, required for set/remove/enable/disable
  "data": { "name": "vlan100", "vlan_id": "100", "interface": "ether1" }
}
```

Snake_case keys in `data` are converted to RouterOS kebab-case; empty values are dropped. Agent-mode devices are rejected.

Whitelisted resources (`WRITABLE_RESOURCES` in `api/devices.py`):

```
/interface                 /interface/vlan            /interface/bridge
/interface/bridge/port     /interface/bridge/vlan     /interface/bonding
/interface/list            /interface/list/member
/ip/address                /ip/route                  /ip/pool
/ip/firewall/filter        /ip/firewall/nat           /ip/firewall/mangle
/ip/firewall/raw           /ip/firewall/address-list
/ip/dns/static             /ip/dhcp-server            /ip/dhcp-server/network
/ip/dhcp-server/lease      /ip/traffic-flow/target
/queue/simple              /queue/tree
/system/scheduler          /system/script
/ppp/secret                /ppp/profile               /tool/netwatch
```

Before writing, the backend verifies it is talking to the expected router: it reads `/system/routerboard` and compares the serial with the database, falling back to `/system/identity` for CHR/x86 devices without a routerboard. A mismatch aborts the operation. Every action is written to `system_logs` (category `device`).

This endpoint does **not** consult the device's `staging_enabled` flag; routing writes through staging is done by the frontend.

### `/wifi` (WiFi summary)

`GET /devices/{id}/wifi` exists because the live radio state comes from `/interface/wifi/monitor`, which is not a `/print` and so cannot go through `/command`. In one API connection it detects the driver (`wifi` package on RouterOS 7 / `wifi-qcom`, or the legacy `wireless` driver), then reads interfaces, radios, `monitor once` per radio, the registration table and the uplink DHCP client, enriches each client from its Kea lease (`ip_address`, `hostname`, `vendor`, `vendor_class`, `circuit_id`, `lease_id`, `lease_device_id`/`lease_device_name` when the client is itself an adopted device), and returns:

```json
{
  "success": true, "package": "wifi", "capsman_enabled": false, "monitor_available": true,
  "radios":     [{"radio_mac": "...", "interface": "wifi1", "hw_type": "QCA6018", "bands": ["5ghz-ax:20mhz", "..."], "current_country": "United States", "max_peers": 512}],
  "interfaces": [{"name": "wifi1", "ssid": "Community WiFi", "mode": "ap", "band": "5ghz-ax", "width": "20/40/80mhz",
                  "security": {"authentication_types": [], "passphrase_set": true, "ft": false}, "client_isolation": true,
                  "state": "running", "channel": "5885/ax/eeeC", "tx_power": 24, "registered_peers": 0, "authorized_peers": 0}],
  "clients":    [{"interface": "wifi1", "ssid": "...", "mac_address": "...", "signal": -61, "tx_rate": "...", "rx_rate": "...", "uptime": "...", "band": "...", "authorized": true}],
  "uplink":     {"interface": "ether1", "status": "bound", "address": "10.0.0.5/24", "gateway": "10.0.0.1", "dhcp_server": "10.0.0.2", "expires_after": "17h", "link_running": true},
  "fetched_at": "..."
}
```

Inline wifi configuration (`configuration.ssid`, `channel.band`, …) and named profiles are both resolved. The passphrase is never returned, only `passphrase_set`. Agent-mode devices are served through the agent fetch path without `monitor`, so `state`/`channel`/`tx_power` are null and `monitor_available` is false. Shares the `/command` rate-limit budget.

## Staging

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/devices/{id}/staging` | U | Settings and pending count |
| PUT | `/devices/{id}/staging` | A | `staging_enabled`, `staging_require_different_approver` |
| GET | `/devices/{id}/staging/changes` | U | `status_filter`, `skip`, `limit` |
| POST | `/devices/{id}/staging/changes` | U + the resource's `*:write` action | Stage a change (400 if staging is disabled or the resource is not writable, 403 without the action) |
| GET | `/devices/{id}/staging/changes/{cid}` | U | |
| PATCH | `/devices/{id}/staging/changes/{cid}` | A | Pending changes only |
| DELETE | `/devices/{id}/staging/changes/{cid}` | A | Any status except executed |
| POST | `/devices/{id}/staging/approve` | S | Bulk; enforces "different approver" when set |
| POST | `/devices/{id}/staging/reject` | S | Bulk |
| POST | `/devices/{id}/staging/execute` | S | Apply approved changes over the RouterOS API |

Execution order is by resource priority: `/interface/bridge` (1), `/interface/vlan` (2), `/interface/bridge/port` (3), `/interface/bridge/vlan` (4), everything else (50). Removes run in reverse order. Each change records an `execution_result`.

## Terminal and RoMON

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| WS | `/devices/{id}/terminal` | JWT + P(`terminal`) | SSH proxy, direct mode |
| WS | `/agent/terminal/{id}` | JWT, non-viewer | SSH proxy via container agent |
| GET | `/devices/{id}/romon/peers` | U | Cached RoMON peers with linked device names |
| POST | `/devices/{id}/romon/discover` | U | Run `/tool/romon/discover` on the gateway over SSH and store peers (can take up to 2 minutes) |
| WS | `/devices/{id}/romon/terminal/{mac}` | JWT + P(`terminal`) | SSH to gateway, then `/tool/romon/ssh` to the peer |

WebSocket auth accepts the JWT either as the subprotocol pair `Sec-WebSocket-Protocol: access_token, <jwt>` (what the frontend sends) or as `?token=<jwt>`. Frame formats are in [Protocols](protocols.md).

## Backups

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| POST | `/devices/{id}/backups` | P(`backup:create`) | Run `/export` (SSH for direct, agent `backup` frame for container agents) and store it |
| GET | `/devices/{id}/backups` | U | List (config column deferred) |
| GET | `/backups/{bid}` | U | Full config |
| GET | `/backups/{bid}/download` | U | `.rsc` attachment |
| DELETE | `/backups/{bid}` | P(`backup:delete`) | |
| POST | `/backups/{bid}/push-github` | P(`backup:github`) | PUT to the GitHub Contents API at `backups/{device}/{timestamp}.rsc` |

Backups are manual; there is no schedule.

## Enrollment

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/enrollment/keys` | A | |
| POST | `/enrollment/keys` | A | Creates `enroll_<32 hex>` with optional `max_uses` |
| DELETE | `/enrollment/keys/{id}` | A | |
| GET | `/enrollment/pending` | U | Paginated (`skip`, `limit` ≤ 200); `source=netbox\|kea\|agent`; `search` over identity, serial, IP, MAC, board, site. Rows carry `ip_source` (`kea` when the address came from a lease) |
| POST | `/enrollment/adopt/{serial}` | A | NetBox or Kea → direct device using that source's `*_default_*` settings; agent → agent device with a new `device_token`. Imported devices without an `ip_address` are refused (400) |
| DELETE | `/enrollment/reject/{serial}` | A | |
| POST | `/enrollment/adopt-bulk` | A | `{serials:[…]}` (max 50 — each adoption contacts the device). Each device is adopted and committed independently; response `{succeeded, failed, results:[{serial, success, device_id, name, error}]}` |
| POST | `/enrollment/reject-bulk` | A | `{serials:[…]}` (max 200); same response shape |
| POST | `/enrollment/validate` | — (10/min per IP) | Checks an enrollment key. Read-only: only a registration counts against `max_uses` |

## Agent endpoints (device → controller)

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/agent/poll/{serial}?token=` | device token | Next pending command as plain text `CMD_ID|TYPE|COMMAND` |
| POST | `/agent/heartbeat/{serial}?token=` | device token | MQTT-agent heartbeat over HTTP |
| POST | `/agent/response/{serial}?token=` | device token | Command result over HTTP (alternative to MQTT) |
| WS | `/agent/ws?enrollment_key=` or `?device_token=` | key or token | Container agent connection |
| GET | `/agent/ws/status` | A | Connected agent serials |
| POST | `/agent/ws/send/{serial}?command_type=&command=` | A | Send `fetch` or `exec` to a connected agent (any other type is a 400); each call is logged with the user |

The three device-token endpoints answer 401 when the token is missing, wrong, or the device has none. Tokens are compared in constant time. They answer 403 while the `mqtt_agent_enabled` setting is off, and the WebSocket is closed with code 4403 while `container_agent_enabled` is off. Both settings are booleans on `GET`/`PUT /settings` and are also returned by `GET /settings/public`.

The last two helper endpoints and the heartbeat/response endpoints have no authentication; see [Security](security.md#known-gaps).

## Settings and logs

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/settings/public` | U | MQTT public host and port |
| GET | `/settings` | U | All settings; secrets returned as `*_set` booleans |
| PUT | `/settings` | A | Tokens and SNMP community are encrypted before storage |
| POST | `/settings/github/test` | A | |
| POST | `/settings/netbox/test` | A | |
| POST | `/settings/netbox/fetch` | A | Trigger a NetBox sync now |
| GET | `/settings/netbox/roles` | A | Device roles defined in NetBox (`{success, message, roles:[{id, name, slug, device_count}]}`) |
| GET | `/settings/netbox/prefix-roles` | A | IPAM prefix roles defined in NetBox, same shape (`device_count` carries the prefix count) |
| POST | `/settings/kea/test` | A | Verify the Kea Control Agent answers `version-get` and has `lease_cmds` |
| POST | `/settings/kea/fetch` | A | Run the Kea lease sync now; returns `created/updated/unchanged/total` like the NetBox fetch |
| GET | `/settings/logs` | U | Filter by level, category, device, search, date range; paginated |
| GET | `/settings/logs/stats` | U | Counts by level and category |
| DELETE | `/settings/logs` | S | Clear all logs |

## Kea DHCP

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/kea/prefixes` | U | Per-prefix lease usage snapshot for the Kea DHCP Leases page: `{summary:{prefixes, sites, sites_with_leases, total_addresses, pool_addresses, active_leases, mikrotik_leases, utilization, unpooled_leases, prefixes_without_subnet, last_synced_at}, prefixes:[{id, prefix, site_name, site_id, vlan, status, is_container, description, total_addresses, kea_subnet_id, pool_size, assigned_addresses, declined_addresses, active_leases, mikrotik_leases, utilization, prefix_utilization, last_synced_at, …}]}`. `utilization` is active leases ÷ the Kea pool size (prefix size when the prefix has no Kea subnet); summary totals cover leaf pools only (`is_container = false`) |
| GET | `/kea/prefixes/{id}` | U | One prefix with `vendors` (`{total, classes:{mikrotik, known, randomized, unknown}, vendors:[{vendor, vendor_class, count}]}` over active leases), `churn` (`new_24h, gone_24h, new_7d, gone_7d`) and `history_since` |
| GET | `/kea/prefixes/{id}/history` | U | `?range=24h\|7d\|30d\|90d` → `{range, bucket_seconds, since, first_sample_at, points:[{t, active, mikrotik, assigned, pool_size}]}`; one sample per sync, bucketed (15 min / 1 h / 6 h / 1 d) with the peak per bucket |
| GET | `/kea/prefixes/{id}/leases` | U | Paginated (`skip`, `limit` ≤ 200), `search` over MAC/IP/hostname/vendor, `vendor_class`, `include_inactive` (rows that left Kea, kept 90 days) → `{total, active, leases:[{mac, ip_address, hostname, vendor, vendor_class, circuit_id, remote_id, relay_info, prefix, site_name, first_seen, last_seen, expires_at, active, device_id, device_name, pending_serial, misplaced_reason, …}]}`; `search` also matches `circuit_id`/`remote_id`; `ap_device_id` filters to clients last seen on one access point; rows carry `ap_device_id, ap_device_name, ap_interface, ap_ssid, ap_signal, ap_seen_at` |
| GET | `/devices/{id}/wifi/history` | U | `?range=24h\|7d\|30d\|90d` → connected clients over time for an access point (`points:[{t, clients, authorized, clients_2g, clients_5g, clients_6g, signal_avg, clients_weak}]`), from the WiFi collector's samples. Counts are the maximum in each bucket, `signal_avg` the mean; the two signal fields are null for buckets collected before they were recorded |
| GET | `/devices/{id}/router` | U (300/min) | Summary for a router over one API connection, prints and one-shot monitors only: `uplinks` (IPv4 default routes, the active one first: gateway, interface, distance, source, link speed, current throughput, the neighbour on that link, and `physical_port` when the interface is a bridge), `interfaces` (running interfaces, busiest first, with rate, throughput, link drops and optic receive level), `ospf` (neighbours total and fully adjacent, those not full, those re-established within the last hour), `bgp` (each connection with whether its session is established), `dhcp_servers` with pool usage, `dhcp_relays`, `connections` / `connections_max` (connection tracking table), `netwatch`, `management_vpn` (ZeroTier status) and `health` (temperature, fans, PSU states). Direct mode only |
| GET | `/devices/{id}/uplink-traffic?range=24h\|7d\|30d` | U | Download (`rx_bps`) and upload (`tx_bps`) rate of a switch's or router's uplink over time, from `uplink_traffic_samples`: `points` (bucket averages with the peak sample of each bucket; 5-minute, 30-minute and 2-hour buckets), `interface` (the uplink at the latest sample), `rx_bytes` / `tx_bytes` carried in the range, peak rates, and `first_sample_at` (null until the collector has sampled the device) |
| GET | `/devices/{id}/switch` | U (300/min) | Every physical port of a switch over one API connection, in front-panel order: `kind` (`rj45`, `sfp`, `sfp+`, `qsfp`, …) and factory `number` (the four lane interfaces of a QSFP cage are merged into one port, listed in `lanes`), link (`running`, `rate`, `full_duplex`, `link_downs`, byte and error counters), VLANs (`pvid`, `mode` access or trunk, `tagged_vlans`), `is_uplink` (the spanning-tree root port), `poe` (status, watts, voltage, current) on models that have it, `sfp` (vendor, part number, RX/TX power, temperature, fault flags), `neighbor` (LLDP / CDP / MNDP: identity, model, far port, and the rosctl device when it is managed), `hosts_count` with the first 8 `hosts` named from active Kea leases and managed devices, and `issues` (PoE fault, optic fault, half duplex, copper link below the port's best speed, receive errors, link flapping). Summary fields: `ports_up`, `ports_total`, `hosts_total` (addresses on ports that do not lead to another switch), `poe_watts`, `poe_ports_powered`, `uplinks`, `health`. Direct mode only |
| GET | `/wifi/fleet-stats` | U | WiFi usage across the access points in scope (`?role=<display role>`, omitted = every AP): `ap_count`, `aps_reporting`, `connected_now` (each AP's newest sample within 20 minutes), `unique_24h` / `unique_7d` (distinct client MACs with an active Kea lease that the WiFi collector saw on an AP in the window), `busiest_24h` / `busiest_7d` (the AP with the highest number of clients connected at once) |
| GET | `/devices/{id}/oob` | U (300/min) | Summary for an out-of-band (LTE) device over one API connection: `modems` (registration, operator, technology, band, RSRP / RSRQ / SINR, cell, APN, IP, IMEI, ICCID; the IMSI is never returned), `tunnels` (WireGuard interfaces with peers: endpoint, last handshake in seconds, byte counters; no keys), `default_routes` (active IPv4 default routes by distance, each flagged `via_lte`), `romon_enabled`, and `usage` (month-to-date bytes per LTE / WireGuard interface with daily rows, the LTE total, a month-end projection, and traffic since the last stored sample). When the device cannot be read the response is `success:false` with `error`, and `usage` is still filled from stored samples |
| GET | `/kea/relays` | U | DHCP relays from option 82 on active leases: `{relays:[{remote_id, device_id, device_name, device_role, leases, ports:[{circuit_id, leases, mikrotik, randomized, prefixes, sites}], sites, last_seen}], leases_with_option82, leases_without_option82}`. A relay is matched to a device when its remote-id is one of `devices.interface_macs` |
| GET | `/kea/devices/{id}/dhcp-clients` | U | Active leases relayed through one device, by port: `{device_id, remote_ids, total, ports:[…], leases:[…]}` (`limit` ≤ 500) — the device page's "DHCP clients" section |
| GET | `/kea/alerts` | U | `{warn_pct, critical_pct, capacity:[{prefix_id, prefix, site_name, utilization, active_leases, capacity, level}], misplaced:[{lease_id, mac, ip_address, hostname, prefix_id, prefix, site_name, reason, device_id}]}` — leaf pools ≥ 80 % (`critical` ≥ 90 %), and infrastructure leases inside customer pools (`reason`: `adopted_device`, `netbox_device`, `ap_hostname`) |
| POST | `/kea/leases/{id}/adopt` | A | `{name?}` → `{device_id, name, host, role}`. Adopts the device behind an active lease as a CPE through the normal Kea adoption (direct mode at the lease IP, `kea_default_*` credentials, role `cpe`); 400 when the MAC is already a device or the lease is gone |
| GET | `/kea/sites/{name}` | U | A NetBox site's prefixes (`prefixes`, `summary` as above over its leaf pools, `vendors`, `churn`, `history_since`); keyed by site name since most NetBox sites have no rosctl site row |
| GET | `/kea/sites/{name}/history` | U | Same shape as the prefix history, summed over the site's leaf prefixes |
| GET | `/kea/sites/{name}/leases` | U | Same shape and filters as the prefix lease list, across every prefix of the site |

## Customers, calls and tickets

Background in [Customers, Calls and Tickets](customers-calls-tickets.md).

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/units` | U | Units, paginated. `search` (unit, NetBox name, description, building, site, contact name / email / phone digits), `site_id`, `building`, `contact=with\|without`, `include_removed` → `{units:[{…, contact_count, contact_name, contact_phone, last_call_at, call_count}], total, with_contact}` |
| GET | `/units/sites` | U | Sites that have units, each with `buildings:[{code, name, units}]` |
| GET | `/units/lookup?phone=` | U | The units a phone number is recorded at |
| POST | `/units/sync` | A | Read units from NetBox now |
| GET | `/units/{id}` | U | One unit with its contacts |
| POST | `/units/{id}/contacts` | P(`customers:write`) | Add a contact; the same phone on the unit is confirmed again instead of duplicated. Waiting calls from the number are re-matched |
| PUT/DELETE | `/unit-contacts/{id}` | P(`customers:write`) | Edit / delete a contact |
| GET | `/calls` | U | Calls, newest first. `state=all\|needs_unit\|suggested\|matched\|ignored`, `direction`, `unit_id`, `days`, `search` → `{calls:[{…, unit, candidates:[{…, reason: note\|number}], noted_account, ticket}], total, needs_unit, suggested, last_sync, sync_error}` |
| GET | `/calls/callers` | U | Calls still needing a unit, rolled up per number (`sort=calls\|recent`, `suggested`, `search`) |
| GET | `/calls/callbacks?days=` | U | Callers to ring back: an incoming call that did not connect in the last `days` (default 7) and no connected call with the number since. Each has `missed`, `kind`, `voicemail_text`, `attempts` (our unanswered calls back) and the number's `unit` |
| GET | `/calls/by-property?days=` | U | Calls per property, busiest first: by the site of the call's unit or suggested unit, else the property of the account its notes name (`site_id` null). Each has `calls`, `numbers`, `missed`, `last_day`, `busy`; the list also has `calls` and `unattributed`. `GET /calls?site_id=` lists one site's calls by the same rule |
| GET | `/calls/support-summary` | U | The dashboard's support row: `calls_last_day`, `missed_last_day`, `callbacks`, `waiting_numbers`, `suggested_numbers`, `open_tickets`, `unassigned_tickets`, `busy_properties` |
| POST | `/calls/callbacks/done` | P(`customers:write`) | `{contact_number, done}` takes a caller off the Call back list (reached another way); a later missed call puts them back. `done: false` undoes it |
| GET | `/calls/stats?days=&site_id=` | U | Calls, incoming, answered, missed, voicemails, and numbers / calls waiting for a unit |
| GET | `/calls/missing-units` | U | Accounts named in notes of waiting calls that have no unit, grouped by property |
| POST | `/calls/sync` | A | Read JustCall now |
| POST | `/calls/confirm-suggestions?dry_run=` | P(`customers:write`) | Confirm every clear-cut suggestion at once: numbers whose waiting calls' notes name one unit and nothing else. `dry_run=true` only counts. Answers `{numbers, calls, left, applied}` |
| POST | `/calls/{id}/assign` | P(`customers:write`) | `{unit_id\|null, contact_name?, remember_number?, whole_number?}`. `remember_number` saves the number on the unit and matches the number's other waiting calls |
| POST | `/calls/{id}/ignore` | P(`customers:write`) | `{ignored}` sets aside (or restores) every unmatched call from the number |
| POST | `/calls/{id}/ticket` | P(`tickets:write`) | `{ticket_id\|null}` adds the call to an existing ticket or takes it off; a ticket without a unit or caller takes them from the call |
| GET | `/tickets` | U | `state=open\|closed\|all`, `assignee=me\|none\|<user id>`, `unit_id`, `search` (title, ticket number, caller, unit) → `{tickets:[…], total, open, mine, unassigned, enabled, last_sync, sync_error}`. `enabled` is false until Vikunja is set up |
| GET | `/tickets/assignees` | U | Active users a ticket can be given to |
| POST | `/tickets` | P(`tickets:write`) | `{title, details?, priority 1-4, unit_id?, call_id?, assignee_id?, contact_number?, contact_name?}`. With `call_id` the call is linked and its unit and caller are the defaults; 409 when the call already has a ticket or Vikunja is not set up |
| GET | `/tickets/{id}` | U | The ticket with `details`, `comments`, `linked_calls` and `vikunja_url`, read from Vikunja (which refreshes rosctl's copy); 404 and the row is dropped when the task was deleted in Vikunja |
| PUT | `/tickets/{id}` | P(`tickets:write`) | Only the fields sent change: `title`, `details`, `priority`, `done` go to Vikunja; `unit_id`, `assignee_id` (both nullable), `contact_number`, `contact_name` are kept in rosctl |
| POST | `/tickets/{id}/comments` | P(`tickets:write`) | `{text, close?}` adds a comment under the caller's username, optionally closing the ticket |
| POST | `/tickets/sync` | A | Re-read every ticket from Vikunja |
| POST | `/settings/justcall/test`, `/settings/vikunja/test` | A | Check the saved credentials → `{success, message, last_sync}` |

Vikunja errors surface as 502 with a message that is safe to show. `GET /search` also returns `units` and, for a query that is mostly digits, `callers` from the call log. It returns `tickets` too (open ones first), matched on identifier (`TKT-12` or `#12`), title, and the caller's name or number.

## Other

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/firmware` | U | Latest stable and long-term RouterOS versions from the MikroTik RSS feed (cached 1 h) |
| POST | `/firmware/check` | U | Whether a version needs an update: `update_available` is true only when it is older than the `firmware_min_version` setting (default `7.20`). A `major.minor` minimum ignores patch releases, so 7.20 accepts every 7.20.x and newer and flags 7.19.x and all of 6.x. `latest_version` is the suggested target, the long-term release (stable when the feed has none), and `minimum_version` echoes the floor used. The dashboard's outdated list uses the same rule |
| GET/POST | `/credentials` | A | List (optional `type=api|ssh`) / create credential set |
| GET/DELETE | `/credentials/{id}` | A | No update endpoint |
| GET/POST | `/sites` | U / A | |
| GET/PUT/DELETE | `/sites/{id}` | U / A / A | |
| GET | `/mac-vendor/lookup?mac=` | U | Vendor for one MAC |
| POST | `/mac-vendor/lookup/batch` | U | Up to 100 MACs |
| GET | `/mac-vendor/stats` | U | OUI database statistics |
| POST | `/mac-vendor/update` | A | Re-download the IEEE OUI file |

## Rate limits

slowapi limits, keyed by client IP (`core/rate_limiter.py`):

| Key | Limit | Applied to |
|-----|-------|------------|
| `login` | 5/min | `POST /auth/login` |
| `device_command` | 300/min | `/command`, `/resource` |
| `device_create` | 10/min | `POST /devices` |
| `device_test` | 30/min | `POST /devices/{id}/test` |
| `delete` | 10/min | user and device deletes |
| `default` | 100/min | everything else |

WebSocket endpoints use a separate in-memory limiter: at most 30 new connections per IP per minute and 10 concurrent connections per IP. The client IP is taken from `X-Forwarded-For` when present.
