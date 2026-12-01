from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

from psycopg import sql
from test_device_crud import DatabaseApiCase, DEVICES

MAP = "/api/v1/topology"
LINKS = MAP + "/connections"
POS = MAP + "/positions"


class TopologyTests(DatabaseApiCase):
    def device(self):
        row = self.create()
        self.addCleanup(self.http, "DELETE", DEVICES + "/" + row["id"])
        return row["id"]

    def test_inventory_crud_and_cascade(self):
        self.assertEqual(self.request("GET", MAP, 200), {"devices": [], "connections": []})
        a, b = self.device(), self.device()
        body = dict(source=a, target=b, kind="fiber", source_interface="port1")
        link = self.request("POST", LINKS, 201, body)
        self.assertEqual(link["origin"], "manual")
        item = LINKS + "/" + link["id"]
        for patch, code in [({"target": a}, 422), ({"target": str(uuid4())}, 404),
                            ({"kind": "auto"}, 422), ({"description": "x"*201}, 422),
                            ({"origin": "lldp"}, 422), ({"source": b, "target": a}, 409)]:
            self.request("POST", LINKS, code, {**body, **patch})
        self.assertEqual(self.request("PUT", item, 200, {**body, "description": "WAN"})["description"], "WAN")
        self.request("DELETE", item, 204)
        self.request("PUT", item, 404, body)
        self.request("POST", LINKS, 201, body)
        self.request("PUT", POS + "/" + a, 204, {"x": 9, "y": 3})
        self.request("DELETE", DEVICES + "/" + a, 204)
        graph = self.request("GET", MAP, 200)
        self.assertEqual(graph["connections"], [])
        self.assertEqual([n["id"] for n in graph["devices"]], [b])

    def test_positions_atomic_validation_and_reset(self):
        a, b = self.device(), self.device()
        points = [dict(device_id=a, x=120.5, y=-3), dict(device_id=b, x=2, y=2)]
        self.request("PUT", POS, 204, points)
        self.request("PUT", POS, 404, [{**points[0], "x": 99}, {**points[1], "device_id": str(uuid4())}])
        for x in ("Infinity", "NaN", 10000001):
            self.request("PUT", POS + "/" + a, 422, {"x": x, "y": 0})
        self.request("PUT", POS, 422, points[:1]*2)
        nodes = self.request("GET", MAP + "/devices", 200)
        self.assertEqual(next(n for n in nodes if n["id"] == a)["position"], {"x":120.5,"y":-3})
        self.request("POST", MAP + "/layout/reset", 204)
        self.assertTrue(all(n["position"] is None for n in self.request("GET", MAP + "/devices", 200)))

    def test_concurrent_writes(self):
        a, b = self.device(), self.device()
        barrier = Barrier(2)
        def write(index):
            barrier.wait(timeout=5)
            source, target = (a,b) if index else (b,a)
            self.request("PUT", POS, 204, [dict(device_id=id, x=index, y=index) for id in (source,target)])
            return self.http("POST", LINKS, dict(source=source, target=target, kind="fiber"))[0]
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(write, range(2))), [201,409])
        nodes = self.request("GET", MAP + "/devices", 200)
        self.assertEqual(nodes[0]["position"], nodes[1]["position"])

    def test_permissions(self):
        a, b = self.device(), self.device()
        body = dict(source=a, target=b, kind="other")
        viewer, operator = self.token_for("viewer"), self.token_for("operator")
        self.assertEqual(self.call("GET", MAP)[0], 401)
        self.assertEqual(self.call("GET", MAP, viewer)[0], 200)
        self.assertEqual(self.call("POST", LINKS, viewer, body)[0], 403)
        self.assertEqual(self.call("PUT", POS+"/"+a, viewer, dict(x=1,y=2))[0], 403)
        self.assertEqual(self.call("POST", LINKS, operator, body, csrf=False)[0], 403)
        status, link = self.call("POST", LINKS, operator, body)
        self.assertEqual(status, 201)
        item = LINKS + "/" + link["id"]
        self.assertEqual(self.call("PUT", item, operator, body)[0], 200)
        self.assertEqual(self.call("DELETE", item, operator)[0], 403)
        self.request("DELETE", item, 204)

    def test_outage_recovery(self):
        name = sql.Identifier(self.database)
        self.admin.execute(sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS false").format(name))
        try:
            self.admin.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=%s", (self.database,))
            self.request("GET", MAP, 503)
        finally:
            self.admin.execute(sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS true").format(name))
        self.request("GET", MAP, 200)

    def test_incremental_revision(self):
        import subprocess
        import sys
        from sqlalchemy import text
        from test_device_crud import BACKEND

        # Isolated schema inside the fixture-owned temporary database.
        with self.isolated_session() as db, db.begin():
            db.execute(text("CREATE SCHEMA stage16_upgrade"))
        env = {**self.env, "PGOPTIONS": "-c search_path=stage16_upgrade"}
        def upgrade(revision):
            subprocess.run([sys.executable, "-m", "alembic", "upgrade", revision],
                           cwd=BACKEND, env=env, check=True)
        upgrade("15a000000001")
        with self.isolated_session() as db, db.begin():
            device = db.scalar(text("""INSERT INTO stage16_upgrade.devices
                (name,device_type,ip_address) VALUES ('migration fixture','other','127.0.0.1')
                RETURNING id"""))
        upgrade("16a000000001")
        with self.isolated_session() as db:
            self.assertEqual(db.scalar(text("SELECT version_num FROM stage16_upgrade.alembic_version")), "16a000000001")
            self.assertEqual(db.scalar(text("SELECT id FROM stage16_upgrade.devices")), device)
            self.assertEqual(db.scalar(text("SELECT count(*) FROM stage16_upgrade.topology_connections")), 0)
        # Verify the next incremental migration without losing the existing device.
        upgrade("17a000000001")
        with self.isolated_session() as db:
            self.assertEqual(db.scalar(text("SELECT version_num FROM stage16_upgrade.alembic_version")), "17a000000001")
            self.assertEqual(db.scalar(text("SELECT id FROM stage16_upgrade.devices")), device)
            self.assertEqual(db.scalar(text("SELECT count(*) FROM stage16_upgrade.topology_connections")), 0)
            self.assertEqual(db.scalar(text("SELECT count(*) FROM stage16_upgrade.snmp_profiles")), 0)
            self.assertEqual(db.scalar(text("SELECT count(*) FROM stage16_upgrade.snmp_samples")), 0)

        upgrade("18a000000001")
        with self.isolated_session() as db:
            self.assertEqual(db.scalar(text("SELECT version_num FROM stage16_upgrade.alembic_version")), "18a000000001")
            self.assertEqual(db.scalar(text("SELECT id FROM stage16_upgrade.devices")), device)
            self.assertEqual(db.scalar(text("SELECT count(*) FROM stage16_upgrade.ipam_subnets")), 0)
            self.assertEqual(db.scalar(text("SELECT count(*) FROM stage16_upgrade.ipam_reservations")), 0)

    def test_read_performance(self):
        from statistics import median
        from time import perf_counter
        from sqlalchemy import delete
        from app.models import Device
        from app.models.topology import Connection
        for size in (100, 500):
            ids = [uuid4() for _ in range(size)]
            try:
                with self.isolated_session() as db, db.begin():
                    db.add_all(Device(id=id, name=f"fixture-{i}", device_type="server",
                                      ip_address=f"192.0.{i//250}.{1+i%250}", monitoring_enabled=False)
                               for i, id in enumerate(ids))
                    db.flush()
                    db.add_all(Connection(source=a, target=b, origin="manual", kind="fiber",
                                          description="", source_interface="", target_interface="")
                               for a, b in zip(ids, ids[1:]))
                times = []
                for _ in range(5):
                    start = perf_counter()
                    graph = self.request("GET", MAP, 200)
                    times.append((perf_counter()-start)*1000)
                    self.assertEqual(len(graph["devices"]), size)
                    self.assertEqual(len(graph["connections"]), size-1)
                print(f"Topology HTTP {size} devices: median {median(times):.1f} ms, 5 reads", flush=True)
            finally:
                with self.isolated_session() as db, db.begin():
                    db.execute(delete(Device).where(Device.id.in_(ids)))
