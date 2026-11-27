from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.routes.devices import Database
from app.schemas.device_check import CheckPage, CheckResponse
from app.services import monitoring_service

router = APIRouter(prefix="/devices", tags=["Monitoring"])


@router.post("/{device_id}/check", status_code=201)
def check_device(device_id: UUID, db: Database) -> CheckResponse:
    return monitoring_service.check_device(db, device_id)


@router.get("/{device_id}/checks")
def checks(device_id: UUID, db: Database, offset: Annotated[int, Query(ge=0, le=2**63-1)] = 0,
           limit: Annotated[int, Query(ge=1, le=100)] = 20) -> CheckPage:
    return monitoring_service.history(db, device_id, offset, limit)


@router.get("/{device_id}/checks/latest")
def latest(device_id: UUID, db: Database) -> CheckResponse:
    return monitoring_service.latest(db, device_id)
