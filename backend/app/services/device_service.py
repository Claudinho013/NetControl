from contextlib import contextmanager
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.exc import DBAPIError, DataError, IntegrityError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.orm import Session

from app.models import Device
from app.repositories import device_repository as repository
from app.schemas.device import DeviceCreate, DeviceListResponse, DeviceQuery, DeviceResponse, DeviceUpdate


@contextmanager
def transaction(db: Session):
    try:
        with db.begin():
            yield
    except (IntegrityError, DataError):
        raise HTTPException(422, "Invalid device data") from None
    except (OperationalError, PoolTimeout):
        raise HTTPException(503, "Database unavailable") from None
    except DBAPIError as error:
        if error.connection_invalidated:
            raise HTTPException(503, "Database unavailable") from None
        raise HTTPException(500, "Database operation failed") from None


def require_device(db: Session, device_id: UUID, *, for_update: bool = False) -> Device:
    device = repository.get(db, device_id, for_update=for_update)
    if device is None:
        raise HTTPException(404, "Device not found")
    return device


def create(db: Session, data: DeviceCreate) -> DeviceResponse:
    with transaction(db):
        return DeviceResponse.model_validate(repository.create(db, data))


def get(db: Session, device_id: UUID) -> DeviceResponse:
    with transaction(db):
        return DeviceResponse.model_validate(require_device(db, device_id))


def list_devices(db: Session, query: DeviceQuery) -> DeviceListResponse:
    with transaction(db):
        items, total = repository.list_and_count(db, query)
        return DeviceListResponse(items=items, total=total, offset=query.offset, limit=query.limit)


def update(db: Session, device_id: UUID, data: DeviceUpdate) -> DeviceResponse:
    with transaction(db):
        device = require_device(db, device_id, for_update=True)
        return DeviceResponse.model_validate(repository.update(db, device, data))


def delete(db: Session, device_id: UUID) -> None:
    with transaction(db):
        repository.delete(db, require_device(db, device_id, for_update=True))
