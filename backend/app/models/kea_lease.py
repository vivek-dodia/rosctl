"""Kea lease history: per-prefix usage samples over time and the lease table itself."""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class KeaPrefixSample(Base):
    """
    One row per prefix per Kea sync (every ``kea_sync_interval`` minutes).

    Feeds the 24h / 7d / 30d / 90d lease graphs on the Kea DHCP pages. Kea keeps no lease
    history itself, so this starts accumulating when the integration is first enabled.
    Rows older than ``HISTORY_RETENTION_DAYS`` (kea_scheduler) are purged on each sync.
    """
    __tablename__ = "kea_prefix_samples"
    __table_args__ = (
        Index("ix_kea_prefix_samples_prefix_time", "prefix_id", "sampled_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    prefix_id: Mapped[int] = mapped_column(Integer, ForeignKey("kea_prefixes.id", ondelete="CASCADE"), nullable=False)
    sampled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    active_leases: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    mikrotik_leases: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Straight from Kea's statistics for the matching subnet (None when the prefix has no Kea subnet)
    assigned_addresses: Mapped[int | None] = mapped_column(Integer, nullable=True)
    pool_size: Mapped[int | None] = mapped_column(Integer, nullable=True)


class KeaLeaseRecord(Base):
    """
    Active IPv4 leases as last seen in Kea, keyed by (MAC, IP).

    Upserted on every sync: ``last_seen`` advances while the lease is present, ``active``
    flips to false once it disappears from Kea (``first_seen``/``last_seen`` then give the
    lease's lifetime). Each lease is attributed to its most specific NetBox prefix, and to
    an adopted rosctl device when the MAC is known. Inactive rows are purged after
    ``HISTORY_RETENTION_DAYS``.
    """
    __tablename__ = "kea_leases"
    __table_args__ = (
        UniqueConstraint("mac", "ip_address", name="uq_kea_leases_mac_ip"),
        Index("ix_kea_leases_prefix_active", "prefix_id", "active"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    mac: Mapped[str] = mapped_column(String(17), nullable=False, index=True)  # AA:BB:CC:DD:EE:FF
    ip_address: Mapped[str] = mapped_column(String(45), nullable=False)
    hostname: Mapped[str | None] = mapped_column(String(255), nullable=True)
    kea_subnet_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    prefix_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("kea_prefixes.id", ondelete="SET NULL"), nullable=True)
    vendor: Mapped[str | None] = mapped_column(String(255), nullable=True)  # IEEE OUI lookup
    # mikrotik | known | randomized (locally administered MAC, e.g. phone privacy MAC) | unknown
    vendor_class: Mapped[str] = mapped_column(String(20), nullable=False, default="unknown", index=True)
    # DHCP option 82 (relay agent information), recorded when kea-dhcp4 runs with store-extended-info.
    # circuit_id is the relay's port ("sfp-sfpplus2:50" = port:vlan), remote_id the relay (its MAC).
    circuit_id: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    remote_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    relay_info: Mapped[str | None] = mapped_column(String(1024), nullable=True)  # raw sub-options hex
    state: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cltt: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # client last transaction
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    first_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    device_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("devices.id", ondelete="SET NULL"), nullable=True)
    # Which access point this client was last seen on (WiFi collector, from the AP's registration
    # table). Kept after the client roams away or disconnects; ap_seen_at says how fresh it is.
    ap_device_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("devices.id", ondelete="SET NULL"), nullable=True, index=True)
    ap_interface: Mapped[str | None] = mapped_column(String(64), nullable=True)
    ap_ssid: Mapped[str | None] = mapped_column(String(64), nullable=True)
    ap_signal: Mapped[int | None] = mapped_column(Integer, nullable=True)  # dBm
    ap_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class WifiApSample(Base):
    """Per-AP client counts from the WiFi collector, one row per AP per run (90-day retention)."""
    __tablename__ = "wifi_ap_samples"
    __table_args__ = (
        Index("ix_wifi_ap_samples_device_time", "device_id", "sampled_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(Integer, ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    sampled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    clients: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    authorized: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    clients_2g: Mapped[int | None] = mapped_column(Integer, nullable=True)
    clients_5g: Mapped[int | None] = mapped_column(Integer, nullable=True)
    clients_6g: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Signal quality at sample time: mean client signal (dBm) and how many were below the weak threshold
    signal_avg: Mapped[int | None] = mapped_column(Integer, nullable=True)
    clients_weak: Mapped[int | None] = mapped_column(Integer, nullable=True)
