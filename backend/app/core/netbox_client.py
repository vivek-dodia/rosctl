"""NetBox API client for device synchronization."""
import ipaddress
import logging
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx

logger = logging.getLogger(__name__)


class SSRFValidationError(Exception):
    """Raised when a URL fails SSRF validation."""
    pass


def validate_url_for_ssrf(url: str) -> None:
    """
    Validate a URL to prevent SSRF attacks against cloud metadata endpoints.

    Blocks:
    - Cloud metadata endpoints (AWS, GCP, Azure, Alibaba)
    - Non-HTTP(S) schemes

    Allows:
    - All RFC1918 private IPs (10.x, 172.16-31.x, 192.168.x)
    - Public IPs
    - Localhost (for development)

    Raises:
        SSRFValidationError: If the URL is potentially dangerous
    """
    try:
        parsed = urlparse(url)

        # Only allow HTTP and HTTPS
        if parsed.scheme not in ("http", "https"):
            raise SSRFValidationError(f"Invalid URL scheme: {parsed.scheme}. Only HTTP(S) allowed.")

        hostname = parsed.hostname
        if not hostname:
            raise SSRFValidationError("Invalid URL: no hostname")

        # Check for cloud metadata endpoints only
        dangerous_hosts = {
            "metadata.google.internal",
            "169.254.169.254",  # AWS/GCP metadata
            "metadata.azure.com",
            "100.100.100.200",  # Alibaba Cloud metadata
        }

        if hostname.lower() in dangerous_hosts:
            raise SSRFValidationError(f"Blocked hostname: {hostname}")

        # Check if it's an IP and block link-local (metadata range)
        try:
            ip = ipaddress.ip_address(hostname)

            # Only block link-local (169.254.x.x) as it's used for cloud metadata
            if ip.is_link_local:
                raise SSRFValidationError(f"Link-local addresses are not allowed: {hostname}")

        except ValueError:
            # Not an IP address, it's a hostname - that's OK
            pass

    except SSRFValidationError:
        raise
    except Exception as e:
        raise SSRFValidationError(f"URL validation failed: {e}")


@dataclass
class NetBoxDevice:
    """Parsed device from NetBox API."""
    id: int
    name: str
    device_type: str | None
    primary_ip: str | None
    site_name: str | None
    location_name: str | None
    platform: str | None
    role: str | None
    status: str
    url: str


@dataclass
class NetBoxDeviceRole:
    """A device role as defined in NetBox (/api/dcim/device-roles/)."""
    id: int
    name: str
    slug: str
    device_count: int | None = None


@dataclass
class NetBoxPrefix:
    """A prefix from NetBox IPAM (/api/ipam/prefixes/)."""
    id: int
    prefix: str
    site_name: str | None
    role_slug: str | None
    status: str
    description: str | None
    vlan: str | None = None       # VLAN display, e.g. "000007.055.vlanCX (1055)"
    children: int = 0             # number of child prefixes in NetBox
    is_pool: bool = False

    @property
    def is_container(self) -> bool:
        return self.status == "container" or self.children > 0


@dataclass
class NetBoxTestResult:
    """Result of connection test."""
    success: bool
    message: str
    version: str | None = None


class NetBoxClient:
    """Client for interacting with NetBox API."""

    def __init__(self, url: str, token: str):
        """Initialize NetBox client.

        Args:
            url: NetBox base URL (e.g., https://netbox.example.com)
            token: NetBox API token

        Raises:
            SSRFValidationError: If the URL fails SSRF validation
        """
        # Validate URL to prevent SSRF attacks (blocks cloud metadata endpoints only)
        validate_url_for_ssrf(url)

        self.base_url = url.rstrip("/")
        self.token = token
        self.headers = {
            "Authorization": f"Token {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    async def test_connection(self) -> NetBoxTestResult:
        """Test connection to NetBox and verify credentials.

        Returns:
            NetBoxTestResult with success status and version info
        """
        try:
            async with httpx.AsyncClient(timeout=10.0, verify=True) as client:
                response = await client.get(
                    f"{self.base_url}/api/status/",
                    headers=self.headers,
                )

                if response.status_code == 200:
                    data = response.json()
                    version = data.get("netbox-version", "unknown")
                    return NetBoxTestResult(
                        success=True,
                        message=f"Connected to NetBox {version}",
                        version=version,
                    )
                elif response.status_code == 403:
                    return NetBoxTestResult(
                        success=False,
                        message="Invalid API token or insufficient permissions",
                    )
                elif response.status_code == 404:
                    return NetBoxTestResult(
                        success=False,
                        message="NetBox API endpoint not found. Check the URL.",
                    )
                else:
                    return NetBoxTestResult(
                        success=False,
                        message=f"Unexpected response: HTTP {response.status_code}",
                    )

        except httpx.ConnectError:
            return NetBoxTestResult(
                success=False,
                message="Could not connect to NetBox. Check the URL.",
            )
        except httpx.TimeoutException:
            return NetBoxTestResult(
                success=False,
                message="Connection timed out",
            )
        except Exception as e:
            logger.exception("NetBox connection test failed")
            return NetBoxTestResult(
                success=False,
                message=f"Connection failed: {str(e)}",
            )

    async def fetch_devices(
        self,
        status_filter: str | None = None,
        platform_filter: str | None = None,
    ) -> list[NetBoxDevice]:
        """Fetch devices from NetBox /dcim/devices/ endpoint.

        Args:
            status_filter: Comma-separated status slugs (e.g., "active,planned")
            platform_filter: Comma-separated platform slugs (e.g., "mikrotik,routeros")

        Returns:
            List of NetBoxDevice objects
        """
        devices: list[NetBoxDevice] = []

        try:
            async with httpx.AsyncClient(timeout=30.0, verify=True) as client:
                # Build query parameters
                params: dict[str, Any] = {
                    "limit": 100,  # Fetch in batches
                    "offset": 0,
                }

                if status_filter:
                    # NetBox expects status as repeated params or comma-separated
                    params["status"] = status_filter.split(",")

                if platform_filter:
                    params["platform"] = platform_filter.split(",")

                while True:
                    response = await client.get(
                        f"{self.base_url}/api/dcim/devices/",
                        headers=self.headers,
                        params=params,
                    )

                    if response.status_code != 200:
                        logger.error(f"NetBox API error: HTTP {response.status_code}")
                        break

                    data = response.json()
                    results = data.get("results", [])

                    for device_data in results:
                        device = self._parse_device(device_data)
                        if device:
                            devices.append(device)

                    # Check for more pages
                    if data.get("next"):
                        params["offset"] += params["limit"]
                    else:
                        break

                logger.info(f"Fetched {len(devices)} devices from NetBox")
                return devices

        except Exception as e:
            logger.exception("Failed to fetch devices from NetBox")
            return []

    async def fetch_device_roles(self) -> list[NetBoxDeviceRole]:
        """Fetch all device roles so the UI can offer exact role names (e.g. for the Kea match)."""
        return [
            NetBoxDeviceRole(id=r["id"], name=r["name"], slug=r.get("slug", ""), device_count=r.get("device_count"))
            for r in await self._fetch_paged("/api/dcim/device-roles/", {}, timeout=15.0)
            if r.get("id") and r.get("name")
        ]

    async def fetch_devices_by_ids(self, ids: list[int], batch: int = 50) -> list[NetBoxDevice]:
        """Devices by NetBox id, regardless of status or platform (for refreshing adopted devices)."""
        devices: list[NetBoxDevice] = []
        ids = sorted({int(i) for i in ids if i is not None})
        for start in range(0, len(ids), batch):
            for row in await self._fetch_paged("/api/dcim/devices/", {"id": ids[start:start + batch]}):
                device = self._parse_device(row)
                if device:
                    devices.append(device)
        return devices

    async def fetch_devices_by_names(self, names: list[str], batch: int = 50) -> list[NetBoxDevice]:
        """Devices by exact name, case-insensitively (``name__ie``), regardless of status or platform."""
        devices: list[NetBoxDevice] = []
        names = sorted({n.strip() for n in names if n and n.strip()})
        for start in range(0, len(names), batch):
            for row in await self._fetch_paged("/api/dcim/devices/", {"name__ie": names[start:start + batch]}):
                device = self._parse_device(row)
                if device:
                    devices.append(device)
        return devices

    async def _fetch_paged(self, path: str, params: dict[str, Any], timeout: float = 30.0) -> list[dict[str, Any]]:
        """Collect every result page of a NetBox list endpoint."""
        rows: list[dict[str, Any]] = []
        params = {"limit": 100, "offset": 0, **params}
        try:
            async with httpx.AsyncClient(timeout=timeout, verify=True) as client:
                while True:
                    response = await client.get(f"{self.base_url}{path}", headers=self.headers, params=params)
                    if response.status_code != 200:
                        logger.error(f"NetBox API error for {path}: HTTP {response.status_code}")
                        break
                    data = response.json()
                    rows.extend(data.get("results", []))
                    if data.get("next"):
                        params["offset"] += params["limit"]
                    else:
                        break
        except Exception:
            logger.exception(f"Failed to fetch {path} from NetBox")
        return rows

    async def fetch_rows(self, path: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]] | None:
        """Every row of a NetBox list endpoint as raw JSON, or None when any page failed
        (unlike `_fetch_paged`, which returns what it got so far)."""
        rows: list[dict[str, Any]] = []
        query = {"limit": 200, "offset": 0, **(params or {})}
        try:
            async with httpx.AsyncClient(timeout=30.0, verify=True) as client:
                while True:
                    response = await client.get(f"{self.base_url}{path}", headers=self.headers, params=query)
                    if response.status_code != 200:
                        logger.error(f"NetBox API error for {path}: HTTP {response.status_code}")
                        return None
                    data = response.json()
                    rows.extend(data.get("results", []))
                    if not data.get("next"):
                        return rows
                    query["offset"] += query["limit"]
        except Exception:
            logger.exception(f"Failed to fetch {path} from NetBox")
            return None

    async def fetch_prefix_roles(self) -> list[NetBoxDeviceRole]:
        """IPAM prefix/VLAN roles (/api/ipam/roles/); same shape as device roles for the UI."""
        return [
            NetBoxDeviceRole(id=r["id"], name=r["name"], slug=r.get("slug", ""), device_count=r.get("prefix_count"))
            for r in await self._fetch_paged("/api/ipam/roles/", {}, timeout=15.0)
            if r.get("id") and r.get("name")
        ]

    async def fetch_prefixes(self, role_slug: str) -> list[NetBoxPrefix]:
        """Prefixes carrying one IPAM role. Handles both the legacy `site` field and NetBox 4.2+ `scope`."""
        prefixes: list[NetBoxPrefix] = []
        for row in await self._fetch_paged("/api/ipam/prefixes/", {"role": role_slug}):
            try:
                site_name = None
                if row.get("site"):
                    site_name = row["site"].get("name") or row["site"].get("display")
                elif row.get("scope") and (row.get("scope_type") or "").endswith("site"):
                    site_name = row["scope"].get("name") or row["scope"].get("display")
                role = row.get("role") or {}
                vlan = row.get("vlan") or {}
                prefixes.append(NetBoxPrefix(
                    id=row["id"],
                    prefix=row["prefix"],
                    site_name=site_name,
                    role_slug=role.get("slug"),
                    status=(row.get("status") or {}).get("value", "unknown"),
                    description=row.get("description") or None,
                    vlan=vlan.get("display") or vlan.get("name") or None,
                    children=int(row.get("children") or 0),
                    is_pool=bool(row.get("is_pool")),
                ))
            except (KeyError, TypeError) as e:
                logger.warning(f"Failed to parse NetBox prefix: {e}")
        logger.info(f"Fetched {len(prefixes)} prefixes with role {role_slug!r} from NetBox")
        return prefixes

    def _parse_device(self, data: dict[str, Any]) -> NetBoxDevice | None:
        """Parse a device from NetBox API response.

        Args:
            data: Device data from NetBox API

        Returns:
            NetBoxDevice or None if parsing fails
        """
        try:
            device_id = data.get("id")
            name = data.get("name") or data.get("display")

            if not device_id or not name:
                return None

            # Get device type (model name)
            device_type = None
            if data.get("device_type"):
                device_type = data["device_type"].get("model") or data["device_type"].get("display")

            # Get primary IP (strip subnet mask)
            primary_ip = None
            if data.get("primary_ip"):
                ip_data = data["primary_ip"]
                address = ip_data.get("address", "")
                # Remove CIDR notation if present (e.g., "192.168.1.1/24" -> "192.168.1.1")
                primary_ip = address.split("/")[0] if address else None

            # Get site name
            site_name = None
            if data.get("site"):
                site_name = data["site"].get("name") or data["site"].get("display")

            # Get location name (rack/room within site)
            location_name = None
            if data.get("location"):
                location_name = data["location"].get("name") or data["location"].get("display")
            elif data.get("rack"):
                # Fall back to rack if no location
                location_name = data["rack"].get("name") or data["rack"].get("display")

            # Get platform
            platform = None
            if data.get("platform"):
                platform = data["platform"].get("name") or data["platform"].get("display")

            # Get device role (NetBox 3.6+ uses "role", older uses "device_role")
            role = None
            role_data = data.get("role") or data.get("device_role")
            if role_data:
                role = role_data.get("name") or role_data.get("display")

            # Get status
            status = "unknown"
            if data.get("status"):
                status = data["status"].get("value", "unknown")

            # Build URL to device in NetBox
            url = data.get("url", f"{self.base_url}/dcim/devices/{device_id}/")

            return NetBoxDevice(
                id=device_id,
                name=name,
                device_type=device_type,
                primary_ip=primary_ip,
                site_name=site_name,
                location_name=location_name,
                platform=platform,
                role=role,
                status=status,
                url=url,
            )

        except Exception as e:
            logger.warning(f"Failed to parse NetBox device: {e}")
            return None
