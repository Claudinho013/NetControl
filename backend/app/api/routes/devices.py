from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.device import DeviceCreate, DeviceListResponse, DeviceQuery, DeviceResponse, DeviceUpdate
from app.services import device_service

router = APIRouter(prefix="/devices", tags=["Devices"])
Database = Annotated[Session, Depends(get_db)]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_device(data: DeviceCreate, db: Database) -> DeviceResponse:
    return device_service.create(db, data)


@router.get("")
def list_devices(query: Annotated[DeviceQuery, Query()], db: Database) -> DeviceListResponse:
    return device_service.list_devices(db, query)


@router.get("/{device_id}")
def get_device(device_id: UUID, db: Database) -> DeviceResponse:
    return device_service.get(db, device_id)


@router.patch("/{device_id}")
def update_device(device_id: UUID, data: DeviceUpdate, db: Database) -> DeviceResponse:
    return device_service.update(db, device_id, data)


@router.delete("/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_device(device_id: UUID, db: Database) -> Response:
    device_service.delete(db, device_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
