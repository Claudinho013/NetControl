from datetime import datetime
from ipaddress import IPv4Address, IPv6Address

from sqlalchemy import CheckConstraint, DateTime
from sqlalchemy.dialects.postgresql import INET
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class IcmpAdmission(Base):
    """Twelve reusable entries retain starts even after a process exits."""
    __tablename__ = "icmp_admissions"
    __table_args__ = (CheckConstraint("id BETWEEN 0 AND 11", name="ck_icmp_admission_id"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    host: Mapped[IPv4Address | IPv6Address] = mapped_column(INET)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    lane: Mapped[int]
    released: Mapped[bool]
