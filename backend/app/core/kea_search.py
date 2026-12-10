"""Parsing of the lease search box on the Kea DHCP Leases pages (pure; the SQL lives in ``api.kea``).

A query is split on whitespace and every part has to match (AND). A part is either free text,
matched against a lease's MAC, IP, hostname, vendor, option 82 data, prefix, site, VLAN and the
names of the devices involved, or one of three keywords with a number: ``pon 3``, ``onu 10``,
``vlan 1055`` (also ``pon3``, ``pon:3``, ``pon=3``).
"""
import ipaddress
import re
from dataclasses import dataclass

_KEYWORDS = ("pon", "onu", "vlan")
_KEYWORD_JOINED = re.compile(r"^(pon|onu|vlan)[:=#]?(\d+)$", re.IGNORECASE)
_HEX_GROUPS = re.compile(r"^[0-9a-f]+(?:[:.\-][0-9a-f]+)*$", re.IGNORECASE)
_MAC_HEX_DIGITS = 12


@dataclass(frozen=True)
class LeaseSearch:
    terms: tuple[str, ...] = ()  # free text, each must match somewhere
    pon: int | None = None       # OLT PON port, from the option 82 circuit-id
    onu: int | None = None       # ONU id on that PON port
    vlan: int | None = None      # VLAN id, from the circuit-id (port:vlan) or the prefix's VLAN

    @property
    def is_empty(self) -> bool:
        return not self.terms and self.pon is None and self.onu is None and self.vlan is None


def parse_lease_search(query: str | None) -> LeaseSearch:
    """'OLT02 pon 3 onu:7' → terms ('OLT02',), pon 3, onu 7."""
    tokens = (query or "").split()
    terms: list[str] = []
    numbers: dict[str, int] = {}
    i = 0
    while i < len(tokens):
        token = tokens[i]
        joined = _KEYWORD_JOINED.match(token)
        if joined:
            numbers[joined.group(1).lower()] = int(joined.group(2))
        elif token.lower() in _KEYWORDS and i + 1 < len(tokens) and tokens[i + 1].isdigit():
            numbers[token.lower()] = int(tokens[i + 1])
            i += 1
        else:
            terms.append(token)
        i += 1
    return LeaseSearch(terms=tuple(terms), pon=numbers.get("pon"), onu=numbers.get("onu"), vlan=numbers.get("vlan"))


def mac_fragment(term: str) -> str | None:
    """
    A part of a MAC address in any common notation, as upper-case colon-separated octets, or None
    when the term cannot be one: 'aabb', 'AA:BB', 'aa-bb', 'aabb.cc' → 'AA:BB' / 'AA:BB:CC'.

    Unseparated digits are read as whole octets from the left ('aabbc' → 'AA:BB:C'); a separated
    term keeps its own grouping ('a:bb' → 'A:BB'). Dots are only accepted in the Cisco form
    (groups of four), so an IPv4 address is never mistaken for a MAC.
    """
    text = term.strip(":-.")
    if not text or not _HEX_GROUPS.match(text):
        return None
    groups = re.split(r"[:.\-]", text)
    if "." in text and any(len(g) != 4 for g in groups[:-1]):
        return None
    if len(groups) > 1 and all(len(g) <= 2 for g in groups):
        octets = groups
    else:
        digits = "".join(groups)
        octets = [digits[i:i + 2] for i in range(0, len(digits), 2)]
    if sum(len(o) for o in octets) < 2 or sum(len(o) for o in octets) > _MAC_HEX_DIGITS or len(octets) > 6:
        return None
    return ":".join(octets).upper()


def cidr_network(term: str) -> str | None:
    """'100.64.36.0/24' → the same network, normalised; None for anything that is not IPv4 CIDR."""
    if "/" not in term:
        return None
    try:
        return str(ipaddress.IPv4Network(term, strict=False))
    except ValueError:
        return None


def like_pattern(term: str) -> str:
    """Substring pattern for ILIKE with ``escape='\\\\'``: % and _ in the term are literal."""
    return "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
