"""Kea DHCP client: reads IPv4 leases through the Kea Control Agent.

The Control Agent speaks JSON over HTTP: POST a ``{"command": ..., "service": ["dhcp4"], "arguments": {...}}``
document to its base URL and get back a list with one result per service. Reading leases
requires the ``lease_cmds`` hook library to be loaded in kea-dhcp4.
"""
import logging
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.netbox_client import validate_url_for_ssrf

logger = logging.getLogger(__name__)

# Kea result codes (https://kea.readthedocs.io/en/latest/arm/ctrl-channel.html)
KEA_SUCCESS = 0
KEA_ERROR = 1
KEA_UNSUPPORTED = 2
KEA_EMPTY = 3

LEASE_PAGE_SIZE = 1000


@dataclass
class KeaLease:
    """Parsed IPv4 lease from Kea."""
    ip_address: str
    hw_address: str          # normalised upper-case, colon separated
    hostname: str | None
    subnet_id: int | None
    state: int               # 0 = default/active, 1 = declined, 2 = expired-reclaimed
    cltt: int | None         # client last transaction time (epoch seconds)
    valid_lft: int | None    # valid lifetime in seconds

    @property
    def is_active(self) -> bool:
        return self.state == 0


@dataclass
class KeaTestResult:
    success: bool
    message: str
    version: str | None = None


class KeaCommandError(RuntimeError):
    """A Kea command returned a non-success result code."""

    def __init__(self, command: str, code: int, text: str):
        super().__init__(f"Kea '{command}' failed (code {code}): {text}")
        self.command = command
        self.code = code
        self.text = text


def normalize_mac(mac: str | None) -> str | None:
    """'d0:ea:11:b9:81:b7' / 'D0-EA-11-B9-81-B7' / 'd0ea11b981b7' → 'D0:EA:11:B9:81:B7'."""
    if not mac:
        return None
    hexdigits = "".join(ch for ch in mac if ch.isalnum()).upper()
    if len(hexdigits) != 12:
        return None
    return ":".join(hexdigits[i:i + 2] for i in range(0, 12, 2))


class KeaClient:
    """Minimal Control Agent client for the commands rosctl needs."""

    def __init__(self, url: str, timeout: float = 30.0):
        validate_url_for_ssrf(url)
        self.base_url = url.rstrip("/")
        self.timeout = timeout

    async def _command(self, client: httpx.AsyncClient, command: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
        """Send one command to the dhcp4 service and return its result document.

        Raises RuntimeError with Kea's message when the result code is not success/empty.
        """
        body: dict[str, Any] = {"command": command, "service": ["dhcp4"]}
        if arguments:
            body["arguments"] = arguments
        response = await client.post(self.base_url, json=body)
        response.raise_for_status()
        payload = response.json()
        # Control Agent returns a list (one entry per service); a bare dict means we hit kea-dhcp4 directly
        result = payload[0] if isinstance(payload, list) else payload
        code = result.get("result", KEA_ERROR)
        if code not in (KEA_SUCCESS, KEA_EMPTY):
            raise KeaCommandError(command, code, result.get("text", "no message"))
        return result

    async def test_connection(self) -> KeaTestResult:
        """Verify the Control Agent answers and the lease_cmds hook is available."""
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                version = await self._command(client, "version-get")
                version_text = version.get("text") or (version.get("arguments") or {}).get("extended", "unknown")
                version_text = str(version_text).splitlines()[0] if version_text else "unknown"

                # lease4-get-page with a bogus "from" is cheap and proves lease_cmds is loaded
                try:
                    await self._command(client, "lease4-get-page", {"from": "start", "limit": 1})
                except KeaCommandError as e:
                    if e.code == KEA_UNSUPPORTED:
                        return KeaTestResult(
                            success=False,
                            message=f"Connected to Kea {version_text}, but the lease_cmds hook is not loaded — lease import will not work",
                            version=version_text,
                        )
                    raise
                return KeaTestResult(success=True, message=f"Connected to Kea {version_text}", version=version_text)
        except httpx.ConnectError:
            return KeaTestResult(success=False, message="Could not connect to the Kea Control Agent. Check the URL.")
        except httpx.TimeoutException:
            return KeaTestResult(success=False, message="Connection timed out")
        except httpx.HTTPStatusError as e:
            return KeaTestResult(success=False, message=f"Unexpected response: HTTP {e.response.status_code}")
        except Exception as e:  # noqa: BLE001
            logger.exception("Kea connection test failed")
            return KeaTestResult(success=False, message=f"Connection failed: {e}")

    async def fetch_leases(self) -> list[KeaLease] | None:
        """Fetch all IPv4 leases, paging with lease4-get-page and falling back to lease4-get-all.

        Returns None when Kea could not be queried (unreachable, lease_cmds missing, bad reply),
        so callers can report a failed sync instead of "no leases".
        """
        leases: list[KeaLease] = []
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                try:
                    cursor = "start"
                    while True:
                        result = await self._command(client, "lease4-get-page", {"from": cursor, "limit": LEASE_PAGE_SIZE})
                        rows = (result.get("arguments") or {}).get("leases", [])
                        for row in rows:
                            lease = self._parse_lease(row)
                            if lease:
                                leases.append(lease)
                        if len(rows) < LEASE_PAGE_SIZE or not rows:
                            break
                        cursor = rows[-1].get("ip-address")
                        if not cursor:
                            break
                except KeaCommandError as e:
                    if e.code != KEA_UNSUPPORTED:
                        raise
                    # Older Kea without paging: pull everything at once
                    logger.info("Kea lease4-get-page unsupported, falling back to lease4-get-all")
                    result = await self._command(client, "lease4-get-all")
                    for row in (result.get("arguments") or {}).get("leases", []):
                        lease = self._parse_lease(row)
                        if lease:
                            leases.append(lease)
            logger.info(f"Fetched {len(leases)} leases from Kea")
            return leases
        except Exception:
            logger.exception("Failed to fetch leases from Kea")
            return None

    @staticmethod
    def _parse_lease(row: dict[str, Any]) -> KeaLease | None:
        ip = row.get("ip-address")
        mac = normalize_mac(row.get("hw-address"))
        if not ip or not mac:
            return None
        hostname = (row.get("hostname") or "").strip().rstrip(".") or None
        return KeaLease(
            ip_address=ip,
            hw_address=mac,
            hostname=hostname,
            subnet_id=row.get("subnet-id"),
            state=int(row.get("state", 0) or 0),
            cltt=row.get("cltt"),
            valid_lft=row.get("valid-lft"),
        )
