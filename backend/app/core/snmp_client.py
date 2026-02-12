"""SNMP Client for device health monitoring."""
import asyncio
import logging
from dataclasses import dataclass

from pysnmp.hlapi.asyncio import (
    getCmd,
    SnmpEngine,
    CommunityData,
    UdpTransportTarget,
    ContextData,
    ObjectType,
    ObjectIdentity,
)

logger = logging.getLogger(__name__)

# Reuse a single SNMP engine to avoid per-call memory/socket leak.
# Each SnmpEngine() creates ~1,630 objects and a UDP socket that is
# never freed without an explicit closeDispatcher() call.
_snmp_engine = SnmpEngine()

# Standard MIB-2 OIDs
OIDS = {
    "sysDescr": "1.3.6.1.2.1.1.1.0",
    "sysUpTime": "1.3.6.1.2.1.1.3.0",
    "sysName": "1.3.6.1.2.1.1.5.0",
}


@dataclass
class SNMPResult:
    """Result of an SNMP health check."""
    success: bool
    sys_name: str | None = None
    sys_descr: str | None = None
    sys_uptime: int | None = None  # TimeTicks (hundredths of a second)
    error: str | None = None


async def snmp_check(
    host: str,
    port: int = 161,
    community: str = "public",
    version: str = "v2c",
    timeout: float = 5.0,
    retries: int = 1,
) -> SNMPResult:
    """
    Perform SNMP health check on a device.

    Args:
        host: Target hostname or IP
        port: SNMP port (default 161)
        community: Community string
        version: SNMP version ("v1" or "v2c")
        timeout: Request timeout in seconds
        retries: Number of retries

    Returns:
        SNMPResult with success status and device info
    """
    try:
        # SNMPv1 = mpModel 0, SNMPv2c = mpModel 1
        mp_model = 0 if version == "v1" else 1

        error_indication, error_status, error_index, var_binds = await getCmd(
            _snmp_engine,
            CommunityData(community, mpModel=mp_model),
            UdpTransportTarget((host, port), timeout=timeout, retries=retries),
            ContextData(),
            ObjectType(ObjectIdentity(OIDS["sysName"])),
            ObjectType(ObjectIdentity(OIDS["sysDescr"])),
            ObjectType(ObjectIdentity(OIDS["sysUpTime"])),
        )

        if error_indication:
            return SNMPResult(success=False, error=str(error_indication))

        if error_status:
            return SNMPResult(
                success=False,
                error=f"{error_status.prettyPrint()} at {var_binds[int(error_index) - 1][0] if error_index else '?'}"
            )

        result = SNMPResult(success=True)

        for var_bind in var_binds:
            oid = str(var_bind[0])
            value = var_bind[1]

            if "1.3.6.1.2.1.1.5" in oid:  # sysName
                result.sys_name = str(value) if value else None
            elif "1.3.6.1.2.1.1.1" in oid:  # sysDescr
                result.sys_descr = str(value) if value else None
            elif "1.3.6.1.2.1.1.3" in oid:  # sysUpTime
                try:
                    result.sys_uptime = int(value)
                except (ValueError, TypeError):
                    result.sys_uptime = None

        logger.debug(f"SNMP check successful for {host}: {result.sys_name}")
        return result

    except asyncio.TimeoutError:
        return SNMPResult(success=False, error="SNMP request timed out")
    except Exception as e:
        logger.warning(f"SNMP check failed for {host}: {e}")
        return SNMPResult(success=False, error=str(e))
