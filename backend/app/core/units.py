"""Units of a site (apartments, suites) and the people reachable at them.

Units are kept in NetBox, one tenant per unit, in one tenant group per building:

    tenant group  000027.001                (custom field "building" → the building's location)
    tenant        000027.001.Unit101        (description: the unit's account name in Splynx)

and the site lists its groups in its "unit_groups" custom field. rosctl copies them
(``sync_units``) and keeps what NetBox should not hold next to them: who lives there and which
phone numbers call from there.

This module is the pure part: phone numbers, and working out site / building / unit from the
NetBox rows.
"""
import re
from dataclasses import dataclass


def normalize_phone(value: str | None) -> str | None:
    """Digits only, with the country code: a 10-digit number is taken as North American.

    "(954) 555-0142", "954.555.0142" and "+1 954 555 0142" all become "19545550142", which is
    also how the phone system reports callers. None when there are too few digits to be a number.
    """
    digits = re.sub(r"\D", "", value or "")
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) == 10:
        digits = "1" + digits
    return digits if 7 <= len(digits) <= 15 else None


def format_phone(digits: str | None) -> str | None:
    """A stored number for people to read: +1 (954) 555-0142 for North America, +digits otherwise."""
    if not digits:
        return None
    if len(digits) == 11 and digits.startswith("1"):
        return f"+1 ({digits[1:4]}) {digits[4:7]}-{digits[7:]}"
    return f"+{digits}"


@dataclass(frozen=True)
class PlannedUnit:
    netbox_tenant_id: int
    name: str                    # the tenant's name, e.g. 000027.001.Unit101
    unit: str                    # what people call it: 101
    description: str | None
    site_name: str
    group_name: str              # 000027.001
    building_code: str           # 001
    building_name: str | None    # the building's location name (its street address)
    site_title: str | None = None  # the NetBox site's description: the property's name ("Liberty Terrace")


def unit_label(tenant_name: str, group_name: str) -> str:
    """"101" from "000027.001.Unit101" in group "000027.001"; names that do not follow the
    scheme are kept whole."""
    label = tenant_name.strip()
    if label.lower().startswith(group_name.lower() + "."):
        label = label[len(group_name) + 1:]
    match = re.fullmatch(r"(?i)unit[\s_\-]*(.+)", label)
    return (match.group(1) if match else label).strip() or tenant_name.strip()


def plan_units(groups: list[dict], sites: list[dict], locations: list[dict], tenants: list[dict]) -> list[PlannedUnit]:
    """
    The units NetBox describes, from its raw tenant-group, site, location and tenant rows.

    A group's site is found, in order: through its "building" custom field (the location's
    site), through a site listing the group in "unit_groups", or from the group's name when it
    starts with a site's name and a dot. Tenants outside such a group are not units.
    """
    location_by_id = {loc["id"]: loc for loc in locations}
    site_names = {site["name"] for site in sites if site.get("name")}
    site_titles = {site["name"]: (site.get("description") or "").strip() or None for site in sites if site.get("name")}
    site_of_group: dict[int, str] = {}
    for site in sites:
        for group in (site.get("custom_fields") or {}).get("unit_groups") or []:
            if isinstance(group, dict) and group.get("id") is not None:
                site_of_group.setdefault(group["id"], site["name"])

    resolved: dict[int, tuple[str, str, str, str | None]] = {}   # group id → site, group name, code, building
    for group in groups:
        name = (group.get("name") or "").strip()
        building = (group.get("custom_fields") or {}).get("building")
        location = location_by_id.get(building["id"]) if isinstance(building, dict) else None
        site_name = ((location or {}).get("site") or {}).get("name") or site_of_group.get(group["id"])
        prefix, _, rest = name.partition(".")
        if site_name is None and rest and prefix in site_names:
            site_name = prefix
        if site_name is None:
            continue
        code = (location or {}).get("facility") or (rest if name.startswith(site_name + ".") else "") or ""
        resolved[group["id"]] = (site_name, name, code.strip(), (location or {}).get("name"))

    planned = []
    for tenant in tenants:
        group = tenant.get("group") or {}
        if group.get("id") not in resolved or not tenant.get("name"):
            continue
        site_name, group_name, code, building_name = resolved[group["id"]]
        planned.append(PlannedUnit(
            netbox_tenant_id=tenant["id"], name=tenant["name"].strip(), unit=unit_label(tenant["name"], group_name),
            description=(tenant.get("description") or "").strip() or None, site_name=site_name,
            group_name=group_name, building_code=code, building_name=building_name, site_title=site_titles.get(site_name),
        ))
    return planned


def unit_sort_key(building_code: str, unit: str) -> tuple:
    """Buildings in order, units numerically where they are numbers (2 before 10, 101 before 1001)."""
    return (building_code.lower(), 0 if unit.isdigit() else 1, int(unit) if unit.isdigit() else 0, unit.lower())


def account_key(text: str | None) -> str:
    """An account name reduced to what agents reliably type: letters and digits, lower-cased."""
    return re.sub(r"[^a-z0-9]", "", (text or "").lower())


def units_named_in(text: str | None, by_account: dict[str, int]) -> list[int]:
    """
    Units whose account name (the unit's description, e.g. "FedSunriseUnit101") is written in
    free text such as an agent's call note. `by_account` maps `account_key(description)` to a
    unit id. Whole words only, so "FedSunriseUnit10" does not find unit 101; a name split by a
    space or dash ("FedSunriseUnit 101") is found too.
    """
    words = [w.lower() for w in re.findall(r"[A-Za-z0-9]+", text or "")]
    found: list[int] = []
    for size in (1, 2, 3):
        for start in range(len(words) - size + 1):
            unit_id = by_account.get("".join(words[start:start + size]))
            if unit_id is not None and unit_id not in found:
                found.append(unit_id)
    return found


_ACCOUNT_LEAD = re.compile(r"(?:#\s*\d+\s+|issue\s*:\s*-?\s*)([A-Za-z][A-Za-z0-9]{4,60})(?![A-Za-z0-9])", re.IGNORECASE)
_ACCOUNT_UNIT = re.compile(r"(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,50}Unit[A-Za-z0-9]{1,10})(?![A-Za-z0-9])")
# "<Property>-<building>-<unit>": "Atlantis-7-074", "Sweetwater-B-005", "ForestHill-1-0101"
_ACCOUNT_HYPHENS = re.compile(r"(?<![A-Za-z0-9-])([A-Za-z][A-Za-z0-9]{2,40}-[A-Za-z0-9]{1,4}-\d{2,5}[A-Za-z]?)(?![A-Za-z0-9])")


def account_in_note(text: str | None) -> str | None:
    """
    The account an agent's note is about, as typed: the word after the ticket number or "Issue :"
    ("#5055 EssexUnit216 - No Internet", "Issue : - Savoy4Unit12K - ..."), or failing that any
    word shaped like "<Property>Unit<number>". A lead word only counts when it has a digit in it,
    so "#5055 Customer called" names nothing. Accounts written with hyphens
    ("Atlantis-7-074", with or without a "_125" service suffix) are found anywhere in the note.
    """
    if not text:
        return None
    hyphens = _ACCOUNT_HYPHENS.search(text)
    if hyphens:
        return hyphens.group(1)
    lead = _ACCOUNT_LEAD.search(text)
    if lead and any(ch.isdigit() for ch in lead.group(1)):
        return lead.group(1)
    unit = _ACCOUNT_UNIT.search(text)
    return unit.group(1) if unit else None


def account_property(account: str) -> str:
    """
    The property part of an account name: "EssexUnit216" → "Essex", "Savoy4Unit12K" → "Savoy4",
    and without "Unit" the name less its trailing unit number: "NYCHA1452SterlingPl1B" → "NYCHA1452SterlingPl".
    """
    if _ACCOUNT_HYPHENS.fullmatch(account):
        return account.split("-", 1)[0]
    # The last "unit" followed by a unit number; "CommunityCenter5" has no such part
    split = re.fullmatch(r"(.+)unit(?:\d[a-z0-9]{0,9}|[a-z0-9]{1,3})", account, flags=re.IGNORECASE)
    if split:
        return split.group(1)
    return re.sub(r"\d+[A-Za-z]?$", "", account) or account
