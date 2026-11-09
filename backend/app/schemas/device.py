import re
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field, field_validator

from app.core.device_roles import ROLES


# Hostname validation pattern (RFC 1123)
# Allows alphanumeric, hyphens, and dots for FQDN
_HOSTNAME_PATTERN = re.compile(
    r'^(?=.{1,253}$)'  # Total length 1-253
    r'(?!-)'  # Cannot start with hyphen
    r'(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*'  # Subdomains
    r'[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$'  # Final label
)

# IPv4 pattern
_IPV4_PATTERN = re.compile(
    r'^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}'
    r'(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$'
)

# IPv6 pattern (simplified - accepts most valid IPv6 formats)
_IPV6_PATTERN = re.compile(
    r'^(?:(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|'  # Full form
    r'(?:[0-9a-fA-F]{1,4}:){1,7}:|'  # With trailing ::
    r'(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|'  # :: in middle
    r'(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}|'
    r'(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}|'
    r'(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}|'
    r'(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}|'
    r'[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}|'
    r':(?::[0-9a-fA-F]{1,4}){1,7}|'  # Leading ::
    r'::)$'  # Just ::
)


def _looks_like_ipv4(value: str) -> bool:
    """Check if value looks like an IPv4 address (numbers and dots only)."""
    return bool(re.match(r'^[\d.]+$', value))


def _validate_role(v: str | None) -> str | None:
    if v is None:
        return None
    v = v.strip().lower()
    if not v:
        return None
    if v not in ROLES:
        raise ValueError(f"Invalid role. Must be one of: {', '.join(ROLES)}")
    return v


def _is_valid_host(value: str) -> bool:
    """Check if value is a valid IP address or hostname."""
    # Check IPv4 first - if it looks like an IP, it must be valid
    if _looks_like_ipv4(value):
        return bool(_IPV4_PATTERN.match(value))
    # Check IPv6 (contains colons)
    if ':' in value:
        return bool(_IPV6_PATTERN.match(value))
    # Otherwise, validate as hostname
    return bool(_HOSTNAME_PATTERN.match(value))


class DeviceBase(BaseModel):
    host: str | None = Field(default=None, description="IP address or hostname (required for direct mode)")

    @field_validator('host')
    @classmethod
    def validate_host(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip()
        if not v:
            return None
        if not _is_valid_host(v):
            raise ValueError(
                'Invalid host format. Must be a valid IPv4 address, IPv6 address, or hostname'
            )
        return v
    api_port: int = Field(default=8728, ge=1, le=65535, description="RouterOS API port")
    api_ssl: bool = Field(default=False, description="Use SSL for API connection (port 8729)")
    api_ssl_verify: bool = Field(default=False, description="Verify SSL certificate (requires valid cert on device)")
    api_user: str | None = Field(default=None, max_length=100, description="API username (required for direct mode)")
    ssh_port: int = Field(default=22, ge=1, le=65535, description="SSH port for terminal")
    ssh_user: str | None = Field(default=None, max_length=100, description="SSH username (uses API user if not set)")
    name: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=255, description="Physical location of the device")
    tags: list[str] | None = None
    group: str | None = Field(default=None, max_length=100)  # Deprecated, use site_id
    site_id: int | None = Field(default=None, description="Site ID for grouping devices")
    notes: str | None = None
    role: str | None = Field(default=None, description="Normalized role: router, switch, ap, cpe, other. Inferred from board when omitted")

    @field_validator('role')
    @classmethod
    def validate_role(cls, v: str | None) -> str | None:
        return _validate_role(v)
    # SNMP Monitoring
    snmp_enabled: bool = Field(default=False, description="Enable SNMP health monitoring")
    snmp_use_custom: bool = Field(default=False, description="Use custom SNMP settings (otherwise use global)")
    snmp_version: str | None = Field(default=None, description="SNMP version: v1 or v2c")
    snmp_port: int | None = Field(default=None, ge=1, le=65535, description="SNMP port (default 161)")


class DeviceCreate(DeviceBase):
    api_password: str | None = Field(default=None, description="API password (will be encrypted)")
    ssh_password: str | None = Field(default=None, description="SSH password (uses API password if not set)")
    api_credential_id: int | None = Field(default=None, description="Use saved API credential set instead of manual entry")
    ssh_credential_id: int | None = Field(default=None, description="Use saved SSH credential set instead of manual entry")
    snmp_community: str | None = Field(default=None, description="SNMP community string (will be encrypted)")


class DeviceUpdate(BaseModel):
    host: str | None = Field(default=None, max_length=255)
    api_port: int | None = Field(default=None, ge=1, le=65535)
    api_ssl: bool | None = None
    api_ssl_verify: bool | None = None
    api_user: str | None = Field(default=None, min_length=1, max_length=100)
    api_password: str | None = None
    api_credential_id: int | None = Field(default=None, description="Use saved API credential set")
    ssh_port: int | None = Field(default=None, ge=1, le=65535)
    ssh_user: str | None = Field(default=None, max_length=100)
    ssh_password: str | None = None
    ssh_credential_id: int | None = Field(default=None, description="Use saved SSH credential set")
    name: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=255)
    tags: list[str] | None = None
    group: str | None = Field(default=None, max_length=100)  # Deprecated, use site_id
    site_id: int | None = Field(default=None, description="Site ID for grouping devices")
    notes: str | None = None
    role: str | None = Field(default=None, description="Normalized role; empty string clears a manual role")

    @field_validator('role')
    @classmethod
    def validate_role(cls, v: str | None) -> str | None:
        return _validate_role(v)
    # SNMP Monitoring
    snmp_enabled: bool | None = None
    snmp_use_custom: bool | None = None

    @field_validator('host')
    @classmethod
    def validate_host(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip()
        if not v:
            return None
        if not _is_valid_host(v):
            raise ValueError(
                'Invalid host format. Must be a valid IPv4 address, IPv6 address, or hostname'
            )
        return v
    snmp_version: str | None = None
    snmp_community: str | None = None
    snmp_port: int | None = Field(default=None, ge=1, le=65535)


class DeviceResponse(DeviceBase):
    id: int
    uuid: UUID
    connection_mode: str = "direct"
    identity: str | None = None
    board: str | None = None
    serial: str | None = None
    version: str | None = None
    architecture: str | None = None
    status: str
    last_seen: datetime | None = None
    created_at: datetime
    updated_at: datetime
    terminal_enabled: bool = False
    org_id: str | None = None
    agent_metrics: dict | None = None  # For agent mode: cached metrics from heartbeat
    site_name: str | None = None  # Populated from site relationship
    device_role: str | None = None  # From NetBox device role
    netbox_status: str | None = None  # NetBox lifecycle status (active | planned | decommissioning | …)
    role: str | None = None  # Normalized: router | switch | ap | cpe | other
    role_source: str | None = None  # manual | netbox | kea | inferred
    mac_address: str | None = None  # Management MAC (from the Kea lease for DHCP-addressed devices)
    snmp_community_set: bool = False  # Indicates if SNMP community is configured

    model_config = {"from_attributes": True}


class DeviceList(BaseModel):
    devices: list[DeviceResponse]
    total: int  # matches the filters (including role); devices holds one page of it
    role_counts: dict[str, int] = {}  # role → count over the view before the role filter ("unassigned" for none)


class DeviceTestResult(BaseModel):
    success: bool
    message: str
    identity: str | None = None
    version: str | None = None
    board: str | None = None
