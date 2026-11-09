"""Per-prefix DHCP usage snapshot: NetBox CGNAT prefixes joined with Kea active leases."""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class KeaPrefix(Base):
    """
    One row per NetBox prefix carrying the configured CGNAT prefix role.

    Refreshed by the Kea scheduler on every sync: prefix metadata comes from NetBox,
    the lease counts from Kea. Sites that are not on DHCP yet simply show zero leases.
    """
    __tablename__ = "kea_prefixes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    netbox_prefix_id: Mapped[int] = mapped_column(Integer, nullable=False, unique=True, index=True)
    prefix: Mapped[str] = mapped_column(String(64), nullable=False)  # CIDR
    site_name: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    site_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("sites.id", ondelete="SET NULL"), nullable=True)
    role_slug: Mapped[str | None] = mapped_column(String(100), nullable=True)
    status: Mapped[str | None] = mapped_column(String(50), nullable=True)  # NetBox prefix status
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Parent / container prefixes (NetBox status "container" or has child prefixes). Leases are
    # attributed to their most specific prefix, so these only hold leases outside every child,
    # and they are kept out of the page totals.
    is_container: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    vlan: Mapped[str | None] = mapped_column(String(100), nullable=True)  # e.g. "000007.055.vlanCX (1055)"

    # Usage snapshot
    total_addresses: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # usable hosts in the prefix
    # Matching Kea subnet (by CIDR) and what Kea itself reports for it. pool_size is the number of
    # addresses in the subnet's configured pools — the real ceiling for utilization, since Kea
    # never hands out addresses outside its pools (e.g. .41-.250 = 210 of a /24's 254 hosts).
    kea_subnet_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    pool_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    assigned_addresses: Mapped[int | None] = mapped_column(Integer, nullable=True)  # Kea statistic
    declined_addresses: Mapped[int | None] = mapped_column(Integer, nullable=True)  # Kea statistic
    active_leases: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    mikrotik_leases: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # vendor OUI = MikroTik (likely CPEs)
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
