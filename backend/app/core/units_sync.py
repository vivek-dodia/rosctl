"""Copy the units NetBox describes into rosctl (see ``core/units.py`` for the NetBox layout)."""
import logging
from datetime import datetime, timezone

from sqlalchemy import select

from app.core.netbox_client import NetBoxClient
from app.core.units import PlannedUnit, plan_units
from app.models.site import Site
from app.models.unit import Unit

logger = logging.getLogger(__name__)


async def fetch_planned_units(client: NetBoxClient) -> list[PlannedUnit] | None:
    """What NetBox says the units are, or None when NetBox could not be read in full."""
    groups = await client.fetch_rows("/api/tenancy/tenant-groups/")
    if groups is None or not groups:
        return [] if groups == [] else None
    tenants = await client.fetch_rows("/api/tenancy/tenants/")
    sites = await client.fetch_rows("/api/dcim/sites/")
    locations = await client.fetch_rows("/api/dcim/locations/")
    if tenants is None or sites is None or locations is None:
        return None
    return plan_units(groups, sites, locations, tenants)


async def apply_units(session, planned: list[PlannedUnit]) -> dict:
    """
    Make the units table match `planned`: add new units, update changed ones, mark the ones no
    longer in NetBox as removed (and bring them back if they reappear). A site rosctl does not
    have yet is created by name, as adopting a device does. A site with no description takes
    the NetBox site's (the property's name); one a person wrote is left alone. The caller commits.
    """
    result = {"units": len(planned), "created": 0, "updated": 0, "removed": 0, "sites_created": 0}
    sites = {site.name: site for site in (await session.execute(select(Site))).scalars().all()}
    for name in sorted({p.site_name for p in planned} - set(sites)):
        site = Site(name=name)
        session.add(site)
        sites[name] = site
        result["sites_created"] += 1
    if result["sites_created"]:
        await session.flush()
    for name, title in {p.site_name: p.site_title for p in planned if p.site_title}.items():
        if not (sites[name].description or "").strip():
            sites[name].description = title[:500]

    existing = {unit.netbox_tenant_id: unit for unit in (await session.execute(select(Unit))).scalars().all()}
    now = datetime.now(timezone.utc)
    for p in planned:
        values = dict(
            site_id=sites[p.site_name].id, name=p.name[:100], unit=p.unit[:100], description=(p.description or None) and p.description[:255],
            group_name=p.group_name[:100], building_code=p.building_code[:50], building_name=(p.building_name or None) and p.building_name[:255],
        )
        unit = existing.get(p.netbox_tenant_id)
        if unit is None:
            session.add(Unit(netbox_tenant_id=p.netbox_tenant_id, **values))
            result["created"] += 1
            continue
        changed = unit.removed_at is not None
        unit.removed_at = None
        for key, value in values.items():
            if getattr(unit, key) != value:
                setattr(unit, key, value)
                changed = True
        result["updated"] += changed
    seen = {p.netbox_tenant_id for p in planned}
    for tenant_id, unit in existing.items():
        if tenant_id not in seen and unit.removed_at is None:
            unit.removed_at = now
            result["removed"] += 1
    return result


async def sync_units(session, client: NetBoxClient) -> dict | None:
    """Fetch and apply. None (and nothing changed) when NetBox could not be read in full, so a
    failed request never marks every unit as removed."""
    planned = await fetch_planned_units(client)
    if planned is None:
        logger.warning("Unit sync skipped: NetBox could not be read in full")
        return None
    return await apply_units(session, planned)
