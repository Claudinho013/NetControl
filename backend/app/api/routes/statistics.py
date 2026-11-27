from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.routes.devices import Database
from app.schemas.statistics import (
    DeviceStatistics, Overview, PeriodQuery, SeriesQuery, Timeseries, TypeCount,
)
from app.services import statistics_service as service

router = APIRouter(tags=["Statistics"])
HistoryParams = Annotated[PeriodQuery, Query()]
SeriesParams = Annotated[SeriesQuery, Query()]


@router.get("/statistics/overview")
def overview(db: Database, query: HistoryParams) -> Overview:
    return service.overview(db, query.period)


@router.get("/devices/{device_id}/statistics")
def device_statistics(device_id: UUID, db: Database, query: HistoryParams) -> DeviceStatistics:
    return service.device_statistics(db, device_id, query.period)


@router.get("/statistics/timeseries")
def timeseries(db: Database, query: SeriesParams) -> Timeseries:
    return service.timeseries(db, query)


@router.get("/devices/{device_id}/statistics/timeseries")
def device_timeseries(device_id: UUID, db: Database, query: SeriesParams) -> Timeseries:
    return service.timeseries(db, query, device_id)


@router.get("/statistics/device-types")
def device_types(db: Database) -> list[TypeCount]:
    return service.device_types(db)
