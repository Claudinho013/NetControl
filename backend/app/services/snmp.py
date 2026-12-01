import asyncio
import json
import os
from ipaddress import ip_address, ip_network
from datetime import datetime, timezone
from sqlalchemy import select, func
from app.models import Device
from app.models.snmp import SnmpProfile, SnmpSample
from app.db.session import SessionLocal
from app.services.snmp_metrics import rate, memory_percent


def credentials(ref):
    value = json.loads(os.environ.get('NETCONTROL_SNMP_CREDENTIALS', '{}'))[ref]
    if not all(isinstance(value.get(k), str) and len(value[k]) >= (1 if k == 'username' else 8) for k in ('username', 'auth_key', 'priv_key')):
        raise ValueError('Invalid credential configuration')
    return value


def allowed(address):
    return any(ip_address(address) in ip_network(n) for n in json.loads(os.environ.get('NETCONTROL_SNMP_NETWORKS', '["127.0.0.1/32", "::1/128"]')))


async def collect(address, port, secret):
    from pysnmp.hlapi.v3arch.asyncio import (SnmpEngine, UsmUserData, UdpTransportTarget, Udp6TransportTarget, ContextData, ObjectType, ObjectIdentity, get_cmd, next_cmd, usmHMAC192SHA256AuthProtocol, usmAesCfb128Protocol)
    engine = SnmpEngine()
    try:
        auth = UsmUserData(secret['username'], secret['auth_key'], secret['priv_key'], authProtocol=usmHMAC192SHA256AuthProtocol, privProtocol=usmAesCfb128Protocol)
        target = await (Udp6TransportTarget if ':' in address else UdpTransportTarget).create((address, port), timeout=1, retries=0)
        async def query(command, oid):
            error, status, _, bindings = await command(engine, auth, target, ContextData(), ObjectType(ObjectIdentity(oid)), lookupMib=False)
            if error or status:
                raise RuntimeError('SNMP request failed')
            key, value = bindings[0]
            if value.__class__.__name__ in ('NoSuchObject', 'NoSuchInstance', 'EndOfMibView'):
                return None, None
            return str(key), value
        async def walk(oid):
            result = {}
            cursor = oid
            for _ in range(128):
                key, value = await query(next_cmd, cursor)
                if not key or not key.startswith(oid + '.') or key == cursor:
                    break
                result[key[len(oid)+1:]] = value
                cursor = key
            return result
        _, uptime = await query(get_cmd, '1.3.6.1.2.1.1.3.0')
        if uptime is None:
            raise RuntimeError('Missing uptime')
        cpu = await walk('1.3.6.1.2.1.25.3.3.1.2')
        loads = [int(v) for v in cpu.values() if 0 <= int(v) <= 100]
        storage = '1.3.6.1.2.1.25.2.3.1.'
        types, units, sizes, used = [await walk(storage + str(i)) for i in (2,4,5,6)]
        memory = memory_percent([(int(sizes[k]), int(used[k]), int(units[k])) for k in types.keys() & units.keys() & sizes.keys() & used.keys() if str(types[k]) == '1.3.6.1.2.1.25.2.1.2'])
        base = '1.3.6.1.2.1.'
        names, states, speeds, incoming, outgoing, discontinuity = [await walk(base + oid) for oid in ('2.2.1.2','2.2.1.8','31.1.1.1.15','31.1.1.1.6','31.1.1.1.10','31.1.1.1.19')]
        interfaces = [{'index': k, 'name': str(v)[:200], 'state': int(states[k]) if k in states else None, 'speed_mbps': int(speeds[k]) if k in speeds else None, 'in_octets': str(incoming[k]) if k in incoming else None, 'out_octets': str(outgoing[k]) if k in outgoing else None, 'discontinuity': int(discontinuity[k]) if k in discontinuity else None} for k,v in names.items()]
        return {'uptime_ticks': int(uptime), 'cpu_pct': round(sum(loads)/len(loads),2) if loads else None, 'memory_pct': memory, 'interfaces': interfaces}
    finally:
        engine.close_dispatcher()


def poll(device_id, interval=60):
    # Dedicated session lock serializes all SNMP collection across processes.
    from app.db.session import engine
    with engine.connect() as guard:
        if not guard.scalar(select(func.pg_try_advisory_lock(170001))):
            return False
        guard.commit()
        try:
            with SessionLocal() as db:
                profile = db.get(SnmpProfile, device_id)
                device = db.get(Device, device_id)
                if not profile or not profile.enabled or not device:
                    return False
                address, port, ref = str(device.ip_address), profile.port, profile.credential_ref
                previous = db.scalar(select(SnmpSample).where(SnmpSample.device_id == device_id).order_by(SnmpSample.collected_at.desc()).limit(1))
                now = datetime.now(timezone.utc)
                if previous and (now-previous.collected_at).total_seconds() < interval:
                    return False
                old = previous.metrics if previous and previous.status == 'ok' else {}
                elapsed = (now-previous.collected_at).total_seconds() if previous else 0
            try:
                if not allowed(address):
                    raise ValueError('Not authorized')
                metrics = asyncio.run(asyncio.wait_for(collect(address, port, credentials(ref)), timeout=30))
                status = 'ok'
            except Exception:
                metrics, status = {}, 'unavailable'
            for interface in metrics.get('interfaces', []):
                prior = next((i for i in old.get('interfaces', []) if i['index'] == interface['index'] and i['name'] == interface['name']), {})
                for direction in ('in', 'out'):
                    a, b = prior.get(direction+'_octets'), interface.get(direction+'_octets')
                    interface[direction+'_bps'] = rate(int(a) if a is not None else None, int(b) if b is not None else None, elapsed, old.get('uptime_ticks'), metrics.get('uptime_ticks'), prior.get('discontinuity'), interface.get('discontinuity'))
            with SessionLocal.begin() as db:
                device = db.get(Device, device_id, with_for_update=True)
                current = db.get(SnmpProfile, device_id, with_for_update=True)
                if current and device and current.enabled and (str(device.ip_address), current.port, current.credential_ref) == (address, port, ref):
                    db.add(SnmpSample(device_id=device_id, collected_at=now, status=status, metrics=metrics))
                    return True
            return False
        finally:
            guard.rollback()
            guard.execute(select(func.pg_advisory_unlock(170001)))
            guard.commit()
