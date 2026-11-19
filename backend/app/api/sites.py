"""
Sites API - manages site-based grouping for devices.
"""
from fastapi import APIRouter, HTTPException, status, Request
from sqlalchemy import select, func

from app.api.deps import DB, CurrentAdmin, CurrentUser
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.models.site import Site
from app.models.device import Device
from app.schemas.site import (
    SiteCreate,
    SiteUpdate,
    SiteResponse,
    SiteListResponse,
)

router = APIRouter()


def site_to_response(site: Site, device_count: int = 0, router: tuple[int, str | None] | None = None) -> SiteResponse:
    """Convert a Site model to SiteResponse with device_count and the site's router (id, name)."""
    return SiteResponse(
        id=site.id,
        name=site.name,
        description=site.description,
        location=site.location,
        device_count=device_count,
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
    device_count_subq = (
        select(Device.site_id, func.count(Device.id).label("count"))
        .where(Device.site_id.isnot(None))
        .group_by(Device.site_id)
        .subquery()
    )

    query = (
        select(Site, func.coalesce(device_count_subq.c.count, 0).label("device_count"))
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

    sites = [site_to_response(row[0], row[1], routers.get(row[0].id)) for row in rows]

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
    """Delete a site. Devices in this site will have site_id set to null. Requires admin role."""
    result = await db.execute(select(Site).where(Site.id == site_id))
    site = result.scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")

    await db.delete(site)
    await db.commit()
