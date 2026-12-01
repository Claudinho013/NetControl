from ipaddress import ip_network, ip_address

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, text

from app.core.auth import protect
from app.db.session import SessionLocal
from app.models.discovery import DiscoveryScan
from app.models.device import Device
from app.services.device_service import transaction
from app.services.discovery import targets, recover, run_scan
from app.schemas.device import DeviceCreate
from app.repositories.device_repository import create

router = APIRouter(prefix='/discovery', tags=['Discovery'])


class ScanRequest(BaseModel):
    network: str = Field(max_length=43)


class ImportRequest(BaseModel):
    addresses: list[str] = Field(min_length=1, max_length=64)


def known_addresses(db, scans):
    addresses = {result['ip'] for scan in scans for result in scan.results}
    if not addresses:
        return set()
    query = select(Device.ip_address).where(Device.ip_address.in_(addresses))
    return {str(ip) for ip in db.scalars(query)}


def serialize(scan, known):
    fields = ('id', 'network', 'username', 'status', 'total', 'completed', 'created_at')
    payload = {key: getattr(scan, key) for key in fields}
    payload['results'] = [dict(r, registered=r['ip'] in known) for r in scan.results]
    return payload


@router.get('')
def history(user=Depends(protect)):
    recover()
    with SessionLocal() as db, transaction(db):
        scans = list(db.scalars(select(DiscoveryScan).order_by(DiscoveryScan.id.desc()).limit(30)))
        known = known_addresses(db, scans)
        return [serialize(scan, known) for scan in scans]


@router.post('', status_code=202)
def start(data: ScanRequest, tasks: BackgroundTasks, user=Depends(protect)):
    try:
        hosts = targets(data.network)
    except (ValueError, HTTPException):
        raise HTTPException(422, 'Invalid or unauthorized network (maximum 64 IPv4 addresses)') from None
    recover()
    with SessionLocal() as db, transaction(db):
        db.execute(text('SELECT pg_advisory_xact_lock(150001)'))
        if db.scalar(select(DiscoveryScan.id).where(DiscoveryScan.status == 'running').limit(1)):
            raise HTTPException(409, 'A scan is already running')
        scan = DiscoveryScan(
            network=str(ip_network(data.network)), username=user['username'],
            status='running', total=len(hosts), completed=0, results=[],
        )
        db.add(scan)
        db.flush()
        payload = serialize(scan, set())
    tasks.add_task(run_scan, payload['id'], hosts)
    return payload


@router.post('/{scan_id}/cancel')
def cancel(scan_id: int, user=Depends(protect)):
    recover()
    with SessionLocal() as db, transaction(db):
        scan = db.get(DiscoveryScan, scan_id, with_for_update=True)
        if not scan:
            raise HTTPException(404, 'Scan not found')
        if scan.status != 'running':
            raise HTTPException(409, 'Scan is not running')
        scan.status = 'cancelled'
        return serialize(scan, known_addresses(db, [scan]))


@router.post('/{scan_id}/import', status_code=201)
def import_devices(scan_id: int, data: ImportRequest, user=Depends(protect)):
    recover()
    with SessionLocal() as db, transaction(db):
        db.execute(text('SELECT pg_advisory_xact_lock(150002)'))
        scan = db.get(DiscoveryScan, scan_id)
        if not scan:
            raise HTTPException(404, 'Scan not found')
        observed = {r['ip']: r for r in scan.results if r['status'] == 'responded'}
        addresses = list(dict.fromkeys(data.addresses))
        if any(ip not in observed for ip in addresses):
            raise HTTPException(422, 'Only responding hosts can be imported')
        imported = skipped = 0
        for ip in addresses:
            if db.scalar(select(Device.id).where(Device.ip_address == ip_address(ip)).limit(1)):
                skipped += 1
                continue
            r = observed[ip]
            create(db, DeviceCreate(
                name=r.get('hostname') or ip, hostname=r.get('hostname'),
                mac_address=r.get('mac'), ip_address=ip,
                device_type='other', monitoring_enabled=False,
            ))
            imported += 1
        return {'imported': imported, 'skipped': skipped}
