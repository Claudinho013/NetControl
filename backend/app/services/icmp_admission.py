from contextlib import contextmanager
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import IcmpAdmission
from app.repositories.check_repository import recent_check
from app.services.device_service import transaction

# Two-integer PG advisory lock namespace reserved for NetControl ICMP.
NAMESPACE = 0x4E434D
GATE = -1


class CapacityLimit(HTTPException):
    def __init__(self):
        super().__init__(429, "ICMP capacity limit reached")


@contextmanager
def reserve(db, host, *, device_id=None, interval=None):
    # A dedicated checkout owns session locks; committing ends its transaction,
    # but does not release its locks. Never return a locked connection to the pool.
    with db.get_bind().connect() as conn:
        locks = []
        entry_id = None
        try:
            with Session(conn) as admission, transaction(admission):
                admission.execute(select(func.pg_advisory_xact_lock(NAMESPACE, GATE)))
                if interval is not None and admission.scalar(select(recent_check(device_id, interval))):
                    raise HTTPException(409, "Device already checked")
                now = admission.scalar(select(func.clock_timestamp()))
                entries = list(admission.scalars(select(IcmpAdmission).order_by(IcmpAdmission.started_at)))
                recent = [r for r in entries if r.started_at > now - timedelta(minutes=1)]
                if len(recent) >= 12:
                    raise CapacityLimit()
                if any(r.host == host and r.started_at > now - timedelta(seconds=10) for r in recent):
                    raise HTTPException(429, "ICMP destination cooldown")

                # Bigint keys and two-integer lane keys occupy separate PG lock spaces.
                host_key = admission.scalar(select(func.hashtextextended(str(host), 0)))
                if not admission.scalar(select(func.pg_try_advisory_lock(host_key))):
                    raise HTTPException(429, "ICMP destination busy")
                locks.append((host_key,))
                # Preserve a crashed process's lane past the 8 s subprocess deadline
                # even if its DB session (and thus all advisory locks) disappears.
                guarded = {r.lane for r in recent if not r.released
                           and r.started_at > now - timedelta(seconds=10)}
                for lane in range(settings.MONITORING_CONCURRENCY):
                    if lane in guarded:
                        continue
                    if admission.scalar(select(func.pg_try_advisory_lock(NAMESPACE, lane))):
                        locks.append((NAMESPACE, lane))
                        break
                else:
                    raise CapacityLimit()
                if len(entries) < 12:
                    entry = IcmpAdmission(id=len(entries))
                    admission.add(entry)
                else:
                    entry = entries[0]
                entry.host, entry.started_at, entry.lane = host, now, lane
                entry.released = False
                entry_id = entry.id
            yield conn
        finally:
            if locks and not conn.invalidated:
                try:
                    if entry_id is not None:
                        conn.execute(update(IcmpAdmission).where(
                            IcmpAdmission.id == entry_id, IcmpAdmission.started_at == now
                        ).values(released=True))
                    for key in reversed(locks):
                        conn.execute(select(func.pg_advisory_unlock(*key)))
                    conn.commit()
                except BaseException:
                    conn.invalidate()
                    raise
