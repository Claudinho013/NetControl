from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from app.models import Device, DeviceCheck
from app.models.topology import Connection, MapPosition
from app.schemas.device import DeviceResponse
from app.schemas.topology import Link, Node, Point


def nodes(db):
    latest = (select(DeviceCheck.latency_avg_ms).where(DeviceCheck.device_id == Device.id)
              .order_by(DeviceCheck.checked_at.desc(), DeviceCheck.id.desc()).limit(1).scalar_subquery())
    query = (select(Device, MapPosition.x, MapPosition.y, latest)
             .outerjoin(MapPosition, MapPosition.device_id == Device.id).order_by(Device.id))
    return [Node(**DeviceResponse.model_validate(device).model_dump(),
                 position=Point(x=x, y=y) if x is not None else None, latency_avg_ms=latency)
            for device, x, y, latency in db.execute(query)]


def links(db):
    return [Link.model_validate(row) for row in db.scalars(select(Connection).order_by(Connection.id))]


def require_devices(db, ids):
    query = select(Device.id).where(Device.id.in_(ids)).order_by(Device.id).with_for_update(read=True, key_share=True)
    if set(db.scalars(query)) != set(ids):
        raise HTTPException(404, "Device not found")


def require_link(db, link_id):
    row = db.get(Connection, link_id, with_for_update=True)
    if row is None:
        raise HTTPException(404, "Connection not found")
    return row


def save_link(db, data, link_id=None):
    require_devices(db, [data.source, data.target])
    row = require_link(db, link_id) if link_id else Connection(origin="manual")
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    db.add(row)
    try:
        db.flush()
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "These devices already have a connection") from None
        raise
    return Link.model_validate(row)


def layout_lock(db):
    # Linearize reset and position batches across API sessions.
    db.execute(select(func.pg_advisory_xact_lock(160001)))


def save_positions(db, positions):
    ids = [p.device_id for p in positions]
    if len(ids) != len(set(ids)):
        raise HTTPException(422, "Repeated device in position batch")
    layout_lock(db)
    require_devices(db, ids)
    stmt = insert(MapPosition).values([p.model_dump() for p in positions])
    db.execute(stmt.on_conflict_do_update(index_elements=[MapPosition.device_id],
               set_={"x": stmt.excluded.x, "y": stmt.excluded.y, "updated_at": func.now()}))


def reset(db):
    layout_lock(db)
    db.execute(delete(MapPosition))
