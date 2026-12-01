import logging
import re
import subprocess
import time
from ipaddress import ip_network
from threading import Lock

from fastapi import HTTPException
from sqlalchemy import update
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.device import DeviceStatus
from app.models.discovery import DiscoveryScan
from app.services.device_service import transaction
from app.services.icmp_admission import reserve
from app.services.icmp_service import allowed_host, ping


# One API process owns the background tasks. Reconcile only abandoned tasks.
_recovery_lock = Lock()
_startup_pending = True
_failed_scans: set[int] = set()
logger = logging.getLogger(__name__)


def targets(value):
    if not re.fullmatch(r'[0-9.]+/(?:0|[1-9][0-9]?)', value):
        raise ValueError('Expected an IPv4 CIDR with a prefix length')
    network = ip_network(value, strict=True)
    if network.version != 4 or network.num_addresses > 64:
        raise ValueError('Only IPv4 networks with up to 64 addresses are supported')
    if not any(network.subnet_of(n) for n in settings.ICMP_ALLOWED_NETWORKS if n.version == 4):
        raise ValueError('Network is not authorized')
    hosts = list(network.hosts())
    for host in hosts:
        allowed_host(host)
    return hosts


def metadata(host):
    def command(args):
        try:
            return subprocess.run(
                args, capture_output=True, text=True, errors="replace", timeout=2, check=False,
            ).stdout
        except (OSError, subprocess.TimeoutExpired):
            return ''

    neighbor = command(['/usr/sbin/ip', 'neigh', 'show', 'to', str(host)])
    match = re.search(r'\blladdr ([0-9a-fA-F:]{17})\b', neighbor)
    names = command(['/usr/bin/getent', 'hosts', str(host)]).split()
    hostname = names[1] if len(names) > 1 and re.fullmatch(r'[A-Za-z0-9_.-]{1,150}', names[1]) else None
    return {'mac': match.group(1).lower() if match else None, 'hostname': hostname}


def probe(host, db):
    with reserve(db, allowed_host(host)):
        result = ping(host)
    if result.status == DeviceStatus.ONLINE:
        return {'ip': str(host), 'status': 'responded', **metadata(host)}
    status = 'no_reply' if result.status == DeviceStatus.OFFLINE else 'unknown'
    return {'ip': str(host), 'status': status}


def recover():
    global _startup_pending
    with _recovery_lock:
        if not _startup_pending and not _failed_scans:
            return
        running = update(DiscoveryScan).where(DiscoveryScan.status == 'running')
        with SessionLocal() as db, transaction(db):
            if _startup_pending:
                db.execute(running.values(status='interrupted'))
            elif _failed_scans:
                db.execute(running.where(DiscoveryScan.id.in_(_failed_scans)).values(status='failed'))
        _startup_pending = False
        _failed_scans.clear()


def run_scan(scan_id, hosts):
    try:
        for host in hosts:
            deadline = time.monotonic() + 120
            while True:
                with SessionLocal() as db:
                    scan = db.get(DiscoveryScan, scan_id)
                    if not scan or scan.status != 'running':
                        return
                try:
                    with SessionLocal() as db:
                        result = probe(host, db)
                    break
                except HTTPException as exc:
                    if exc.status_code != 429:
                        raise
                    if time.monotonic() >= deadline:
                        result = {'ip': str(host), 'status': 'unknown'}
                        break
                    time.sleep(2)
            with SessionLocal.begin() as db:
                scan = db.get(DiscoveryScan, scan_id, with_for_update=True)
                if scan.status != 'running':
                    return
                scan.results = [*scan.results, result]
                scan.completed += 1
        with SessionLocal.begin() as db:
            scan = db.get(DiscoveryScan, scan_id, with_for_update=True)
            if scan.status == 'running':
                scan.status = 'completed'
    except Exception:
        logger.exception("Discovery scan failed: %s", scan_id)
        with _recovery_lock:
            _failed_scans.add(scan_id)
        try:
            recover()
        except (HTTPException, SQLAlchemyError):
            logger.warning("Deferring discovery recovery until database reconnects")
