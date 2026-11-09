"""Background scheduler that resolves device addresses from Kea DHCP leases.

Mirrors ``netbox_scheduler``: an enable flag and interval from system settings and a
``sync_now`` that returns counts. Two jobs, in priority order:

1. **NetBox correlation.** NetBox is the inventory of record, but access points are
   DHCP-addressed and have no primary IP there. Rule: *a NetBox device is looked up in
   Kea only if it is in ``active`` status, has the configured access-point role
   (``kea_netbox_role``) and has no primary IP.* Routers and switches that merely lack a
   primary IP are never looked up. Only active, unexpired leases take part. The lease
   supplies the IP (and MAC) for the pending row, and once adopted the device keeps
   following its lease (tracked by MAC). When nothing needs resolving and no patterns
   are set, Kea is not contacted at all.
2. **Hostname-pattern discovery** (fallback, for devices that are not in NetBox such as
   CPEs). Leases whose hostname matches ``kea_ap_hostname_pattern`` / ``kea_cpe_hostname_pattern``
   become ``source="kea"`` pending devices with that role.
"""
import asyncio
import ipaddress
import logging
import re
import time
from datetime import datetime, timezone

from sqlalchemy import delete, select

from app.database import async_session_maker
from app.models import Device, PendingDevice
from app.models.kea_prefix import KeaPrefix
from app.models.site import Site
from app.core.kea_client import KeaClient, KeaLease
from app.core.mac_vendor import lookup_vendor
from app.core.netbox_client import NetBoxClient, NetBoxPrefix
from app.core.netbox_scheduler import get_setting_value
from app.core.security import decrypt_credential
from app.core.system_logger import system_logger

logger = logging.getLogger(__name__)

DEFAULT_SYNC_INTERVAL = 15  # minutes
DEFAULT_NETBOX_ROLE = "Access Point"  # NetBox role whose devices are DHCP-addressed

ROLE_LABELS = {"ap": "Access Point", "cpe": "CPE"}


def pending_serial_for_mac(mac: str) -> str:
    """Synthetic serial used until adoption fetches the real one: 'kea_d0ea11b981b7'."""
    return "kea_" + mac.replace(":", "").lower()


def _compile(pattern: str) -> re.Pattern | None:
    pattern = (pattern or "").strip()
    if not pattern:
        return None
    try:
        return re.compile(pattern, re.IGNORECASE)
    except re.error as e:
        logger.warning(f"Invalid Kea hostname pattern {pattern!r}: {e}")
        return None


def _parse_subnet_filter(raw: str) -> tuple[set[int], list[ipaddress.IPv4Network]]:
    """'5, 7, 10.44.32.0/24' → ({5, 7}, [10.44.32.0/24])."""
    ids: set[int] = set()
    nets: list[ipaddress.IPv4Network] = []
    for token in (raw or "").split(","):
        token = token.strip()
        if not token:
            continue
        if token.isdigit():
            ids.add(int(token))
            continue
        try:
            nets.append(ipaddress.ip_network(token, strict=False))
        except ValueError:
            logger.warning(f"Ignoring invalid Kea subnet filter entry {token!r}")
    return ids, nets


def _in_subnet_filter(lease: KeaLease, ids: set[int], nets: list[ipaddress.IPv4Network]) -> bool:
    if not ids and not nets:
        return True
    if lease.subnet_id is not None and lease.subnet_id in ids:
        return True
    try:
        addr = ipaddress.ip_address(lease.ip_address)
    except ValueError:
        return False
    return any(addr in n for n in nets)


def classify_lease(lease: KeaLease, ap_re: re.Pattern | None, cpe_re: re.Pattern | None) -> str | None:
    """Return 'ap', 'cpe' or None for a lease based on its hostname pattern."""
    if not lease.hostname:
        return None
    if ap_re and ap_re.search(lease.hostname):
        return "ap"
    if cpe_re and cpe_re.search(lease.hostname):
        return "cpe"
    return None


def hostname_key(name: str | None) -> str | None:
    """Normalise a hostname for matching: lower-case, no trailing dot."""
    if not name:
        return None
    return name.strip().rstrip(".").lower() or None


def find_lease_for_name(by_host: dict[str, KeaLease], *names: str | None) -> KeaLease | None:
    """
    Find the lease for a NetBox device name.

    Tries each candidate name in order: an exact hostname match first, then a lease whose
    hostname is the name with a DNS suffix appended (``ap01.site.example`` for ``ap01``) —
    the usual shape when Kea qualifies hostnames. Never matches on a shorter prefix than the
    full name, so dotted identities like ``000007.032.FL1.AP01`` cannot collide with each other.
    """
    for name in names:
        key = hostname_key(name)
        if not key:
            continue
        lease = by_host.get(key)
        if lease:
            return lease
        prefix = key + "."
        matches = [l for h, l in by_host.items() if h.startswith(prefix)]
        if len(matches) == 1:
            return matches[0]
        if len(matches) > 1:
            logger.warning(f"Kea: hostname {key!r} is ambiguous across {len(matches)} leases; not resolving")
    return None


def _lease_payload(lease: KeaLease, role: str | None = None) -> dict:
    payload = {
        "hw_address": lease.hw_address,
        "subnet_id": lease.subnet_id,
        "state": lease.state,
        "cltt": lease.cltt,
        "valid_lft": lease.valid_lft,
        "ip_source": "kea",
    }
    if role:
        payload["role"] = role
    return payload


def usable_addresses(network: ipaddress.IPv4Network | ipaddress.IPv6Network) -> int:
    """Hosts a DHCP pool could hand out: network and broadcast excluded for IPv4 prefixes shorter than /31."""
    if isinstance(network, ipaddress.IPv4Network) and network.prefixlen <= 30:
        return network.num_addresses - 2
    return network.num_addresses


def _is_mikrotik(mac: str) -> bool:
    vendor = (lookup_vendor(mac) or "").lower()
    return "mikrotik" in vendor or "routerboard" in vendor


def _role_matches(device_role: str | None, wanted: str) -> bool:
    """NetBox role gate. The role is required: with no role configured nothing matches,
    so a missing primary IP on a router or switch never causes a Kea lookup."""
    if not wanted or not wanted.strip():
        return False
    return (device_role or "").strip().lower() == wanted.strip().lower()


class KeaScheduler:
    """Background scheduler for periodic Kea lease sync."""

    def __init__(self):
        self._task: asyncio.Task | None = None
        self._running = False
        self._last_sync: datetime | None = None
        # Serialises the scheduled loop and "Fetch Now" so two syncs cannot insert the same pending row
        self._sync_lock = asyncio.Lock()

    async def start(self):
        if self._running:
            logger.warning("Kea scheduler already running")
            return
        self._running = True
        self._task = asyncio.create_task(self._run_loop())
        logger.info("Kea scheduler started")

    async def stop(self):
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        logger.info("Kea scheduler stopped")

    async def _run_loop(self):
        await asyncio.sleep(45)  # let the app settle; offset from the NetBox loop
        while self._running:
            try:
                async with async_session_maker() as session:
                    if await get_setting_value(session, "kea_enabled", "false") != "true":
                        await asyncio.sleep(60)
                        continue
                    try:
                        interval_minutes = int(await get_setting_value(session, "kea_sync_interval", str(DEFAULT_SYNC_INTERVAL)))
                    except ValueError:
                        interval_minutes = DEFAULT_SYNC_INTERVAL
                await self.sync_now()
                await asyncio.sleep(max(1, interval_minutes) * 60)
            except asyncio.CancelledError:
                break
            except Exception as e:  # noqa: BLE001
                logger.exception(f"Kea sync error: {e}")
                await asyncio.sleep(60)

    async def sync_now(self) -> dict:
        """Fetch leases, correlate with NetBox, discover by pattern. Returns counts like the NetBox sync."""
        async with self._sync_lock:
            return await self._sync()

    async def _sync(self) -> dict:
        result = {
            "success": False, "message": "",
            "created": 0, "updated": 0, "unchanged": 0, "total": 0,
            "netbox_resolved": 0, "netbox_unresolved": 0,
        }
        try:
            async with async_session_maker() as session:
                if await get_setting_value(session, "kea_enabled", "false") != "true":
                    result["message"] = "Kea integration is not enabled"
                    return result

                url = await get_setting_value(session, "kea_url", "")
                if not url:
                    result["message"] = "Kea Control Agent URL not configured"
                    return result
                kea_user = await get_setting_value(session, "kea_username", "")
                kea_pass_enc = await get_setting_value(session, "kea_password", "")
                kea_pass = decrypt_credential(kea_pass_enc) if kea_pass_enc else ""

                match_netbox = await get_setting_value(session, "kea_match_netbox", "true") == "true"
                netbox_role = await get_setting_value(session, "kea_netbox_role", DEFAULT_NETBOX_ROLE)
                ap_re = _compile(await get_setting_value(session, "kea_ap_hostname_pattern", ""))
                cpe_re = _compile(await get_setting_value(session, "kea_cpe_hostname_pattern", ""))
                if match_netbox and not netbox_role.strip():
                    logger.warning("Kea: NetBox matching is enabled but kea_netbox_role is empty; skipping NetBox correlation")
                    match_netbox = False
                if not match_netbox and not ap_re and not cpe_re:
                    result["message"] = "Nothing to do: NetBox matching is off (or has no role) and no hostname pattern is set"
                    return result
                subnet_ids, subnet_nets = _parse_subnet_filter(await get_setting_value(session, "kea_subnet_filter", ""))

                # Decide what needs Kea *before* calling it.
                # Pending NetBox devices: no IP from NetBox, or an IP we previously took from a lease.
                # Adopted NetBox devices: those we resolved through Kea at adoption (they carry a MAC).
                netbox_pending: list[PendingDevice] = []
                netbox_devices: list[Device] = []
                if match_netbox:
                    for pending in (await session.execute(
                        select(PendingDevice).where(PendingDevice.source == "netbox")
                    )).scalars().all():
                        if not _role_matches(pending.device_role, netbox_role):
                            continue
                        payload = pending.payload or {}
                        # Only NetBox devices in "active" status (recorded by the NetBox sync); rows
                        # from before that field existed are governed by the import's status filter.
                        if payload.get("netbox_status") not in (None, "active"):
                            continue
                        if pending.ip_address is None or payload.get("ip_source") == "kea":
                            netbox_pending.append(pending)
                    for device in (await session.execute(
                        select(Device).where(
                            Device.netbox_id.isnot(None),
                            Device.connection_mode == "direct",
                            Device.mac_address.isnot(None),
                        )
                    )).scalars().all():
                        if _role_matches(device.device_role, netbox_role):
                            netbox_devices.append(device)

                # Per-site prefix usage (the "Kea DHCP Leases" page): NetBox prefixes with the CGNAT role
                prefix_role = (await get_setting_value(session, "kea_netbox_prefix_role", "")).strip()
                netbox_prefixes = []
                if prefix_role and await get_setting_value(session, "netbox_enabled", "false") == "true":
                    nb_url = await get_setting_value(session, "netbox_url", "")
                    nb_token = await get_setting_value(session, "netbox_token", "")
                    if nb_url and nb_token:
                        try:
                            netbox_prefixes = await NetBoxClient(nb_url, decrypt_credential(nb_token)).fetch_prefixes(prefix_role)
                        except Exception as e:  # noqa: BLE001 - SSRF validation or decrypt failure
                            logger.warning(f"Kea: could not fetch NetBox prefixes: {e}")

                if not netbox_pending and not netbox_devices and not netbox_prefixes and not ap_re and not cpe_re:
                    result["success"] = True
                    result["message"] = f"Nothing to resolve: every active '{netbox_role}' device in NetBox has an address, and no hostname pattern or prefix role is set"
                    return result

                # Restrict the fetch to the configured subnet IDs server-side when prefix usage is
                # not being measured (prefix usage needs every lease, so then fetch all).
                fetch_subnets = subnet_ids if (subnet_ids and not netbox_prefixes) else None
                leases = await KeaClient(url, kea_user or None, kea_pass or None).fetch_leases(fetch_subnets)
                if leases is None:
                    result["message"] = "Could not fetch leases from Kea (unreachable, or lease_cmds hook not loaded) — see backend log"
                    await system_logger.error(category="kea", message="Kea sync failed: could not fetch leases", details={"url": url})
                    return result
                now_ts = int(time.time())
                now = datetime.now(timezone.utc)

                # Keep the freshest active, unexpired, in-scope lease per MAC and per hostname.
                # `live` is every active lease regardless of the subnet filter — prefix usage counts all of them.
                by_mac: dict[str, KeaLease] = {}
                by_host: dict[str, KeaLease] = {}
                live: list[KeaLease] = []
                for lease in leases:
                    if not lease.is_active:
                        continue
                    if lease.cltt and lease.valid_lft and lease.cltt + lease.valid_lft < now_ts:
                        continue
                    live.append(lease)
                    if not _in_subnet_filter(lease, subnet_ids, subnet_nets):
                        continue
                    prev = by_mac.get(lease.hw_address)
                    if prev is None or (lease.cltt or 0) > (prev.cltt or 0):
                        by_mac[lease.hw_address] = lease
                    key = hostname_key(lease.hostname)
                    if key:
                        prev_h = by_host.get(key)
                        if prev_h is None or (lease.cltt or 0) > (prev_h.cltt or 0):
                            by_host[key] = lease

                claimed_macs: set[str] = set()  # leases consumed by NetBox correlation

                # ---------------- 1. NetBox correlation ----------------
                if match_netbox:
                    for pending in netbox_pending:
                        lease = find_lease_for_name(by_host, pending.identity)
                        if not lease:
                            result["netbox_unresolved"] += 1
                            continue
                        claimed_macs.add(lease.hw_address)
                        result["netbox_resolved"] += 1
                        changed = False
                        if pending.ip_address != lease.ip_address:
                            pending.ip_address = lease.ip_address
                            changed = True
                        if pending.mac_address != lease.hw_address:
                            pending.mac_address = lease.hw_address
                            changed = True
                        if not pending.platform:
                            pending.platform = lookup_vendor(lease.hw_address)
                        pending.payload = {**(pending.payload or {}), **_lease_payload(lease)}
                        if changed:
                            pending.last_seen = now
                            result["updated"] += 1
                        else:
                            result["unchanged"] += 1

                    for device in netbox_devices:
                        # Adopted devices are tracked by the lease MAC (stable across renames and
                        # re-leases); fall back to the hostname if the MAC is not in the lease table.
                        # Identity may have been refreshed from RouterOS and differ from the NetBox name,
                        # so try both names if the MAC lookup misses.
                        lease = by_mac.get(device.mac_address) or find_lease_for_name(by_host, device.identity, device.name)
                        if not lease:
                            result["netbox_unresolved"] += 1
                            continue
                        claimed_macs.add(lease.hw_address)
                        result["netbox_resolved"] += 1
                        if device.mac_address != lease.hw_address:
                            device.mac_address = lease.hw_address
                        if device.host != lease.ip_address:
                            old = device.host
                            device.host = lease.ip_address
                            result["updated"] += 1
                            await system_logger.info(
                                category="kea",
                                message=f"Lease address changed for {device.name or device.identity}: {old or 'none'} → {lease.ip_address}",
                                details={"mac": lease.hw_address, "old_host": old, "new_host": lease.ip_address},
                                device_id=device.id,
                            )
                        else:
                            result["unchanged"] += 1

                # ---------------- 2. Pattern discovery (not in NetBox) ----------------
                if ap_re or cpe_re:
                    existing = {
                        p.mac_address: p
                        for p in (await session.execute(
                            select(PendingDevice).where(PendingDevice.source == "kea")
                        )).scalars().all()
                        if p.mac_address
                    }
                    adopted_by_mac = {
                        d.mac_address: d
                        for d in (await session.execute(
                            select(Device).where(Device.mac_address.isnot(None))
                        )).scalars().all()
                    }
                    for mac, lease in by_mac.items():
                        if mac in claimed_macs:
                            continue
                        role = classify_lease(lease, ap_re, cpe_re)
                        if not role:
                            continue
                        result["total"] += 1
                        device = adopted_by_mac.get(mac)
                        if device:
                            if device.host != lease.ip_address:
                                old = device.host
                                device.host = lease.ip_address
                                result["updated"] += 1
                                await system_logger.info(
                                    category="kea",
                                    message=f"Lease address changed for {device.name or device.identity or mac}: {old or 'none'} → {lease.ip_address}",
                                    details={"mac": mac, "old_host": old, "new_host": lease.ip_address},
                                    device_id=device.id,
                                )
                            else:
                                result["unchanged"] += 1
                            continue
                        pending = existing.get(mac)
                        if pending:
                            changed = False
                            for attr, value in (
                                ("identity", lease.hostname),
                                ("ip_address", lease.ip_address),
                                ("device_role", ROLE_LABELS[role]),
                            ):
                                if getattr(pending, attr) != value:
                                    setattr(pending, attr, value)
                                    changed = True
                            pending.payload = _lease_payload(lease, role)
                            pending.last_seen = now
                            result["updated" if changed else "unchanged"] += 1
                        else:
                            session.add(PendingDevice(
                                serial=pending_serial_for_mac(mac),
                                enrollment_key="kea_import",
                                org_id="default",
                                source="kea",
                                identity=lease.hostname,
                                ip_address=lease.ip_address,
                                mac_address=mac,
                                platform=lookup_vendor(mac),
                                device_role=ROLE_LABELS[role],
                                payload=_lease_payload(lease, role),
                            ))
                            result["created"] += 1

                    # Drop pattern-discovered rows that have since been adopted, or that turned out to
                    # belong to a NetBox device (NetBox correlation owns those; avoid a duplicate row)
                    stale_macs = set(adopted_by_mac.keys()) | claimed_macs
                    if stale_macs:
                        await session.execute(
                            delete(PendingDevice).where(
                                PendingDevice.source == "kea",
                                PendingDevice.mac_address.in_(list(stale_macs)),
                            )
                        )

                # ---------------- 3. Per-prefix usage snapshot ----------------
                if netbox_prefixes:
                    result["prefixes"] = await self._update_prefix_usage(session, netbox_prefixes, live, now)

                await session.commit()
                self._last_sync = now
                result["success"] = True
                parts = []
                if netbox_prefixes:
                    parts.append(f"{result['prefixes']} prefix(es) measured")
                if match_netbox:
                    parts.append(f"{result['netbox_resolved']} NetBox device(s) resolved, {result['netbox_unresolved']} without a lease")
                if ap_re or cpe_re:
                    parts.append(f"{result['total']} pattern match(es): {result['created']} new")
                parts.append(f"{result['updated']} updated")
                result["message"] = "; ".join(parts)
                await system_logger.info(
                    category="kea",
                    message=f"Kea sync complete: {result['message']}",
                    details={k: v for k, v in result.items() if k != "message"},
                )
                return result
        except Exception as e:  # noqa: BLE001
            logger.exception("Kea sync failed")
            result["message"] = f"Sync failed: {e}"
            await system_logger.error(category="kea", message="Kea sync failed", details={"error": str(e)})
            return result


    async def _update_prefix_usage(
        self, session, netbox_prefixes: list[NetBoxPrefix], live: list[KeaLease], now: datetime
    ) -> int:
        """Upsert one KeaPrefix row per NetBox prefix with lease counts from the active lease list."""
        existing = {
            p.netbox_prefix_id: p
            for p in (await session.execute(select(KeaPrefix))).scalars().all()
        }
        sites_by_name = {
            s.name.lower(): s.id
            for s in (await session.execute(select(Site))).scalars().all()
        }

        # Parse prefixes, longest first, so each lease is attributed to its most specific
        # prefix only (a lease in 100.65.55.0/24 must not also count in 100.65.0.0/16 or /10).
        # IPv4 only: leases come from lease4-*, and an IPv6 prefix's size overflows the
        # integer column and would abort the whole sync transaction.
        parsed: list[tuple[NetBoxPrefix, ipaddress.IPv4Network]] = []
        seen_cidrs: set[str] = set()
        for nb in netbox_prefixes:
            try:
                network = ipaddress.ip_network(nb.prefix, strict=False)
            except ValueError:
                logger.warning(f"Kea: skipping unparsable NetBox prefix {nb.prefix!r}")
                continue
            if network.version != 4:
                logger.warning(f"Kea: skipping non-IPv4 prefix {nb.prefix} (only IPv4 leases are read)")
                continue
            cidr = str(network)
            if cidr in seen_cidrs:
                # Same CIDR twice (e.g. two VRFs): only the first measured row gets the leases
                logger.warning(f"Kea: duplicate NetBox prefix {cidr} (id {nb.id}); leases are attributed to the first one")
            seen_cidrs.add(cidr)
            parsed.append((nb, network))
        # Deterministic: longest prefix first, then NetBox id
        parsed.sort(key=lambda item: (-item[1].prefixlen, item[0].id))

        active_by_id: dict[int, int] = {nb.id: 0 for nb, _ in parsed}
        mikrotik_by_id: dict[int, int] = {nb.id: 0 for nb, _ in parsed}
        for lease in live:
            try:
                addr = ipaddress.ip_address(lease.ip_address)
            except ValueError:
                continue
            if addr.version != 4:
                continue
            for nb, network in parsed:  # first hit is the longest match
                if addr in network:
                    active_by_id[nb.id] += 1
                    if _is_mikrotik(lease.hw_address):
                        mikrotik_by_id[nb.id] += 1
                    break

        seen: set[int] = set()
        for nb, network in parsed:
            seen.add(nb.id)
            row = existing.get(nb.id)
            if row is None:
                row = KeaPrefix(netbox_prefix_id=nb.id, prefix=nb.prefix)
                session.add(row)
            row.prefix = nb.prefix
            row.site_name = nb.site_name
            row.site_id = sites_by_name.get((nb.site_name or "").lower())
            row.role_slug = nb.role_slug
            row.status = nb.status
            row.description = nb.description
            row.vlan = nb.vlan
            row.is_container = nb.is_container
            row.total_addresses = usable_addresses(network)
            row.active_leases = active_by_id[nb.id]
            row.mikrotik_leases = mikrotik_by_id[nb.id]
            row.last_synced_at = now

        # Prefixes that lost the role or were deleted in NetBox disappear from the page
        stale = [pid for pid in existing if pid not in seen]
        if stale:
            await session.execute(delete(KeaPrefix).where(KeaPrefix.netbox_prefix_id.in_(stale)))
        return len(seen)


kea_scheduler = KeaScheduler()
