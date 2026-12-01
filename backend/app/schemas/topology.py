from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.device import DeviceResponse


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Point(Input):
    x: float = Field(ge=-10000000, le=10000000, allow_inf_nan=False)
    y: float = Field(ge=-10000000, le=10000000, allow_inf_nan=False)


class Position(Point):
    device_id: UUID


class Node(DeviceResponse):
    position: Point | None
    latency_avg_ms: float | None


class LinkInput(Input):
    source: UUID
    target: UUID
    kind: Literal["ethernet", "fiber", "wireless", "virtual", "other"]
    description: str = Field(default="", max_length=200)
    source_interface: str = Field(default="", max_length=64)
    target_interface: str = Field(default="", max_length=64)

    @model_validator(mode="after")
    def distinct(self):
        if self.source == self.target:
            raise ValueError("Choose two different devices")
        return self


class Link(LinkInput):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    origin: str
    created_at: datetime
    updated_at: datetime


class Topology(BaseModel):
    devices: list[Node]
    connections: list[Link]


Batch = Annotated[list[Position], Field(min_length=1, max_length=1000)]
