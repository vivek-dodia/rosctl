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
from sqlalchemy import Integer, and_, case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import DB, CurrentUser, require_admin
from app.api.enrollment import adopt_pending
from app.core.kea_scheduler import (
    CAPACITY_CRITICAL_PCT, CAPACITY_WARN_PCT, DEFAULT_SYNC_INTERVAL, ROLE_LABELS,
    SETTING_LAST_ERROR, SETTING_LAST_FAILURE, SETTING_LAST_SUCCESS,
    ap_hostname_pattern, find_misplaced_leases, misplaced_reason_for, pending_serial_for_mac, prefix_capacity,
    utilization_pct,
)
from app.core.netbox_scheduler import get_setting_value
from app.core.system_logger import system_logger
from app.models import Device, PendingDevice, User
from app.models.kea_lease import KeaLeaseRecord, KeaPrefixSample
from app.models.kea_prefix import KeaPrefix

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


async def _leases(
    db: AsyncSession,
    prefix_ids: list[int],
    skip: int,
    limit: int,
    search: str | None,
    vendor_class: str | None,
    include_inactive: bool,
) -> KeaLeaseList:
    if not prefix_ids:
        return KeaLeaseList(total=0, active=0, leases=[])
    conditions = [KeaLeaseRecord.prefix_id.in_(prefix_ids)]
    if not include_inactive:
        conditions.append(KeaLeaseRecord.active.is_(True))
    if vendor_class:
        conditions.append(KeaLeaseRecord.vendor_class == vendor_class)
    if search:
        term = f"%{search.strip()}%"
        conditions.append(or_(
            KeaLeaseRecord.mac.ilike(term),
            KeaLeaseRecord.ip_address.ilike(term),
            KeaLeaseRecord.hostname.ilike(term),
            KeaLeaseRecord.vendor.ilike(term),
            KeaLeaseRecord.circuit_id.ilike(term),
            KeaLeaseRecord.remote_id.ilike(term),
        ))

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
        )
        .outerjoin(KeaPrefix, KeaPrefix.id == KeaLeaseRecord.prefix_id)
        .outerjoin(Device, Device.id == KeaLeaseRecord.device_id)
        .where(*conditions)
        .order_by(KeaLeaseRecord.active.desc(), KeaLeaseRecord.last_seen.desc(), KeaLeaseRecord.ip_address)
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
        )
        for lease, prefix, site_name, dev_name, dev_identity, dev_host, serial, source in rows
    ]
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
):
    """Leases attributed to one prefix: MAC, vendor, hostname, option 82, first/last seen, linked device."""
    row = await _get_prefix(db, prefix_id)
    return await _leases(db, [row.id], skip, limit, search, vendor_class, include_inactive)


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
):
    """Leases across all of a site's prefixes (parents included, so nothing is hidden)."""
    rows = await _site_rows(db, site_name)
    return await _leases(db, [r.id for r in rows], skip, limit, search, vendor_class, include_inactive)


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
