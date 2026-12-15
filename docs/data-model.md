# Data Model

PostgreSQL 16 via SQLAlchemy 2.0 (async). Schema changes are Alembic migrations in `backend/alembic/versions/` (`001` … `034`; `023` adds `romon_peers`, `024` adds `devices.role`/`role_source`, `025` adds `mac_address` to `devices` and `pending_devices`, `026` adds `kea_prefixes`, `027` adds `kea_prefixes.is_container`/`vlan`, `028` adds the Kea pool columns, `kea_prefix_samples` and `kea_leases`, `029` adds option 82 to `kea_leases`, `030` adds the AP link on `kea_leases`, `wifi_ap_samples` and `devices.interface_macs`, `031` adds `devices.netbox_status`, `032` adds signal columns to `wifi_ap_samples`, `033` adds `interface_usage_days`). Startup also runs `create_all`, which creates missing tables but never alters existing ones; the backend image's entrypoint therefore runs `alembic upgrade head` before starting the API (set `SKIP_MIGRATIONS=1` to opt out, e.g. when a separate job migrates), and a bare-metal install must run it after every upgrade.

Encrypted columns use Fernet with a key derived from `SECRET_KEY` (see [Security](security.md#credential-encryption)).

## devices

| Column | Type | Notes |
|--------|------|-------|
| id, uuid | serial, uuid | |
| connection_mode | varchar(20) | `direct` or `agent` |
| host, api_port, api_ssl, api_ssl_verify | | Direct mode; `api_port` default 8728, `api_ssl_verify` default true |
| api_user, api_password | | `api_password` encrypted |
| ssh_port, ssh_user, ssh_password | | `ssh_port` default 22; `ssh_password` encrypted. Fall back to API credentials when unset. The API's `terminal_enabled` response field is computed: true for agent devices or when `ssh_password` is set |
| device_token | varchar, unique | 64-hex token issued on adoption of agent devices |
| mqtt_client_id, org_id, adopted_at | | Agent mode; `org_id` default `default` |
| identity, board, serial, version, architecture | | Discovered from the router |
| name, location, tags (text[]), group, notes | | `group` is deprecated in favour of sites |
| site_id | FK sites, SET NULL | |
| snmp_enabled, snmp_use_custom, snmp_version, snmp_community, snmp_port | | `snmp_community` encrypted; when `snmp_use_custom` is false, global settings apply |
| staging_enabled | bool, default true | |
| staging_require_different_approver | bool, default false | |
| netbox_id (unique), device_role | | NetBox import; `device_role` is the raw NetBox role name |
| role | varchar(20), indexed | Normalized behaviour class: `router`, `switch`, `ap`, `cpe`, `oob`, `other`; null = unassigned. Decides which Simple view a device opens in (WiFi for `ap`/`cpe`, LTE for `oob`, the front panel for `switch`, uplinks and routing for `router`), its ping cadence, and which collectors read it. Never shown as the device's role; that is `device_role` |
| role_source | varchar(20) | `manual` (set in Add/Edit Device), `netbox` (mapped from `device_role`), `kea` (hostname pattern at import), `inferred` (from board name). Manual, NetBox and Kea values are never overwritten by inference |
| mac_address | varchar(17), indexed | Management MAC from the Kea lease. Set on adoption of Kea-resolved devices; the Kea sync uses it to follow the device when its lease address changes |
| status | varchar(20) | `online`, `offline`, `unknown` |
| last_seen | timestamp | Reset by heartbeats and successful checks |
| agent_metrics | jsonb | Last heartbeat payload |
| created_at, updated_at | | |

Relationships: `backups` and `staged_changes` cascade on delete; `site`.

## sites

`id`, `name` (unique), `description`, `location`, `created_at`, `updated_at`.

## enrollment_keys

`id`, `key` (`enroll_<32 hex>`, unique), `org_id`, `description`, `uses`, `max_uses` (null = unlimited), `created_at`, `expires_at` (null = never; the API does not currently set it).

## pending_devices

| Column | Notes |
|--------|-------|
| serial (unique), enrollment_key, org_id | |
| source | `agent`, `netbox` or `kea` |
| board, version, identity, architecture | |
| mac_address | Lease MAC for Kea-resolved rows (NetBox APs and `kea` discoveries) |
| payload | jsonb; container agents set `connection_type="websocket"`; NetBox rows carry `netbox_status`; Kea-resolved rows carry `ip_source="kea"`, lease details and (for `kea` rows) `role` |
| netbox_id (unique), netbox_url, ip_address, platform, netbox_site_name, netbox_location, device_role | NetBox import |
| first_seen, last_seen | |

## device_commands

Command queue for MQTT agents (and the fallback for container agents that are not connected).

| Column | Notes |
|--------|-------|
| command_id | uuid string, unique |
| device_id | int, no FK |
| serial | target |
| command_type | `fetch`, `cli`, `exec`, … |
| command | path or CLI text |
| status | `pending`, `delivered`, `running`, `completed`, `failed`, `timeout` |
| output, error, exit_code | |
| timeout_seconds | default 30 |
| user_id | requester |
| created_at, delivered_at, completed_at | |

Rows are never pruned automatically.

## staged_changes

| Column | Notes |
|--------|-------|
| id, uuid | |
| device_id | FK devices, CASCADE |
| created_by_id | FK users, SET NULL |
| resource | e.g. `/interface/vlan` |
| action | `add`, `set`, `remove`, `enable`, `disable` |
| resource_item_id | RouterOS `.id` for set/remove/enable/disable |
| data | jsonb |
| original_state | jsonb snapshot at staging time (conflict detection is not yet implemented) |
| status | `pending`, `approved`, `rejected`, `executed`, `failed` |
| priority | int, lower runs first |
| reviewed_by_id, reviewed_at, review_comment | |
| executed_at, execution_result (jsonb) | |
| description | human-readable, e.g. "Add VLAN 100 on ether1" |
| created_at, updated_at | timestamptz |

Index on `(device_id, status)`.

## device_backups

`id`, `device_id` (CASCADE), `config` (text, full `/export`), `version`, `size_bytes`, `git_pushed`, `git_commit_sha`, `created_at`.

## credential_sets

`id`, `name` (unique), `username`, `encrypted_password`, `credential_type` (`api` or `ssh`), `description`, `created_at`, `updated_at`.

## romon_peers

Cached result of the last RoMON discovery per gateway device.

| Column | Notes |
|--------|-------|
| device_id | the gateway; FK devices, CASCADE |
| address | peer MAC, 17 chars |
| cost, hops, path, l2mtu | from `/tool/romon/discover` |
| identity, version, board, uptime | |
| is_active | "A" flag in the discover output |
| linked_device_id | FK devices, SET NULL; matched by identity to a managed device |
| discovered_at | |

Unique on `(device_id, address)`. Each discovery deletes and re-inserts the gateway's peers.

## kea_prefixes

Per-prefix DHCP usage snapshot for the Kea DHCP Leases page; rewritten on every Kea sync.

| Column | Notes |
|--------|-------|
| netbox_prefix_id | unique; the NetBox prefix |
| prefix | CIDR |
| site_name, site_id | NetBox site name; `site_id` links to a rosctl site with the same name when one exists (SET NULL) |
| role_slug, status, description, vlan | from NetBox; the VLAN display (e.g. `000007.055.vlanCX (1055)`) carries the facility code |
| is_container | NetBox status `container` or has child prefixes; shown as "parent" and excluded from page totals |
| total_addresses | usable hosts (network and broadcast excluded below /31) |
| kea_subnet_id | the Kea `subnet4` whose CIDR equals the prefix (from `config-get`); NULL = Kea has no subnet for it (not on DHCP) |
| pool_size | addresses in that subnet's configured pools — the real utilization ceiling (Kea never allocates outside its pools; e.g. `.41-.250` = 210 of a /24's 254 hosts) |
| assigned_addresses, declined_addresses | Kea's own per-subnet counters from `statistic-get-all`; `assigned_addresses` is a cross-check against `active_leases` |
| active_leases, mikrotik_leases | active unexpired Kea leases attributed to their **longest-matching** prefix (a lease never counts in both a /24 and its /16); MikroTik by vendor OUI |
| last_synced_at | |

Pool/statistic columns are refreshed only when the config and statistics reads succeed; a failed read keeps the previous values rather than blanking them.

## kea_prefix_samples

One row per `kea_prefixes` row per Kea sync, for the lease-history graphs (24 h / 7 d / 30 d / 90 d). Kea keeps no lease history, so this starts at the first sync after the integration is enabled. Rows older than 90 days (`HISTORY_RETENTION_DAYS`) are purged on every sync; deleting a prefix cascades.

| Column | Notes |
|--------|-------|
| prefix_id | FK `kea_prefixes` (CASCADE) |
| sampled_at | sync time; indexed with `prefix_id` |
| active_leases, mikrotik_leases | as on the prefix row at that sync |
| assigned_addresses, pool_size | Kea's counter and pool size at that sync (NULL when the prefix has no Kea subnet) |

## kea_leases

Every active IPv4 lease as last seen in Kea, keyed by `(mac, ip_address)` (unique). Upserted on each sync with PostgreSQL `INSERT … ON CONFLICT`; `first_seen` is never updated, `last_seen` advances while the lease is present, and `active` flips to false once the lease disappears from Kea (so `first_seen`/`last_seen` give the lease's lifetime and the pages can show new/gone churn). Inactive rows are purged after 90 days. When the fetch was restricted by `kea_subnet_filter`, only rows in those subnets can be deactivated.

| Column | Notes |
|--------|-------|
| mac, ip_address, hostname | from the lease (`AA:BB:CC:DD:EE:FF`) |
| kea_subnet_id | Kea `subnet-id` on the lease |
| prefix_id | FK `kea_prefixes` (SET NULL); longest-matching prefix, same attribution as the counts |
| vendor, vendor_class | IEEE OUI lookup; class `mikrotik` (MikroTik/RouterBOARD, i.e. a CPE on a CGNAT pool), `known` (other registered vendor), `randomized` (locally administered bit set — phone/laptop privacy MAC, vendor unknowable), `unknown` (globally unique but not in the OUI file) |
| circuit_id, remote_id, relay_info | DHCP option 82 from the lease's `user-context` (kea-dhcp4 `store-extended-info: true`): sub-option 1 decoded (`sfp-sfpplus2:50` = relay port:VLAN), sub-option 2 decoded (the relay's MAC), and the raw sub-options hex. Non-printable values are kept as `0x…` |
| state, cltt, expires_at | lease state, client last transaction time, `cltt + valid-lft` |
| first_seen, last_seen, active | see above |
| device_id | FK `devices` (SET NULL): the adopted rosctl device with this MAC, when any |
| ap_device_id, ap_interface, ap_ssid, ap_signal, ap_seen_at | the access point this client was last seen on, stamped by the WiFi collector from the AP's registration table (FK `devices`, SET NULL). Kept after the client leaves; `ap_seen_at` says how fresh it is |

## interface_usage_days

Month-to-date data usage for out-of-band (LTE) devices. One row per device, interface and UTC day: `device_id` (FK `devices`, CASCADE), `interface`, `kind` (`lte` or `wireguard`), `day`, `rx_bytes`, `tx_bytes`, `last_rx`, `last_tx`, `updated_at`; unique on (`device_id`, `interface`, `day`).

RouterOS counters count from boot, so the OOB usage collector (`core/oob_usage.py`) samples `/interface` on every online direct-mode device whose role is `oob` and adds the growth since its previous sample to that day's row. `last_rx` / `last_tx` keep the raw counter of that sample; the newest row per interface is the baseline for the next one. A counter lower than the baseline means a reboot, and the new value is counted in full. The first sample of an interface only sets the baseline. Rows older than 400 days are purged.

## uplink_traffic_samples

Uplink throughput history for switches and routers. One row per reading: `device_id` (FK `devices`, CASCADE), `sampled_at`, `interface`, `rx_counter` / `tx_counter` (raw RouterOS byte counters; the newest row of a device is the collector's baseline), `rx_bps` / `tx_bps` (average since the previous reading) and `seconds` (the time that average covers). The rates are null when there was nothing valid to compare with: the first reading, a reboot, a different uplink interface, or more than an hour since the previous one. Index on (`device_id`, `sampled_at`); rows older than 31 days are deleted.

The uplink traffic collector (`core/uplink_traffic.py`) reads every online direct-mode device whose role is `switch` or `router`. The uplink is worked out on each reading: a switch's spanning-tree root port (or, on a root bridge, the port its default gateway was learned on); a router's active default-route interface (resolved to a port when that interface is a bridge).

## wifi_ap_samples

One row per access point per WiFi collector run (every `wifi_collect_interval` minutes, default 5), for the "connected devices over time" chart on the AP's Simple view: `device_id` (FK `devices`, CASCADE), `sampled_at`, `clients`, `authorized`, `clients_2g` / `clients_5g` / `clients_6g` (from the registration table's `band`), `signal_avg` (mean client signal in dBm) and `clients_weak` (clients below -75 dBm). The two signal columns are null when no client reported a signal and on rows written before migration `032`. Purged after 90 days.

`devices.interface_macs` (JSON list of upper-case MACs from `/interface`) is refreshed by the device-info fetch and by the WiFi collector, so option-82 remote-ids and registration-table entries can be mapped back to the switch or AP they came from.

## units

One apartment or suite, copied from a NetBox tenant ([conventions](customers-calls-tickets.md#units-come-from-netbox)): `netbox_tenant_id` (unique), `site_id` (FK `sites`, CASCADE), `name` (`000027.001.Unit101`), `unit` (`101`), `description` (the account name agents use), `group_name`, `building_code`, `building_name`, `removed_at` (set when the tenant is gone from NetBox; the row is kept), `created_at`, `updated_at`.

## unit_contacts

People reachable at a unit; kept in rosctl only. `unit_id` (FK `units`, CASCADE), `name`, `phone` (digits only, indexed), `email`, `notes`, `source` (`manual`, `call`, `splynx`), `confirmed_at`, `created_at`. The same phone may be on several units.

## calls

One call copied from JustCall. From JustCall, overwritten on each sync: `justcall_id` (unique), `call_sid`, `direction` (`incoming`, `outgoing`), `call_type` (`answered`, `missed`, `voicemail`, `abandoned`, …), `contact_number` (digits), `contact_name`, `justcall_number`, `line_name`, `agent_name`, `started_at`, `duration_seconds`, `talk_seconds`, `disposition`, `notes`, `recording_url`, `voicemail_text`, `summary`, `transcript`, `sentiment`. Owned by rosctl: `unit_id` (FK `units`, SET NULL), `match_source` (`auto`, `manual`), `suggested_unit_id` (the one unit the notes name), `noted_account` (an account the notes name that has no unit), `ignored` (set aside), `ticket_id` (FK `tickets`, SET NULL). Indexes on `started_at`, `contact_number`, `unit_id`, `noted_account`, `ticket_id`.

## tickets

rosctl's side of a task stored in Vikunja. A copy of the task for listing and search: `vikunja_task_id` (unique), `identifier` (`TKT-12`), `title`, `done`, `priority` (1 low … 4 urgent), `opened_at`, `updated_at`, `closed_at`. Known only to rosctl: `unit_id` (FK `units`, SET NULL), `contact_number`, `contact_name`, `assignee_id` and `created_by_id` (FK `users`, SET NULL). The details and comments are not stored here; they are read from Vikunja when a ticket is opened.

## users

`id`, `uuid`, `username` (unique), `email` (unique), `password_hash` (bcrypt), `role` (`superuser`, `admin`, `viewer`), `is_active`, `permission_set_id` (FK), `password_changed_at`, `created_at`, `updated_at`.

Tokens issued before `password_changed_at` are rejected by the REST auth dependency.

## permission_sets

`id`, `uuid`, `name` (unique), `description`, `actions` (jsonb list of strings), `created_at`, `updated_at`.

Seeded sets: **Superuser** (all actions) and **CX Tech** (`bridge-ports:write`, `interfaces:write`).

The action catalog lives in `backend/app/core/permissions.py`: one `<section>:write` action per RouterOS section (for example `vlans:write`, `bridge-ports:write`, `ip-firewall:write`, `vpn-wireguard:write`), plus `terminal`, `backup:create`, `backup:delete`, `backup:download`, `backup:github`, `system-reboot`, `device:edit`, `device:delete`, and for the support pages `customers:write` (unit contacts, assigning calls) and `tickets:write` (open, edit, assign, comment on and close tickets). Which of these the backend actually checks is listed in [Security](security.md#what-is-enforced-server-side).

## system_settings

Key/value store (`key` unique, `value` varchar(500)). Defaults from `api/settings.py`:

| Key | Default | Notes |
|-----|---------|-------|
| `container_agent_enabled` | `true` | Accept container-agent WebSocket connections ([Connection Modes](connection-modes.md#turning-the-agent-methods-off)) |
| `mqtt_agent_enabled` | `true` | Run the MQTT broker client and the device-side HTTP endpoints |
| `mqtt_public_host` | `""` | Broker address written into MQTT agent scripts |
| `mqtt_public_port` | `1883` | |
| `github_enabled`, `github_repo`, `github_token` | off | token encrypted |
| `snmp_enabled`, `snmp_version`, `snmp_community`, `snmp_port` | off, `v2c`, `""`, `161` | community encrypted |
| `health_check_interval` | `5` | minutes, SNMP cycle |
| `firmware_min_version` | `7.20` | Devices on an older RouterOS release are flagged as needing an update (`major.minor` or `major.minor.patch`) |
| `health_ping_interval_router` / `_switch` / `_ap` / `_cpe` / `_oob` / `_other` | `30` / `60` / `120` / `300` / `120` / `120` | seconds between pings per device role (minimum 30) |
| `agent_timeout_threshold` | `2` | minutes without heartbeat before offline |
| `system_log_retention_days` | `7` | read by the health scheduler |
| `netbox_enabled`, `netbox_url`, `netbox_token` | off | token encrypted |
| `netbox_role_map` | `{}` | JSON object: NetBox role name → `router\|switch\|ap\|cpe\|other`, overriding the built-in name matching; saving it re-maps every non-manual device |
| `netbox_status_filter` | `active` | comma-separated |
| `netbox_platform_filter` | `""` | |
| `netbox_sync_interval` | `30` | minutes |
| `netbox_default_api_credential_id`, `netbox_default_ssh_credential_id` | `""` | Empty = fall back to the credential set named **admin** of that type (SSH first tries the set named like the chosen API set), or the only saved set of that type |
| `netbox_default_snmp_enabled` | `false` | |
| `netbox_default_terminal_enabled` | `true` | |
| `justcall_enabled`, `justcall_api_key`, `justcall_api_secret` | off | Copy the JustCall call log; key and secret encrypted and never returned by the API |
| `justcall_sync_interval` | `5` | minutes (1 to 1440) |
| `vikunja_enabled`, `vikunja_url`, `vikunja_api_token`, `vikunja_project_id` | off | Tickets: the address the backend reaches Vikunja at, the API token (encrypted, never returned) and the number of the project that holds the tickets |
| `kea_enabled`, `kea_url` | off, `""` | Kea Control Agent base URL |
| `kea_username`, `kea_password` | `""` | Optional HTTP Basic auth for the Control Agent; password encrypted |
| `kea_sync_interval` | `15` | minutes |
| `oob_usage_enabled`, `oob_usage_interval` | `true`, `30` | OOB usage collector: LTE / WireGuard byte counters on `oob`-role devices → `interface_usage_days` (minutes, minimum 5). Not exposed in the settings UI or `PUT /settings` yet; change the rows in `system_settings` |
| `uplink_traffic_enabled`, `uplink_traffic_interval` | `true`, `5` | Uplink traffic collector: uplink byte counters of `switch` and `router` devices → `uplink_traffic_samples` (minutes, minimum 1). Not exposed in the settings UI or `PUT /settings` yet; change the rows in `system_settings` |
| `wifi_collect_enabled`, `wifi_collect_interval` | `true`, `5` | WiFi collector: AP registration tables → lease ↔ AP link and per-AP client samples (minutes) |
| `kea_match_netbox` | `true` | Resolve addresses for NetBox access points |
| `kea_netbox_role` | `Access Point` | Required NetBox role for the match; empty disables it |
| `kea_netbox_prefix_role` | `""` | NetBox IPAM role slug of the per-site CGNAT prefixes measured for the Kea DHCP Leases page; empty disables it |
| `kea_subnet_filter` | `""` | Comma-separated CIDRs / Kea subnet IDs |
| `kea_ap_hostname_pattern`, `kea_cpe_hostname_pattern` | `""` | Fallback discovery regexes for hosts not in NetBox |
| `kea_default_api_credential_id`, `kea_default_ssh_credential_id`, `kea_default_site_id` | `""` | Applied when adopting `kea`-sourced devices; credentials fall back like the NetBox ones (the **admin** sets, or the only set of that type) |
| `kea_default_snmp_enabled`, `kea_default_terminal_enabled` | `false`, `true` | |
| `visible_menus` | `""` | JSON list; empty = all menus visible |

## system_logs

`id`, `level` (`debug`…`critical`), `category`, `message`, `details` (jsonb), `device_id` (SET NULL), `user_id` (SET NULL), `created_at`. Indexed on `created_at`, `(level, created_at)`, `(category, created_at)`, `(device_id, created_at)`.

Categories: `health_check`, `connection`, `command`, `agent`, `auth`, `device`, `backup`, `enrollment`, `settings`, `user`, `staging`, `netbox`, `kea`, `romon`.

## audit_logs

Defined (`device_id`, `user_id`, `action`, `detail`, `ip_address`) but not written by any code path; `system_logs` is the audit trail in practice.

## Roles

| Role | Capabilities |
|------|--------------|
| superuser | Everything: users, permission sets, settings, staging approval and execution, system operations |
| admin | Devices, commands, resource writes, reboot/shutdown, settings, enrollment, credentials |
| viewer | Read-only, unless a permission set grants specific actions |

A permission set augments a role. A viewer with **CX Tech** can edit PVIDs and interface comments; in the UI those edits are routed through staging for superuser approval.

## Device roles (`devices.role`)

Not to be confused with user roles above. The UI shows and filters by the **NetBox role name** (`device_role`) exactly as set in NetBox — "Access Switch", "Roof Switch" and "OOB-lte" stay distinct on the dashboard and the devices page; Kea imports carry "Access Point"/"CPE" there. Matching folds case variants together (the spelling used by most devices is shown), and devices with no NetBox role form a single "No NetBox role" bucket. The normalized `role` is the behaviour switch (Simple view for `ap`/`cpe`, ping cadence per tier, Kea's AP/CPE logic) and is never displayed. `backend/app/core/device_roles.py` sets `role` with this precedence:

1. **manual** — chosen in Add/Edit Device (`role` in the request). Clearing it (`role: ""`) re-enables inference.
2. **netbox** — `device_role` from NetBox, first through the `netbox_role_map` setting (explicit name → role table in Settings → NetBox), then by substring ("Access Point" → `ap`, "switch" → `switch`, "core"/"edge"/"router"/"gateway"/"firewall"/"oob" → `router`, "cpe"/"customer" → `cpe`). Re-applied on every NetBox sync unless the role is manual, and to all non-manual devices when the mapping is saved.
3. **kea** — the hostname pattern that matched at Kea import (`ap` or `cpe`). Authoritative like NetBox, because a hostname says what a device is *for* while a board name cannot.
4. **inferred** — from the board name whenever board info is refreshed (create, test, adopt, agent heartbeat): `cAP`/`wAP`/`hAP`/`mAP`/`Audience` → `ap`; `SXT`/`LHG`/`LDF`/`Chateau`/`LtAP`… → `cpe`; `CRS`/`CSS`/`netPower` → `switch`; `CCR`/`RB`/`hEX`/`CHR`/`L009`/`x86`… → `router`.

A startup backfill classifies devices that have a board but no role, so an existing fleet is categorised on first deploy. Boards that match no pattern stay unassigned.
