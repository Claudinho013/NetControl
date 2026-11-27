from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import and_, func, select

from app.models import Device, DeviceCheck
from app.models.device import DeviceStatus
from app.schemas.statistics import Window

C = DeviceCheck
ORIGIN = datetime(1970, 1, 1, tzinfo=UTC)


def inventory_query():
    has_check = select(C.id).where(C.device_id == Device.id).exists()
    return select(
        func.count().label("devices"),
        *(func.count().filter(Device.status == status).label(status.value) for status in DeviceStatus),
        func.count().filter(Device.monitoring_enabled).label("monitoring_enabled"),
        func.count().filter(~Device.monitoring_enabled).label("monitoring_disabled"),
        func.count().filter(~has_check).label("never_checked"),
    ).select_from(Device)


def history_query(window: Window, device_id: UUID | None = None, *,
                  step: timedelta | None = None, detailed: bool = False):
    online, offline, unknown = (func.count().filter(C.status == status) for status in
                                (DeviceStatus.ONLINE, DeviceStatus.OFFLINE, DeviceStatus.UNKNOWN))
    valid_counts = and_(C.packets_sent > 0, C.packets_received.between(0, C.packets_sent))
    valid_rtt = and_(valid_counts, C.packets_received > 0)
    has_avg = and_(valid_rtt, C.latency_avg_ms.is_not(None))
    sent = func.sum(C.packets_sent).filter(valid_counts)
    received = func.sum(C.packets_received).filter(valid_counts)
    weight = func.sum(C.packets_received).filter(has_avg)
    weighted = func.sum(C.latency_avg_ms * C.packets_received).filter(has_avg)

    query = select(
        func.count().label("checks"), online.label("online"), offline.label("offline"),
        unknown.label("unknown"),
        func.round(100 * online / func.nullif(online + offline, 0), 3).label("availability_pct"),
        func.round(weighted / func.nullif(weight, 0), 3).label("latency_avg_ms"),
        func.round(100 * (sent - received) / func.nullif(sent, 0), 3).label("packet_loss_pct"),
    ).where(C.checked_at >= window.start, C.checked_at < window.end)
    if detailed:
        query = query.add_columns(
            (online + offline).label("valid_samples"),
            func.count().filter(has_avg).label("latency_samples"),
            func.count().filter(valid_counts).label("packet_samples"),
            func.coalesce(sent, 0).label("packets_sent"),
            func.coalesce(received, 0).label("packets_received"),
            func.min(C.latency_min_ms).filter(valid_rtt).label("latency_min_ms"),
            func.max(C.latency_max_ms).filter(valid_rtt).label("latency_max_ms"),
        )
    if device_id is not None:
        query = query.where(C.device_id == device_id)
    if step is not None:
        bucket = func.date_bin(step, C.checked_at, ORIGIN).label("timestamp")
        query = query.add_columns(bucket).group_by(bucket).order_by(bucket)
    return query


def type_counts(db):
    return dict(db.execute(select(Device.device_type, func.count()).group_by(Device.device_type)).all())
