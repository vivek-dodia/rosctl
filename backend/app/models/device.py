import uuid as uuid_pkg
from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import String, Integer, DateTime, Text, ARRAY, func, JSON, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.backup import DeviceBackup
    from app.models.site import Site
    from app.models.staged_change import StagedChange


class ConnectionMode(str, Enum):
    DIRECT = "direct"   # Controller connects TO device (existing)
    AGENT = "agent"     # Agent connects TO controller (new)


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    uuid: Mapped[uuid_pkg.UUID] = mapped_column(
        UUID(as_uuid=True), unique=True, nullable=False, default=uuid_pkg.uuid4
    )

    # Connection mode: 'direct' (existing) or 'agent' (new)
    connection_mode: Mapped[str] = mapped_column(String(20), default="direct")

    # Connection info (for direct mode - controller connects TO device)
    host: Mapped[str | None] = mapped_column(String(255), nullable=True)  # Made nullable for agent mode
    api_port: Mapped[int] = mapped_column(Integer, default=8728)
    api_ssl: Mapped[bool] = mapped_column(default=False)
    api_ssl_verify: Mapped[bool] = mapped_column(default=False)  # Verify SSL certificate (requires valid cert)
    api_user: Mapped[str | None] = mapped_column(String(100), nullable=True)  # Made nullable for agent mode
    api_password: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # SSH for terminal (optional, uses API credentials if not set)
    ssh_port: Mapped[int] = mapped_column(Integer, default=22)
    ssh_user: Mapped[str | None] = mapped_column(String(100), nullable=True)
    ssh_password: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Agent mode fields
    device_token: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True)
    mqtt_client_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    org_id: Mapped[str] = mapped_column(String(50), default="default")
    adopted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Identity (discovered via API or agent heartbeat)
    identity: Mapped[str | None] = mapped_column(String(255), nullable=True)
    board: Mapped[str | None] = mapped_column(String(100), nullable=True)
    serial: Mapped[str | None] = mapped_column(String(100), nullable=True)
    version: Mapped[str | None] = mapped_column(String(50), nullable=True)
    architecture: Mapped[str | None] = mapped_column(String(20), nullable=True)

    # Organizational
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    tags: Mapped[list[str] | None] = mapped_column(ARRAY(String), nullable=True)
    group: Mapped[str | None] = mapped_column(String(100), nullable=True)  # Deprecated, use site_id
    site_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("sites.id", ondelete="SET NULL"), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    # State
    status: Mapped[str] = mapped_column(String(20), default="unknown")
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # SNMP Monitoring
    snmp_enabled: Mapped[bool] = mapped_column(default=False)
    snmp_use_custom: Mapped[bool] = mapped_column(default=False)  # If False, use global settings
    snmp_version: Mapped[str | None] = mapped_column(String(5), nullable=True)  # "v1" or "v2c"
    snmp_community: Mapped[str | None] = mapped_column(String(255), nullable=True)  # Encrypted
    snmp_port: Mapped[int | None] = mapped_column(Integer, nullable=True)  # Default 161

    # Staging Mode
    staging_enabled: Mapped[bool] = mapped_column(default=True)  # Enabled by default for safety
    staging_require_different_approver: Mapped[bool] = mapped_column(default=False)

    # NetBox integration
    netbox_id: Mapped[int | None] = mapped_column(Integer, nullable=True, unique=True)
    device_role: Mapped[str | None] = mapped_column(String(100), nullable=True)  # Raw NetBox role name
    netbox_status: Mapped[str | None] = mapped_column(String(30), nullable=True)  # active | planned | decommissioning | …

    # Normalized role driving UI behaviour: router | switch | ap | cpe | other
    # role_source: manual | netbox | kea | inferred (see app.core.device_roles)
    role: Mapped[str | None] = mapped_column(String(20), nullable=True, index=True)
    role_source: Mapped[str | None] = mapped_column(String(20), nullable=True)

    # Management MAC (uplink). Set by the Kea DHCP import and used to recognise the
    # same device when its lease address changes.
    mac_address: Mapped[str | None] = mapped_column(String(17), nullable=True, index=True)

    # Agent metrics (from heartbeat)
    agent_metrics: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Upper-case MACs of the device's interfaces (from /interface), refreshed with the device
    # info; lets option-82 remote-ids and WiFi registration tables map back to this device
    interface_macs: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Metadata
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Relationships
    backups: Mapped[list["DeviceBackup"]] = relationship(
        back_populates="device", cascade="all, delete-orphan"
    )
    site: Mapped["Site | None"] = relationship(back_populates="devices")
    staged_changes: Mapped[list["StagedChange"]] = relationship(
        back_populates="device", cascade="all, delete-orphan"
    )


class PendingDevice(Base):
    """Devices that have registered but not yet been adopted."""
    __tablename__ = "pending_devices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    serial: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    enrollment_key: Mapped[str] = mapped_column(String(64), nullable=False)
    org_id: Mapped[str] = mapped_column(String(50), default="default")

    # Source: "agent" for MQTT/WebSocket agents, "netbox" for NetBox imports, "kea" for Kea DHCP leases
    source: Mapped[str] = mapped_column(String(20), default="agent")

    # Lease MAC for Kea imports (dedupe key; copied to Device.mac_address on adoption)
    mac_address: Mapped[str | None] = mapped_column(String(17), nullable=True, index=True)

    # Device info from registration
    board: Mapped[str | None] = mapped_column(String(100), nullable=True)
    version: Mapped[str | None] = mapped_column(String(50), nullable=True)
    identity: Mapped[str | None] = mapped_column(String(255), nullable=True)
    architecture: Mapped[str | None] = mapped_column(String(20), nullable=True)

    # NetBox-specific fields
    netbox_id: Mapped[int | None] = mapped_column(Integer, nullable=True, unique=True)
    netbox_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(45), nullable=True)
    platform: Mapped[str | None] = mapped_column(String(100), nullable=True)
    netbox_site_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    netbox_location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    device_role: Mapped[str | None] = mapped_column(String(100), nullable=True)

    # Full registration payload
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Timestamps
    first_seen: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    last_seen: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    @property
    def ip_source(self) -> str | None:
        """Where ip_address came from: 'netbox', 'kea' (lease lookup) or None."""
        return (self.payload or {}).get("ip_source")


class EnrollmentKey(Base):
    """Enrollment keys for device adoption."""
    __tablename__ = "enrollment_keys"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    org_id: Mapped[str] = mapped_column(String(50), default="default")
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Usage tracking
    uses: Mapped[int] = mapped_column(Integer, default=0)
    max_uses: Mapped[int | None] = mapped_column(Integer, nullable=True)  # None = unlimited

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CommandStatus(str, Enum):
    PENDING = "pending"      # Waiting to be picked up by agent
    DELIVERED = "delivered"  # Agent picked up the command
    RUNNING = "running"      # Agent is executing
    COMPLETED = "completed"  # Finished successfully
    FAILED = "failed"        # Finished with error
    TIMEOUT = "timeout"      # No response within timeout


class DeviceCommand(Base):
    """Command queue for agent mode devices."""
    __tablename__ = "device_commands"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    command_id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False)  # UUID for tracking
    device_id: Mapped[int] = mapped_column(Integer, nullable=False)  # FK to devices.id
    serial: Mapped[str] = mapped_column(String(100), nullable=False)  # For agent lookup

    # Command details
    command_type: Mapped[str] = mapped_column(String(20), default="cli")  # cli, script, api
    command: Mapped[str] = mapped_column(Text, nullable=False)

    # Status tracking
    status: Mapped[str] = mapped_column(String(20), default="pending")

    # Results
    output: Mapped[str | None] = mapped_column(Text, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    exit_code: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Timing
    timeout_seconds: Mapped[int] = mapped_column(Integer, default=30)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Who initiated the command
    user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
