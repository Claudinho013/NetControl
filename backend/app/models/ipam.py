from uuid import UUID
from sqlalchemy import ForeignKey, String, UniqueConstraint, CheckConstraint, func
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base

class Subnet(Base):
    __tablename__ = 'ipam_subnets'
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    cidr: Mapped[str] = mapped_column(String(43), unique=True)
    name: Mapped[str] = mapped_column(String(150))
    vlan: Mapped[int | None] = mapped_column()
    __table_args__ = (CheckConstraint('vlan BETWEEN 1 AND 4094', name='ck_ipam_vlan'),)

class Reservation(Base):
    __tablename__ = 'ipam_reservations'
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    subnet_id: Mapped[UUID] = mapped_column(ForeignKey('ipam_subnets.id', ondelete='CASCADE'))
    address: Mapped[str] = mapped_column(String(39))
    label: Mapped[str] = mapped_column(String(150))
    __table_args__ = (UniqueConstraint('subnet_id', 'address', name='uq_ipam_reservation'),)
