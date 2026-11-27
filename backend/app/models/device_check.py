from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Index, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.device import DeviceStatus, enum_values


class DeviceCheck(Base):
    __tablename__ = "device_checks"
    __table_args__ = (
        CheckConstraint("check_type = 'icmp'", name="ck_device_checks_type"),
        CheckConstraint("packets_sent BETWEEN 0 AND 4", name="ck_device_checks_sent"),
        CheckConstraint("packets_received BETWEEN 0 AND 4 AND packets_received <= packets_sent",
                        name="ck_device_checks_received"),
        CheckConstraint("packet_loss BETWEEN 0 AND 100", name="ck_device_checks_loss"),
        CheckConstraint("latency_min_ms >= 0 AND latency_avg_ms >= 0 AND latency_max_ms >= 0 "
                        "AND latency_mdev_ms >= 0 AND latency_min_ms <= latency_avg_ms "
                        "AND latency_avg_ms <= latency_max_ms", name="ck_device_checks_latency"),
        Index("ix_device_checks_history", "device_id", "checked_at", "id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    device_id: Mapped[UUID] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"))
    check_type: Mapped[str] = mapped_column(String(4))
    status: Mapped[DeviceStatus] = mapped_column(
        Enum(DeviceStatus, native_enum=False, create_constraint=True,
             values_callable=enum_values, name="ck_device_checks_status")
    )
    packets_sent: Mapped[int | None]
    packets_received: Mapped[int | None]
    packet_loss: Mapped[Decimal | None] = mapped_column(Numeric(6, 3))
    latency_min_ms: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    latency_avg_ms: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    latency_max_ms: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    latency_mdev_ms: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    error_message: Mapped[str | None] = mapped_column(String(100))
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
