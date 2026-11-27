from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Device
from app.schemas.device import DeviceCreate, DeviceQuery, DeviceUpdate


def create(db: Session, data: DeviceCreate) -> Device:
    device = Device(**data.model_dump())
    db.add(device)
    db.flush()
    return device


def get(db: Session, device_id: UUID, *, for_update: bool = False) -> Device | None:
    return db.get(Device, device_id, with_for_update=for_update)


def list_and_count(db: Session, query: DeviceQuery) -> tuple[list[Device], int]:
    filters = []
    if query.name is not None:
        filters.append(Device.name.icontains(query.name, autoescape=True))
    for column, value in (
        (Device.ip_address, query.ip_address),
        (Device.device_type, query.device_type),
        (Device.status, query.status),
        (Device.monitoring_enabled, query.monitoring_enabled),
    ):
        if value is not None:
            filters.append(column == value)

    total = db.scalar(select(func.count()).select_from(Device).where(*filters))
    page = select(Device).where(*filters).order_by(Device.id).offset(query.offset).limit(query.limit)
    return list(db.scalars(page)), total


def update(db: Session, device: Device, data: DeviceUpdate) -> Device:
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(device, field, value)
    db.flush()
    return device


def delete(db: Session, device: Device) -> None:
    db.delete(device)
