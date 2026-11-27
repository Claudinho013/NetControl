"""Run with python -m app.workers.monitoring_worker, separately from Uvicorn."""
import json
import logging
import os
import signal
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic

from fastapi import HTTPException
from sqlalchemy import func, select

from app.core.config import settings
from app.db.session import SessionLocal, engine
from app.models import Device, DeviceCheck
from app.repositories.check_repository import recent_check
from app.services.device_service import transaction
from app.services.icmp_admission import CapacityLimit
from app.services.monitoring_service import check_device

logger = logging.getLogger("netcontrol.worker")


def log(event, **fields):
    logger.info(json.dumps({"event": event, **fields}))


def pending(db, cursor):
    conditions = (Device.monitoring_enabled.is_(True),
                  ~recent_check(Device.id, settings.MONITORING_INTERVAL_SECONDS))
    # Several inventory records may share one IP. Always give that IP's oldest
    # due record priority, even when its cooldown spans multiple cursor passes.
    latest = (select(DeviceCheck.checked_at).where(DeviceCheck.device_id == Device.id)
              .order_by(DeviceCheck.checked_at.desc()).limit(1).scalar_subquery())
    rank = func.row_number().over(partition_by=Device.ip_address,
                                  order_by=(latest.asc().nulls_first(), Device.id))
    ranked = select(Device.id, rank.label("priority")).where(*conditions).subquery()
    query = select(ranked.c.id).where(ranked.c.priority == 1).order_by(ranked.c.id)
    with transaction(db):
        total = db.scalar(select(func.count()).select_from(Device).where(*conditions))
        page = query.where(ranked.c.id > cursor) if cursor is not None else query
        ids = list(db.scalars(page.limit(settings.MONITORING_CONCURRENCY)))
        if total and not ids and cursor is not None:
            ids = list(db.scalars(query.limit(settings.MONITORING_CONCURRENCY)))
        return total, ids


def probe(device_id, stop):
    if stop.is_set():
        return "stopped"
    started = monotonic()
    try:
        with SessionLocal() as db:
            result = check_device(db, device_id, interval=settings.MONITORING_INTERVAL_SECONDS)
        log("check_completed", device=str(device_id), status=result.status,
            duration_ms=round((monotonic() - started) * 1000), error=result.error_message)
    except HTTPException as exc:
        if exc.status_code == 503:
            raise
        log("check_skipped", device=str(device_id), reason=exc.detail)
        if isinstance(exc, CapacityLimit):
            return "capacity"
    except Exception:
        log("check_failed", device=str(device_id))
    return "done"


def run(stop):
    cursor = None
    backoff = settings.MONITORING_BACKOFF_INITIAL_SECONDS
    unavailable = False
    with ThreadPoolExecutor(max_workers=settings.MONITORING_CONCURRENCY) as pool:
        while not stop.is_set():
            try:
                with SessionLocal() as db:
                    total, ids = pending(db, cursor)
                if ids:
                    log("pending", count=total, batch=len(ids))
                tasks = [(i, pool.submit(probe, i, stop)) for i in ids if not stop.is_set()]
                # Drain every submitted task before polling again, including on failure.
                capacity = False
                failed = False
                for device_id, future in tasks:
                    try:
                        capacity |= future.result() == "capacity"
                    except HTTPException:
                        failed = True
                    if not capacity and not failed:
                        cursor = device_id
                if failed:
                    raise HTTPException(503)
                if unavailable:
                    log("database_recovered")
                unavailable = False
                backoff = settings.MONITORING_BACKOFF_INITIAL_SECONDS
                delay = settings.MONITORING_POLL_SECONDS
            except HTTPException as exc:
                if exc.status_code != 503:
                    raise
                if not unavailable:
                    log("database_unavailable", retry_seconds=backoff)
                unavailable = True
                delay = backoff
                backoff = min(backoff * 2, settings.MONITORING_BACKOFF_MAX_SECONDS)
            stop.wait(delay)


def main():
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if not settings.MONITORING_ENABLED:
        log("worker_disabled")
        return
    if os.geteuid() == 0:
        raise SystemExit("Run the worker as an unprivileged user")
    stop = Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    log("worker_started", interval_seconds=settings.MONITORING_INTERVAL_SECONDS,
        concurrency=settings.MONITORING_CONCURRENCY)
    try:
        run(stop)
    finally:
        engine.dispose()
        log("worker_stopped")


if __name__ == "__main__":
    main()
