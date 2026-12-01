from ipaddress import ip_address
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models import Device
from app.models.ipam import Subnet, Reservation
from app.services.device_service import transaction
from app.services.ipam import network, describe, usable, occupancy, bounds

router = APIRouter(prefix='/ipam', tags=['IPAM'])

class SubnetInput(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    cidr: str = Field(min_length=1, max_length=43)
    name: str = Field(min_length=1, max_length=150)
    vlan: int | None = Field(default=None, ge=1, le=4094)

class ReservationInput(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    address: str = Field(min_length=1, max_length=39)
    label: str = Field(min_length=1, max_length=150)

def parse(value):
    try:
        return network(value)
    except ValueError:
        raise HTTPException(422, 'Use an aligned IPv4 or IPv6 CIDR') from None

def lock(db):
    db.execute(text('SELECT pg_advisory_xact_lock(180018001)'))

def require(db, id):
    row = db.get(Subnet, id)
    if row is None:
        raise HTTPException(404, 'Subnet not found')
    return row

def serialize(row):
    return dict(id=row.id, name=row.name, vlan=row.vlan, **describe(parse(row.cidr)))

@router.get('/calculate')
def calculate(cidr: str = Query(max_length=43)):
    return describe(parse(cidr))

@router.get('/subnets')
def list_subnets(db: Session = Depends(get_db)):
    with transaction(db):
        return [serialize(row) for row in db.scalars(select(Subnet).order_by(Subnet.name, Subnet.id))]

@router.post('/subnets', status_code=201)
def create(data: SubnetInput, db: Session = Depends(get_db)):
    net = parse(data.cidr)
    with transaction(db):
        lock(db)
        for row in db.scalars(select(Subnet)):
            other = parse(row.cidr)
            if net.version == other.version and net.overlaps(other):
                raise HTTPException(409, 'Overlapping subnet')
        row = Subnet(cidr=str(net), name=data.name, vlan=data.vlan)
        db.add(row)
        db.flush()
        return serialize(row)

@router.put('/subnets/{id}')
def update(id: UUID, data: SubnetInput, db: Session = Depends(get_db)):
    with transaction(db):
        lock(db)
        row = require(db, id)
        if str(parse(data.cidr)) != row.cidr:
            raise HTTPException(422, 'CIDR is immutable; create a new subnet')
        row.name, row.vlan = data.name, data.vlan
        return serialize(row)

@router.delete('/subnets/{id}', status_code=204)
def remove(id: UUID, db: Session = Depends(get_db)):
    with transaction(db):
        lock(db)
        row = require(db, id)
        if db.scalar(select(Reservation.id).where(Reservation.subnet_id == id).limit(1)):
            raise HTTPException(409, 'Remove reservations first')
        db.delete(row)

@router.post('/subnets/{id}/reservations', status_code=201)
def reserve(id: UUID, data: ReservationInput, db: Session = Depends(get_db)):
    try:
        addr = ip_address(data.address)
        if '%' in data.address:
            raise ValueError()
    except ValueError:
        raise HTTPException(422, 'Invalid host address') from None
    with transaction(db):
        lock(db)
        net = parse(require(db, id).cidr)
        if not usable(net, addr):
            raise HTTPException(422, 'Address outside usable range')
        if db.scalar(select(Reservation.id).where(Reservation.subnet_id == id, Reservation.address == str(addr))):
            raise HTTPException(409, 'Already reserved')
        row = Reservation(subnet_id=id, address=str(addr), label=data.label)
        db.add(row)
        db.flush()
        return dict(id=row.id, address=row.address, label=row.label)

@router.delete('/reservations/{id}', status_code=204)
def release(id: UUID, db: Session = Depends(get_db)):
    with transaction(db):
        lock(db)
        row = db.get(Reservation, id)
        if row is None:
            raise HTTPException(404, 'Reservation not found')
        db.delete(row)

@router.get('/subnets/{id}')
def detail(id: UUID, offset: int = Query(0, ge=0, le=2**128-1), limit: int = Query(64, ge=1, le=256), db: Session = Depends(get_db)):
    with transaction(db):
        row = require(db, id)
        net = parse(row.cidr)
        devices = db.scalars(select(Device).where(Device.ip_address.op('<<=')(text('CAST(:cidr AS inet)').bindparams(cidr=row.cidr)))).all()
        reservations = db.scalars(select(Reservation).where(Reservation.subnet_id == id)).all()
        groups = occupancy(net, devices, reservations)
        first, last = bounds(net)
        cls = type(net.network_address)
        entries = []
        for n in range(first+offset, min(first+offset+limit, last+1)):
            address = str(cls(n))
            entry = groups.get(address, {'devices': [], 'reservation': None})
            entries.append(dict(address=address, **entry))
        return dict(**serialize(row), occupied=len(groups), conflicts=sum(len(g['devices']) > 1 for g in groups.values()), reserved=len(reservations), entries=entries, offset=str(offset))
