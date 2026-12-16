"""
Sites API - manages site-based grouping for devices.
"""
from fastapi import APIRouter, HTTPException, status, Request
from datetime import datetime, timedelta, timezone

from sqlalchemy import case, select, func

from app.api.deps import DB, CurrentAdmin, CurrentUser
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.models.site import Site
from app.models.unit import Unit
from app.api.devices import IN_SERVICE, is_in_service
from app.core.kea_scheduler import prefix_capacity, utilization_pct
from app.models.device import Device
from app.models.kea_prefix import KeaPrefix
from app.models.uplink_traffic import UplinkTrafficSample
from app.schemas.site import (
    SiteCreate,
    SiteUpdate,
    SiteResponse,
    SiteListResponse,
    SiteDevice,
    SiteOverview,
    SitePrefix,
    SiteUplink,
)

# An uplink reading older than this is not "now"
UPLINK_MAX_AGE = timedelta(minutes=20)
ROLE_ORDER = {"router": 0, "switch": 1, "ap": 2, "oob": 3, "cpe": 4}

router = APIRouter()


def site_to_response(
    site: Site, device_count: int = 0, router: tuple[int, str | None] | None = None, online: int = 0, offline: int = 0,
) -> SiteResponse:
    """Convert a Site model to SiteResponse with device_count and the site's router (id, name)."""
    return SiteResponse(
        id=site.id,
        name=site.name,
        description=site.description,
        location=site.location,
        device_count=device_count,
        online_count=online,
        offline_count=offline,
        router_device_id=router[0] if router else None,
        router_device_name=router[1] if router else None,
        created_at=site.created_at,
        updated_at=site.updated_at,
    )


@router.get("", response_model=SiteListResponse)
async def list_sites(
    db: DB,
    current_user: CurrentUser,
):
    """List all sites with device counts."""
    # Query sites with device counts using a subquery
    # Online / offline only count devices in service, like the dashboard does
    device_count_subq = (
        select(
            Device.site_id,
            func.count(Device.id).label("count"),
            func.sum(case((IN_SERVICE & (Device.status == "online"), 1), else_=0)).label("online"),
            func.sum(case((IN_SERVICE & (Device.status == "offline"), 1), else_=0)).label("offline"),
        )
        .where(Device.site_id.isnot(None))
        .group_by(Device.site_id)
        .subquery()
    )

    query = (
        select(
            Site,
            func.coalesce(device_count_subq.c.count, 0).label("device_count"),
            func.coalesce(device_count_subq.c.online, 0),
            func.coalesce(device_count_subq.c.offline, 0),
        )
        .outerjoin(device_count_subq, Site.id == device_count_subq.c.site_id)
        .order_by(Site.name)
    )

    result = await db.execute(query)
    rows = result.all()

    # A site has one router; should there ever be more, the lowest id wins
    routers: dict[int, tuple[int, str | None]] = {}
    for site_id, device_id, name in (await db.execute(
        select(Device.site_id, Device.id, Device.name)
        .where(Device.site_id.isnot(None), Device.role == "router")
        .order_by(Device.id)
    )).all():
        routers.setdefault(site_id, (device_id, name))

    sites = [site_to_response(row[0], row[1], routers.get(row[0].id), int(row[2]), int(row[3])) for row in rows]

    return SiteListResponse(sites=sites, total=len(sites))


@router.post("", response_model=SiteResponse, status_code=status.HTTP_201_CREATED)
async def create_site(
    data: SiteCreate,
    db: DB,
    current_user: CurrentAdmin,
):
    """Create a new site. Requires admin role."""
    # Check if name already exists
    result = await db.execute(select(Site).where(Site.name == data.name))
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Site with name '{data.name}' already exists"
        )

    site = Site(
        name=data.name,
        description=data.description,
        location=data.location,
    )
    db.add(site)
    await db.commit()
    await db.refresh(site)

    return site_to_response(site, 0)


@router.get("/{site_id}", response_model=SiteResponse)
async def get_site(
    site_id: int,
    db: DB,
    current_user: CurrentUser,
):
    """Get a specific site with device count."""
    result = await db.execute(select(Site).where(Site.id == site_id))
    site = result.scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")

    # Get device count for this site
    count_result = await db.execute(
        select(func.count(Device.id)).where(Device.site_id == site_id)
    )
    device_count = count_result.scalar() or 0

    return site_to_response(site, device_count)


@router.get("/{site_id}/overview", response_model=SiteOverview)
async def get_site_overview(site_id: int, db: DB, current_user: CurrentUser):
    """One site at a glance: its devices and their state, its DHCP prefixes and leases, the router's uplink."""
    site = (await db.execute(select(Site).where(Site.id == site_id))).scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")

    rows = list((await db.execute(select(Device).where(Device.site_id == site_id))).scalars().all())
    rows.sort(key=lambda d: (ROLE_ORDER.get(d.role or "", 9), (d.identity or d.name or d.host or "").lower()))
    devices = [
        SiteDevice(
            id=d.id, name=d.identity or d.name or d.host or f"device {d.id}", host=d.host, status=d.status,
            in_service=is_in_service(d.netbox_status), role=d.role, device_role=d.device_role, board=d.board,
            version=d.version, last_seen=d.last_seen,
        )
        for d in rows
    ]
    in_service = [d for d in devices if d.in_service]
    router_device = next((d for d in rows if d.role == "router"), None)

    prefix_rows = (await db.execute(
        select(KeaPrefix).where(KeaPrefix.site_id == site_id).order_by(KeaPrefix.is_container, KeaPrefix.prefix)
    )).scalars().all()
    prefixes = [
        SitePrefix(
            id=p.id, prefix=p.prefix, vlan=p.vlan, is_container=p.is_container, active_leases=p.active_leases,
            capacity=prefix_capacity(p), utilization=utilization_pct(p.active_leases, prefix_capacity(p)),
        )
        for p in prefix_rows
    ]

    uplink = None
    if router_device is not None:
        sample = (await db.execute(
            select(UplinkTrafficSample)
            .where(
                UplinkTrafficSample.device_id == router_device.id,
                UplinkTrafficSample.rx_bps.isnot(None),
                UplinkTrafficSample.sampled_at >= datetime.now(timezone.utc) - UPLINK_MAX_AGE,
            )
            .order_by(UplinkTrafficSample.sampled_at.desc())
            .limit(1)
        )).scalar_one_or_none()
        if sample is not None:
            uplink = SiteUplink(
                device_id=router_device.id, interface=sample.interface, rx_bps=sample.rx_bps or 0,
                tx_bps=sample.tx_bps or 0, sampled_at=sample.sampled_at,
            )

    return SiteOverview(
        site=site_to_response(
            site, len(devices),
            (router_device.id, router_device.identity or router_device.name) if router_device else None,
            sum(1 for d in in_service if d.status == "online"),
            sum(1 for d in in_service if d.status == "offline"),
        ),
        devices=devices,
        prefixes=prefixes,
        active_leases=sum(p.active_leases for p in prefixes if not p.is_container),
        uplink=uplink,
    )


@router.put("/{site_id}", response_model=SiteResponse)
async def update_site(
    site_id: int,
    data: SiteUpdate,
    db: DB,
    current_user: CurrentAdmin,
):
    """Update a site. Requires admin role."""
    result = await db.execute(select(Site).where(Site.id == site_id))
    site = result.scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")

    # Check if new name conflicts with existing site
    if data.name and data.name != site.name:
        name_check = await db.execute(select(Site).where(Site.name == data.name))
        if name_check.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Site with name '{data.name}' already exists"
            )

    # Update fields
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(site, field, value)

    await db.commit()
    await db.refresh(site)

    # Get device count
    count_result = await db.execute(
        select(func.count(Device.id)).where(Device.site_id == site_id)
    )
    device_count = count_result.scalar() or 0

    return site_to_response(site, device_count)


@router.delete("/{site_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit(RATE_LIMITS["delete"])
async def delete_site(
    request: Request,
    site_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """
    Delete a site. Devices in this site will have site_id set to null. A site that has units is
    refused: deleting it would take its units and their saved contacts with it. Requires admin role.
    """
    result = await db.execute(select(Site).where(Site.id == site_id))
    site = result.scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")
    units = (await db.execute(select(func.count(Unit.id)).where(Unit.site_id == site_id))).scalar_one()
    if units:
        raise HTTPException(
            status_code=409,
            detail=f"This site has {units} customer unit{'' if units == 1 else 's'}; deleting it would delete them and their contacts. "
                   "Remove the units in NetBox first.",
        )

    await db.delete(site)
    await db.commit()
