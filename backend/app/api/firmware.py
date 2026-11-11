"""
Firmware API - checks for latest RouterOS versions.
"""
import asyncio
import logging
import re
import defusedxml.ElementTree as ET  # Use defusedxml to prevent XXE attacks
from datetime import datetime, timedelta
from typing import Optional

import httpx
from fastapi import APIRouter, Depends

from app.api.deps import DB
from pydantic import BaseModel

from app.models import User
from app.api.deps import get_current_user

router = APIRouter()
logger = logging.getLogger(__name__)

# MikroTik RSS feed URL
MIKROTIK_RSS_URL = "https://cdn.mikrotik.com/routeros/latest-stable-and-long-term.rss"

# Cache settings
CACHE_TTL = timedelta(hours=1)


class FirmwareVersion(BaseModel):
    version: str
    release_date: str
    channel: str  # "stable" or "long-term"
    link: str


class FirmwareVersionsResponse(BaseModel):
    stable: Optional[FirmwareVersion] = None
    long_term: Optional[FirmwareVersion] = None
    cached_at: Optional[str] = None


# In-memory cache
_cache: Optional[FirmwareVersionsResponse] = None
_cache_time: Optional[datetime] = None
_cache_lock = asyncio.Lock()


def clean_version(version_str: str) -> str:
    """Clean version string by removing extra text like '(stable)' or '(long-term)'."""
    if not version_str:
        return ""
    # Remove common suffixes like "(stable)", "(long-term)", "(testing)", "(development)"
    # Match version number pattern (e.g., 7.14.2)
    match = re.match(r'^(\d+\.\d+(?:\.\d+)?)', version_str.strip())
    return match.group(1) if match else version_str.strip()


def parse_version(version_str: str) -> tuple:
    """Parse version string into comparable tuple."""
    try:
        # Clean the version first
        cleaned = clean_version(version_str)
        # Handle versions like "7.20.6" or "6.49.18"
        parts = cleaned.split(".")
        return tuple(int(p) for p in parts)
    except (ValueError, AttributeError):
        return (0, 0, 0)


def compare_versions(current: str, latest: str) -> bool:
    """Return True if current version is older than latest."""
    return parse_version(current) < parse_version(latest)


# A device needs an update only when it runs something older than the fleet's minimum
# acceptable release (the `firmware_min_version` setting). Being behind the newest build is
# normal and not worth a warning; being below the floor is.
MIN_VERSION_SETTING = "firmware_min_version"
DEFAULT_MIN_VERSION = "7.20"
_MIN_VERSION_PATTERN = re.compile(r"^\d+\.\d+(?:\.\d+)?$")


def valid_min_version(value: str | None) -> bool:
    """A minimum is "major.minor" or "major.minor.patch"."""
    return bool(value) and bool(_MIN_VERSION_PATTERN.match(value.strip()))


async def load_min_version(db) -> str:
    """The configured minimum release, falling back to the default when unset or malformed."""
    from app.core.netbox_scheduler import get_setting_value

    value = (await get_setting_value(db, MIN_VERSION_SETTING, DEFAULT_MIN_VERSION) or "").strip()
    return value if valid_min_version(value) else DEFAULT_MIN_VERSION


def update_target(current: str, stable: str | None, long_term: str | None) -> tuple[str | None, str | None]:
    """(version, channel) a device is measured against: long-term, else stable when the feed has none."""
    if long_term:
        return long_term, "long-term"
    if stable:
        return stable, "stable"
    return None, None


def is_outdated(current: str, minimum: str | None = DEFAULT_MIN_VERSION) -> bool:
    """True when `current` is older than the minimum acceptable release.

    A "major.minor" minimum ignores patch releases: with 7.20, every 7.20.x passes and 7.19.6
    does not. A "major.minor.patch" minimum is compared exactly. An unparseable version is
    never flagged, because a warning nobody can act on is noise.
    """
    if not current or not valid_min_version(minimum):
        return False
    cur, floor = parse_version(current), parse_version(minimum)
    if cur == (0, 0, 0) or len(cur) < 2:
        return False
    width = len(floor)
    padded = (cur + (0, 0, 0))[:width]
    return padded < floor


async def fetch_latest_versions() -> FirmwareVersionsResponse:
    """Fetch latest versions from MikroTik RSS feed."""
    global _cache, _cache_time

    async with _cache_lock:
        # Check if cache is still valid
        if _cache and _cache_time and datetime.now() - _cache_time < CACHE_TTL:
            return _cache

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(MIKROTIK_RSS_URL)
                response.raise_for_status()

            # Parse RSS XML
            root = ET.fromstring(response.text)

            stable: Optional[FirmwareVersion] = None
            long_term: Optional[FirmwareVersion] = None

            # Find all items in the RSS feed
            for item in root.findall(".//item"):
                title_elem = item.find("title")
                link_elem = item.find("link")
                pub_date_elem = item.find("pubDate")

                if title_elem is None or title_elem.text is None:
                    continue

                title = title_elem.text
                link = link_elem.text if link_elem is not None and link_elem.text else ""
                pub_date = pub_date_elem.text if pub_date_elem is not None and pub_date_elem.text else ""

                # Parse title like "RouterOS 7.20.6 [stable]" or "RouterOS 6.49.18 [long-term]"
                title_lower = title.lower()
                if "[stable]" in title_lower:
                    # Extract version number using regex
                    version_match = re.search(r'routeros\s+(\d+\.\d+(?:\.\d+)?)', title_lower)
                    version = version_match.group(1) if version_match else ""
                    if version:
                        stable = FirmwareVersion(
                            version=version,
                            release_date=pub_date,
                            channel="stable",
                            link=link,
                        )
                elif "[long-term]" in title_lower:
                    # Extract version number using regex
                    version_match = re.search(r'routeros\s+(\d+\.\d+(?:\.\d+)?)', title_lower)
                    version = version_match.group(1) if version_match else ""
                    if version:
                        long_term = FirmwareVersion(
                            version=version,
                            release_date=pub_date,
                            channel="long-term",
                            link=link,
                        )

            _cache = FirmwareVersionsResponse(
                stable=stable,
                long_term=long_term,
                cached_at=datetime.now().isoformat(),
            )
            _cache_time = datetime.now()

            logger.info(f"Fetched firmware versions: stable={stable.version if stable else None}, long_term={long_term.version if long_term else None}")
            return _cache

        except Exception as e:
            logger.error(f"Failed to fetch firmware versions: {e}")
            # Return cached data if available, even if stale
            if _cache:
                return _cache
            return FirmwareVersionsResponse()


@router.get("", response_model=FirmwareVersionsResponse)
async def get_latest_firmware(
    current_user: User = Depends(get_current_user),
):
    """Get latest RouterOS firmware versions."""
    return await fetch_latest_versions()


class FirmwareCheckRequest(BaseModel):
    current_version: str


class FirmwareCheckResponse(BaseModel):
    update_available: bool
    current_version: str
    latest_version: Optional[str] = None
    channel: Optional[str] = None
    link: Optional[str] = None
    minimum_version: Optional[str] = None  # the floor `update_available` was judged against


@router.post("/check", response_model=FirmwareCheckResponse)
async def check_firmware_update(
    request: FirmwareCheckRequest,
    db: DB,
    current_user: User = Depends(get_current_user),
):
    """Whether a version is below the fleet's minimum release, and what to upgrade to."""
    versions = await fetch_latest_versions()
    current = clean_version(request.current_version)
    minimum = await load_min_version(db)

    # Flagged only below the minimum; the suggested target is long-term (stable without one)
    target, channel = update_target(
        current,
        versions.stable.version if versions.stable else None,
        versions.long_term.version if versions.long_term else None,
    )
    if target:
        release = versions.long_term if channel == "long-term" else versions.stable
        return FirmwareCheckResponse(
            update_available=is_outdated(current, minimum),
            minimum_version=minimum,
            current_version=current,
            latest_version=target,
            channel=channel,
            link=release.link if release else None,
        )

    # No feed data: still judge against the floor, there is just no version to suggest
    return FirmwareCheckResponse(
        update_available=is_outdated(current, minimum),
        current_version=current,
        minimum_version=minimum,
    )
