"""PoE readings of switches."""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Float, ForeignKey, Index, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class PoeSample(Base):
    """One reading of a device's PoE-out ports (see ``core/poe.py``)."""
    __tablename__ = "poe_samples"
    __table_args__ = (
        Index("ix_poe_samples_device_time", "device_id", "sampled_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(Integer, ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    sampled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    watts: Mapped[float] = mapped_column(Float, nullable=False, default=0)          # drawn by the powered ports
    ports: Mapped[int] = mapped_column(Integer, nullable=False, default=0)          # PoE-out ports on the device
    ports_powered: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ports_fault: Mapped[int] = mapped_column(Integer, nullable=False, default=0)    # short circuit, overload, ...
