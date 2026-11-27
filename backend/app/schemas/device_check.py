from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.device import DeviceStatus


class IcmpResult(BaseModel):
    status: DeviceStatus
    packets_sent: int | None = None
    packets_received: int | None = None
    packet_loss: Decimal | None = None
    latency_min_ms: Decimal | None = None
    latency_avg_ms: Decimal | None = None
    latency_max_ms: Decimal | None = None
    latency_mdev_ms: Decimal | None = None
    error_message: str | None = None
    checked_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class CheckResponse(IcmpResult):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    device_id: UUID
    check_type: Literal["icmp"]


class CheckPage(BaseModel):
    items: list[CheckResponse]
    total: int
    offset: int
    limit: int
