from datetime import UTC, datetime, timedelta
from unittest.mock import patch
from uuid import UUID, uuid4

from psycopg import sql

from app.models import DeviceCheck
from app.schemas.statistics import SeriesQuery, Window
from app.services import statistics_service
from test_device_crud import DEVICES, DatabaseApiCase

STATS = "/api/v1/statistics"


class StatisticsTests(DatabaseApiCase):
    def device(self, **fields):
        device = self.create(**fields)
        self.addCleanup(self.request, "DELETE", f"{DEVICES}/{device['id']}", 204)
        return device

    def seed(self, device, *samples):
        with self.isolated_session() as db, db.begin():
            for sample in samples:
                db.add(DeviceCheck(device_id=UUID(device["id"]), check_type="icmp",
                                   **{"checked_at": datetime.now(UTC) - timedelta(minutes=2),
                                      **sample}))

    def individual(self, device, params=""):
        return self.request("GET", f"{DEVICES}/{device['id']}/statistics{params}", 200)

    def test_empty_database(self):
        result = self.request("GET", STATS + "/overview", 200)
        self.assertEqual(result["inventory"]["devices"], 0)
        self.assertEqual(result["history"]["checks"], 0)
        self.assertIsNone(result["history"]["availability_pct"])
        self.assertIsNone(result["history"]["packet_loss_pct"])
        self.assertIsNone(result["history"]["latency_avg_ms"])
        self.assertEqual(result["generated_at"], result["window"]["end"])
        self.assertEqual(result["window"]["period"], "24h")

    def test_current_inventory_and_period_are_independent(self):
        fresh = self.device(monitoring_enabled=False)
        old = self.device(device_type="switch")
        self.seed(old, dict(status="online", checked_at=datetime.now(UTC) - timedelta(days=2)))
        self.assertEqual(self.individual(fresh)["history"]["valid_samples"], 0)
        res = self.request("GET", STATS + "/overview", 200)
        self.assertEqual(res["inventory"], dict(devices=2, online=0, offline=0, unknown=2,
                                                monitoring_enabled=1, monitoring_disabled=1,
                                                never_checked=1))
        self.assertEqual(res["history"]["checks"], 0)
        self.assertEqual(self.individual(old, "?period=7d")["history"]["checks"], 1)
        counts = self.request("GET", STATS + "/device-types", 200)
        distribution = {item["device_type"]: item["count"] for item in counts}
        self.assertEqual(len(distribution), 9)
        self.assertEqual((distribution["router"], distribution["switch"], distribution["iot"]),
                         (1, 1, 0))

    def test_single_status(self):
        for status, expected in [("online", 100), ("offline", 0), ("unknown", None)]:
            with self.subTest(status=status):
                device = self.device()
                self.seed(device, dict(status=status))
                h = self.individual(device)["history"]
                self.assertEqual(h[status], 1)
                self.assertEqual(h["availability_pct"], expected)
                self.assertIsNone(h["latency_avg_ms"])
                self.assertIsNone(h["packet_loss_pct"])

    def test_weighted_metrics_and_gaps(self):
        device = self.device()
        hour = datetime.now(UTC).replace(minute=0, second=0, microsecond=0) - timedelta(hours=2)
        samples = [
            dict(status="online", packets_sent=4, packets_received=3, latency_avg_ms=10,
                 latency_min_ms=5, latency_max_ms=15),
            dict(status="online", packets_sent=1, packets_received=1, latency_avg_ms=22,
                 latency_min_ms=21, latency_max_ms=23),
            dict(status="offline", packets_sent=2, packets_received=0),
            dict(status="unknown", packets_sent=4, packets_received=None),
        ]
        self.seed(device, *(dict(s, checked_at=hour) for s in samples))
        h = self.individual(device)["history"]
        self.assertEqual(h, dict(checks=4, online=2, offline=1, unknown=1, availability_pct=66.667,
                                 packets_sent=7, packets_received=4, packet_loss_pct=42.857,
                                 valid_samples=3, latency_samples=2, packet_samples=3,
                                 latency_min_ms=5, latency_avg_ms=13, latency_max_ms=23))
        self.assertEqual(self.request("GET", STATS + "/overview", 200)["history"]["latency_avg_ms"], 13)
        for route in (STATS, f"{DEVICES}/{device['id']}/statistics"):
            points = self.request("GET", route + "/timeseries?interval=1h", 200)["points"]
            stamps = [p["timestamp"] for p in points]
            self.assertEqual(stamps, sorted(set(stamps)))
            data = [p for p in points if p["checks"]]
            self.assertEqual(len(data), 1)
            self.assertEqual(datetime.fromisoformat(data[0]["timestamp"]), hour)
            for key in ("online", "offline", "unknown", "availability_pct", "latency_avg_ms", "packet_loss_pct"):
                self.assertEqual(data[0][key], h[key])
            for point in points:
                if point["checks"] == 0:
                    self.assertIsNone(point["availability_pct"])
                    self.assertIsNone(point["latency_avg_ms"])
                    self.assertIsNone(point["packet_loss_pct"])

    def test_periods_limits_and_missing_devices(self):
        device = self.device()
        now = datetime.now(UTC)
        self.seed(device, *(dict(status="unknown", checked_at=now - age) for age in
                            [timedelta(minutes=5), timedelta(hours=2), timedelta(days=2),
                             timedelta(days=10), timedelta(days=31), timedelta(days=-1)]))
        for period, n in [("1h", 1), ("24h", 2), ("7d", 3), ("30d", 4)]:
            self.assertEqual(self.individual(device, f"?period={period}")["history"]["checks"], n)
        for interval in ("5m", "15m", "1h", "1d"):
            self.request("GET", STATS + f"/timeseries?period=1h&interval={interval}", 200)
        for query in ("period=90d", "interval=1s", "period=30d&interval=5m", "extra=yes"):
            self.request("GET", STATS + "/timeseries?" + query, 422)
        for suffix in ("/statistics", "/statistics/timeseries"):
            self.request("GET", f"{DEVICES}/{uuid4()}{suffix}", 404)
            self.request("GET", DEVICES + "/invalid" + suffix, 422)

    def test_half_open_window_and_utc_buckets(self):
        end = datetime(2026, 1, 2, tzinfo=UTC)
        window = Window(period="24h", start=end - timedelta(days=1), end=end)
        device = self.device()
        self.seed(device, dict(status="online", checked_at=window.start),
                  dict(status="offline", checked_at=end))
        with self.isolated_session() as db, patch.object(statistics_service, "window_for", return_value=window):
            series = statistics_service.timeseries(db, SeriesQuery(interval="1h"))
        self.assertEqual(len(series.points), 24)
        self.assertEqual(series.points[0].timestamp, window.start)
        self.assertEqual(sum(point.online for point in series.points), 1)
        self.assertEqual(sum(point.offline for point in series.points), 0)

    def test_distinct_devices_and_incomplete_metrics(self):
        a, b = self.device(), self.device()
        self.seed(a, dict(status="online", packets_sent=4, packets_received=4, latency_avg_ms=10))
        self.seed(b, dict(status="online", packets_sent=4, packets_received=2),
                  dict(status="unknown", packets_sent=None, packets_received=1, latency_avg_ms=99))
        combined = self.request("GET", STATS + "/overview", 200)["history"]
        self.assertEqual((combined["checks"], combined["latency_avg_ms"], combined["packet_loss_pct"]),
                         (3, 10, 25))
        single = self.individual(b)["history"]
        self.assertEqual((single["checks"], single["packet_samples"], single["latency_samples"]),
                         (2, 1, 0))
        self.assertIsNone(single["latency_avg_ms"])
        self.assertEqual(single["packet_loss_pct"], 50)

    def test_outage_and_recovery(self):
        device = self.device()
        individual = f"{DEVICES}/{device['id']}/statistics"
        paths = [STATS + "/overview", STATS + "/device-types", STATS + "/timeseries",
                 individual, individual + "/timeseries"]
        name = sql.Identifier(self.database)
        self.admin.execute(sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS false").format(name))
        try:
            self.admin.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=%s",
                               (self.database,))
            for path in paths:
                self.assertEqual(self.request("GET", path, 503), {"detail": "Database unavailable"})
        finally:
            self.admin.execute(sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS true").format(name))
        for path in paths:
            self.request("GET", path, 200)
