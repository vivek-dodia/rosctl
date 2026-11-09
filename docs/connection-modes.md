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

Reconnection: the agent reconnects one second after a drop. Stale connections are detected with a 120-second read deadline refreshed by server pongs.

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

Adopting a NetBox device creates a **direct-mode** device with `host = ip_address`, the default API/SSH credential sets, SNMP and terminal defaults from Settings, a site created or matched from `netbox_site_name`, and `location` from `netbox_location`. Identity, version, board and the hardware serial are then fetched from the router (the serial replaces the synthetic `netbox_<id>` so the `/resource` identity guard can verify the device).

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

Each lease is attributed to its most specific prefix only, so a per-building `/24` and its `/16` supernet never double count; parent/container prefixes (NetBox status `container`, or any prefix with children) are flagged, hold only the leases that fall in no child prefix carrying the role, are excluded from the totals (the summary reports them separately as "outside any pool"), and can be shown on demand. Only IPv4 prefixes are measured, since leases are read with `lease4-*`. The VLAN name is kept because it carries the facility code (`000007.055.vlanCX`), which the page surfaces as a "Facility 055" badge.

**Kea DHCP** in the sidebar shows the snapshot: summary tiles and a per-site table with click-to-sort columns (site/facility, prefix as a numeric IP sort, usable, active leases, MikroTik, utilization, status), search, CSV export, and for admins a **Sync now** button. Sites not yet migrated to DHCP show zero leases, so the page is useful while the migration is in progress. Nothing on this page queries Kea live.
