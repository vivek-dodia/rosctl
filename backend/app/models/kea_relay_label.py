from datetime import datetime

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class KeaRelayLabel(Base):
    """
    A name an operator gave to a DHCP relay rosctl does not manage (an OLT, a third-party switch).

    Keyed by the option 82 remote-id as Kea stores it. Relays that match a rosctl device take
    that device's name instead; the label only shows where there is no such device.
    """
    __tablename__ = "kea_relay_labels"

    remote_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    label: Mapped[str] = mapped_column(String(100), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
