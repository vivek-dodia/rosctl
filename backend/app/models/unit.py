"""Units of a site and the people reachable at them."""
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Unit(Base):
    """
    One apartment or suite at a site, copied from its NetBox tenant (see ``core/units.py``).
    A unit whose tenant is gone from NetBox is kept and marked `removed_at`, so the people and
    history attached to it are not lost.
    """
    __tablename__ = "units"
    __table_args__ = (
        Index("ix_units_site", "site_id", "building_code"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    netbox_tenant_id: Mapped[int] = mapped_column(Integer, nullable=False, unique=True)
    site_id: Mapped[int] = mapped_column(Integer, ForeignKey("sites.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)             # 000027.001.Unit101
    unit: Mapped[str] = mapped_column(String(100), nullable=False)             # 101
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)  # the account name in Splynx
    group_name: Mapped[str] = mapped_column(String(100), nullable=False, default="")       # 000027.001
    building_code: Mapped[str] = mapped_column(String(50), nullable=False, default="")     # 001
    building_name: Mapped[str | None] = mapped_column(String(255), nullable=True)          # the building's address
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class UnitContact(Base):
    """
    A person reachable at a unit. Kept in rosctl only. `phone` is normalised
    (`core.units.normalize_phone`) so a caller's number can be looked up; the same number may be
    on several units (a property manager), and a unit may have several numbers.
    """
    __tablename__ = "unit_contacts"
    __table_args__ = (
        Index("ix_unit_contacts_phone", "phone"),
        Index("ix_unit_contacts_unit", "unit_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    unit_id: Mapped[int] = mapped_column(Integer, ForeignKey("units.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(16), nullable=False, default="manual", server_default="manual")  # manual | call | splynx
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
