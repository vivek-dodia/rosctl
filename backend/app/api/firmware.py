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


# How many minor releases a device may trail the long-term release before it is flagged.
# Long-term is the baseline a production fleet is expected to track; one minor behind it
# (7.23.x when long-term is 7.24.y) is routine and not worth a warning.
ALLOWED_MINOR_LAG = 1


def update_target(current: str, stable: str | None, long_term: str | None) -> tuple[str | None, str | None]:
    """(version, channel) a device is measured against: long-term, else stable when the feed has none."""
    if long_term:
        return long_term, "long-term"
    if stable:
        return stable, "stable"
    return None, None


def is_outdated(current: str, target: str | None, allowed_minor_lag: int = ALLOWED_MINOR_LAG) -> bool:
    """True when `current` trails `target` by more than the allowed number of minor releases.

    Patch releases are ignored: with a lag of 1 and a 7.24.6 target, 7.24.0 and 7.23.2 are
    fine, 7.22.x is outdated. An older major version is always outdated. An unparseable
    version is never flagged, because a warning nobody can act on is noise.
    """
    if not current or not target:
        return False
    cur, tgt = parse_version(current), parse_version(target)
    if cur == (0, 0, 0) or tgt == (0, 0, 0) or len(cur) < 2 or len(tgt) < 2:
        return False
    if cur[0] != tgt[0]:
        return cur[0] < tgt[0]
    return cur[1] < tgt[1] - allowed_minor_lag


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


@router.post("/check", response_model=FirmwareCheckResponse)
async def check_firmware_update(
    request: FirmwareCheckRequest,
    current_user: User = Depends(get_current_user),
):
    """Check if a firmware update is available for a given version."""
    versions = await fetch_latest_versions()
    current = clean_version(request.current_version)

    # Measured against long-term, with ALLOWED_MINOR_LAG minor releases of slack
    target, channel = update_target(
        current,
        versions.stable.version if versions.stable else None,
        versions.long_term.version if versions.long_term else None,
    )
    if target:
        release = versions.long_term if channel == "long-term" else versions.stable
        return FirmwareCheckResponse(
            update_available=is_outdated(current, target),
            current_version=current,
            latest_version=target,
            channel=channel,
            link=release.link if release else None,
        )

    return FirmwareCheckResponse(
        update_available=False,
        current_version=current,
    )
