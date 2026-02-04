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
    Validate a URL to prevent SSRF attacks.

    Blocks:
    - Private IP ranges (10.x, 172.16-31.x, 192.168.x)
    - Loopback addresses (127.x)
    - Link-local addresses (169.254.x)
    - Cloud metadata endpoints
    - Non-HTTP(S) schemes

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

        # Check for common dangerous hostnames
        dangerous_hosts = {
            "localhost",
            "127.0.0.1",
            "0.0.0.0",
            "::1",
            "metadata.google.internal",
            "169.254.169.254",  # AWS/GCP metadata
            "metadata.azure.com",
            "100.100.100.200",  # Alibaba Cloud metadata
        }

        if hostname.lower() in dangerous_hosts:
            raise SSRFValidationError(f"Blocked hostname: {hostname}")

        # Try to parse as IP address
        try:
            ip = ipaddress.ip_address(hostname)

            # Block private networks
            if ip.is_private:
                raise SSRFValidationError(f"Private IP addresses are not allowed: {hostname}")

            # Block loopback
            if ip.is_loopback:
                raise SSRFValidationError(f"Loopback addresses are not allowed: {hostname}")

            # Block link-local
            if ip.is_link_local:
                raise SSRFValidationError(f"Link-local addresses are not allowed: {hostname}")

            # Block reserved
            if ip.is_reserved:
                raise SSRFValidationError(f"Reserved addresses are not allowed: {hostname}")

        except ValueError:
            # Not an IP address, it's a hostname - that's OK
            # DNS resolution could still resolve to a private IP,
            # but we can't easily prevent that without async DNS lookup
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
    status: str
    url: str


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
        # Validate URL to prevent SSRF attacks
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
                status=status,
                url=url,
            )

        except Exception as e:
            logger.warning(f"Failed to parse NetBox device: {e}")
            return None
