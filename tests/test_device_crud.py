"""HTTP integration tests against a fresh, disposable PostgreSQL 17 container."""

import json
import os
import secrets
import socket
import subprocess
import sys
import time
import unittest
from contextlib import contextmanager
from datetime import timedelta
from http.client import HTTPConnection
from pathlib import Path
from urllib.parse import urlencode
from uuid import uuid4

import psycopg
from sqlalchemy import URL, create_engine, func, update
from sqlalchemy.orm import Session

BACKEND = Path(__file__).resolve().parents[1] / "backend"
DEVICES = "/api/v1/devices"


def docker(*args, env=None):
    return subprocess.check_output(["docker", *args], env=env, text=True).strip()


class DatabaseApiCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        env = {
            **os.environ,
            "POSTGRES_HOST": "127.0.0.1",
            "POSTGRES_USER": "postgres",
            "POSTGRES_PASSWORD": secrets.token_urlsafe(32),
            "POSTGRES_DB": "crud_test",
        }
        shared_server = os.environ.get("NETCONTROL_TEST_DATABASE_MODE") == "temporary"
        if shared_server:
            from app.core.config import settings

            env.update(POSTGRES_HOST=settings.POSTGRES_HOST, POSTGRES_PORT=str(settings.POSTGRES_PORT),
                       POSTGRES_USER=settings.POSTGRES_USER, POSTGRES_PASSWORD=settings.POSTGRES_PASSWORD,
                       POSTGRES_DB="netcontrol_test_" + uuid4().hex)
        else:
            container = docker(
                "run", "-d", "--rm", "--pull=never", "-p", "127.0.0.1::5432",
                "--tmpfs", "/var/lib/postgresql/data",
                "-e", "POSTGRES_PASSWORD", "-e", "POSTGRES_USER", "-e", "POSTGRES_DB",
                "postgres:17", env=env,
            )
            cls.addClassCleanup(docker, "stop", container)
            env["POSTGRES_PORT"] = docker("port", container, "5432/tcp").split(":")[-1]
        for _ in range(100):
            try:
                cls.admin = psycopg.connect(
                    host=env["POSTGRES_HOST"], port=env["POSTGRES_PORT"], dbname="postgres",
                    user=env["POSTGRES_USER"], password=env["POSTGRES_PASSWORD"],
                    autocommit=True, connect_timeout=2,
                )
                break
            except psycopg.OperationalError:
                time.sleep(0.2)
        else:
            raise RuntimeError("Test PostgreSQL did not start")
        cls.addClassCleanup(cls.admin.close)
        cls.database = env["POSTGRES_DB"]
        if shared_server:
            name = psycopg.sql.Identifier(cls.database)
            cls.admin.execute(psycopg.sql.SQL("CREATE DATABASE {}").format(name))
            cls.addClassCleanup(cls.admin.execute, psycopg.sql.SQL("DROP DATABASE {}").format(name))
        env["ICMP_ALLOWED_NETWORKS"] = '["127.0.0.1/32","::1/128"]'
        cls.env = env
        subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"],
                       cwd=BACKEND, env=env, check=True)

        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            cls.port = listener.getsockname()[1]
            server = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "app.main:app", "--fd", str(listener.fileno()),
                 "--no-access-log", "--log-level", "warning"],
                pass_fds=(listener.fileno(),), cwd=BACKEND, env=env,
            )
        cls.addClassCleanup(server.wait, timeout=15)
        cls.addClassCleanup(server.terminate)
        for _ in range(100):
            if server.poll() is not None:
                raise RuntimeError("Test API exited during startup")
            try:
                if cls.http("GET", "/health")[0] == 200:
                    break
            except OSError:
                time.sleep(0.05)
        else:
            raise RuntimeError("Test API did not start")

        from app.core.auth import digest, hasher, now
        from app.models.auth import User, LoginSession
        cls.token = secrets.token_urlsafe(32)
        with cls().isolated_session() as db, db.begin():
            db.add(User(username='regression-admin', password_hash=hasher.hash(secrets.token_urlsafe(32)), role='administrator', active=True))
            db.flush()
            db.add(LoginSession(digest=digest(cls.token), username='regression-admin', expires=now()+timedelta(hours=2)))

    @classmethod
    def http(cls, method, path, payload=None):
        conn = HTTPConnection("127.0.0.1", cls.port, timeout=12)
        try:
            body = None if payload is None else json.dumps(payload)
            conn.request(method, path, body, {"Content-Type": "application/json", "X-NetControl-Request": "1", "Cookie": "netcontrol_session=" + getattr(cls, "token", "")})
            response = conn.getresponse()
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
        finally:
            conn.close()

    def token_for(self, role):
        from app.core.auth import digest, hasher, now
        from app.models.auth import User, LoginSession
        username = 'role-test-' + secrets.token_hex(8)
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

    def request(self, method, path, expected, payload=None):
        status, result = self.http(method, path, payload)
        self.assertEqual(status, expected, (method, path))
        return result

    def setUp(self):
        self.marker = f"crud-{uuid4().hex}"
        self.body = dict(name=self.marker, ip_address="192.0.2.42", device_type="router",
                         mac_address="02-AA-BB-00-00-01")

    def create(self, **changes):
        return self.request("POST", DEVICES, 201, {**self.body, **changes})

    @contextmanager
    def isolated_session(self):
        env = self.env
        url = URL.create("postgresql+psycopg", username=env["POSTGRES_USER"],
                         password=env["POSTGRES_PASSWORD"], host=env["POSTGRES_HOST"],
                         port=int(env["POSTGRES_PORT"]), database=self.database)
        engine = create_engine(url)
        try:
            with Session(engine) as db:
                yield db
        finally:
            engine.dispose()

    def age_admissions(self):
        # Advance the minute window only inside the fixture-owned test database.
        from app.models import IcmpAdmission
        with self.isolated_session() as db, db.begin():
            db.execute(update(IcmpAdmission).values(started_at=func.now() - timedelta(minutes=2)))

    def page(self, **filters):
        query = urlencode({"name": self.marker.upper(), **filters})
        return self.request("GET", f"{DEVICES}?{query}", 200)


class DeviceCrudTests(DatabaseApiCase):
    def test_health_and_openapi(self):
        self.assertEqual(self.request("GET", "/", 200)["application"], "NetControl")
        self.assertEqual(self.request("GET", "/health", 200)["status"], "healthy")
        self.assertEqual(self.request("GET", "/health/database", 200)["database"], "connected")
        paths = self.request("GET", "/openapi.json", 200)["paths"]
        for path in (DEVICES, DEVICES + "/{device_id}"):
            for operation in paths[path].values():
                self.assertEqual(operation["tags"], ["Devices"])

    def test_create_list_patch_delete(self):
        first = self.create()
        ipv6 = self.create(ip_address="2001:db8::2", device_type="server", monitoring_enabled=False)
        duplicate = self.create()
        self.assertEqual(first["mac_address"], "02:aa:bb:00:00:01")
        self.assertEqual(first["status"], "unknown")
        self.assertEqual(ipv6["ip_address"], "2001:db8::2")
        path = f"{DEVICES}/{first['id']}"
        self.assertEqual(self.request("GET", path, 200), first)
        page = self.page()
        self.assertEqual((page["total"], page["offset"], page["limit"]), (3, 0, 20))
        self.assertEqual([row["id"] for row in page["items"]],
                         sorted(row["id"] for row in (first, ipv6, duplicate)))
        self.assertEqual(self.page(offset=1, limit=1)["items"], page["items"][1:2])
        empty = self.page(offset=10)
        self.assertEqual((empty["total"], empty["items"]), (3, []))
        for filters, total in [
            ({"ip_address": first["ip_address"]}, 2), ({"device_type": "router"}, 2),
            ({"status": "offline"}, 0), ({"monitoring_enabled": "false"}, 1),
            ({"status": "unknown", "device_type": "server", "ip_address": ipv6["ip_address"]}, 1),
            ({"name": self.marker + "%"}, 0),
        ]:
            with self.subTest(filters=filters):
                self.assertEqual(self.page(**filters)["total"], total)
        patched = self.request("PATCH", path, 200, {"mac_address": None, "location": "lab"})
        self.assertIsNone(patched["mac_address"])
        self.assertEqual(patched["location"], "lab")
        self.assertEqual(patched["name"], first["name"])
        self.assertEqual(patched["created_at"], first["created_at"])
        self.assertNotEqual(patched["updated_at"], first["updated_at"])
        self.assertIsNone(self.request("DELETE", path, 204))
        for method, payload in [("GET", None), ("PATCH", {"name": self.marker}), ("DELETE", None)]:
            self.request(method, path, 404, payload)

    def test_invalid_inputs(self):
        device = self.create()
        path = f"{DEVICES}/{device['id']}"
        for field, value in [
            ("ip_address", "300.0.0.1"), ("ip_address", "192.0.2.1/32"),
            ("ip_address", "2001:db8::1/64"), ("ip_address", 1), ("mac_address", "invalid"),
            ("name", "   "), ("name", "x" * 151), ("hostname", "x" * 254), ("device_type", "bad"),
        ]:
            with self.subTest(field=field, value=value):
                self.request("POST", DEVICES, 422, {**self.body, field: value})
        for field in ["id", "status", "last_seen_at", "updated_at", "created_at"]:
            self.request("PATCH", path, 422, {field: device[field]})
            self.request("POST", DEVICES, 422, {**self.body, field: device[field]})
        for field in ["name", "ip_address", "device_type", "monitoring_enabled"]:
            self.request("PATCH", path, 422, {field: None})
        for query in ["limit=101", "offset=-1", "ip_address=bad", "status=invalid"]:
            self.request("GET", f"{DEVICES}?{query}", 422)
        self.request("GET", DEVICES + "/invalid", 422)
        self.assertEqual(self.request("GET", path, 200), device)

    def test_database_outage_and_recovery(self):
        device = self.create()
        path = f"{DEVICES}/{device['id']}"
        self.admin.execute(psycopg.sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS false").format(
            psycopg.sql.Identifier(self.database)))
        try:
            self.admin.execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s", (self.database,)
            )
            for method, target, payload in [
                ("GET", DEVICES, None), ("POST", DEVICES, self.body), ("GET", path, None),
                ("PATCH", path, {"name": self.marker}), ("DELETE", path, None),
                ("GET", "/health/database", None), ("POST", path + "/check", None),
                ("GET", path + "/checks", None), ("GET", path + "/checks/latest", None),
            ]:
                self.assertEqual(self.request(method, target, 503, payload),
                                 {"detail": "Database unavailable"})
            self.request("GET", "/health", 200)
        finally:
            self.admin.execute(psycopg.sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS true").format(
                psycopg.sql.Identifier(self.database)))
        self.assertEqual(self.request("GET", path, 200), device)
        self.request("GET", "/health/database", 200)


if __name__ == "__main__":
    unittest.main()
