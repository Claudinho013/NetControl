from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.auth import protect
from app.db.session import get_db
from app.models import Device
from app.models.snmp import SnmpProfile, SnmpSample
from app.services.device_service import transaction, require_device
from app.services.snmp import allowed

router = APIRouter(prefix='/snmp', tags=['SNMP'])

class Profile(BaseModel):
    model_config = ConfigDict(extra='forbid')
    credential_ref: str = Field(pattern=r'^[A-Za-z0-9_-]{1,64}$')
    port: int = Field(default=161, ge=1, le=65535)
    enabled: bool = False

@router.get('')
def overview(db: Session = Depends(get_db)):
    with transaction(db):
        rows = db.execute(select(Device, SnmpProfile).outerjoin(SnmpProfile, SnmpProfile.device_id == Device.id).order_by(Device.name))
        return [{'id': d.id, 'name': d.name, 'ip_address': str(d.ip_address), 'profile': Profile.model_validate(p, from_attributes=True) if p else None} for d,p in rows]

@router.put('/{device_id}/profile')
def configure(device_id: UUID, data: Profile, db: Session = Depends(get_db), user=Depends(protect)):
    if user['role'] != 'administrator':
        raise HTTPException(403, 'Administrator required')
    with transaction(db):
        device = require_device(db, device_id, for_update=True)
        if data.enabled and not allowed(str(device.ip_address)):
            raise HTTPException(422, 'Address not authorized')
        row = db.get(SnmpProfile, device_id)
        if row is None:
            row = SnmpProfile(device_id=device_id)
            db.add(row)
        for k,v in data.model_dump().items():
            setattr(row,k,v)
        return data

@router.get('/{device_id}/samples')
def history(device_id: UUID, db: Session = Depends(get_db)):
    with transaction(db):
        require_device(db, device_id)
        rows = db.scalars(select(SnmpSample).where(SnmpSample.device_id == device_id).order_by(SnmpSample.collected_at.desc()).limit(120))
        return [{'collected_at': r.collected_at, 'status': r.status, 'metrics': r.metrics} for r in rows]
