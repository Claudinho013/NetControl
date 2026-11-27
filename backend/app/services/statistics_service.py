from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.device import DeviceType
from app.repositories import statistics_repository as repo
from app.schemas.statistics import (
    DeviceStatistics, Overview, Period, Point, SeriesQuery, Timeseries, TypeCount, Window,
)
from app.services.device_service import require_device, transaction

PERIODS = {"1h": timedelta(hours=1), "24h": timedelta(days=1),
           "7d": timedelta(days=7), "30d": timedelta(days=30)}
STEPS = {"5m": timedelta(minutes=5), "15m": timedelta(minutes=15),
         "1h": timedelta(hours=1), "1d": timedelta(days=1)}
MAX_POINTS = 1000


def window_for(period: Period) -> Window:
    end = datetime.now(UTC)
    return Window(period=period, start=end - PERIODS[period], end=end)


@contextmanager
def snapshot(db):
    with transaction(db):
        # Inventory, existence checks and history must see the same committed state.
        db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
        yield


def overview(db: Session, period: Period) -> Overview:
    window = window_for(period)
    with snapshot(db):
        inventory = db.execute(repo.inventory_query()).mappings().one()
        history = db.execute(repo.history_query(window)).mappings().one()
        return Overview(window=window, generated_at=window.end, inventory=inventory, history=history)


def device_statistics(db: Session, device_id: UUID, period: Period) -> DeviceStatistics:
    window = window_for(period)
    with snapshot(db):
        device = require_device(db, device_id)
        history = db.execute(repo.history_query(window, device_id, detailed=True)).mappings().one()
        return DeviceStatistics(window=window, device_id=device.id, name=device.name,
                                current_status=device.status, last_seen_at=device.last_seen_at,
                                history=history)


def timeseries(db: Session, query: SeriesQuery, device_id: UUID | None = None) -> Timeseries:
    window = window_for(query.period)
    step = STEPS[query.interval]
    first = window.start - (window.start - repo.ORIGIN) % step
    count = (window.end - first - timedelta(microseconds=1)) // step + 1
    if count > MAX_POINTS:
        raise HTTPException(422, "Too many points; select a coarser interval or a shorter period")
    with snapshot(db):
        if device_id is not None:
            require_device(db, device_id)
        rows = db.execute(repo.history_query(window, device_id, step=step)).mappings()
        points = {row["timestamp"]: Point.model_validate(row) for row in rows}
    result = []
    for i in range(count):
        stamp = first + i * step
        point = points.get(stamp)
        if point is None:
            point = Point(timestamp=stamp, checks=0, online=0, offline=0, unknown=0,
                          availability_pct=None, latency_avg_ms=None, packet_loss_pct=None)
        result.append(point)
    return Timeseries(window=window, interval=query.interval, points=result)


def device_types(db: Session) -> list[TypeCount]:
    with transaction(db):
        counts = repo.type_counts(db)
        return [TypeCount(device_type=t, count=counts.get(t, 0)) for t in DeviceType]
