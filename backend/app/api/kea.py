"""Kea DHCP read API for the "Kea DHCP Leases" pages.

Everything here reads the snapshot and history written by the Kea sync (``kea_scheduler``);
nothing queries Kea live. Prefix rows come from NetBox (CGNAT role), lease counts, pool sizes
and the lease table from Kea.
"""
import logging
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import Integer, and_, case, cast, func, or_, select, update
from sqlalchemy.dialects.postgresql import INET
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.deps import DB, CurrentUser, require_admin
from app.api.enrollment import adopt_pending
from app.core.kea_scheduler import (
    CAPACITY_CRITICAL_PCT, CAPACITY_WARN_PCT, DEFAULT_SYNC_INTERVAL, ROLE_LABELS,
    SETTING_LAST_ERROR, SETTING_LAST_FAILURE, SETTING_LAST_SUCCESS,
    ap_hostname_pattern, find_misplaced_leases, misplaced_reason_for, pending_serial_for_mac, prefix_capacity,
    utilization_pct,
)
from app.core.kea_client import normalize_mac
from app.core.kea_search import cidr_network, like_pattern, mac_fragment, parse_lease_search
from app.core.netbox_scheduler import get_setting_value
from app.core.system_logger import system_logger
from app.models import Device, PendingDevice, User
from app.models.kea_lease import KeaLeaseRecord, KeaPrefixSample
from app.models.kea_prefix import KeaPrefix
from app.models.kea_relay_label import KeaRelayLabel

logger = logging.getLogger(__name__)
router = APIRouter()
STALE_AFTER_INTERVALS = 2  # snapshot older than this many sync intervals is flagged

HistoryRange = Literal["24h", "7d", "30d", "90d"]
# range → (window seconds, bucket seconds). Buckets keep every graph at ≤ ~200 points
# regardless of the sync interval; each bucket carries the peak of its samples.
HISTORY_RANGES: dict[str, tuple[int, int]] = {
    "24h": (24 * 3600, 15 * 60),
    "7d": (7 * 24 * 3600, 3600),
    "30d": (30 * 24 * 3600, 6 * 3600),
    "90d": (90 * 24 * 3600, 24 * 3600),
}
VENDOR_BREAKDOWN_LIMIT = 10
MAX_LEASE_PAGE = 200


# ---------------------------------------------------------------- schemas

class KeaPrefixResponse(BaseModel):
    id: int
    netbox_prefix_id: int
    prefix: str
    site_name: str | None
    site_id: int | None
    role_slug: str | None
    status: str | None
    description: str | None
    vlan: str | None
    is_container: bool  # parent / container prefix; leases counted only where no child matched; excluded from totals
    total_addresses: int  # usable hosts in the prefix (from its length)
    kea_subnet_id: int | None  # matching Kea subnet, by CIDR; None = Kea has no subnet for this prefix
    pool_size: int | None  # addresses in that subnet's configured pools — the real ceiling
    assigned_addresses: int | None  # Kea's own counter for the subnet (cross-check against active_leases)
    declined_addresses: int | None
    active_leases: int
    mikrotik_leases: int
    utilization: float  # percent of the pool (falls back to the prefix size when Kea has no subnet)
    prefix_utilization: float  # percent of the prefix's usable addresses
    last_synced_at: datetime | None

    model_config = {"from_attributes": True}


class KeaPrefixSummary(BaseModel):
    """Totals over the leaf pools only; parent/container prefixes are excluded."""
    prefixes: int
    sites: int
    sites_with_leases: int
    total_addresses: int  # usable addresses across the leaf prefixes
    pool_addresses: int  # addresses Kea can actually hand out (pool size, or prefix size where unknown)
    active_leases: int
    mikrotik_leases: int
    utilization: float  # active ÷ pool_addresses
    unpooled_leases: int  # active leases that fall only inside a parent prefix (no leaf pool covers them)
    prefixes_without_subnet: int  # leaf prefixes with no Kea subnet (not on DHCP yet)
    last_synced_at: datetime | None


class KeaSyncStatus(BaseModel):
    """Health of the Kea sync, so a dead connection does not look like a quiet network."""
    enabled: bool
    interval_minutes: int
    last_success_at: datetime | None
    last_failure_at: datetime | None
    last_error: str | None  # set while the most recent attempt failed; cleared on success
    stale: bool  # enabled, but no successful sync within STALE_AFTER_INTERVALS × interval


class KeaPrefixesResponse(BaseModel):
    summary: KeaPrefixSummary
    sync: KeaSyncStatus
    prefixes: list[KeaPrefixResponse]


class VendorCount(BaseModel):
    vendor: str | None  # None for randomized / unknown
    vendor_class: str
    count: int


class VendorBreakdown(BaseModel):
    total: int
    classes: dict[str, int]  # mikrotik / known / randomized / unknown → active leases
    vendors: list[VendorCount]  # top vendors among active leases, plus an "Other" bucket


class LeaseChurn(BaseModel):
    new_24h: int  # active leases first seen in the last 24 h
    gone_24h: int  # leases that disappeared from Kea in the last 24 h
    new_7d: int
    gone_7d: int


class HistoryPoint(BaseModel):
    t: datetime
    active: int
    mikrotik: int
    assigned: int | None  # Kea's assigned-addresses counter (sum over prefixes)
    pool_size: int | None


class HistoryResponse(BaseModel):
    range: str
    bucket_seconds: int
    since: datetime
    first_sample_at: datetime | None  # when history started being collected for these prefixes
    points: list[HistoryPoint]


class KeaLeaseResponse(BaseModel):
    id: int
    mac: str
    ip_address: str
    hostname: str | None
    vendor: str | None
    vendor_class: str
    circuit_id: str | None  # option 82 sub-option 1: relay port, e.g. "sfp-sfpplus2:50"
    remote_id: str | None  # option 82 sub-option 2: the relay (switch MAC)
    relay_info: str | None  # raw option 82 sub-options hex
    relay_label: str | None = None  # name an operator gave the relay (remote-id)
    kea_subnet_id: int | None
    prefix_id: int | None
    prefix: str | None
    site_name: str | None
    state: int
    cltt: datetime | None
    expires_at: datetime | None
    first_seen: datetime
    last_seen: datetime
    active: bool
    device_id: int | None  # adopted rosctl device with this MAC
    device_name: str | None
    pending_serial: str | None  # on the enrollment page (NetBox AP resolved via Kea, or pattern discovery)
    misplaced_reason: str | None  # adopted_device | netbox_device | ap_hostname when infrastructure sits in a customer pool
    # Access point the client was last seen on (WiFi collector); ap_seen_at says how fresh
    ap_device_id: int | None
    ap_device_name: str | None
    ap_interface: str | None
    ap_ssid: str | None
    ap_signal: int | None
    ap_seen_at: datetime | None


class KeaCapacityAlert(BaseModel):
    prefix_id: int
    prefix: str
    site_name: str | None
    utilization: float
    active_leases: int
    capacity: int
    level: str  # warning | critical


class KeaMisplacedLease(BaseModel):
    lease_id: int
    mac: str
    ip_address: str
    hostname: str | None
    prefix_id: int
    prefix: str
    site_name: str | None
    reason: str
    device_id: int | None


class KeaAlertsResponse(BaseModel):
    warn_pct: int
    critical_pct: int
    capacity: list[KeaCapacityAlert]  # leaf pools at or above warn_pct, fullest first
    misplaced: list[KeaMisplacedLease]  # infrastructure leases inside customer pools


class KeaRelayPort(BaseModel):
    circuit_id: str | None  # option 82 sub-option 1 (port:vlan); None = relay sent no circuit-id
    leases: int
    mikrotik: int
    randomized: int
    prefixes: list[str]  # CGNAT prefixes the leases fall in (normally one)
    sites: list[str]


class KeaRelay(BaseModel):
    remote_id: str  # option 82 sub-option 2 as sent (a MAC for most relays, an interface name for some)
    label: str | None = None  # name an operator gave this relay; shown when no rosctl device matches
    device_id: int | None  # rosctl device whose interface MACs include the remote-id
    device_name: str | None
    device_role: str | None
    leases: int
    ports: list[KeaRelayPort]
    sites: list[str]
    last_seen: datetime | None


class KeaRelayLabelRequest(BaseModel):
    remote_id: str = Field(..., min_length=1, max_length=255)
    label: str = Field("", max_length=100, description="Empty removes the name")


class KeaRelaysResponse(BaseModel):
    relays: list[KeaRelay]
    leases_with_option82: int
    leases_without_option82: int


class KeaDeviceDhcpClients(BaseModel):
    """Active leases relayed through one device (matched by its interface MACs), grouped by port."""
    device_id: int
    remote_ids: list[str]  # which of the device's MACs appear as option-82 remote-id
    total: int
    ports: list[KeaRelayPort]
    leases: list[KeaLeaseResponse]  # newest first, capped


class KeaLeaseAdoptRequest(BaseModel):
    name: str | None = Field(None, max_length=255)


class KeaLeaseAdoptResponse(BaseModel):
    device_id: int
    name: str | None
    host: str | None
    role: str | None


class KeaLeaseList(BaseModel):
    total: int
    active: int
    leases: list[KeaLeaseResponse]


class KeaPrefixDetail(BaseModel):
    prefix: KeaPrefixResponse
    vendors: VendorBreakdown
    churn: LeaseChurn
    history_since: datetime | None


class KeaSiteDetail(BaseModel):
    site_name: str
    site_id: int | None
    summary: KeaPrefixSummary
    prefixes: list[KeaPrefixResponse]
    vendors: VendorBreakdown
    churn: LeaseChurn
    history_since: datetime | None


# ---------------------------------------------------------------- helpers

_pct = utilization_pct
_capacity = prefix_capacity


def _prefix_response(r: KeaPrefix) -> KeaPrefixResponse:
    return KeaPrefixResponse(
        id=r.id,
        netbox_prefix_id=r.netbox_prefix_id,
        prefix=r.prefix,
        site_name=r.site_name,
        site_id=r.site_id,
        role_slug=r.role_slug,
        status=r.status,
        description=r.description,
        vlan=r.vlan,
        is_container=r.is_container,
        total_addresses=r.total_addresses,
        kea_subnet_id=r.kea_subnet_id,
        pool_size=r.pool_size,
        assigned_addresses=r.assigned_addresses,
        declined_addresses=r.declined_addresses,
        active_leases=r.active_leases,
        mikrotik_leases=r.mikrotik_leases,
        utilization=_pct(r.active_leases, _capacity(r)),
        prefix_utilization=_pct(r.active_leases, r.total_addresses),
        last_synced_at=r.last_synced_at,
    )


def _summary(rows: list[KeaPrefix]) -> KeaPrefixSummary:
    # Totals cover the leaf pools only; container/parent prefixes would double count the address space
    leaves = [r for r in rows if not r.is_container]
    parents = [r for r in rows if r.is_container]
    active = sum(r.active_leases for r in leaves)  # each lease is attributed once (longest match)
    # Capacity is what Kea can hand out: the pools of the prefixes that have a Kea subnet. Prefixes
    # not on DHCP yet add nothing (they cannot hold leases). Only when no prefix has a Kea subnet at
    # all (config never read) does the prefix size stand in, so the figure matches the history chart.
    pooled = [r for r in leaves if r.pool_size is not None]
    pool_addresses = sum(r.pool_size or 0 for r in pooled) if pooled else sum(r.total_addresses for r in leaves)
    synced = [r.last_synced_at for r in rows if r.last_synced_at]
    return KeaPrefixSummary(
        prefixes=len(leaves),
        sites=len({r.site_name for r in leaves if r.site_name}),
        sites_with_leases=len({r.site_name for r in leaves if r.site_name and r.active_leases > 0}),
        total_addresses=sum(r.total_addresses for r in leaves),
        pool_addresses=pool_addresses,
        active_leases=active,
        mikrotik_leases=sum(r.mikrotik_leases for r in leaves),
        utilization=_pct(active, pool_addresses),
        unpooled_leases=sum(r.active_leases for r in parents),
        prefixes_without_subnet=sum(1 for r in leaves if r.kea_subnet_id is None),
        last_synced_at=max(synced) if synced else None,
    )


def _parse_iso(value: str) -> datetime | None:
    try:
        return datetime.fromisoformat(value) if value else None
    except ValueError:
        return None


async def _sync_status(db: AsyncSession) -> KeaSyncStatus:
    enabled = await get_setting_value(db, "kea_enabled", "false") == "true"
    try:
        interval = max(1, int(await get_setting_value(db, "kea_sync_interval", str(DEFAULT_SYNC_INTERVAL))))
    except ValueError:
        interval = DEFAULT_SYNC_INTERVAL
    last_success = _parse_iso(await get_setting_value(db, SETTING_LAST_SUCCESS, ""))
    last_failure = _parse_iso(await get_setting_value(db, SETTING_LAST_FAILURE, ""))
    last_error = (await get_setting_value(db, SETTING_LAST_ERROR, "")).strip() or None
    now = datetime.now(timezone.utc)
    stale = enabled and (
        last_success is None or now - last_success > timedelta(minutes=interval * STALE_AFTER_INTERVALS)
    )
    return KeaSyncStatus(
        enabled=enabled, interval_minutes=interval, last_success_at=last_success,
        last_failure_at=last_failure, last_error=last_error, stale=stale,
    )


async def _vendor_breakdown(db: AsyncSession, prefix_ids: list[int]) -> VendorBreakdown:
    if not prefix_ids:
        return VendorBreakdown(total=0, classes={}, vendors=[])
    rows = (await db.execute(
        select(KeaLeaseRecord.vendor, KeaLeaseRecord.vendor_class, func.count())
        .where(KeaLeaseRecord.prefix_id.in_(prefix_ids), KeaLeaseRecord.active.is_(True))
        .group_by(KeaLeaseRecord.vendor, KeaLeaseRecord.vendor_class)
        .order_by(func.count().desc())
    )).all()
    classes: dict[str, int] = {}
    vendors: list[VendorCount] = []
    other = 0
    for vendor, vendor_class, count in rows:
        classes[vendor_class] = classes.get(vendor_class, 0) + count
        if vendor is None:
            continue  # randomized / unknown are reported through `classes`
        if len(vendors) < VENDOR_BREAKDOWN_LIMIT:
            vendors.append(VendorCount(vendor=vendor, vendor_class=vendor_class, count=count))
        else:
            other += count
    if other:
        vendors.append(VendorCount(vendor="Other", vendor_class="known", count=other))
    return VendorBreakdown(total=sum(classes.values()), classes=classes, vendors=vendors)


async def _churn(db: AsyncSession, prefix_ids: list[int]) -> LeaseChurn:
    if not prefix_ids:
        return LeaseChurn(new_24h=0, gone_24h=0, new_7d=0, gone_7d=0)
    now = datetime.now(timezone.utc)
    day, week = now - timedelta(hours=24), now - timedelta(days=7)
    scope = KeaLeaseRecord.prefix_id.in_(prefix_ids)
    active, inactive = KeaLeaseRecord.active.is_(True), KeaLeaseRecord.active.is_(False)

    def _count(cond) -> object:
        return func.coalesce(func.sum(case((cond, 1), else_=0)), 0)

    row = (await db.execute(
        select(
            _count(and_(active, KeaLeaseRecord.first_seen >= day)),
            _count(and_(inactive, KeaLeaseRecord.last_seen >= day)),
            _count(and_(active, KeaLeaseRecord.first_seen >= week)),
            _count(and_(inactive, KeaLeaseRecord.last_seen >= week)),
        ).where(scope)
    )).one()
    return LeaseChurn(new_24h=int(row[0]), gone_24h=int(row[1]), new_7d=int(row[2]), gone_7d=int(row[3]))


async def _history_since(db: AsyncSession, prefix_ids: list[int]) -> datetime | None:
    if not prefix_ids:
        return None
    return (await db.execute(
        select(func.min(KeaPrefixSample.sampled_at)).where(KeaPrefixSample.prefix_id.in_(prefix_ids))
    )).scalar_one_or_none()


async def _history(db: AsyncSession, prefix_ids: list[int], range_key: str) -> HistoryResponse:
    window, step = HISTORY_RANGES[range_key]
    now = datetime.now(timezone.utc)
    since = now - timedelta(seconds=window)
    first = await _history_since(db, prefix_ids)
    if not prefix_ids:
        return HistoryResponse(range=range_key, bucket_seconds=step, since=since, first_sample_at=first, points=[])

    # Per prefix and bucket take the peak sample, then sum the prefixes per bucket: a site's
    # curve is the sum of its prefixes, and a single prefix is the trivial case.
    epoch = func.extract("epoch", KeaPrefixSample.sampled_at)
    bucket = func.to_timestamp(func.floor(epoch / step) * step).label("bucket")
    per_prefix = (
        select(
            KeaPrefixSample.prefix_id,
            bucket,
            func.max(KeaPrefixSample.active_leases).label("active"),
            func.max(KeaPrefixSample.mikrotik_leases).label("mikrotik"),
            func.max(KeaPrefixSample.assigned_addresses).label("assigned"),
            func.max(KeaPrefixSample.pool_size).label("pool_size"),
        )
        .where(KeaPrefixSample.prefix_id.in_(prefix_ids), KeaPrefixSample.sampled_at >= since)
        .group_by(KeaPrefixSample.prefix_id, bucket)
        .subquery()
    )
    rows = (await db.execute(
        select(
            per_prefix.c.bucket,
            func.sum(per_prefix.c.active).cast(Integer),
            func.sum(per_prefix.c.mikrotik).cast(Integer),
            func.sum(per_prefix.c.assigned).cast(Integer),
            func.sum(per_prefix.c.pool_size).cast(Integer),
        )
        .group_by(per_prefix.c.bucket)
        .order_by(per_prefix.c.bucket)
    )).all()
    points = [
        HistoryPoint(t=t, active=int(active or 0), mikrotik=int(mikrotik or 0), assigned=assigned, pool_size=pool)
        for t, active, mikrotik, assigned, pool in rows
    ]
    return HistoryResponse(range=range_key, bucket_seconds=step, since=since, first_sample_at=first, points=points)


# An ONU circuit-id is PON-ONU-…-serial (see the frontend's parseOnuCircuit); the serial anchors
# the match so "pon 3" does not pick up some other relay's dash-separated port name
_ONU_SERIAL_TAIL = r"-.*[A-Za-z0-9]{4}-[0-9A-Fa-f]{8}$"
_SEARCH_DEVICE_LIMIT = 200


async def _lease_search_conditions(db: AsyncSession, search: str | None) -> list:
    """
    SQL conditions for the lease search box: every whitespace-separated part must match.
    Free text matches the lease's MAC (any notation), IP (or a CIDR it falls in), hostname, vendor,
    option 82 circuit-id / remote-id, its prefix, site and VLAN, and the names of the linked device,
    the access point and the relay (switch, router or OLT). ``pon N``, ``onu N`` and ``vlan N``
    match those numbers exactly.
    """
    parsed = parse_lease_search(search)
    conditions = []
    for term in parsed.terms:
        like = like_pattern(term)

        def has(column, pattern=like):
            return column.ilike(pattern, escape="\\")

        prefixes = select(KeaPrefix.id).where(or_(
            has(KeaPrefix.prefix), has(KeaPrefix.site_name), has(KeaPrefix.vlan), has(KeaPrefix.description),
        ))
        alternatives = [
            has(KeaLeaseRecord.mac), has(KeaLeaseRecord.ip_address), has(KeaLeaseRecord.hostname),
            has(KeaLeaseRecord.vendor), has(KeaLeaseRecord.circuit_id), has(KeaLeaseRecord.remote_id),
            KeaLeaseRecord.prefix_id.in_(prefixes),
            # The name an operator gave the relay
            KeaLeaseRecord.remote_id.in_(select(KeaRelayLabel.remote_id).where(has(KeaRelayLabel.label))),
        ]

        fragment = mac_fragment(term)
        if fragment:
            # Lease MACs are stored colon-separated; option 82 carries MACs with colons or dashes
            colons, dashes = like_pattern(fragment), like_pattern(fragment.replace(":", "-"))
            alternatives += [
                has(KeaLeaseRecord.mac, colons),
                has(KeaLeaseRecord.circuit_id, colons), has(KeaLeaseRecord.circuit_id, dashes),
                has(KeaLeaseRecord.remote_id, colons), has(KeaLeaseRecord.remote_id, dashes),
            ]

        network = cidr_network(term)
        if network:
            alternatives.append(cast(KeaLeaseRecord.ip_address, INET).op("<<=")(cast(network, INET)))

        # Devices by name: the lease's own device, the AP it is on, or the relay it came through
        # (a relay is recognised by one of its interface MACs being the option 82 remote-id)
        devices = (await db.execute(
            select(Device.id, Device.mac_address, Device.interface_macs)
            .where(or_(has(Device.name), has(Device.identity), has(Device.host)))
            .limit(_SEARCH_DEVICE_LIMIT)
        )).all()
        if devices:
            device_ids = [d.id for d in devices]
            alternatives += [KeaLeaseRecord.device_id.in_(device_ids), KeaLeaseRecord.ap_device_id.in_(device_ids)]
            relay_macs = {
                mac for d in devices
                for mac in (normalize_mac(m) for m in list(d.interface_macs or []) + [d.mac_address]) if mac
            }
            if relay_macs:
                alternatives.append(func.upper(KeaLeaseRecord.remote_id).in_(sorted(relay_macs)))

        conditions.append(or_(*alternatives))

    if parsed.pon is not None:
        conditions.append(KeaLeaseRecord.circuit_id.regexp_match(rf"^{parsed.pon}-\d+{_ONU_SERIAL_TAIL}"))
    if parsed.onu is not None:
        conditions.append(KeaLeaseRecord.circuit_id.regexp_match(rf"^\d+-{parsed.onu}{_ONU_SERIAL_TAIL}"))
    if parsed.vlan is not None:
        # RouterOS relays send port:vlan; a prefix's VLAN reads like "000007.055.vlanCX (1055)"
        vlan_prefixes = select(KeaPrefix.id).where(KeaPrefix.vlan.regexp_match(rf"(^|\D){parsed.vlan}(\D|$)"))
        conditions.append(or_(
            KeaLeaseRecord.circuit_id.regexp_match(rf":{parsed.vlan}$"),
            KeaLeaseRecord.prefix_id.in_(vlan_prefixes),
        ))
    return conditions


LeaseSort = Literal["mac", "ip", "hostname", "vendor", "relay", "prefix", "first_seen", "last_seen"]


def _lease_order(sort: str | None, order: str) -> list:
    """ORDER BY for the lease table; without a sort: active first, then most recently seen."""
    ip = cast(KeaLeaseRecord.ip_address, INET)
    columns = {
        "mac": KeaLeaseRecord.mac,
        "ip": ip,
        "hostname": func.lower(KeaLeaseRecord.hostname),
        "vendor": func.lower(KeaLeaseRecord.vendor),
        "relay": KeaLeaseRecord.circuit_id,
        "prefix": cast(KeaPrefix.prefix, INET),
        "first_seen": KeaLeaseRecord.first_seen,
        "last_seen": KeaLeaseRecord.last_seen,
    }
    column = columns.get(sort or "")
    if column is None:
        return [KeaLeaseRecord.active.desc(), KeaLeaseRecord.last_seen.desc(), KeaLeaseRecord.ip_address]
    # Empty values go last either way; the IP breaks ties so paging is stable
    return [(column.desc() if order == "desc" else column.asc()).nulls_last(), ip]


async def _leases(
    db: AsyncSession,
    prefix_ids: list[int] | None,
    skip: int,
    limit: int,
    search: str | None,
    vendor_class: str | None,
    include_inactive: bool,
    ap_device_id: int | None = None,
    sort: str | None = None,
    order: str = "asc",
) -> KeaLeaseList:
    """Leases in the given prefixes; ``prefix_ids=None`` means every lease, attributed to a prefix or not."""
    if prefix_ids is not None and not prefix_ids:
        return KeaLeaseList(total=0, active=0, leases=[])
    conditions = [KeaLeaseRecord.prefix_id.in_(prefix_ids)] if prefix_ids is not None else []
    if not include_inactive:
        conditions.append(KeaLeaseRecord.active.is_(True))
    if vendor_class:
        conditions.append(KeaLeaseRecord.vendor_class == vendor_class)
    if ap_device_id is not None:
        conditions.append(KeaLeaseRecord.ap_device_id == ap_device_id)
    conditions += await _lease_search_conditions(db, search)

    total = (await db.execute(select(func.count()).select_from(KeaLeaseRecord).where(*conditions))).scalar_one()
    active = (await db.execute(
        select(func.count()).select_from(KeaLeaseRecord).where(*conditions, KeaLeaseRecord.active.is_(True))
    )).scalar_one()

    # Pending rows are matched by MAC (one per MAC: Kea imports dedupe on it)
    def _pending_column(column):
        return (
            select(column)
            .where(PendingDevice.mac_address == KeaLeaseRecord.mac)
            .order_by(PendingDevice.id)
            .limit(1)
            .correlate(KeaLeaseRecord)
            .scalar_subquery()
        )

    ap_re = ap_hostname_pattern(await get_setting_value(db, "kea_ap_hostname_pattern", ""))
    ApDevice = aliased(Device)
    rows = (await db.execute(
        select(
            KeaLeaseRecord,
            KeaPrefix.prefix,
            KeaPrefix.site_name,
            Device.name,
            Device.identity,
            Device.host,
            _pending_column(PendingDevice.serial),
            _pending_column(PendingDevice.source),
            func.coalesce(ApDevice.name, ApDevice.identity, ApDevice.host),
        )
        .outerjoin(KeaPrefix, KeaPrefix.id == KeaLeaseRecord.prefix_id)
        .outerjoin(Device, Device.id == KeaLeaseRecord.device_id)
        .outerjoin(ApDevice, ApDevice.id == KeaLeaseRecord.ap_device_id)
        .where(*conditions)
        .order_by(*_lease_order(sort, order))
        .offset(skip)
        .limit(limit)
    )).all()

    leases = [
        KeaLeaseResponse(
            id=lease.id,
            mac=lease.mac,
            ip_address=lease.ip_address,
            hostname=lease.hostname,
            vendor=lease.vendor,
            vendor_class=lease.vendor_class,
            circuit_id=lease.circuit_id,
            remote_id=lease.remote_id,
            relay_info=lease.relay_info,
            kea_subnet_id=lease.kea_subnet_id,
            prefix_id=lease.prefix_id,
            prefix=prefix,
            site_name=site_name,
            state=lease.state,
            cltt=lease.cltt,
            expires_at=lease.expires_at,
            first_seen=lease.first_seen,
            last_seen=lease.last_seen,
            active=lease.active,
            device_id=lease.device_id,
            device_name=(dev_name or dev_identity or dev_host) if lease.device_id else None,
            pending_serial=serial,
            misplaced_reason=(
                misplaced_reason_for(lease.hostname, lease.device_id, source, ap_re)
                if lease.active and lease.prefix_id is not None else None
            ),
            ap_device_id=lease.ap_device_id,
            ap_device_name=ap_name,
            ap_interface=lease.ap_interface,
            ap_ssid=lease.ap_ssid,
            ap_signal=lease.ap_signal,
            ap_seen_at=lease.ap_seen_at,
        )
        for lease, prefix, site_name, dev_name, dev_identity, dev_host, serial, source, ap_name in rows
    ]
    remote_ids = {lease.remote_id for lease in leases if lease.remote_id}
    if remote_ids:
        labels = dict((await db.execute(
            select(KeaRelayLabel.remote_id, KeaRelayLabel.label).where(KeaRelayLabel.remote_id.in_(remote_ids))
        )).all())
        for lease in leases:
            lease.relay_label = labels.get(lease.remote_id)
    return KeaLeaseList(total=total, active=active, leases=leases)


async def _get_prefix(db: AsyncSession, prefix_id: int) -> KeaPrefix:
    row = (await db.execute(select(KeaPrefix).where(KeaPrefix.id == prefix_id))).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prefix not found")
    return row


async def _site_rows(db: AsyncSession, site_name: str) -> list[KeaPrefix]:
    rows = (await db.execute(
        select(KeaPrefix).where(func.lower(KeaPrefix.site_name) == site_name.strip().lower()).order_by(KeaPrefix.prefix)
    )).scalars().all()
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No CGNAT prefixes for this site")
    return list(rows)


# ---------------------------------------------------------------- endpoints

@router.get("/prefixes", response_model=KeaPrefixesResponse)
async def list_kea_prefixes(db: DB, current_user: CurrentUser):
    """
    Lease usage per NetBox CGNAT prefix, as measured by the last Kea sync.

    Sites that are not on DHCP yet appear with zero leases, so the page is useful while
    sites migrate. Rows are ordered by site then prefix.
    """
    rows = list((await db.execute(
        select(KeaPrefix).order_by(KeaPrefix.site_name.nulls_last(), KeaPrefix.prefix)
    )).scalars().all())
    return KeaPrefixesResponse(
        summary=_summary(rows),
        sync=await _sync_status(db),
        prefixes=[_prefix_response(r) for r in rows],
    )


def _relay_key(remote_id: str) -> str:
    """Normalise a remote-id for matching against device MACs; non-MAC values are kept verbatim."""
    return normalize_mac(remote_id) or remote_id


async def _device_mac_index(db: AsyncSession) -> dict[str, Device]:
    """MAC → device, over interface_macs (any interface) and the management mac_address."""
    index: dict[str, Device] = {}
    for device in (await db.execute(
        select(Device).where(or_(Device.interface_macs.isnot(None), Device.mac_address.isnot(None)))
    )).scalars().all():
        for mac in list(device.interface_macs or []) + ([device.mac_address] if device.mac_address else []):
            key = normalize_mac(mac)
            if key:
                index.setdefault(key, device)
    return index


def _group_ports(rows) -> list[KeaRelayPort]:
    """rows: (circuit_id, vendor_class, prefix, site_name) per lease → one entry per circuit-id."""
    ports: dict[str | None, dict] = {}
    for circuit_id, vendor_class, prefix, site_name in rows:
        p = ports.setdefault(circuit_id, {"leases": 0, "mikrotik": 0, "randomized": 0, "prefixes": set(), "sites": set()})
        p["leases"] += 1
        if vendor_class == "mikrotik":
            p["mikrotik"] += 1
        elif vendor_class == "randomized":
            p["randomized"] += 1
        if prefix:
            p["prefixes"].add(prefix)
        if site_name:
            p["sites"].add(site_name)
    return sorted(
        (KeaRelayPort(circuit_id=cid, leases=p["leases"], mikrotik=p["mikrotik"], randomized=p["randomized"],
                      prefixes=sorted(p["prefixes"]), sites=sorted(p["sites"])) for cid, p in ports.items()),
        key=lambda port: (-port.leases, port.circuit_id or "~"),
    )


@router.get("/relays", response_model=KeaRelaysResponse)
async def list_kea_relays(db: DB, current_user: CurrentUser):
    """
    DHCP relays seen in option 82 and what hangs off each of their ports. A relay is matched to a
    rosctl device when its remote-id is one of the device's interface MACs; the port is the
    circuit-id (port:vlan on MikroTik). Active leases only.
    """
    rows = (await db.execute(
        select(KeaLeaseRecord.remote_id, KeaLeaseRecord.circuit_id, KeaLeaseRecord.vendor_class,
               KeaPrefix.prefix, KeaPrefix.site_name, KeaLeaseRecord.last_seen)
        .outerjoin(KeaPrefix, KeaPrefix.id == KeaLeaseRecord.prefix_id)
        .where(KeaLeaseRecord.active.is_(True), KeaLeaseRecord.remote_id.isnot(None))
    )).all()
    without = (await db.execute(
        select(func.count()).select_from(KeaLeaseRecord)
        .where(KeaLeaseRecord.active.is_(True), KeaLeaseRecord.remote_id.is_(None))
    )).scalar_one()

    by_relay: dict[str, list] = {}
    for remote_id, circuit_id, vendor_class, prefix, site_name, last_seen in rows:
        by_relay.setdefault(remote_id, []).append((circuit_id, vendor_class, prefix, site_name, last_seen))

    macs = await _device_mac_index(db)
    labels = dict((await db.execute(select(KeaRelayLabel.remote_id, KeaRelayLabel.label))).all())
    relays: list[KeaRelay] = []
    for remote_id, leases in by_relay.items():
        device = macs.get(_relay_key(remote_id))
        relays.append(KeaRelay(
            remote_id=remote_id,
            label=labels.get(remote_id),
            device_id=device.id if device else None,
            device_name=(device.name or device.identity or device.host) if device else None,
            device_role=device.role if device else None,
            leases=len(leases),
            ports=_group_ports((c, v, p, s) for c, v, p, s, _ in leases),
            sites=sorted({s for _, _, _, s, _ in leases if s}),
            last_seen=max(ls for *_, ls in leases),
        ))
    relays.sort(key=lambda r: (-r.leases, r.remote_id))
    return KeaRelaysResponse(relays=relays, leases_with_option82=len(rows), leases_without_option82=without)


@router.put("/relays/label", status_code=status.HTTP_204_NO_CONTENT)
async def set_kea_relay_label(body: KeaRelayLabelRequest, db: DB, current_user: User = Depends(require_admin)):
    """Name a relay rosctl does not manage (an OLT, a third-party switch). An empty label removes the name."""
    label = body.label.strip()
    row = (await db.execute(select(KeaRelayLabel).where(KeaRelayLabel.remote_id == body.remote_id))).scalar_one_or_none()
    if not label:
        if row is not None:
            await db.delete(row)
    elif row is None:
        db.add(KeaRelayLabel(remote_id=body.remote_id, label=label))
    else:
        row.label = label
    await db.commit()


@router.get("/devices/{device_id}/dhcp-clients", response_model=KeaDeviceDhcpClients)
async def list_device_dhcp_clients(device_id: int, db: DB, current_user: CurrentUser, limit: int = Query(200, ge=1, le=500)):
    """Active leases relayed through this device (option-82 remote-id ∈ its interface MACs), by port."""
    device = (await db.execute(select(Device).where(Device.id == device_id))).scalar_one_or_none()
    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    own = {m for m in (normalize_mac(x) for x in list(device.interface_macs or []) + [device.mac_address or ""]) if m}
    if not own:
        return KeaDeviceDhcpClients(device_id=device.id, remote_ids=[], total=0, ports=[], leases=[])

    # remote-ids are stored as decoded text (lower-case MAC string); compare normalised
    candidates = (await db.execute(
        select(KeaLeaseRecord.remote_id).where(KeaLeaseRecord.active.is_(True), KeaLeaseRecord.remote_id.isnot(None)).distinct()
    )).scalars().all()
    remote_ids = [r for r in candidates if _relay_key(r) in own]
    if not remote_ids:
        return KeaDeviceDhcpClients(device_id=device.id, remote_ids=[], total=0, ports=[], leases=[])

    conditions = [KeaLeaseRecord.active.is_(True), KeaLeaseRecord.remote_id.in_(remote_ids)]
    port_rows = (await db.execute(
        select(KeaLeaseRecord.circuit_id, KeaLeaseRecord.vendor_class, KeaPrefix.prefix, KeaPrefix.site_name)
        .outerjoin(KeaPrefix, KeaPrefix.id == KeaLeaseRecord.prefix_id)
        .where(*conditions)
    )).all()
    ap_re = ap_hostname_pattern(await get_setting_value(db, "kea_ap_hostname_pattern", ""))
    ApDevice = aliased(Device)
    lease_rows = (await db.execute(
        select(KeaLeaseRecord, KeaPrefix.prefix, KeaPrefix.site_name, Device.name, Device.identity, Device.host,
               func.coalesce(ApDevice.name, ApDevice.identity, ApDevice.host))
        .outerjoin(KeaPrefix, KeaPrefix.id == KeaLeaseRecord.prefix_id)
        .outerjoin(Device, Device.id == KeaLeaseRecord.device_id)
        .outerjoin(ApDevice, ApDevice.id == KeaLeaseRecord.ap_device_id)
        .where(*conditions)
        .order_by(KeaLeaseRecord.circuit_id, KeaLeaseRecord.ip_address)
        .limit(limit)
    )).all()
    leases = [
        KeaLeaseResponse(
            id=l.id, mac=l.mac, ip_address=l.ip_address, hostname=l.hostname, vendor=l.vendor, vendor_class=l.vendor_class,
            circuit_id=l.circuit_id, remote_id=l.remote_id, relay_info=l.relay_info, kea_subnet_id=l.kea_subnet_id,
            prefix_id=l.prefix_id, prefix=prefix, site_name=site_name, state=l.state, cltt=l.cltt, expires_at=l.expires_at,
            first_seen=l.first_seen, last_seen=l.last_seen, active=l.active, device_id=l.device_id,
            device_name=(dn or di or dh) if l.device_id else None, pending_serial=None,
            misplaced_reason=misplaced_reason_for(l.hostname, l.device_id, None, ap_re) if l.prefix_id is not None else None,
            ap_device_id=l.ap_device_id, ap_device_name=ap_name, ap_interface=l.ap_interface, ap_ssid=l.ap_ssid,
            ap_signal=l.ap_signal, ap_seen_at=l.ap_seen_at,
        )
        for l, prefix, site_name, dn, di, dh, ap_name in lease_rows
    ]
    return KeaDeviceDhcpClients(
        device_id=device.id, remote_ids=sorted(remote_ids), total=len(port_rows), ports=_group_ports(port_rows), leases=leases,
    )


@router.get("/alerts", response_model=KeaAlertsResponse)
async def list_kea_alerts(db: DB, current_user: CurrentUser):
    """
    What needs attention: leaf pools at or above the warning threshold, and infrastructure
    (adopted devices, NetBox devices, AP-style hostnames) holding leases inside customer pools.
    The sync writes a `kea` system-log entry when either first appears.
    """
    rows = (await db.execute(select(KeaPrefix).where(KeaPrefix.is_container.is_(False)))).scalars().all()
    capacity: list[KeaCapacityAlert] = []
    for r in rows:
        pct = _pct(r.active_leases, _capacity(r))
        if pct >= CAPACITY_WARN_PCT:
            capacity.append(KeaCapacityAlert(
                prefix_id=r.id, prefix=r.prefix, site_name=r.site_name, utilization=pct,
                active_leases=r.active_leases, capacity=_capacity(r),
                level="critical" if pct >= CAPACITY_CRITICAL_PCT else "warning",
            ))
    capacity.sort(key=lambda a: -a.utilization)

    ap_re = ap_hostname_pattern(await get_setting_value(db, "kea_ap_hostname_pattern", ""))
    misplaced = [KeaMisplacedLease(**vars(m)) for m in await find_misplaced_leases(db, ap_re)]
    return KeaAlertsResponse(warn_pct=CAPACITY_WARN_PCT, critical_pct=CAPACITY_CRITICAL_PCT, capacity=capacity, misplaced=misplaced)


@router.post("/leases/{lease_id}/adopt", response_model=KeaLeaseAdoptResponse)
async def adopt_kea_lease(
    lease_id: int,
    body: KeaLeaseAdoptRequest,
    db: DB,
    current_user: User = Depends(require_admin),
):
    """
    Adopt the device behind a lease as a CPE, straight from the lease table.

    Creates (or reuses) a `kea`-sourced pending row for the MAC and runs the normal Kea
    adoption: direct-mode device at the lease address with the `kea_default_*` credential
    sets, role `cpe` marked authoritative. The lease row is linked to the new device.
    """
    lease = (await db.execute(select(KeaLeaseRecord).where(KeaLeaseRecord.id == lease_id))).scalar_one_or_none()
    if lease is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lease not found")
    if not lease.active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This lease is no longer active in Kea")
    existing = (await db.execute(select(Device).where(Device.mac_address == lease.mac))).scalars().first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{lease.mac} is already adopted as device {existing.id} ({existing.name or existing.identity or existing.host})",
        )

    pending = (await db.execute(
        select(PendingDevice).where(PendingDevice.mac_address == lease.mac).order_by(PendingDevice.id)
    )).scalars().first()
    if pending is not None and pending.source != "kea":
        # A NetBox (or agent) device: its role and defaults come from that source, not "CPE"
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{lease.mac} is a {pending.source} device ({pending.identity or pending.serial}); adopt it from the enrollment page",
        )
    if pending is None:
        pending = PendingDevice(
            serial=pending_serial_for_mac(lease.mac),
            enrollment_key="kea_import",
            org_id="default",
            source="kea",
            identity=lease.hostname,
            ip_address=lease.ip_address,
            mac_address=lease.mac,
            platform=lease.vendor,
            device_role=ROLE_LABELS["cpe"],
            payload={"hw_address": lease.mac, "subnet_id": lease.kea_subnet_id, "state": lease.state,
                     "ip_source": "kea", "role": "cpe", "adopted_from": "kea_leases"},
        )
        db.add(pending)
        await db.flush()
    else:
        # Pattern discovery may have called it something else; the operator says it is a CPE
        pending.device_role = ROLE_LABELS["cpe"]
        pending.payload = {**(pending.payload or {}), "role": "cpe"}
        pending.ip_address = lease.ip_address

    user_id = current_user.id if current_user else None
    device = await adopt_pending(db, pending, body.name, user_id)

    # Link every lease row for this MAC right away rather than waiting for the next sync. The device
    # exists at this point, so a failure here must not turn into a 500 — the next sync links it anyway.
    try:
        await db.execute(update(KeaLeaseRecord).where(KeaLeaseRecord.mac == lease.mac).values(device_id=device.id))
        await db.commit()
    except Exception:  # noqa: BLE001
        await db.rollback()
        logger.exception(f"Adopted device {device.id} but could not link lease rows for {lease.mac}")
    await system_logger.info(
        category="kea",
        message=f"Adopted {device.name or device.identity or lease.mac} as CPE from lease {lease.ip_address}",
        details={"mac": lease.mac, "ip": lease.ip_address, "hostname": lease.hostname, "vendor": lease.vendor},
        device_id=device.id,
        user_id=user_id,
    )
    return KeaLeaseAdoptResponse(device_id=device.id, name=device.name, host=device.host, role=device.role)


@router.get("/prefixes/{prefix_id}", response_model=KeaPrefixDetail)
async def get_kea_prefix(prefix_id: int, db: DB, current_user: CurrentUser):
    """One prefix with its active-lease vendor breakdown and 24 h / 7 d churn."""
    row = await _get_prefix(db, prefix_id)
    ids = [row.id]
    return KeaPrefixDetail(
        prefix=_prefix_response(row),
        vendors=await _vendor_breakdown(db, ids),
        churn=await _churn(db, ids),
        history_since=await _history_since(db, ids),
    )


@router.get("/prefixes/{prefix_id}/history", response_model=HistoryResponse)
async def get_kea_prefix_history(
    prefix_id: int, db: DB, current_user: CurrentUser, range: HistoryRange = Query("24h"),
):
    """Active leases over time for one prefix (one sample per sync, bucketed per range)."""
    row = await _get_prefix(db, prefix_id)
    return await _history(db, [row.id], range)


@router.get("/leases", response_model=KeaLeaseList)
async def search_kea_leases(
    db: DB,
    current_user: CurrentUser,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=MAX_LEASE_PAGE),
    search: str | None = Query(None, max_length=100),
    vendor_class: str | None = Query(None, pattern="^(mikrotik|known|randomized|unknown)$"),
    include_inactive: bool = Query(False),
    sort: LeaseSort | None = Query(None),
    order: Literal["asc", "desc"] = Query("asc"),
):
    """Leases across every prefix and site, for the search box on the Kea DHCP Leases page."""
    return await _leases(db, None, skip, limit, search, vendor_class, include_inactive, sort=sort, order=order)


@router.get("/prefixes/{prefix_id}/leases", response_model=KeaLeaseList)
async def list_kea_prefix_leases(
    prefix_id: int,
    db: DB,
    current_user: CurrentUser,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=MAX_LEASE_PAGE),
    search: str | None = Query(None, max_length=100),
    vendor_class: str | None = Query(None, pattern="^(mikrotik|known|randomized|unknown)$"),
    include_inactive: bool = Query(False),
    ap_device_id: int | None = Query(None, description="Only clients last seen on this access point"),
    sort: LeaseSort | None = Query(None),
    order: Literal["asc", "desc"] = Query("asc"),
):
    """Leases attributed to one prefix: MAC, vendor, hostname, option 82, first/last seen, linked device, AP."""
    row = await _get_prefix(db, prefix_id)
    return await _leases(db, [row.id], skip, limit, search, vendor_class, include_inactive, ap_device_id, sort, order)


@router.get("/sites/{site_name:path}/history", response_model=HistoryResponse)
async def get_kea_site_history(
    site_name: str, db: DB, current_user: CurrentUser, range: HistoryRange = Query("24h"),
):
    """Active leases over time summed across a site's leaf prefixes."""
    rows = await _site_rows(db, site_name)
    return await _history(db, [r.id for r in rows if not r.is_container], range)


@router.get("/sites/{site_name:path}/leases", response_model=KeaLeaseList)
async def list_kea_site_leases(
    site_name: str,
    db: DB,
    current_user: CurrentUser,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=MAX_LEASE_PAGE),
    search: str | None = Query(None, max_length=100),
    vendor_class: str | None = Query(None, pattern="^(mikrotik|known|randomized|unknown)$"),
    include_inactive: bool = Query(False),
    ap_device_id: int | None = Query(None, description="Only clients last seen on this access point"),
    sort: LeaseSort | None = Query(None),
    order: Literal["asc", "desc"] = Query("asc"),
):
    """Leases across all of a site's prefixes (parents included, so nothing is hidden)."""
    rows = await _site_rows(db, site_name)
    return await _leases(db, [r.id for r in rows], skip, limit, search, vendor_class, include_inactive, ap_device_id, sort, order)


@router.get("/sites/{site_name:path}", response_model=KeaSiteDetail)
async def get_kea_site(site_name: str, db: DB, current_user: CurrentUser):
    """
    A site's CGNAT prefixes with their totals, vendor breakdown and churn. Keyed by the NetBox
    site name because many NetBox sites have no rosctl site row yet.
    """
    rows = await _site_rows(db, site_name)
    leaf_ids = [r.id for r in rows if not r.is_container]
    return KeaSiteDetail(
        site_name=rows[0].site_name or site_name,
        site_id=next((r.site_id for r in rows if r.site_id), None),
        summary=_summary(rows),
        prefixes=[_prefix_response(r) for r in rows],
        vendors=await _vendor_breakdown(db, leaf_ids),
        churn=await _churn(db, leaf_ids),
        history_since=await _history_since(db, leaf_ids),
    )
