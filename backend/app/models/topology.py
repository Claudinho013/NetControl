from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Timestamps:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(),
                                                  onupdate=func.now())


class MapPosition(Timestamps, Base):
    __tablename__ = "topology_positions"
    __table_args__ = (CheckConstraint("abs(x) <= 10000000 AND abs(y) <= 10000000",
                                      name="ck_topology_coordinates"),)
    device_id: Mapped[UUID] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), primary_key=True)
    x: Mapped[float]
    y: Mapped[float]


class Connection(Timestamps, Base):
    __tablename__ = "topology_connections"
    __table_args__ = (CheckConstraint("source <> target", name="ck_topology_endpoints"),)
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    source: Mapped[UUID] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), index=True)
    target: Mapped[UUID] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    origin: Mapped[str] = mapped_column(String(20))
    description: Mapped[str] = mapped_column(String(200))
    source_interface: Mapped[str] = mapped_column(String(64))
    target_interface: Mapped[str] = mapped_column(String(64))


Index("uq_topology_pair", func.least(Connection.source, Connection.target),
      func.greatest(Connection.source, Connection.target), unique=True)
