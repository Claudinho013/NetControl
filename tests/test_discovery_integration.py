import json
import secrets
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from sqlalchemy.orm import sessionmaker
from app.services import discovery
from psycopg import sql
from ipaddress import ip_address
from app.services.icmp_admission import reserve
import time
from datetime import timedelta
from http.client import HTTPConnection
from test_device_crud import DatabaseApiCase, DEVICES, BACKEND
from app.core.auth import digest, hasher, now
from app.models.auth import User, LoginSession
from app.models.discovery import DiscoveryScan

PATH = '/api/v1/discovery'


class DiscoveryIntegrationTests(DatabaseApiCase):
    def token_for(self, role):
        username = 'discovery-' + secrets.token_hex(8)
        token = secrets.token_urlsafe(32)
        with self.isolated_session() as db, db.begin():
            db.add(User(username=username, password_hash=hasher.hash(secrets.token_urlsafe(24)), role=role, active=True))
            db.flush()
            db.add(LoginSession(digest=digest(token), username=username, expires=now()+timedelta(hours=1)))
        return token

    def call(self, method, path, token='', body=None, csrf=True):
        headers = {'Content-Type': 'application/json', 'Cookie': 'netcontrol_session='+token}
        if csrf:
            headers['X-NetControl-Request'] = '1'
        conn = HTTPConnection('127.0.0.1', self.port, timeout=15)
        try:
            conn.request(method, path, json.dumps(body) if body is not None else None, headers)
            response = conn.getresponse()
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
        finally:
            conn.close()

    def test_permissions(self):
        self.assertEqual(self.call('GET', PATH)[0], 401)
        viewer = self.token_for('viewer')
        self.assertEqual(self.call('GET', PATH, viewer)[0], 200)
        for path, body in [(PATH, {'network':'127.0.0.1/32'}), (PATH+'/999/cancel', {}), (PATH+'/999/import', {'addresses':['127.0.0.1']})]:
            self.assertEqual(self.call('POST', path, viewer, body)[0], 403)
        operator = self.token_for('operator')
        self.assertEqual(self.call('POST', PATH, operator, {'network':'127.0.0.1/32'}, csrf=False)[0], 403)
        self.assertEqual(self.call('POST', PATH, operator, {'network':'192.0.2.1/32'})[0], 422)

    def test_real_scan_and_import(self):
        scan = self.request('POST', PATH, 202, {'network':'127.0.0.1/32'})
        deadline = time.monotonic()+35
        while time.monotonic() < deadline:
            scan = next(s for s in self.request('GET', PATH, 200) if s['id']==scan['id'])
            if scan['status'] != 'running':
                break
            time.sleep(.5)
        self.assertEqual(scan['status'], 'completed')
        self.assertEqual(scan['completed'], 1)
        self.assertEqual(scan['results'][0]['status'], 'responded')
        path = f"{PATH}/{scan['id']}/import"
        self.assertEqual(self.request('POST', path, 201, {'addresses':['127.0.0.1']}), {'imported':1,'skipped':0})
        self.assertEqual(self.request('POST', path, 201, {'addresses':['127.0.0.1']}), {'imported':0,'skipped':1})
        self.request('POST', path, 422, {'addresses':['192.0.2.1']})
        devices = self.request('GET', DEVICES+'?ip_address=127.0.0.1', 200)
        self.assertEqual(devices['total'], 1)
        self.assertFalse(devices['items'][0]['monitoring_enabled'])
        self.request('POST', f"{PATH}/{scan['id']}/cancel", 409, {})

    def test_cancel_and_batch(self):
        with self.isolated_session() as db, db.begin():
            scan = DiscoveryScan(network='127.0.0.0/30', username='regression-admin', status='running', total=2, completed=2, results=[{'ip':'127.0.0.2','status':'responded'},{'ip':'127.0.0.3','status':'responded'}])
            db.add(scan)
            db.flush()
            scan_id = scan.id
        self.assertEqual(self.request('POST', f'{PATH}/{scan_id}/cancel', 200, {})['status'], 'cancelled')
        barrier = Barrier(2)
        def submit():
            barrier.wait(timeout=5)
            return self.request('POST', f'{PATH}/{scan_id}/import', 201,
                                {'addresses':['127.0.0.2','127.0.0.3', '127.0.0.2']})
        with ThreadPoolExecutor(2) as pool:
            futures = [pool.submit(submit) for _ in range(2)]
            self.assertEqual(sorted((f.result()['imported'] for f in futures)), [0, 2])

    def test_schema_matches_migration(self):
        subprocess.run([sys.executable, '-m', 'alembic', 'check'], cwd=BACKEND,
                       env=self.env, check=True)

    def test_recovery_after_unavailable_startup(self):
        with self.isolated_session() as db:
            with db.begin():
                scan = DiscoveryScan(network='127.0.0.1/32', username='regression-admin',
                                     status='running', total=1, completed=0, results=[])
                db.add(scan)
                db.flush()
                scan_id = scan.id
            with patch.object(discovery, '_startup_pending', True):
                with patch.object(discovery, 'SessionLocal', side_effect=ConnectionError):
                    with self.assertRaises(ConnectionError):
                        discovery.recover()
                with patch.object(discovery, 'SessionLocal', sessionmaker(db.get_bind())):
                    discovery.recover()
            db.expire_all()
            self.assertEqual(db.get(DiscoveryScan, scan_id).status, 'interrupted')

    def test_operator_cancels_active_scan(self):
        operator = self.token_for('operator')
        self.age_admissions()
        with self.isolated_session() as db, reserve(db, ip_address('127.0.0.1')):
            status, scan = self.call('POST', PATH, operator, {'network': '127.0.0.1/32'})
            self.assertEqual(status, 202)
            self.assertEqual(self.call('POST', PATH, operator, {'network': '127.0.0.1/32'})[0], 409)
            status, cancelled = self.call('POST', f"{PATH}/{scan['id']}/cancel", operator, {})
            self.assertEqual(status, 200)
            self.assertEqual((cancelled['status'], cancelled['results']), ('cancelled', []))
        self.age_admissions()

    def test_task_failure_during_database_outage(self):
        with self.isolated_session() as db:
            with db.begin():
                scan = DiscoveryScan(network='127.0.0.1/32', username='regression-admin',
                                     status='running', total=1, completed=0, results=[])
                db.add(scan)
                db.flush()
                scan_id = scan.id
            name = sql.Identifier(self.database)
            with patch.object(discovery, 'SessionLocal', sessionmaker(db.get_bind())), \
                 patch.object(discovery, '_startup_pending', False), \
                 patch.object(discovery, '_failed_scans', set()):
                self.admin.execute(sql.SQL('ALTER DATABASE {} ALLOW_CONNECTIONS false').format(name))
                try:
                    self.admin.execute('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s', (self.database,))
                    with self.assertLogs(discovery.logger, level='WARNING'):
                        discovery.run_scan(scan_id, [ip_address('127.0.0.1')])
                    self.assertIn(scan_id, discovery._failed_scans)
                finally:
                    self.admin.execute(sql.SQL('ALTER DATABASE {} ALLOW_CONNECTIONS true').format(name))
                discovery.recover()
            self.assertEqual(db.get(DiscoveryScan, scan_id).status, 'failed')
