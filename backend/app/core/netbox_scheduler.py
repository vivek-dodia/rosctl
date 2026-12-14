"""Background scheduler for NetBox device synchronization."""
import asyncio
import logging
from datetime import datetime, timezone

from sqlalchemy import select

from app.database import async_session_maker
from app.models import PendingDevice, Device
from app.core.netbox_client import NetBoxClient
from app.core.device_roles import load_role_overrides, map_netbox_role
from app.core.security import decrypt_credential
from app.core.system_logger import system_logger

logger = logging.getLogger(__name__)

# Default sync interval in minutes
DEFAULT_SYNC_INTERVAL = 30


async def get_setting_value(session, key: str, default: str = "") -> str:
    """Get a setting value from the database."""
    from app.models import SystemSettings
    result = await session.execute(
        select(SystemSettings).where(SystemSettings.key == key)
    )
    setting = result.scalar_one_or_none()
    return setting.value if setting else default


def apply_netbox_device(adopted, nb, role_overrides: dict[str, str]) -> bool:
    """
    Make an adopted device follow its NetBox entry: role name, lifecycle status, NetBox id, and the
    normalized role (unless an operator set that by hand). Returns True when anything changed.
    """
    changed = False
    if adopted.netbox_id != nb.id:
        adopted.netbox_id = nb.id
        changed = True
    if adopted.device_role != nb.role:
        adopted.device_role = nb.role
        changed = True
    if adopted.netbox_status != nb.status:
        adopted.netbox_status = nb.status
        changed = True
    # Checked on every sync (not only when the role text changes) so devices adopted before roles
    # existed, or classified from their board, converge to the NetBox role.
    if adopted.role_source != "manual":
        mapped = map_netbox_role(nb.role, role_overrides)
        if mapped and (adopted.role != mapped or adopted.role_source != "netbox"):
            adopted.role = mapped
            adopted.role_source = "netbox"
            changed = True
    return changed


def device_name_keys(device) -> set[str]:
    """Lower-cased names a rosctl device could be known by in NetBox (identity first, then name)."""
    return {v.strip().lower() for v in (getattr(device, "identity", None), getattr(device, "name", None)) if v and v.strip()}


def match_device_by_name(device, by_name: dict):
    """The NetBox device whose name equals the rosctl identity (preferred) or name, case-insensitively."""
    for candidate in (getattr(device, "identity", None), getattr(device, "name", None)):
        if candidate and candidate.strip().lower() in by_name:
            return by_name[candidate.strip().lower()]
    return None


async def set_setting_value(session, key: str, value: str) -> None:
    """Upsert a setting value (does not commit; the caller owns the transaction)."""
    from app.models import SystemSettings
    result = await session.execute(
        select(SystemSettings).where(SystemSettings.key == key)
    )
    setting = result.scalar_one_or_none()
    if setting:
        setting.value = value
    else:
        session.add(SystemSettings(key=key, value=value))


class NetBoxScheduler:
    """Background scheduler for periodic NetBox device sync."""

    def __init__(self):
        self._task: asyncio.Task | None = None
        self._running = False
        self._last_sync: datetime | None = None

    async def start(self):
        """Start the background sync loop."""
        if self._running:
            logger.warning("NetBox scheduler already running")
            return

        self._running = True
        self._task = asyncio.create_task(self._run_loop())
        logger.info("NetBox scheduler started")

    async def stop(self):
        """Stop the sync loop."""
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        logger.info("NetBox scheduler stopped")

    async def _run_loop(self):
        """Main loop - runs sync at configured interval."""
        # Initial delay to let the app fully start
        await asyncio.sleep(30)

        while self._running:
            try:
                # Check if NetBox is enabled
                async with async_session_maker() as session:
                    enabled = await get_setting_value(session, "netbox_enabled", "false")
                    if enabled != "true":
                        # NetBox not enabled, sleep and check again
                        await asyncio.sleep(60)
                        continue

                    # Get sync interval
                    interval_str = await get_setting_value(
                        session, "netbox_sync_interval", str(DEFAULT_SYNC_INTERVAL)
                    )
                    try:
                        interval_minutes = int(interval_str)
                    except ValueError:
                        interval_minutes = DEFAULT_SYNC_INTERVAL

                # Perform sync
                await self.sync_now()

                # Sleep for the configured interval
                await asyncio.sleep(interval_minutes * 60)

            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.exception(f"NetBox sync error: {e}")
                # Sleep before retrying on error
                await asyncio.sleep(60)

    async def sync_now(self) -> dict:
        """Perform an immediate sync with NetBox.

        Returns:
            dict with sync results (created, updated, removed counts)
        """
        result = {
            "success": False,
            "message": "",
            "created": 0,
            "linked": 0,  # hand-added devices matched to a NetBox entry by name this run
            "updated": 0,
            "unchanged": 0,
            "total": 0,
        }

        try:
            async with async_session_maker() as session:
                # Check if enabled
                enabled = await get_setting_value(session, "netbox_enabled", "false")
                if enabled != "true":
                    result["message"] = "NetBox integration is not enabled"
                    return result

                # Get NetBox configuration
                netbox_url = await get_setting_value(session, "netbox_url", "")
                netbox_token_encrypted = await get_setting_value(session, "netbox_token", "")

                if not netbox_url or not netbox_token_encrypted:
                    result["message"] = "NetBox URL or token not configured"
                    return result

                # Decrypt token
                netbox_token = decrypt_credential(netbox_token_encrypted)

                # Get filters
                status_filter = await get_setting_value(session, "netbox_status_filter", "active")
                platform_filter = await get_setting_value(session, "netbox_platform_filter", "")

                # Create client and fetch devices
                client = NetBoxClient(netbox_url, netbox_token)
                devices = await client.fetch_devices(
                    status_filter=status_filter if status_filter else None,
                    platform_filter=platform_filter if platform_filter else None,
                )

                result["total"] = len(devices)

                # Get existing pending NetBox devices by netbox_id
                existing_result = await session.execute(
                    select(PendingDevice).where(PendingDevice.source == "netbox")
                )
                existing_devices = {d.netbox_id: d for d in existing_result.scalars().all()}

                # Get already-adopted devices by netbox_id
                adopted_result = await session.execute(
                    select(Device).where(Device.netbox_id.isnot(None))
                )
                adopted_devices = {d.netbox_id: d for d in adopted_result.scalars().all()}
                adopted_netbox_ids = set(adopted_devices.keys())

                # Track which netbox_ids we've seen (for removal detection if needed)
                seen_netbox_ids = set()
                role_overrides = await load_role_overrides(session)  # Settings → NetBox → Role mapping

                for device in devices:
                    seen_netbox_ids.add(device.id)

                    # Already adopted: keep role name, status and normalized role following NetBox
                    if device.id in adopted_netbox_ids:
                        adopted = adopted_devices[device.id]
                        changed = apply_netbox_device(adopted, device, role_overrides)
                        if changed:
                            result["updated"] += 1
                        else:
                            result["unchanged"] += 1
                        continue

                    if device.id in existing_devices:
                        # Update existing device
                        pending = existing_devices[device.id]
                        changed = False

                        if pending.identity != device.name:
                            pending.identity = device.name
                            changed = True
                        if pending.board != device.device_type:
                            pending.board = device.device_type
                            changed = True
                        # Only take NetBox's address when it has one; DHCP-addressed devices
                        # (access points) get their IP from the Kea sync and must keep it.
                        payload_ip_source = (pending.payload or {}).get("ip_source")
                        if device.primary_ip and pending.ip_address != device.primary_ip:
                            pending.ip_address = device.primary_ip
                            # NetBox now owns the address; stop the Kea sync from re-resolving it
                            pending.payload = {**(pending.payload or {}), "ip_source": "netbox"}
                            changed = True
                        elif not device.primary_ip and pending.ip_address and payload_ip_source == "netbox":
                            # NetBox removed the primary IP it had given us; drop the stale address
                            # (Kea-supplied addresses are left alone and keep following the lease)
                            pending.ip_address = None
                            pending.payload = {k: v for k, v in (pending.payload or {}).items() if k != "ip_source"}
                            changed = True
                        if pending.netbox_site_name != device.site_name:
                            pending.netbox_site_name = device.site_name
                            changed = True
                        if pending.netbox_location != device.location_name:
                            pending.netbox_location = device.location_name
                            changed = True
                        if pending.platform != device.platform:
                            pending.platform = device.platform
                            changed = True
                        if pending.device_role != device.role:
                            pending.device_role = device.role
                            changed = True
                        if pending.netbox_url != device.url:
                            pending.netbox_url = device.url
                            changed = True
                        # NetBox status travels with the pending row so the Kea sync can restrict
                        # address resolution to active devices regardless of the import filter.
                        if (pending.payload or {}).get("netbox_status") != device.status:
                            pending.payload = {**(pending.payload or {}), "netbox_status": device.status}
                            changed = True

                        if changed:
                            pending.last_seen = datetime.now(timezone.utc)
                            result["updated"] += 1
                        else:
                            result["unchanged"] += 1

                    else:
                        # Create new pending device
                        # Use netbox_id as serial for uniqueness (prefixed to avoid collision with real serials)
                        serial = f"netbox_{device.id}"

                        pending = PendingDevice(
                            serial=serial,
                            enrollment_key="netbox_import",
                            org_id="default",
                            source="netbox",
                            identity=device.name,
                            board=device.device_type,
                            netbox_id=device.id,
                            netbox_url=device.url,
                            ip_address=device.primary_ip,
                            platform=device.platform,
                            netbox_site_name=device.site_name,
                            netbox_location=device.location_name,
                            device_role=device.role,
                            payload={"netbox_status": device.status},
                        )
                        session.add(pending)
                        result["created"] += 1

                # ---- Adopted devices the filtered fetch did not cover ----
                # The status/platform filters decide what gets *imported*; an adopted device must keep
                # following NetBox even when it is decommissioning or has no platform set (otherwise it
                # keeps the role name it had on adoption day — e.g. "Switch" after the role was renamed
                # "Access Switch"). Devices adopted by hand are linked to their NetBox entry by name.
                uncovered = [d for nb_id, d in adopted_devices.items() if nb_id not in seen_netbox_ids]
                if uncovered:
                    for nb in await client.fetch_devices_by_ids([d.netbox_id for d in uncovered]):
                        adopted = adopted_devices.get(nb.id)
                        if adopted is not None and apply_netbox_device(adopted, nb, role_overrides):
                            result["updated"] += 1
                unlinked = list((await session.execute(select(Device).where(Device.netbox_id.is_(None)))).scalars().all())
                if unlinked:
                    names = sorted({key for d in unlinked for key in device_name_keys(d)})
                    by_name = {nb.name.strip().lower(): nb for nb in await client.fetch_devices_by_names(names) if nb.name}
                    for d in unlinked:
                        nb = match_device_by_name(d, by_name)
                        if nb is None or nb.id in adopted_devices:
                            continue  # no NetBox entry with that name, or the entry is already another device
                        apply_netbox_device(d, nb, role_overrides)
                        adopted_devices[nb.id] = d
                        adopted_netbox_ids.add(nb.id)  # its pending twin (if any) is cleaned up below
                        result["linked"] += 1

                # Clean up any pending devices that have already been adopted
                from sqlalchemy import delete
                cleanup_result = await session.execute(
                    delete(PendingDevice).where(
                        PendingDevice.netbox_id.in_(adopted_netbox_ids)
                    )
                )
                cleaned_up = cleanup_result.rowcount

                await session.commit()

                # Units (NetBox tenants). Its own commit: a problem here must not undo the device sync
                try:
                    from app.core.units_sync import sync_units
                    units = await sync_units(session, client)
                    await session.commit()
                    if units is not None:
                        result["units"] = units
                except Exception:  # noqa: BLE001
                    await session.rollback()
                    logger.exception("Unit sync failed")

                self._last_sync = datetime.now(timezone.utc)
                result["success"] = True
                result["cleaned_up"] = cleaned_up
                result["message"] = f"Synced {result['total']} devices: {result['created']} new, {result['updated']} updated, {cleaned_up} cleaned up"
                if result["linked"]:
                    result["message"] += f", {result['linked']} linked to NetBox by name"

                # Log sync result
                await system_logger.info(
                    category="netbox",
                    message=f"NetBox sync completed: {result['message']}",
                    details={
                        "total": result["total"],
                        "created": result["created"],
                        "updated": result["updated"],
                        "unchanged": result["unchanged"],
                        "cleaned_up": cleaned_up,
                    },
                )

                logger.info(f"NetBox sync: {result['message']}")

        except Exception as e:
            logger.exception("NetBox sync failed")
            result["message"] = f"Sync failed: {str(e)}"
            await system_logger.error(
                category="netbox",
                message=f"NetBox sync failed: {str(e)}",
            )

        return result

    @property
    def last_sync(self) -> datetime | None:
        """Get the timestamp of the last successful sync."""
        return self._last_sync


# Singleton instance
netbox_scheduler = NetBoxScheduler()
