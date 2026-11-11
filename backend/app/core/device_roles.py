"""
Normalized device roles.

``Device.device_role`` keeps the raw role name from NetBox ("Access Point").
``Device.role`` is the normalized slug the UI keys behaviour on (which view a
device opens in, which sections apply). ``Device.role_source`` records where
the value came from so an operator's manual choice is never overwritten by
inference or a NetBox sync.
"""
import json
import re

ROLES: tuple[str, ...] = ("router", "switch", "ap", "cpe", "oob", "other")
ROLE_SOURCES: tuple[str, ...] = ("manual", "netbox", "kea", "inferred")

# Sources that carry operator intent and must never be replaced by board inference.
# "kea" is here because a hostname like ...CPE07 says what the device is *for*,
# which a board name cannot (a hAP ax may be an AP in one site and a CPE in another).
AUTHORITATIVE_ROLE_SOURCES: tuple[str, ...] = ("manual", "netbox", "kea")

# Board-name patterns, checked in order. First match wins.
# Patterns are matched case-insensitively against /system/resource board-name
# (e.g. "cAP ax", "hAP ax^3", "CRS326-24G-2S+", "CCR2004-1G-12S+2XS", "CHR").
# `(?![a-z])` ends a prefix at anything that is not a letter, so "CRS326" and
# "CCR2004" match while "CRSX" would not. (`\b` fails between a letter and a digit.)
_END = r"(?![a-z])"
_BOARD_PATTERNS: tuple[tuple[str, str], ...] = (
    # Access points
    (rf"^(cAP|wAP|hAP|mAP|Audience){_END}", "ap"),
    # Wireless CPE / point-to-point radios
    (rf"^(SXTsq|SXT|LHG|LDF|DISC|SEXTANT|QRT|BaseBox|NetMetal|NetBox|Groove|Metal|Wire|Cube|LtAP|KNOT|Chateau){_END}", "cpe"),
    # Switches
    (rf"^(CRS|CSS|netPower|FiberBox){_END}", "switch"),
    # Routers
    (rf"^(CCR|RB|hEX|PowerBox|OmniTIK|RDS|CHR|x86){_END}|^L009", "router"),
)

# Substrings of NetBox role names (lower-cased), checked in order.
_NETBOX_PATTERNS: tuple[tuple[str, str], ...] = (
    # Out-of-band management boxes (e.g. "OOB-lte") get their own class: an LTE-centred Simple
    # view, and their metered link is sampled for monthly usage. Checked first so a name like
    # "OOB router" is not taken for a core router.
    ("oob", "oob"),
    ("out-of-band", "oob"),
    ("out of band", "oob"),
    ("access point", "ap"),
    ("access-point", "ap"),
    ("wireless ap", "ap"),
    ("cpe", "cpe"),
    ("customer", "cpe"),
    ("switch", "switch"),
    ("router", "router"),
    ("core", "router"),
    ("edge", "router"),
    ("gateway", "router"),
    ("firewall", "router"),
)


def infer_role_from_board(board: str | None) -> str | None:
    """Best-effort role from a RouterOS board name. None when unknown."""
    if not board:
        return None
    for pattern, role in _BOARD_PATTERNS:
        if re.search(pattern, board, re.IGNORECASE):
            return role
    return None


ROLE_MAP_SETTING = "netbox_role_map"  # JSON object: NetBox role name (any case) → rosctl role


def parse_role_overrides(raw: str | None) -> dict[str, str]:
    """Parse the netbox_role_map setting; invalid JSON or unknown roles are ignored, keys lower-cased."""
    if not raw or not raw.strip():
        return {}
    try:
        data = json.loads(raw)
    except ValueError:
        return {}
    if not isinstance(data, dict):
        return {}
    return {
        str(k).strip().lower(): str(v).strip().lower()
        for k, v in data.items()
        if str(k).strip() and str(v).strip().lower() in ROLES
    }


async def load_role_overrides(session) -> dict[str, str]:
    from app.core.netbox_scheduler import get_setting_value
    return parse_role_overrides(await get_setting_value(session, ROLE_MAP_SETTING, ""))


def map_netbox_role(netbox_role: str | None, overrides: dict[str, str] | None = None) -> str | None:
    """
    Map a free-text NetBox role name to a normalized role. None when unknown.

    An explicit override (Settings → NetBox → role mapping) wins; otherwise the name is matched
    against the built-in substrings. Overrides exist because role names are site-specific
    ("OOB-lte", "Roof Switch", …) and should not need a code change.
    """
    if not netbox_role:
        return None
    lowered = netbox_role.strip().lower()
    if overrides and lowered in overrides:
        return overrides[lowered]
    if lowered in ROLES:
        return lowered
    if lowered == "ap":
        return "ap"
    for needle, role in _NETBOX_PATTERNS:
        if needle in lowered:
            return role
    return None


async def remap_netbox_roles(session_maker) -> int:
    """
    Re-apply the NetBox role mapping to every device that has a NetBox role name and whose role
    was not set by hand. Run after the mapping (or the built-in patterns) change. Devices whose
    name maps to nothing fall back to board inference, as at adoption.
    """
    from sqlalchemy import select
    from app.models import Device

    async with session_maker() as session:
        overrides = await load_role_overrides(session)
        result = await session.execute(
            select(Device).where(Device.device_role.isnot(None), Device.role_source.is_distinct_from("manual"))
        )
        updated = 0
        for device in result.scalars().all():
            mapped = map_netbox_role(device.device_role, overrides)
            if mapped:
                if device.role != mapped or device.role_source != "netbox":
                    device.role, device.role_source = mapped, "netbox"
                    updated += 1
            elif device.role_source == "netbox":
                # The mapping that set this role no longer applies: let the board decide, else clear
                device.role, device.role_source = None, None
                apply_inferred_role(device)
                updated += 1
        if updated:
            await session.commit()
        return updated


async def backfill_roles(session_maker) -> int:
    """
    One-shot, idempotent classification of devices that have no role yet.

    Runs at startup so an existing fleet gets roles on first deploy of this
    feature; afterwards roles are maintained as NetBox syncs and board info is
    refreshed. Same precedence as everywhere else: a NetBox role name wins over
    board inference. Devices that match neither stay unassigned.
    Returns the number of devices updated.
    """
    from sqlalchemy import select
    from app.models import Device

    async with session_maker() as session:
        overrides = await load_role_overrides(session)
        result = await session.execute(select(Device).where(Device.role.is_(None)))
        updated = 0
        for device in result.scalars().all():
            mapped = map_netbox_role(device.device_role, overrides)
            if mapped:
                device.role = mapped
                device.role_source = "netbox"
                updated += 1
            elif apply_inferred_role(device):
                updated += 1
        if updated:
            await session.commit()
        return updated


def apply_inferred_role(device) -> bool:
    """
    Set ``device.role`` from its board name unless a manual or NetBox value exists.

    Returns True when the role was changed. Safe to call every time board info is
    refreshed; inference only ever fills gaps or updates an earlier inference.
    """
    if device.role_source in AUTHORITATIVE_ROLE_SOURCES:
        return False
    inferred = infer_role_from_board(getattr(device, "board", None))
    if inferred is None or inferred == device.role:
        return False
    device.role = inferred
    device.role_source = "inferred"
    return True
