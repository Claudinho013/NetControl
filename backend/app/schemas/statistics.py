from datetime import UTC
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict

from app.models.device import DeviceStatus, DeviceType

UtcTimestamp = Annotated[AwareDatetime, AfterValidator(lambda value: value.astimezone(UTC))]
Period = Literal["1h", "24h", "7d", "30d"]
Interval = Literal["5m", "15m", "1h", "1d"]


class PeriodQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    period: Period = "24h"


class SeriesQuery(PeriodQuery):
    interval: Interval = "1h"


class Window(BaseModel):
    period: Period
    start: UtcTimestamp
    end: UtcTimestamp


class Metrics(BaseModel):
    checks: int
    online: int
    offline: int
    unknown: int
    availability_pct: float | None
    latency_avg_ms: float | None
    packet_loss_pct: float | None


class DeviceMetrics(Metrics):
    valid_samples: int
    latency_samples: int
    packet_samples: int
    packets_sent: int
    packets_received: int
    latency_min_ms: float | None
    latency_max_ms: float | None


class Inventory(BaseModel):
    devices: int
    online: int
    offline: int
    unknown: int
    monitoring_enabled: int
    monitoring_disabled: int
    never_checked: int


class Overview(BaseModel):
    window: Window
    generated_at: UtcTimestamp
    inventory: Inventory
    history: Metrics


class DeviceStatistics(BaseModel):
    device_id: UUID
    name: str
    current_status: DeviceStatus
    last_seen_at: UtcTimestamp | None
    window: Window
    history: DeviceMetrics


class Point(Metrics):
    timestamp: UtcTimestamp


class Timeseries(BaseModel):
    window: Window
    interval: Interval
    points: list[Point]


class TypeCount(BaseModel):
    device_type: DeviceType
    count: int
