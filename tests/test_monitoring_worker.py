import json
import signal
import subprocess
import sys
import threading
import time
import unittest
from contextlib import ExitStack, contextmanager
from datetime import timedelta
from ipaddress import ip_address
from queue import Queue
from unittest.mock import patch

from fastapi import HTTPException
from psycopg import sql
from sqlalchemy import func, select, update

from app.models import DeviceCheck, IcmpAdmission
from app.schemas.device_check import IcmpResult
from app.services import icmp_admission, icmp_service, monitoring_service
from app.workers import monitoring_worker as worker
from test_device_crud import BACKEND, DEVICES, DatabaseApiCase


class WorkerLoopTests(unittest.TestCase):
    def test_backoff_progression_and_reset(self):
        stop = threading.Event()
        waits = []
        def wait(seconds):
            waits.append(seconds)
            if len(waits) == 5:
                stop.set()
        outcomes = [HTTPException(503)] * 3 + [(0, []), HTTPException(503)]
        with patch.object(stop, "wait", side_effect=wait), patch.object(worker, "SessionLocal"), \
                patch.object(worker, "pending", side_effect=outcomes), patch.object(worker, "log") as log:
            worker.run(stop)
        self.assertEqual(waits, [2, 4, 8, 3, 2])
        log.assert_any_call("database_recovered")

    def test_one_device_failure_does_not_stop_loop(self):
        with patch.object(worker, "SessionLocal"), patch.object(worker, "check_device",
                                                               side_effect=ValueError):
            self.assertEqual(worker.probe("test", threading.Event()), "done")


class WorkerIntegrationTests(DatabaseApiCase):
    def setUp(self):
        super().setUp()
        self.age_admissions()

    def test_duplicate_ip_fairness(self):
        rows = [self.create(ip_address="127.0.0.1") for _ in range(3)]
        for row in rows:
            self.addCleanup(self.request, "DELETE", f"{DEVICES}/{row['id']}", 204)
        seen = set()
        with self.isolated_session() as db:
            for _ in rows:
                total, batch = worker.pending(db, None)
                self.assertEqual(total, 3)
                self.assertEqual(len(batch), 1)
                self.assertNotIn(batch[0], seen)
                seen.add(batch[0])
                self.age_admissions()
                with patch.object(icmp_service, "ping", return_value=IcmpResult(status="offline")):
                    monitoring_service.check_device(db, batch[0], interval=60)
                # Make this device due again before the next round.
                with db.begin():
                    db.execute(update(DeviceCheck).where(DeviceCheck.device_id == batch[0])
                               .values(checked_at=func.now() - timedelta(minutes=2)))

    def test_global_limits(self):
        # Admissions only, no packets emitted. The API is another live process.
        device = self.create(ip_address="127.0.0.1", monitoring_enabled=True)
        path = f"{DEVICES}/{device['id']}"
        self.addCleanup(self.request, "DELETE", path, 204)
        with self.isolated_session() as db, ExitStack() as locks:
            for host in ("127.0.0.2", "127.0.0.3"):
                locks.enter_context(icmp_admission.reserve(db, ip_address(host)))
            self.request("POST", path + "/check", 429)
        for i in range(10):
            with self.isolated_session() as db, icmp_admission.reserve(db, ip_address(f"127.0.1.{i+1}")):
                pass
        self.request("POST", path + "/check", 429)
        with self.isolated_session() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(IcmpAdmission)), 12)

    def test_due_history_and_bounded_rotation(self):
        rows = [self.create(ip_address=host, monitoring_enabled=i != 3) for i, host in
                enumerate(("127.0.0.1", "::1", "127.0.0.2", "127.0.0.1"))]
        for row in rows:
            self.addCleanup(self.request, "DELETE", f"{DEVICES}/{row['id']}", 204)
        with self.isolated_session() as db:
            total, batch = worker.pending(db, None)
            self.assertEqual((total, len(batch)), (3, 2))
            _, tail = worker.pending(db, batch[-1])
            self.assertEqual(set(map(str, batch + tail)), {r["id"] for r in rows[:3]})
            device_id = rows[0]["id"]
            with patch.object(icmp_service, "ping", return_value=IcmpResult(status="online")) as ping:
                monitoring_service.check_device(db, device_id, interval=60)
                with self.assertRaises(HTTPException) as exc:
                    monitoring_service.check_device(db, device_id, interval=60)
                self.assertEqual(exc.exception.status_code, 409)
                self.assertEqual(worker.pending(db, None)[0], 2)
                with db.begin():
                    db.execute(update(DeviceCheck).where(DeviceCheck.device_id == device_id)
                               .values(checked_at=func.now() - timedelta(seconds=61)))
                self.age_admissions()
                monitoring_service.check_device(db, device_id, interval=60)
                self.assertEqual(ping.call_count, 2)

    @contextmanager
    def process(self):
        env = dict(self.env, MONITORING_ENABLED="true", MONITORING_POLL_SECONDS="1",
                   MONITORING_BACKOFF_INITIAL_SECONDS="1")
        proc = subprocess.Popen([sys.executable, "-m", "app.workers.monitoring_worker"],
                                cwd=BACKEND, env=env, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True)
        events = Queue()
        def read():
            for line in proc.stdout:
                events.put(json.loads(line))
        reader = threading.Thread(target=read, daemon=True)
        reader.start()
        def until(name):
            deadline = time.monotonic() + 20
            while True:
                event = events.get(timeout=max(0, deadline - time.monotonic()))
                if event["event"] == name:
                    return event
        try:
            until("worker_started")
            yield proc, until
        except BaseException:
            if proc.poll() is None:
                proc.terminate()
            raise
        finally:
            try:
                proc.wait(timeout=15)
            finally:
                if proc.poll() is None:
                    proc.kill()
                    proc.wait()
                reader.join(2)
                proc.stdout.close()
        self.assertEqual(proc.returncode, 0)

    def test_discovery_shares_worker_admission(self):
        device = self.create(ip_address="127.0.0.1")
        self.addCleanup(self.request, "DELETE", f"{DEVICES}/{device['id']}", 204)
        with self.process() as (proc, until):
            until("check_completed")
            path = "/api/v1/discovery"
            scan = self.request("POST", path, 202, {"network": "127.0.0.1/32"})
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                row = next(s for s in self.request("GET", path, 200) if s["id"] == scan["id"])
                if row["status"] != "running":
                    break
                time.sleep(0.2)
            self.assertEqual(row["results"][0]["status"], "responded")
            with self.isolated_session() as db:
                recent = list(db.scalars(select(IcmpAdmission.started_at).where(
                    IcmpAdmission.host == ip_address("127.0.0.1")).order_by(IcmpAdmission.started_at.desc()).limit(2)))
                self.assertGreaterEqual(recent[0] - recent[1], timedelta(seconds=10))
            proc.terminate()
            until("worker_stopped")

    def test_process_recovery_shutdown_and_restart(self):
        device = self.create(ip_address="127.0.0.1")
        denied = self.create(ip_address="192.0.2.10")
        path = f"{DEVICES}/{device['id']}"
        denied_path = f"{DEVICES}/{denied['id']}"
        self.addCleanup(self.request, "DELETE", path, 204)
        self.addCleanup(self.request, "DELETE", denied_path, 204)
        database = sql.Identifier(self.database)
        self.admin.execute(sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS false").format(database))
        with ExitStack() as stack:
            try:
                proc, until = stack.enter_context(self.process())
                until("database_unavailable")
            finally:
                self.admin.execute(sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS true").format(database))
            until("pending")
            # Wait for durable admission while the real loopback subprocess runs.
            with self.isolated_session() as db:
                for _ in range(100):
                    with db.begin():
                        active = db.scalar(select(IcmpAdmission.id).where(
                            IcmpAdmission.host == ip_address("127.0.0.1"), ~IcmpAdmission.released))
                    if active is not None:
                        break
                    time.sleep(.03)
                else:
                    self.fail("Worker did not start its loopback check")
            self.request("POST", path + "/check", 429)
            proc.send_signal(signal.SIGTERM)
            self.assertEqual(until("check_completed")["status"], "online")
            until("database_recovered")
            until("worker_stopped")
        self.assertEqual(self.request("GET", path, 200)["status"], "online")
        self.assertEqual(self.request("GET", path + "/checks", 200)["total"], 1)
        with self.process() as (proc, until):
            self.assertEqual(until("check_skipped")["device"], denied["id"])
            proc.send_signal(signal.SIGINT)
            until("worker_stopped")
        self.assertEqual(self.request("GET", path + "/checks", 200)["total"], 1)
        self.assertEqual(self.request("GET", denied_path + "/checks", 200)["total"], 0)
