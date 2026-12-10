"""Throughput samples of the uplink of switches and routers."""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class UplinkTrafficSample(Base):
    """
    One reading of a device's uplink interface.

    `rx_counter` / `tx_counter` are the raw RouterOS byte counters; the newest row of a device
    is the collector's baseline. `rx_bps` / `tx_bps` are the average rates since the previous
    reading over `seconds`, and are null when there was nothing valid to compare with (first
    sample, reboot, a different uplink interface, or too long a gap).
    """
    __tablename__ = "uplink_traffic_samples"
    __table_args__ = (
        Index("ix_uplink_traffic_device_time", "device_id", "sampled_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(Integer, ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    sampled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    interface: Mapped[str] = mapped_column(String(64), nullable=False)
    rx_counter: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    tx_counter: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    rx_bps: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    tx_bps: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
