"""Per-day traffic totals for metered interfaces (LTE, WireGuard) on out-of-band devices."""
from datetime import date, datetime

from sqlalchemy import BigInteger, Date, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class InterfaceUsageDay(Base):
    """
    Bytes carried by one interface of one device on one UTC day.

    RouterOS only exposes counters since boot, so the usage collector samples them and adds
    the difference since its previous sample here. `last_rx` / `last_tx` hold that previous
    raw counter; the newest row per (device, interface) is the collector's baseline.
    """
    __tablename__ = "interface_usage_days"
    __table_args__ = (
        Index("ix_interface_usage_device_iface_day", "device_id", "interface", "day", unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(Integer, ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    interface: Mapped[str] = mapped_column(String(64), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # lte | wireguard
    day: Mapped[date] = mapped_column(Date, nullable=False)
    rx_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    tx_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    last_rx: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    last_tx: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
