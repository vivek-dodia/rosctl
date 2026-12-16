from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import String, Integer, DateTime, case, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.device import Device


class Site(Base):
    """Sites for organizing devices by location."""
    __tablename__ = "sites"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Relationship to devices
    devices: Mapped[list["Device"]] = relationship(back_populates="site")


def site_label():
    """SQL for the name people know a site by: "Liberty Terrace (000017)" when the site has a
    description (the property's name, copied from NetBox), otherwise the site's own name."""
    title = func.nullif(func.trim(Site.description), "")
    return case((title.isnot(None), title + " (" + Site.name + ")"), else_=Site.name)
