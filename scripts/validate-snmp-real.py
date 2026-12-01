"""Opt-in real SNMP integration; uses disposable database and loopback agent."""
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tests'))
sys.path.insert(0, str(ROOT / 'backend'))
from test_device_crud import DatabaseApiCase, BACKEND


def stop(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=40)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


class RealSnmp(DatabaseApiCase):
    def test_real_worker(self):
        self.assertTrue(self.database.startswith('netcontrol_test_'))
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.bind(('127.0.0.1', 1161))
        agent_path = shutil.which('snmpd') or '/usr/sbin/snmpd'
        secret = dict(username='nc_lab', auth_key=secrets.token_hex(24), priv_key=secrets.token_hex(24))
        with tempfile.TemporaryDirectory(prefix='nc-snmp-') as folder:
            directory = Path(folder)
            config = directory / 'snmpd.conf'
            config.write_text('agentaddress udp:127.0.0.1:1161\nrouser nc_lab priv\n' + f"createUser nc_lab SHA-256 {secret['auth_key']} AES {secret['priv_key']}\n")
            config.chmod(0o600)
            persistent = directory / 'persistent'
            persistent.mkdir(mode=0o700)
            env = {**self.env, 'SNMP_PERSISTENT_DIR': str(persistent), 'SNMPCONFPATH': str(directory), 'MIBS': ''}
            agent = subprocess.Popen([agent_path, '-f', '-Lo', '-C', '-c', str(config), '-p', str(directory / 'agent.pid')], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            worker = None
            try:
                time.sleep(2)
                self.assertIsNone(agent.poll(), 'Temporary agent exited')
                device = self.create(ip_address='127.0.0.1', device_type='server')
                path = '/api/v1/snmp/' + device['id']
                self.request('PUT', path+'/profile', 200, dict(credential_ref='lab', port=1161, enabled=True))
                env = {**self.env, 'NETCONTROL_SNMP_ENABLED':'true', 'NETCONTROL_SNMP_NETWORKS':'["127.0.0.1/32"]', 'NETCONTROL_SNMP_CREDENTIALS':json.dumps({'lab':secret})}
                def start_worker():
                    return subprocess.Popen([sys.executable, '-m', 'app.workers.snmp_worker'], cwd=BACKEND, env=env)
                def wait_sample(count):
                    deadline = time.monotonic()+100
                    while time.monotonic()<deadline:
                        self.assertIsNone(worker.poll(), 'Worker exited')
                        rows = self.request('GET', path+'/samples', 200)
                        if len(rows)>=count:
                            return rows[0]
                        time.sleep(1)
                    self.fail('Worker did not persist sample')
                # Net-SNMP may need an initial CPU sampling interval.
                import asyncio
                from app.services.snmp import collect
                deadline = time.monotonic() + 90
                while True:
                    probe = asyncio.run(asyncio.wait_for(
                        collect('127.0.0.1', 1161, secret), timeout=30))
                    print('Probe: uptime=%s CPU=%s RAM=%s interfaces=%s' % (
                        probe.get('uptime_ticks'), probe.get('cpu_pct'),
                        probe.get('memory_pct'), len(probe.get('interfaces', []))), flush=True)
                    if probe.get('cpu_pct') is not None or time.monotonic() >= deadline:
                        break
                    time.sleep(5)
                self.assertIsNotNone(probe.get('cpu_pct'), 'CPU unavailable after agent warmup')
                worker = start_worker()
                sample = wait_sample(1)
                self.assertEqual(sample['status'], 'ok', 'Real SNMP collection failed')
                metrics = sample['metrics']
                self.assertGreaterEqual(metrics['uptime_ticks'], 0)
                for key in ('cpu_pct','memory_pct'):
                    self.assertIsNotNone(metrics[key], key+' unavailable')
                    self.assertTrue(0 <= metrics[key] <= 100)
                self.assertTrue(metrics['interfaces'], 'No interfaces collected')
                print('PASS real authPriv, CPU, RAM, uptime, interfaces, worker and database', flush=True)
                stop(worker)
                # Age only samples in the disposable database to avoid a 60s wait.
                from sqlalchemy import update, func
                from datetime import timedelta
                from app.models.snmp import SnmpSample
                def age():
                    with self.isolated_session() as db, db.begin():
                        db.execute(update(SnmpSample).values(collected_at=func.now()-timedelta(minutes=2)))
                age()
                env['NETCONTROL_SNMP_CREDENTIALS'] = json.dumps({'lab':{**secret,'auth_key':secrets.token_hex(24)}})
                worker = start_worker()
                self.assertEqual(wait_sample(2)['status'], 'unavailable')
                print('PASS wrong credentials', flush=True)
                stop(worker)
                stop(agent)
                age()
                env['NETCONTROL_SNMP_CREDENTIALS'] = json.dumps({'lab':secret})
                worker = start_worker()
                self.assertEqual(wait_sample(3)['status'], 'unavailable')
                print('PASS unavailable agent', flush=True)
            finally:
                if worker is not None:
                    stop(worker)
                stop(agent)


if __name__ == '__main__':
    os.environ['NETCONTROL_TEST_DATABASE_MODE'] = 'temporary'
    unittest.main(verbosity=2)
