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

    # Determine which channel to compare against based on major version
    major_version = current.split(".")[0] if current else "7"

    if major_version == "6":
        # Compare against long-term for v6
        if versions.long_term:
            update_available = compare_versions(current, versions.long_term.version)
            return FirmwareCheckResponse(
                update_available=update_available,
                current_version=current,
                latest_version=versions.long_term.version,
                channel="long-term",
                link=versions.long_term.link,
            )
    else:
        # Compare against stable for v7+
        if versions.stable:
            update_available = compare_versions(current, versions.stable.version)
            return FirmwareCheckResponse(
                update_available=update_available,
                current_version=current,
                latest_version=versions.stable.version,
                channel="stable",
                link=versions.stable.link,
            )

    return FirmwareCheckResponse(
        update_available=False,
        current_version=current,
    )
