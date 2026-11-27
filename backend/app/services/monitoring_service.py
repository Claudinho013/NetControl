from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import DeviceCheck
from app.models.device import DeviceStatus
from app.schemas.device_check import CheckPage, CheckResponse
from app.services import icmp_admission, icmp_service
from app.services.device_service import require_device, transaction


def check_device(db: Session, device_id: UUID, *, interval: int | None = None) -> CheckResponse:
    with transaction(db):
        device = require_device(db, device_id)
        if not device.monitoring_enabled:
            raise HTTPException(409, "Device monitoring disabled")
        host = icmp_service.allowed_host(device.ip_address)
        version = device.updated_at

    try:
        with icmp_admission.reserve(db, host, device_id=device_id, interval=interval) as owner:
            result = icmp_service.ping(host)
            with Session(owner) as writer, transaction(writer):
                device = require_device(writer, device_id, for_update=True)
                if (not device.monitoring_enabled or device.ip_address != host
                        or device.updated_at != version):
                    raise HTTPException(409, "Device changed during check")
                row = DeviceCheck(device_id=device_id, check_type="icmp", **result.model_dump())
                writer.add(row)
                device.status = result.status
                if result.status == DeviceStatus.ONLINE:
                    device.last_seen_at = result.checked_at
                device.updated_at = func.statement_timestamp()
                writer.flush()
                writer.refresh(row)
                return CheckResponse.model_validate(row)
    except SQLAlchemyError:
        raise HTTPException(503, "Database unavailable") from None


def ordered_checks(device_id):
    return select(DeviceCheck).where(DeviceCheck.device_id == device_id).order_by(
        DeviceCheck.checked_at.desc(), DeviceCheck.id.desc()
    )


def history(db: Session, device_id: UUID, offset: int, limit: int) -> CheckPage:
    with transaction(db):
        require_device(db, device_id)
        total = db.scalar(select(func.count()).select_from(DeviceCheck)
                          .where(DeviceCheck.device_id == device_id))
        rows = db.scalars(ordered_checks(device_id).offset(offset).limit(limit)).all()
        return CheckPage(items=rows, total=total, offset=offset, limit=limit)


def latest(db: Session, device_id: UUID) -> CheckResponse:
    with transaction(db):
        require_device(db, device_id)
        row = db.scalar(ordered_checks(device_id).limit(1))
        if row is None:
            raise HTTPException(404, "No checks for this device")
        return CheckResponse.model_validate(row)
