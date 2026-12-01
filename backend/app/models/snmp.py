from datetime import datetime
from uuid import UUID
from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base

class SnmpProfile(Base):
    __tablename__ = 'snmp_profiles'
    device_id: Mapped[UUID] = mapped_column(ForeignKey('devices.id', ondelete='CASCADE'), primary_key=True)
    credential_ref: Mapped[str] = mapped_column(String(64))
    port: Mapped[int]
    enabled: Mapped[bool]

class SnmpSample(Base):
    __tablename__ = 'snmp_samples'
    __table_args__ = (Index('ix_snmp_samples_device_time', 'device_id', 'collected_at'),)
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    device_id: Mapped[UUID] = mapped_column(ForeignKey('devices.id', ondelete='CASCADE'))
    collected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    status: Mapped[str] = mapped_column(String(20))
    metrics: Mapped[dict] = mapped_column(JSONB)
