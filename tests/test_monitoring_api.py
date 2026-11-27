from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import URL, create_engine, func, select
from sqlalchemy.orm import Session

from app.models import DeviceCheck
from app.schemas.device_check import IcmpResult
from app.services import icmp_service, monitoring_service
from test_device_crud import DEVICES, DatabaseApiCase


class MonitoringApiTests(DatabaseApiCase):
    def test_policy_and_empty_history(self):
        for changes, code in [({}, 403), ({"monitoring_enabled": False}, 409)]:
            device = self.create(**changes)
            path = f"{DEVICES}/{device['id']}"
            self.request("POST", path + "/check", code)
            self.assertEqual(self.request("GET", path + "/checks", 200)["items"], [])
            self.request("GET", path + "/checks/latest", 404)
        for suffix in ("check", "checks", "checks/latest"):
            self.request("POST" if suffix == "check" else "GET", f"{DEVICES}/{uuid4()}/{suffix}", 404)

    def test_concurrent_http_checks(self):
        device = self.create(ip_address="127.0.0.1")
        path = f"{DEVICES}/{device['id']}"
        with ThreadPoolExecutor(2) as threads:
            replies = list(threads.map(lambda _: self.http("POST", path + "/check"), range(2)))
        self.assertEqual(sorted(code for code, _ in replies), [201, 429])
        result = next(row for code, row in replies if code == 201)
        self.assertEqual((result["status"], result["packets_received"]), ("online", 4))
        self.assertEqual(self.request("GET", path + "/checks/latest", 200), result)
        self.assertEqual(self.request("GET", path + "/checks", 200)["items"], [result])
        self.request("POST", path + "/check", 429)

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

    def test_status_pagination_and_cascade(self):
        device = self.create(ip_address="127.0.0.1")
        path = f"{DEVICES}/{device['id']}"
        records = []
        for status, received in [("online", 2), ("offline", 0), ("unknown", None)]:
            result = IcmpResult(status=status, packets_received=received)
            with self.isolated_session() as db, patch.object(icmp_service, "ping", return_value=result), \
                    patch.object(icmp_service, "limiter", icmp_service.CheckLimiter()):
                records.append(monitoring_service.check_device(db, device["id"]))
            current = self.request("GET", path, 200)
            self.assertEqual(current["status"], status)
            self.assertEqual(current["last_seen_at"], records[0].model_dump(mode="json")["checked_at"])
        page = self.request("GET", path + "/checks?limit=1&offset=1", 200)
        self.assertEqual(page["total"], 3)
        self.assertEqual(page["items"][0]["id"], str(records[1].id))
        self.assertEqual(self.request("GET", path + "/checks/latest", 200)["id"], str(records[-1].id))
        self.request("DELETE", path, 204)
        with self.isolated_session() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(DeviceCheck)
                                       .where(DeviceCheck.device_id == device["id"])), 0)

    def test_device_changes_while_ping_runs(self):
        for delete, expected in [(False, 409), (True, 404)]:
            device = self.create(ip_address="127.0.0.1")
            path = f"{DEVICES}/{device['id']}"
            with self.isolated_session() as db:
                def change_device(host):
                    self.assertFalse(db.in_transaction())
                    if delete:
                        self.request("DELETE", path, 204)
                    else:
                        self.request("PATCH", path, 200, {"ip_address": "192.0.2.9"})
                    return IcmpResult(status="online", packets_received=4)

                with patch.object(icmp_service, "ping", side_effect=change_device), \
                        patch.object(icmp_service, "limiter", icmp_service.CheckLimiter()), \
                        self.assertRaises(HTTPException) as exc:
                    monitoring_service.check_device(db, device["id"])
            self.assertEqual(exc.exception.status_code, expected)
            if not delete:
                self.assertEqual(self.request("GET", path + "/checks", 200)["total"], 0)
