"""Uplink throughput over time for a switch or router, from the collector in ``core/uplink_traffic.py``."""
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser
from app.api.devices import display_role_filter
from app.core.kea_client import normalize_mac
from app.core.netbox_scheduler import get_setting_value
from app.core.uplink_traffic import DEFAULT_INTERVAL_MINUTES
from app.models import Device
from app.models.kea_lease import KeaLeaseRecord
from app.models.kea_prefix import KeaPrefix
from app.models.poe_sample import PoeSample
from app.models.uplink_traffic import UplinkTrafficSample

router = APIRouter()

TrafficRange = Literal["24h", "7d", "30d"]
# range → (window seconds, bucket seconds): at most ~360 points per chart
TRAFFIC_RANGES: dict[str, tuple[int, int]] = {
    "24h": (24 * 3600, 5 * 60),
    "7d": (7 * 24 * 3600, 30 * 60),
    "30d": (30 * 24 * 3600, 2 * 3600),
}


class UplinkTrafficPoint(BaseModel):
    t: datetime
    rx_bps: int           # average over the bucket; rx on the uplink = download
    tx_bps: int
    rx_peak_bps: int      # highest single sample in the bucket
    tx_peak_bps: int


class UplinkTrafficResponse(BaseModel):
    range: str
    bucket_seconds: int
    since: datetime
    first_sample_at: datetime | None = None   # when collection started; None = no samples yet
    interface: str | None = None              # the uplink at the latest sample
    points: list[UplinkTrafficPoint] = []
    rx_bytes: int = 0                         # carried within the range
    tx_bytes: int = 0
    rx_peak_bps: int | None = None
    tx_peak_bps: int | None = None


def total_bytes(bps_seconds: int | float | None) -> int:
    """Bytes from a sum of (bits per second × seconds)."""
    return int((bps_seconds or 0) // 8)


@router.get("/devices/{device_id}/uplink-traffic", response_model=UplinkTrafficResponse)
async def get_uplink_traffic(
    device_id: int, db: DB, current_user: CurrentUser, range: TrafficRange = Query("24h"),
):
    """Download and upload rate of the device's uplink over time."""
    if (await db.execute(select(Device.id).where(Device.id == device_id))).scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    window, step = TRAFFIC_RANGES[range]
    since = datetime.now(timezone.utc) - timedelta(seconds=window)
    sample = UplinkTrafficSample

    first = (await db.execute(select(func.min(sample.sampled_at)).where(sample.device_id == device_id))).scalar_one_or_none()
    interface = (await db.execute(
        select(sample.interface).where(sample.device_id == device_id).order_by(sample.sampled_at.desc()).limit(1)
    )).scalar_one_or_none()

    measured = (sample.device_id == device_id) & (sample.sampled_at >= since) & sample.rx_bps.isnot(None)
    bucket = func.to_timestamp(func.floor(func.extract("epoch", sample.sampled_at) / step) * step).label("bucket")
    rows = (await db.execute(
        select(bucket, func.avg(sample.rx_bps), func.avg(sample.tx_bps), func.max(sample.rx_bps), func.max(sample.tx_bps))
        .where(measured).group_by(bucket).order_by(bucket)
    )).all()
    totals = (await db.execute(
        select(func.sum(sample.rx_bps * sample.seconds), func.sum(sample.tx_bps * sample.seconds),
               func.max(sample.rx_bps), func.max(sample.tx_bps)).where(measured)
    )).one()

    return UplinkTrafficResponse(
        range=range, bucket_seconds=step, since=since, first_sample_at=first, interface=interface,
        points=[
            UplinkTrafficPoint(t=t, rx_bps=int(rx or 0), tx_bps=int(tx or 0), rx_peak_bps=int(rx_peak or 0), tx_peak_bps=int(tx_peak or 0))
            for t, rx, tx, rx_peak, tx_peak in rows
        ],
        rx_bytes=total_bytes(totals[0]), tx_bytes=total_bytes(totals[1]),
        rx_peak_bps=int(totals[2]) if totals[2] is not None else None,
        tx_peak_bps=int(totals[3]) if totals[3] is not None else None,
    )


# --- Fleet figures for the dashboard's role view -------------------------------------------------

UPLINK_ROLES = ("router", "switch")
LIVE_SAMPLE_MAX_AGE = timedelta(minutes=20)


class BusiestUplink(BaseModel):
    device_id: int
    name: str
    bytes: int            # carried on its uplink, both directions, within the window


class UplinkFleetStats(BaseModel):
    """Uplink traffic and DHCP clients across the routers or switches in a dashboard scope."""
    kind: Literal["router", "switch"] | None = None   # what the scope is made of (the majority)
    device_count: int = 0                 # routers and switches in scope
    reporting: int = 0                    # of those, how many have a measured sample in the last 20 minutes
    rx_bps_now: int = 0                   # sum of their uplinks at the latest sample; rx = download
    tx_bps_now: int = 0
    rx_peak_24h: int | None = None        # highest sum of the uplinks in one collection interval
    tx_peak_24h: int | None = None
    rx_peak_7d: int | None = None
    tx_peak_7d: int | None = None
    busiest_24h: BusiestUplink | None = None
    busiest_7d: BusiestUplink | None = None
    clients: int = 0                      # switches: active leases relayed through them (option 82);
                                          # routers: active leases in the prefixes of their sites
    client_ports: int | None = None       # switches: distinct relay ports those leases are on
    client_sites: int | None = None       # routers: sites that have a router in scope
    collecting_since: datetime | None = None


def majority_kind(roles: list[str | None]) -> str | None:
    """'router' or 'switch', whichever the scope has more of (a tie reads as switches)."""
    routers, switches = roles.count("router"), roles.count("switch")
    if not routers and not switches:
        return None
    return "router" if routers > switches else "switch"


def relay_macs(devices) -> set[str]:
    """Every MAC a device can appear under as an option 82 remote-id, upper-case colon separated."""
    return {
        mac
        for d in devices
        for mac in (normalize_mac(m) for m in list(d.interface_macs or []) + [d.mac_address])
        if mac
    }


@router.get("/uplink-traffic/fleet-stats", response_model=UplinkFleetStats)
async def get_uplink_fleet_stats(
    db: DB, current_user: CurrentUser,
    role: str | None = Query(None, max_length=100, description="Dashboard role filter (display role); omitted = every router and switch"),
):
    """
    How much traffic the routers or switches in scope carry on their uplinks (now, the peak, and
    the busiest device over 24 hours and 7 days) and how many DHCP clients sit behind them.

    The traffic figures add the uplinks up, so traffic that crosses two devices in scope (an
    access switch and the aggregation switch above it) is counted on both.
    """
    now = datetime.now(timezone.utc)
    query = select(Device.id, Device.role, Device.site_id, Device.mac_address, Device.interface_macs).where(Device.role.in_(UPLINK_ROLES))
    scope = role.strip() if role else ""
    if scope and scope.lower() != "all":
        query = query.where(display_role_filter(scope))
    devices = (await db.execute(query)).all()
    kind = majority_kind([d.role for d in devices])
    if kind is None:
        return UplinkFleetStats()
    device_ids = [d.id for d in devices]
    sample = UplinkTrafficSample
    measured = sample.device_id.in_(device_ids) & sample.rx_bps.isnot(None)

    # Now: each device's newest recent measured sample
    newest = (
        select(sample.device_id, func.max(sample.sampled_at).label("at"))
        .where(measured, sample.sampled_at >= now - LIVE_SAMPLE_MAX_AGE)
        .group_by(sample.device_id)
        .subquery()
    )
    reporting, rx_now, tx_now = (await db.execute(
        select(func.count(), func.coalesce(func.sum(sample.rx_bps), 0), func.coalesce(func.sum(sample.tx_bps), 0))
        .join(newest, (sample.device_id == newest.c.device_id) & (sample.sampled_at == newest.c.at))
    )).one()

    # Peak: the devices are read together once per interval, so add them up per interval and take
    # the highest total (not the sum of each device's own peak, which never happened at one time)
    try:
        interval = max(1, int(await get_setting_value(db, "uplink_traffic_interval", str(DEFAULT_INTERVAL_MINUTES)))) * 60
    except (TypeError, ValueError):
        interval = DEFAULT_INTERVAL_MINUTES * 60

    async def peak_since(since: datetime) -> tuple[int | None, int | None]:
        bucket = func.floor(func.extract("epoch", sample.sampled_at) / interval).label("bucket")
        per_device = (
            select(bucket, sample.device_id, func.avg(sample.rx_bps).label("rx"), func.avg(sample.tx_bps).label("tx"))
            .where(measured, sample.sampled_at >= since)
            .group_by(bucket, sample.device_id)
            .subquery()
        )
        per_bucket = (
            select(func.sum(per_device.c.rx).label("rx"), func.sum(per_device.c.tx).label("tx"))
            .group_by(per_device.c.bucket)
            .subquery()
        )
        rx, tx = (await db.execute(select(func.max(per_bucket.c.rx), func.max(per_bucket.c.tx)))).one()
        return (int(rx) if rx is not None else None, int(tx) if tx is not None else None)

    async def busiest_since(since: datetime) -> BusiestUplink | None:
        carried = func.sum((sample.rx_bps + sample.tx_bps) * sample.seconds)
        row = (await db.execute(
            select(sample.device_id, func.coalesce(Device.identity, Device.name, Device.host), carried)
            .join(Device, Device.id == sample.device_id)
            .where(measured, sample.sampled_at >= since)
            .group_by(sample.device_id, Device.identity, Device.name, Device.host)
            .order_by(carried.desc().nulls_last(), sample.device_id)
            .limit(1)
        )).first()
        if row is None or not row[2]:
            return None
        return BusiestUplink(device_id=row[0], name=row[1] or f"device {row[0]}", bytes=total_bytes(row[2]))

    # DHCP clients behind the scope
    active = KeaLeaseRecord.active.is_(True)
    clients, client_ports, client_sites = 0, None, None
    if kind == "switch":
        macs = sorted(relay_macs([d for d in devices if d.role == "switch"]))
        if macs:
            via = active & func.upper(KeaLeaseRecord.remote_id).in_(macs)
            clients = (await db.execute(select(func.count()).select_from(KeaLeaseRecord).where(via))).scalar_one()
            client_ports = (await db.execute(
                select(func.count()).select_from(
                    select(KeaLeaseRecord.remote_id, KeaLeaseRecord.circuit_id)
                    .where(via, KeaLeaseRecord.circuit_id.isnot(None)).distinct().subquery()
                )
            )).scalar_one()
        else:
            client_ports = 0
    else:
        site_ids = sorted({d.site_id for d in devices if d.role == "router" and d.site_id is not None})
        client_sites = len(site_ids)
        if site_ids:
            prefixes = select(KeaPrefix.id).where(KeaPrefix.site_id.in_(site_ids))
            clients = (await db.execute(
                select(func.count()).select_from(KeaLeaseRecord).where(active, KeaLeaseRecord.prefix_id.in_(prefixes))
            )).scalar_one()

    day, week = now - timedelta(hours=24), now - timedelta(days=7)
    rx_24h, tx_24h = await peak_since(day)
    rx_7d, tx_7d = await peak_since(week)
    collecting_since = (await db.execute(
        select(func.min(sample.sampled_at)).where(sample.device_id.in_(device_ids))
    )).scalar_one_or_none()
    return UplinkFleetStats(
        kind=kind, device_count=len(device_ids), reporting=int(reporting or 0),
        rx_bps_now=int(rx_now or 0), tx_bps_now=int(tx_now or 0),
        rx_peak_24h=rx_24h, tx_peak_24h=tx_24h, rx_peak_7d=rx_7d, tx_peak_7d=tx_7d,
        busiest_24h=await busiest_since(day), busiest_7d=await busiest_since(week),
        clients=int(clients or 0), client_ports=client_ports, client_sites=client_sites,
        collecting_since=collecting_since,
    )


class PoeDevice(BaseModel):
    device_id: int
    name: str
    watts: float
    ports_fault: int = 0


class PoeFleetStats(BaseModel):
    """PoE across the switches in scope, for the dashboard. All zero when none of them has PoE."""
    device_count: int = 0            # devices that have reported PoE-out ports
    reporting: int = 0               # of those, how many have a recent reading
    watts_now: float = 0.0
    watts_peak_24h: float | None = None
    watts_peak_7d: float | None = None
    ports: int = 0                   # PoE-out ports on the reporting devices
    ports_powered: int = 0
    ports_fault: int = 0
    highest: PoeDevice | None = None        # drawing the most right now
    faulted: list[PoeDevice] = []           # devices with a port in fault, worst first (at most 5)


@router.get("/poe/fleet-stats", response_model=PoeFleetStats)
async def get_poe_fleet_stats(
    db: DB, current_user: CurrentUser,
    role: str | None = Query(None, max_length=100, description="Dashboard role filter (display role); omitted = every device"),
):
    """
    PoE power the devices in scope deliver now and at their peak, how many ports are powered, and
    which devices have a port in fault. Power is what the powered ports draw, added up.
    """
    now = datetime.now(timezone.utc)
    sample = PoeSample
    query = (
        select(Device.id, func.coalesce(Device.identity, Device.name, Device.host))
        .where(Device.id.in_(select(sample.device_id).where(sample.sampled_at >= now - timedelta(days=7))))
    )
    scope = role.strip() if role else ""
    if scope and scope.lower() != "all":
        query = query.where(display_role_filter(scope))
    names = dict((await db.execute(query)).all())
    if not names:
        return PoeFleetStats()
    in_scope = sample.device_id.in_(names)

    newest = (
        select(sample.device_id, func.max(sample.sampled_at).label("at"))
        .where(in_scope, sample.sampled_at >= now - LIVE_SAMPLE_MAX_AGE)
        .group_by(sample.device_id)
        .subquery()
    )
    latest = (await db.execute(
        select(sample.device_id, sample.watts, sample.ports, sample.ports_powered, sample.ports_fault)
        .join(newest, (sample.device_id == newest.c.device_id) & (sample.sampled_at == newest.c.at))
    )).all()

    def device(row) -> PoeDevice:
        return PoeDevice(device_id=row.device_id, name=names[row.device_id] or f"device {row.device_id}",
                         watts=round(row.watts, 1), ports_fault=row.ports_fault)

    try:
        interval = max(1, int(await get_setting_value(db, "uplink_traffic_interval", str(DEFAULT_INTERVAL_MINUTES)))) * 60
    except (TypeError, ValueError):
        interval = DEFAULT_INTERVAL_MINUTES * 60

    async def peak_since(since: datetime) -> float | None:
        # The devices are read together once per interval: add them up per interval, take the highest
        bucket = func.floor(func.extract("epoch", sample.sampled_at) / interval).label("bucket")
        per_device = (
            select(bucket, sample.device_id, func.avg(sample.watts).label("watts"))
            .where(in_scope, sample.sampled_at >= since)
            .group_by(bucket, sample.device_id)
            .subquery()
        )
        per_bucket = select(func.sum(per_device.c.watts).label("watts")).group_by(per_device.c.bucket).subquery()
        peak = (await db.execute(select(func.max(per_bucket.c.watts)))).scalar()
        return round(float(peak), 1) if peak is not None else None

    top = max(latest, key=lambda row: row.watts, default=None)
    faulted = sorted((row for row in latest if row.ports_fault > 0), key=lambda row: (-row.ports_fault, names[row.device_id] or ""))
    return PoeFleetStats(
        device_count=len(names),
        reporting=len(latest),
        watts_now=round(sum(row.watts for row in latest), 1),
        watts_peak_24h=await peak_since(now - timedelta(hours=24)),
        watts_peak_7d=await peak_since(now - timedelta(days=7)),
        ports=sum(row.ports for row in latest),
        ports_powered=sum(row.ports_powered for row in latest),
        ports_fault=sum(row.ports_fault for row in latest),
        highest=device(top) if top is not None and top.watts > 0 else None,
        faulted=[device(row) for row in faulted[:5]],
    )
