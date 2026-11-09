"""Kea DHCP read API: per-site CGNAT prefix lease usage for the "Kea DHCP Leases" page."""
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.models.kea_prefix import KeaPrefix

router = APIRouter()


class KeaPrefixResponse(BaseModel):
    id: int
    netbox_prefix_id: int
    prefix: str
    site_name: str | None
    site_id: int | None
    role_slug: str | None
    status: str | None
    description: str | None
    total_addresses: int
    active_leases: int
    mikrotik_leases: int
    utilization: float  # percent of usable addresses leased
    last_synced_at: datetime | None

    model_config = {"from_attributes": True}


class KeaPrefixSummary(BaseModel):
    prefixes: int
    sites: int
    sites_with_leases: int
    total_addresses: int
    active_leases: int
    mikrotik_leases: int
    utilization: float
    last_synced_at: datetime | None


class KeaPrefixesResponse(BaseModel):
    summary: KeaPrefixSummary
    prefixes: list[KeaPrefixResponse]


def _pct(part: int, whole: int) -> float:
    return round(part / whole * 100, 1) if whole > 0 else 0.0


@router.get("/prefixes", response_model=KeaPrefixesResponse)
async def list_kea_prefixes(db: DB, current_user: CurrentUser):
    """
    Lease usage per NetBox CGNAT prefix, as measured by the last Kea sync.

    Sites that are not on DHCP yet appear with zero leases, so the page is useful while
    sites migrate. Rows are ordered by site then prefix.
    """
    rows = (await db.execute(
        select(KeaPrefix).order_by(KeaPrefix.site_name.nulls_last(), KeaPrefix.prefix)
    )).scalars().all()

    prefixes = [
        KeaPrefixResponse(
            id=r.id,
            netbox_prefix_id=r.netbox_prefix_id,
            prefix=r.prefix,
            site_name=r.site_name,
            site_id=r.site_id,
            role_slug=r.role_slug,
            status=r.status,
            description=r.description,
            total_addresses=r.total_addresses,
            active_leases=r.active_leases,
            mikrotik_leases=r.mikrotik_leases,
            utilization=_pct(r.active_leases, r.total_addresses),
            last_synced_at=r.last_synced_at,
        )
        for r in rows
    ]

    site_names = {r.site_name for r in rows if r.site_name}
    sites_with_leases = {r.site_name for r in rows if r.site_name and r.active_leases > 0}
    total_addresses = sum(r.total_addresses for r in rows)
    active = sum(r.active_leases for r in rows)
    synced = [r.last_synced_at for r in rows if r.last_synced_at]

    return KeaPrefixesResponse(
        summary=KeaPrefixSummary(
            prefixes=len(rows),
            sites=len(site_names),
            sites_with_leases=len(sites_with_leases),
            total_addresses=total_addresses,
            active_leases=active,
            mikrotik_leases=sum(r.mikrotik_leases for r in rows),
            utilization=_pct(active, total_addresses),
            last_synced_at=max(synced) if synced else None,
        ),
        prefixes=prefixes,
    )
