"""MAC address vendor lookup using local IEEE OUI database."""
import os
import re
import logging
from pathlib import Path
from typing import Optional
import httpx

logger = logging.getLogger(__name__)

# Path to store the OUI database
DATA_DIR = Path(__file__).parent.parent / "data"
OUI_FILE = DATA_DIR / "oui.txt"
OUI_URL = "https://standards-oui.ieee.org/oui/oui.txt"

# In-memory cache of OUI mappings
_oui_cache: dict[str, str] = {}
_loaded = False


def normalize_mac(mac: str) -> str:
    """Normalize MAC address to uppercase hex without separators."""
    # Remove common separators and convert to uppercase
    return re.sub(r'[:\-\.]', '', mac.upper())


def get_oui_prefix(mac: str) -> str:
    """Extract the OUI prefix (first 6 hex chars) from a MAC address."""
    normalized = normalize_mac(mac)
    return normalized[:6] if len(normalized) >= 6 else ""


def parse_oui_line(line: str) -> Optional[tuple[str, str]]:
    """Parse a line from the OUI file.

    Format: XX-XX-XX   (hex)    Vendor Name
    """
    # Match lines like "00-00-00   (hex)\t\tXEROX CORPORATION"
    match = re.match(r'^([0-9A-F]{2}-[0-9A-F]{2}-[0-9A-F]{2})\s+\(hex\)\s+(.+)$', line.strip())
    if match:
        oui = match.group(1).replace('-', '')
        vendor = match.group(2).strip()
        return oui, vendor
    return None


def load_oui_database() -> bool:
    """Load the OUI database from file into memory."""
    global _oui_cache, _loaded

    if _loaded:
        return True

    if not OUI_FILE.exists():
        logger.warning(f"OUI database not found at {OUI_FILE}")
        return False

    try:
        with open(OUI_FILE, 'r', encoding='utf-8', errors='ignore') as f:
            for line in f:
                result = parse_oui_line(line)
                if result:
                    oui, vendor = result
                    _oui_cache[oui] = vendor

        _loaded = True
        logger.info(f"Loaded {len(_oui_cache)} OUI entries")
        return True
    except Exception as e:
        logger.error(f"Failed to load OUI database: {e}")
        return False


async def download_oui_database() -> bool:
    """Download the latest OUI database from IEEE."""
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)

        logger.info(f"Downloading OUI database from {OUI_URL}")
        headers = {"User-Agent": "Mozilla/5.0 (compatible; rosctl/1.0)"}
        async with httpx.AsyncClient(timeout=60.0, headers=headers) as client:
            response = await client.get(OUI_URL)
            response.raise_for_status()

            with open(OUI_FILE, 'wb') as f:
                f.write(response.content)

        logger.info(f"OUI database downloaded to {OUI_FILE}")

        # Reload the database
        global _loaded
        _loaded = False
        _oui_cache.clear()

        return load_oui_database()
    except Exception as e:
        logger.error(f"Failed to download OUI database: {e}")
        return False


def lookup_vendor(mac: str) -> Optional[str]:
    """Look up the vendor for a MAC address.

    Args:
        mac: MAC address in any common format (AA:BB:CC:DD:EE:FF, AA-BB-CC-DD-EE-FF, etc.)

    Returns:
        Vendor name or None if not found
    """
    if not _loaded:
        load_oui_database()

    oui = get_oui_prefix(mac)
    if not oui:
        return None

    return _oui_cache.get(oui)


# Vendor classes used by the Kea lease table and breakdowns
VENDOR_CLASS_MIKROTIK = "mikrotik"      # MikroTik / RouterBOARD OUI — on a CGNAT pool, almost certainly a CPE
VENDOR_CLASS_KNOWN = "known"            # any other IEEE-registered vendor
VENDOR_CLASS_RANDOMIZED = "randomized"  # locally administered MAC (phone/laptop privacy address); no vendor possible
VENDOR_CLASS_UNKNOWN = "unknown"        # globally unique but not in the OUI database


def is_locally_administered(mac: str) -> bool:
    """True when the U/L bit of the first octet is set — randomized/private MACs, VMs, some CPEs."""
    normalized = normalize_mac(mac)
    if len(normalized) < 2:
        return False
    try:
        return bool(int(normalized[:2], 16) & 0x02)
    except ValueError:
        return False


def classify_mac(mac: str) -> tuple[Optional[str], str]:
    """Return (vendor name or None, vendor class) for a MAC address."""
    vendor = lookup_vendor(mac)
    if vendor:
        # The IEEE file spells the same company both "TP-Link Systems Inc" and "TP-Link Systems Inc.";
        # normalise so breakdowns do not split one vendor into two rows
        vendor = vendor.strip().rstrip(".").strip()
        lowered = vendor.lower()
        if "mikrotik" in lowered or "routerboard" in lowered:
            return vendor, VENDOR_CLASS_MIKROTIK
        return vendor, VENDOR_CLASS_KNOWN
    if is_locally_administered(mac):
        return None, VENDOR_CLASS_RANDOMIZED
    return None, VENDOR_CLASS_UNKNOWN


def lookup_vendors_batch(macs: list[str]) -> dict[str, Optional[str]]:
    """Look up vendors for multiple MAC addresses.

    Args:
        macs: List of MAC addresses

    Returns:
        Dict mapping MAC addresses to vendor names (or None)
    """
    if not _loaded:
        load_oui_database()

    result = {}
    for mac in macs:
        oui = get_oui_prefix(mac)
        result[mac] = _oui_cache.get(oui) if oui else None

    return result


def get_database_stats() -> dict:
    """Get statistics about the OUI database."""
    if not _loaded:
        load_oui_database()

    return {
        "loaded": _loaded,
        "entries": len(_oui_cache),
        "file_exists": OUI_FILE.exists(),
        "file_path": str(OUI_FILE),
    }
