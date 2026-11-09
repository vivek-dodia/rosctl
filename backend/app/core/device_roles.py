"""
Normalized device roles.

``Device.device_role`` keeps the raw role name from NetBox ("Access Point").
``Device.role`` is the normalized slug the UI keys behaviour on (which view a
device opens in, which sections apply). ``Device.role_source`` records where
the value came from so an operator's manual choice is never overwritten by
inference or a NetBox sync.
"""
import re

ROLES: tuple[str, ...] = ("router", "switch", "ap", "cpe", "other")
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


def map_netbox_role(netbox_role: str | None) -> str | None:
    """Map a free-text NetBox role name to a normalized role. None when unknown."""
    if not netbox_role:
        return None
    lowered = netbox_role.lower()
    if lowered in ROLES:
        return lowered
    if lowered == "ap":
        return "ap"
    for needle, role in _NETBOX_PATTERNS:
        if needle in lowered:
            return role
    return None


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
        result = await session.execute(select(Device).where(Device.role.is_(None)))
        updated = 0
        for device in result.scalars().all():
            mapped = map_netbox_role(device.device_role)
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
