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

    def __init__(self, url: str, username: str | None = None, password: str | None = None, timeout: float = 30.0):
        validate_url_for_ssrf(url)
        self.base_url = url.rstrip("/")
        self.timeout = timeout
        # Kea's Control Agent supports HTTP Basic auth; optional so unauthenticated agents keep working
        self.auth: tuple[str, str] | None = (username, password or "") if username else None

    def _client(self, timeout: float) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=timeout, auth=self.auth)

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
            async with self._client(10.0) as client:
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
            if e.response.status_code in (401, 403):
                return KeaTestResult(
                    success=False,
                    message="Kea rejected the credentials (HTTP %d) — check the Control Agent username and password" % e.response.status_code,
                )
            return KeaTestResult(success=False, message=f"Unexpected response: HTTP {e.response.status_code}")
        except Exception as e:  # noqa: BLE001
            logger.exception("Kea connection test failed")
            return KeaTestResult(success=False, message=f"Connection failed: {e}")

    async def fetch_leases(self, subnet_ids: set[int] | None = None) -> list[KeaLease] | None:
        """
        Fetch IPv4 leases from Kea's authoritative in-memory table.

        ``lease4-get-all`` is used first (optionally restricted to ``subnet_ids`` server-side);
        ``lease4-get-page`` is the fallback for servers that reject get-all. Returns None when
        Kea could not be queried (unreachable, auth failure, lease_cmds missing, bad reply), so
        callers report a failed sync instead of "no leases".
        """
        leases: list[KeaLease] = []

        def _collect(rows: list[dict[str, Any]]) -> None:
            for row in rows:
                lease = self._parse_lease(row)
                if lease:
                    leases.append(lease)

        try:
            async with self._client(self.timeout) as client:
                try:
                    args: dict[str, Any] | None = {"subnets": sorted(subnet_ids)} if subnet_ids else None
                    result = await self._command(client, "lease4-get-all", args)
                    _collect((result.get("arguments") or {}).get("leases", []))
                except KeaCommandError as e:
                    if e.code != KEA_UNSUPPORTED:
                        raise
                    logger.info("Kea lease4-get-all unsupported, falling back to lease4-get-page")
                    cursor = "start"
                    while True:
                        result = await self._command(client, "lease4-get-page", {"from": cursor, "limit": LEASE_PAGE_SIZE})
                        rows = (result.get("arguments") or {}).get("leases", [])
                        _collect(rows)
                        if len(rows) < LEASE_PAGE_SIZE or not rows:
                            break
                        cursor = rows[-1].get("ip-address")
                        if not cursor:
                            break
                    if subnet_ids:
                        leases = [l for l in leases if l.subnet_id in subnet_ids]
            logger.info(f"Fetched {len(leases)} leases from Kea" + (f" (subnets {sorted(subnet_ids)})" if subnet_ids else ""))
            return leases
        except httpx.HTTPStatusError as e:
            logger.error(f"Kea lease fetch failed: HTTP {e.response.status_code}" + (" (check credentials)" if e.response.status_code in (401, 403) else ""))
            return None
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
