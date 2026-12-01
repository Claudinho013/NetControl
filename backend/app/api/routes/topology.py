from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.topology import Batch, Link, LinkInput, Node, Point, Position, Topology
from app.services import topology
from app.services.device_service import transaction

router = APIRouter(prefix="/topology", tags=["Topology"])
Database = Annotated[Session, Depends(get_db)]


@router.get("")
def read_topology(db: Database) -> Topology:
    with transaction(db):
        db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
        return Topology(devices=topology.nodes(db), connections=topology.links(db))


@router.get("/devices")
def list_devices(db: Database) -> list[Node]:
    with transaction(db):
        return topology.nodes(db)


@router.get("/connections")
def list_connections(db: Database) -> list[Link]:
    with transaction(db):
        return topology.links(db)


@router.post("/connections", status_code=201)
def create_connection(data: LinkInput, db: Database) -> Link:
    with transaction(db):
        return topology.save_link(db, data)


@router.put("/connections/{link_id}")
def replace_connection(link_id: UUID, data: LinkInput, db: Database) -> Link:
    with transaction(db):
        return topology.save_link(db, data, link_id)


@router.delete("/connections/{link_id}", status_code=204)
def delete_connection(link_id: UUID, db: Database) -> Response:
    with transaction(db):
        db.delete(topology.require_link(db, link_id))
    return Response(status_code=204)


@router.put("/positions", status_code=204)
def save_positions(data: Batch, db: Database) -> Response:
    with transaction(db):
        topology.save_positions(db, data)
    return Response(status_code=204)


@router.put("/positions/{device_id}", status_code=204)
def save_position(device_id: UUID, data: Point, db: Database) -> Response:
    with transaction(db):
        topology.save_positions(db, [Position(device_id=device_id, **data.model_dump())])
    return Response(status_code=204)


@router.post("/layout/reset", status_code=204)
def reset_layout(db: Database) -> Response:
    with transaction(db):
        topology.reset(db)
    return Response(status_code=204)
