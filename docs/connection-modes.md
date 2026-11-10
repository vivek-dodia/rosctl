# Connection Modes

rosctl reaches routers in three ways. The mode is stored per device in `devices.connection_mode` (`direct` or `agent`); agent devices are further distinguished by whether a container agent is connected over WebSocket or the device uses the MQTT script.

## Comparison

| Feature | Direct | MQTT Agent | Container Agent |
|---------|--------|------------|-----------------|
| Online/offline status | ICMP ping every 30 s, optional SNMP | Heartbeat every 30 s | Heartbeat every 30 s (configurable) |
| Read data (interfaces, IP, firewall, …) | ✅ live | ✅ on demand via HTTP polling | ✅ live over WebSocket |
| Configuration writes (`/resource`, staging) | ✅ | ❌ | ❌ |
| Terminal | ✅ SSH from controller | ❌ | ✅ agent proxies local SSH |
| Config backup | ✅ SSH `/export` | ❌ | ✅ agent runs `/export` over local SSH |
| Package update check/install | ✅ | ❌ | ❌ |
| RoMON discovery | ✅ | ❌ | ❌ (see note) |
| Works behind NAT/CGNAT | ❌ | ✅ | ✅ |
| RouterOS requirement | API and SSH enabled | 7.x with `iot` package | 7.4+ with `container` package and device-mode |
| Hardware | Any | Any | arm64 or x86/CHR |

RoMON note: the backend's agent-mode discovery path sends `/tool/romon/discover` as an API fetch, which RouterOS does not support over the API. Discovery is reliable only for direct-mode gateways.

## Direct mode

The controller stores the router's host, API port (default 8728), optional SSH port (default 22) and credentials, and initiates every connection. Best for routers on the same network, over VPN, or with public IPs.

Router setup:

```routeros
/ip/service/set api disabled=no port=8728
/ip/service/set ssh disabled=no port=22          # for terminal and backups
/user/add name=rosctl group=full password="your-strong-password"

# Optional: restrict to the controller IP
/ip/firewall/filter/add chain=input src-address=<controller-ip> \
    dst-port=22,8728 protocol=tcp action=accept \
    comment="rosctl: Allow controller" place-before=0
```

In the UI: **Add Device → Direct API**, enter the host, pick a saved credential set or enter credentials, optionally enable the SSH terminal. After creation the backend fetches identity, version and board over the API.

Credentials are encrypted at rest with Fernet. SSH credentials fall back to the API credentials when not set separately.

## MQTT agent mode

For routers behind NAT that have only the `iot` package. The router runs a RouterOS script (`agent/rosctl-agent.rsc`, generated with your values by **Add Device → via MQTT**) that:

- connects outbound to the controller's MQTT broker (`mqtt_public_host`/`mqtt_public_port` from Settings);
- publishes a registration message with the enrollment key and system info to `rosctl/{org}/pending/{serial}`;
- after adoption, publishes a heartbeat every 30 seconds to `rosctl/{org}/devices/{serial}/status` with system resources, interfaces, IP addresses, route and firewall counts;
- every 3 seconds polls `GET /api/v1/agent/poll/{serial}?token=…` over HTTP for a pending command and publishes the result to `rosctl/{org}/devices/{serial}/responses`.

Commands are therefore **not** delivered over MQTT; MQTT carries registration, heartbeats and responses only. Latency for a UI request is roughly one polling interval. Terminal, backups and configuration writes are unavailable.

Router prerequisites:

```routeros
/system/package/print where name=iot     # install from mikrotik.com if missing, then reboot
```

Flow:

1. Set the MQTT broker address in **Settings** (the address routers can reach).
2. Create an enrollment key under **Enrollment**.
3. **Add Device → via MQTT**, copy the generated script, paste it into the router terminal.
4. The device appears under **Enrollment → Pending Devices**; click **Adopt**.
5. The backend publishes an adoption message to `rosctl/{org}/devices/{serial}/adoption`; the script sets its adopted flag and starts heartbeats and polling.

## Container agent mode

A Go binary (`agent/`, image `ghcr.io/vivek-dodia/rosctl-agent`) runs as a container inside RouterOS and keeps a WebSocket open to `/api/v1/agent/ws`. It talks to the local RouterOS API at `172.17.0.1:8728` through a veth interface and proxies SSH to `172.17.0.1:22` for the terminal. Full details, environment variables and troubleshooting are in [agent/README.md](../agent/README.md).

Router prerequisites:

```routeros
/system/package/print where name=container   # install if missing, then reboot
/system/device-mode/update container=yes     # RouterOS 7.17+: requires a physical power cycle or reset-button press
/system/device-mode/print
```

Flow:

1. Create an enrollment key under **Enrollment**.
2. **Add Device → Container Agent**, enter the WebSocket URL routers can reach (for example `ws://controller:8000/api/v1/agent/ws`), copy the generated script and paste it into the router. The script creates the veth, NAT rule, API user, environment list and container.
3. The agent connects with `?enrollment_key=…` and sends a `register` frame. The device appears under **Pending Devices**.
4. Click **Adopt**. The backend generates a `device_token`, stores it on the device, and sends an `adopted` frame. The agent saves the token to `/data/device_token` and uses `?device_token=…` on every later connection, so re-adoption is not needed after restarts.
5. Heartbeats arrive every 30 seconds (`HEARTBEAT_INTERVAL`). Fetches, commands, backups and terminal sessions are relayed over the same socket.

Reconnection: the agent reconnects one second after a drop. Stale connections are detected with a 120-second read deadline refreshed by server pongs. On the controller, a reconnect replaces the registry entry and closes the old socket; the old handler's cleanup only removes the entry if it still owns it, so the device does not flip offline while the new socket is live.

## Turning the agent methods off

Settings → Agent Settings has one switch per inbound method (`container_agent_enabled`, `mqtt_agent_enabled`; both default to on). They take effect when saved, with no restart, and are read again at startup.

| Switch off | What the controller does |
|------------|--------------------------|
| Container agent | Refuses `/agent/ws` before the handshake (close code 4403), whatever key or token is presented, and disconnects every connected agent. Agents keep retrying and reconnect by themselves once the switch is back on |
| MQTT agent | Stops its broker client, so registrations, heartbeats and responses published to the broker are never read, and answers 403 on `/agent/poll`, `/agent/heartbeat` and `/agent/response`. Commands are no longer queued for script agents |

Devices that use a disabled method go offline in rosctl after the agent timeout; their rows, tokens and history are kept. Direct mode is not affected. The MQTT switch does not stop the NanoMQ container itself: to close port 1883 as well, stop or remove the `mqtt` service in `docker-compose.yml`.

## How agent requests are routed

When the UI asks for data from an agent-mode device (`POST /devices/{id}/command`):

1. If the device's serial has a live WebSocket in `agent_manager`, the backend sends a `fetch` frame and awaits the matching `response` by id.
2. Otherwise it inserts a `device_commands` row (`status=pending`) and polls the table every 0.5 s for up to 30 s while the router's poll scheduler picks it up and replies over MQTT or `POST /agent/response/{serial}`.

Configuration writes (`/resource`, staging execute), package operations and RoMON discovery are rejected or unsupported for agent devices.

## NetBox import

With NetBox enabled in Settings, the NetBox scheduler imports devices as pending devices with a purple badge on the Enrollment page.

| NetBox field | Pending device field |
|--------------|---------------------|
| `id` | `netbox_id` |
| `name` | `identity` |
| `device_type.display` | `board` |
| `primary_ip.address` | `ip_address` |
| `site.name` | `netbox_site_name` |
| `location.name` | `netbox_location` |
| `platform.name` | `platform` |
| `device_role` | `device_role` |
| `url` | `netbox_url` |

The NetBox role name becomes the device's normalized role (`router | switch | ap | cpe | other`): first through **Settings → NetBox → Role mapping** (an explicit table of NetBox role names, loaded from NetBox, to rosctl roles), then by built-in name matching (`access point`, `cpe`/`customer`, `switch`, `router`/`core`/`edge`/`gateway`/`firewall`/`oob`). Names that match nothing fall back to board inference and otherwise show as *Unassigned* — that is the cue to add a mapping row. Saving the mapping re-applies it to every adopted device whose role was not set by hand.

The status and platform filters decide what gets **imported**; they do not limit what gets **refreshed**. Every sync also re-reads adopted devices the filtered fetch did not return (by `netbox_id`, any status or platform) and links devices that were added by hand to their NetBox entry by exact name (case-insensitive), so `device_role` and the NetBox lifecycle status (`devices.netbox_status`, shown as a badge when not `active`) always reflect NetBox — a role renamed in NetBox, or a device moved to *decommissioning*, shows up on the next sync.

Adopting a NetBox device creates a **direct-mode** device with `host = ip_address`, the default API/SSH credential sets (the configured `netbox_default_*` sets; when unset, the sets named **admin**, or the only saved set of that type — the choice is written to the `enrollment` system log), SNMP and terminal defaults from Settings, a site created or matched from `netbox_site_name`, and `location` from `netbox_location`. Identity, version, board and the hardware serial are then fetched from the router (the serial replaces the synthetic `netbox_<id>` so the `/resource` identity guard can verify the device).

## Kea DHCP: addresses for access points

Access points are documented in NetBox (name, role, site) but get their management address from DHCP, so NetBox has no primary IP for them. The Kea integration (**Settings → Kea DHCP Integration**) resolves that from Kea's lease table through the Kea Control Agent (`kea-ctrl-agent`; HTTP Basic auth is supported and the password is stored encrypted; the `lease_cmds` hook must be loaded in `kea-dhcp4`). Leases are read with `lease4-get-all` — Kea's authoritative in-memory table, which the on-disk CSV undercounts — restricted server-side to the configured subnet IDs when prefix usage is not being measured.

The rule is deliberately narrow: **a NetBox device is looked up in Kea only if it is `active`, has the configured NetBox access-point role (`kea_netbox_role`, default "Access Point"), and has no primary IP.** Routers and switches that merely lack a primary IP are never looked up, and when nothing needs resolving the sync does not contact Kea at all.

Every `kea_sync_interval` minutes (default 15), or on **Fetch Now**:

1. Active, unexpired IPv4 leases are fetched (`lease4-get-all`, falling back to `lease4-get-page`). Normally **all** leases are read, since the prefix page measures every site; `kea_subnet_filter` (CIDRs or Kea subnet IDs) exists only for deployments that want to narrow the AP/CPE discovery.
2. For each qualifying NetBox pending device, the lease whose hostname equals the NetBox device name — case-insensitively, or that name with a DNS suffix appended, refusing ambiguous matches — supplies `ip_address` and `mac_address` on the pending row (the vendor is filled from the OUI database). The row keeps its NetBox badge, site and role; it simply becomes adoptable.
3. Adopted NetBox access points are tracked by lease MAC: when the lease moves, `host` is updated and a `kea` system-log entry is written. The NetBox sync never overwrites a Kea-supplied address with an empty `primary_ip`.
4. Optionally, leases whose hostname matches `kea_ap_hostname_pattern` / `kea_cpe_hostname_pattern` and belong to no NetBox device become `source="kea"` pending devices with that role — the path for CPEs, which are not documented in NetBox.

Kea-sourced pending devices adopt like NetBox ones (`kea_default_*` credential sets, SNMP/terminal defaults, `kea_default_site_id`), with the role from the hostname match marked `role_source="kea"` so board inference never overrides it. **Load roles from NetBox** in Settings fills the role dropdown from `/api/dcim/device-roles/` so the exact role name is used.

### Kea DHCP Leases page

Every site has a CGNAT prefix in NetBox carrying a dedicated IPAM role, and Kea hands out addresses from it. With `kea_netbox_prefix_role` set (Settings → Kea DHCP Integration → **Load prefix roles from NetBox**), each Kea sync fetches those prefixes (`/api/ipam/prefixes/?role=<slug>`, site from `site` or a site `scope`), counts active unexpired leases inside each prefix (all leases, independent of `kea_subnet_filter`), and stores one `kea_prefixes` row per prefix: usable addresses, active leases, MikroTik-vendor leases (OUI lookup; likely CPEs), utilization and sync time. Prefixes that lose the role in NetBox disappear from the page on the next sync.

**Utilization is measured against the Kea pool, not the prefix.** The sync also reads the running Kea configuration (`config-get`, a core command) and matches each NetBox prefix to the `subnet4` with the same CIDR, recording the subnet id and the number of addresses in its pools; Kea never allocates outside its pools, so a /24 configured as `.41-.250` has a ceiling of 210, not 254. `statistic-get-all` supplies Kea's own `assigned-addresses`/`declined-addresses` per subnet as a cross-check (a difference between Kea's counter and the attributed lease count means leases from another subnet landed in the prefix). A prefix with no matching Kea subnet is shown as "not on DHCP yet" and falls back to its prefix size.

**History.** Each sync writes one `kea_prefix_samples` row per prefix (active, MikroTik, Kea assigned counter, pool size), kept 90 days. Kea has no lease history of its own, so graphs fill in from the first sync after the integration is enabled.

**Leases.** Each sync also upserts every active lease into `kea_leases` (MAC + IP, hostname, Kea subnet, longest-match prefix, OUI vendor and a vendor class: `mikrotik`, `known`, `randomized` for locally-administered privacy MACs, `unknown`). `first_seen` is kept from the first sighting, `last_seen` advances, and a lease that disappears from Kea is marked inactive (kept 90 days) — which is what the new/gone churn figures count. When kea-dhcp4 runs with `store-extended-info: true`, each lease also carries **DHCP option 82**: the circuit-id (relay port, e.g. `sfp-sfpplus2:50` = port:VLAN) and remote-id (the relay's MAC) are decoded from the `user-context` sub-options and shown as the "Relay port" column, searchable, and copied into the pending-device payload for Kea-resolved devices. **Relays** (button on the Kea page, `/kea-leases/relays`) groups active leases by remote-id and port: each relay is matched to the rosctl device whose interface MACs include that remote-id (switches learn their MACs when their device info is refreshed), and a device page gains a **DHCP clients** section listing what is plugged into each of its ports — a customer VLAN port with one MikroTik lease is a CPE, an AP-VLAN port with many is an AP uplink. Leases whose MAC belongs to an adopted rosctl device link to it; MACs on the enrollment page show as pending. The WiFi collector adds the **access point** each client was last seen on (interface, SSID, signal, time) from the APs' registration tables, so the lease table answers "which AP is this CPE on" and the AP's Simple view names its clients from their leases and shows connected devices over time.

Each lease is attributed to its most specific prefix only, so a per-building `/24` and its `/16` supernet never double count; parent/container prefixes (NetBox status `container`, or any prefix with children) are flagged, hold only the leases that fall in no child prefix carrying the role, are excluded from the totals (the summary reports them separately as "outside any pool"), and can be shown on demand. Only IPv4 prefixes are measured, since leases are read with `lease4-*`. The VLAN name is kept because it carries the facility code (`000007.055.vlanCX`), which the page surfaces as a "Facility 055" badge.

**Kea DHCP** in the sidebar shows the snapshot: summary tiles and a per-site table with click-to-sort columns (site/facility, prefix as a numeric IP sort, pool size, active leases, MikroTik, utilization, status), search, CSV export, and for admins a **Sync now** button. Sites not yet migrated to DHCP show zero leases, so the page is useful while the migration is in progress.

**Needs attention.** The page header shows two alert strips when relevant: leaf pools at or above **80 %** of their Kea pool (red at 90 %), and **infrastructure leases inside customer pools** — a lease whose MAC belongs to an adopted rosctl device or to a NetBox device on the enrollment page, or whose hostname looks like an access point (the configured `kea_ap_hostname_pattern`, else a built-in `ap`, `ap01`, `fl1.ap01` heuristic). Both are typical misprovisioning (an AP on the customer VLAN). The sync writes a `kea` system-log warning the first time a pool crosses 80 % (and an info entry when it recovers) and the first time each misplaced MAC is seen. The sync's own health is shown too: a stale snapshot (no successful sync within two intervals) or the last error, so a dead Kea connection does not read as a quiet network.

**Adopt as CPE.** Admins can adopt the device behind any active lease directly from the lease table (two clicks: arm, confirm). This creates a `kea` pending row for the MAC and runs the standard Kea adoption — direct mode at the lease address, `kea_default_*` credential sets, role `cpe` — then links the lease to the new device, so CPEs need no hostname pattern at all.

Clicking a row opens the **prefix page** (`/kea-leases/{id}`): utilization against the pool, the active-lease graph with a 24 h / 7 days / 30 days / 90 days toggle (pool size as a dashed reference line), a vendor breakdown with the class split and 24 h / 7 d new/gone churn, and the paged lease table (MAC, IP, hostname, vendor and class, first/last seen, linked rosctl device). Clicking a vendor class filters the lease table. Clicking a site name opens the **site page** (`/kea-leases/site/{name}`), which is the same layout summed over the site's prefixes, with a prefix list in between. Nothing on these pages queries Kea live; the chart's time range is remembered per browser.
