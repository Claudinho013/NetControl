from datetime import timedelta

from sqlalchemy import func, select

from app.models import DeviceCheck


def recent_check(device_id, interval):
    return select(DeviceCheck.id).where(
        DeviceCheck.device_id == device_id,
        DeviceCheck.checked_at > func.now() - timedelta(seconds=interval),
    ).exists()
