"""Kea DHCP client: reads IPv4 leases through the Kea Control Agent.

The Control Agent speaks JSON over HTTP: POST a ``{"command": ..., "service": ["dhcp4"], "arguments": {...}}``
document to its base URL and get back a list with one result per service. Reading leases
requires the ``lease_cmds`` hook library to be loaded in kea-dhcp4.
"""
import ipaddress
import logging
import re
from dataclasses import dataclass, field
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
MAX_TEXT = 255          # kea_leases.hostname / circuit_id / remote_id
MAX_RELAY_INFO = 1024   # kea_leases.relay_info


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
    # DHCP option 82 (relay agent information), present when kea-dhcp4 has store-extended-info on
    circuit_id: str | None = None   # sub-option 1: the relay's port, e.g. "sfp-sfpplus2:50" (port:vlan)
    remote_id: str | None = None    # sub-option 2: the relay itself, e.g. its MAC
    relay_info: str | None = None   # raw sub-options hex, for anything the two fields do not cover

    @property
    def is_active(self) -> bool:
        return self.state == 0


_RELAY_SUBOPT_CIRCUIT_ID = 1
_RELAY_SUBOPT_REMOTE_ID = 2


def _printable(raw: bytes) -> str | None:
    if raw and all(32 <= b < 127 for b in raw):
        return raw.decode("ascii")
    return None


def _decode_relay_value(raw: bytes) -> str:
    """
    Relay agents usually send printable ASCII (port names, MAC strings); otherwise keep hex.

    Some relays (OLTs, Cisco-style switches) wrap the value in a type + length header of its own:
    ``02 36 "1-10-5c-e9-…"`` is type 2 (string), 54 bytes; ``00 06 <mac>`` is type 0, 6 bytes.
    The header is dropped when its length byte accounts for exactly the rest of the value.
    Six binary bytes read as a MAC address (the relay's own, or the ONU/CPE a circuit-id names).
    """
    text = _printable(raw)
    if text is not None:
        return text
    if len(raw) > 2 and raw[0] <= 2 and raw[1] == len(raw) - 2:
        raw = raw[2:]
        text = _printable(raw)
        if text is not None:
            return text
    if len(raw) == 6:
        return ":".join(f"{b:02x}" for b in raw)
    return "0x" + raw.hex()


def parse_relay_agent_info(user_context: dict[str, Any] | None) -> tuple[str | None, str | None, str | None]:
    """
    Option 82 from a lease's ``user-context``: ``{"ISC": {"relay-agent-info": {"sub-options": "0x…", "remote-id": "…"}}}``
    (Kea 2.x/3.x with ``store-extended-info``). The sub-options blob is TLV: code, length, value.
    Returns (circuit-id, remote-id, raw sub-options hex).
    """
    if not isinstance(user_context, dict):
        return None, None, None
    info = (user_context.get("ISC") or {}).get("relay-agent-info")
    if not isinstance(info, dict):
        return None, None, None
    raw_hex = (info.get("sub-options") or "").strip()
    if raw_hex.lower().startswith("0x"):
        raw_hex = raw_hex[2:]
    circuit_id = remote_id = None
    try:
        blob = bytes.fromhex(raw_hex) if raw_hex else b""
    except ValueError:
        blob = b""
    pos = 0
    while pos + 2 <= len(blob):
        code, length = blob[pos], blob[pos + 1]
        value = blob[pos + 2:pos + 2 + length]
        if len(value) < length:
            break  # truncated
        if code == _RELAY_SUBOPT_CIRCUIT_ID:
            circuit_id = _decode_relay_value(value)
        elif code == _RELAY_SUBOPT_REMOTE_ID:
            remote_id = _decode_relay_value(value)
        pos += 2 + length
    if remote_id is None and info.get("remote-id"):
        # Older Kea pre-parses only the remote-id, as hex without 0x
        try:
            remote_id = _decode_relay_value(bytes.fromhex(str(info["remote-id"])))
        except ValueError:
            remote_id = str(info["remote-id"])
    return circuit_id, remote_id, ("0x" + raw_hex.lower()) if raw_hex else None


@dataclass
class KeaSubnet:
    """A ``subnet4`` entry from the running Kea configuration."""
    id: int
    cidr: str                 # normalised network, e.g. "100.65.1.0/24"
    pool_size: int            # addresses across all configured pools (0 = no pool, static only)
    pools: list[str] = field(default_factory=list)


@dataclass
class KeaSubnetStats:
    """Per-subnet counters from ``statistic-get-all`` (latest sample of each)."""
    assigned_addresses: int | None = None
    declined_addresses: int | None = None
    total_addresses: int | None = None  # Kea's own pool-size figure; present on Kea >= 1.6


_STAT_KEY = re.compile(r"^subnet\[(\d+)\]\.(assigned-addresses|declined-addresses|total-addresses)$")


def pool_address_count(spec: str) -> int:
    """Size of one Kea pool: '100.65.1.41 - 100.65.1.250' → 210, '100.65.1.0/25' → 128."""
    spec = spec.strip()
    if "-" in spec:
        start_s, end_s = (part.strip() for part in spec.split("-", 1))
        start, end = ipaddress.ip_address(start_s), ipaddress.ip_address(end_s)
        return max(0, int(end) - int(start) + 1)
    return ipaddress.ip_network(spec, strict=False).num_addresses


def parse_subnets(dhcp4: dict[str, Any]) -> list[KeaSubnet]:
    """IPv4 subnets (top level and inside shared networks) from a ``config-get`` ``Dhcp4`` document."""
    raw: list[dict[str, Any]] = list(dhcp4.get("subnet4") or [])
    for shared in dhcp4.get("shared-networks") or []:
        raw.extend(shared.get("subnet4") or [])
    subnets: list[KeaSubnet] = []
    for entry in raw:
        try:
            network = ipaddress.ip_network(entry["subnet"], strict=False)
            subnet_id = int(entry["id"])
        except (KeyError, ValueError, TypeError):
            continue
        if network.version != 4:
            continue
        pools = [p.get("pool", "") for p in entry.get("pools") or [] if p.get("pool")]
        size = 0
        for spec in pools:
            try:
                size += pool_address_count(spec)
            except ValueError:
                logger.warning(f"Kea: cannot parse pool {spec!r} in subnet {subnet_id}")
        subnets.append(KeaSubnet(id=subnet_id, cidr=str(network), pool_size=size, pools=pools))
    return subnets


def parse_subnet_stats(arguments: dict[str, Any]) -> dict[int, KeaSubnetStats]:
    """Per-subnet counters from a ``statistic-get-all`` ``arguments`` document.

    Each statistic is a list of ``[value, timestamp]`` samples, newest first.
    """
    stats: dict[int, KeaSubnetStats] = {}
    for key, samples in arguments.items():
        match = _STAT_KEY.match(key)
        if not match or not samples:
            continue
        subnet_id, name = int(match.group(1)), match.group(2)
        try:
            value = int(samples[0][0])
        except (TypeError, ValueError, IndexError):
            continue
        entry = stats.setdefault(subnet_id, KeaSubnetStats())
        setattr(entry, name.replace("-", "_"), value)
    return stats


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

    async def fetch_subnets(self) -> list[KeaSubnet] | None:
        """
        Read the IPv4 subnets and their pools from the running configuration (``config-get``,
        a core command). Subnets inside shared networks are included. Returns None on failure
        so callers keep the previous pool sizes instead of blanking them.
        """
        try:
            async with self._client(self.timeout) as client:
                result = await self._command(client, "config-get")
            subnets = parse_subnets((result.get("arguments") or {}).get("Dhcp4") or {})
            logger.info(f"Read {len(subnets)} IPv4 subnets from the Kea configuration")
            return subnets
        except Exception:  # noqa: BLE001
            logger.exception("Failed to read subnets from the Kea configuration")
            return None

    async def fetch_subnet_stats(self) -> dict[int, KeaSubnetStats] | None:
        """Per-subnet assigned/declined/total address counters from ``statistic-get-all``."""
        try:
            async with self._client(self.timeout) as client:
                result = await self._command(client, "statistic-get-all")
            return parse_subnet_stats(result.get("arguments") or {})
        except Exception:  # noqa: BLE001
            logger.exception("Failed to read statistics from Kea")
            return None

    @staticmethod
    def _parse_lease(row: dict[str, Any]) -> KeaLease | None:
        ip = row.get("ip-address")
        mac = normalize_mac(row.get("hw-address"))
        if not ip or not mac:
            return None
        hostname = (row.get("hostname") or "").strip().rstrip(".") or None
        circuit_id, remote_id, relay_info = parse_relay_agent_info(row.get("user-context"))
        # Clamp to the kea_leases column widths: one oversized value from a relay must not make
        # the batch insert fail and abort the whole sync
        return KeaLease(
            ip_address=ip,
            hw_address=mac,
            hostname=hostname[:MAX_TEXT] if hostname else None,
            subnet_id=row.get("subnet-id"),
            state=int(row.get("state", 0) or 0),
            cltt=row.get("cltt"),
            valid_lft=row.get("valid-lft"),
            circuit_id=circuit_id[:MAX_TEXT] if circuit_id else None,
            remote_id=remote_id[:MAX_TEXT] if remote_id else None,
            relay_info=relay_info if relay_info and len(relay_info) <= MAX_RELAY_INFO else None,
        )
