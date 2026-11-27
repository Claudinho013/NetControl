import re
from datetime import datetime
from ipaddress import IPv4Address, IPv4Interface, IPv6Address, IPv6Interface, ip_address
from typing import Annotated
from uuid import UUID

from pydantic import (
    MISSING, AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints,
)

from app.models.device import DeviceStatus, DeviceType


def parse_host(value: object) -> IPv4Address | IPv6Address:
    if not isinstance(value, str) or "%" in value:
        raise ValueError("Expected an IPv4 or IPv6 host address")
    return ip_address(value)


def normalize_mac(value: str) -> str:
    if not re.fullmatch(
        r"(?:[0-9a-f]{12}|(?:[0-9a-f]{4}\.){2}[0-9a-f]{4}|"
        r"[0-9a-f]{2}([:-])[0-9a-f]{2}(?:\1[0-9a-f]{2}){4})", value, re.I
    ):
        raise ValueError("Invalid MAC address")
    digits = re.sub(r"[:.\-]", "", value).lower()
    return ":".join(digits[i:i + 2] for i in range(0, 12, 2))


HostAddress = Annotated[IPv4Address | IPv6Address, BeforeValidator(parse_host)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
Hostname = Annotated[str, Field(max_length=253)]
MacAddress = Annotated[str, AfterValidator(normalize_mac)]


class DeviceFields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hostname: Hostname | None = None
    mac_address: MacAddress | None = None
    manufacturer: str | None = None
    model: str | None = None
    location: str | None = None
    description: str | None = None


class DeviceCreate(DeviceFields):
    name: Name
    ip_address: HostAddress
    device_type: DeviceType
    monitoring_enabled: bool = True


class DeviceUpdate(DeviceFields):
    name: Name | MISSING = MISSING
    ip_address: HostAddress | MISSING = MISSING
    device_type: DeviceType | MISSING = MISSING
    monitoring_enabled: bool | MISSING = MISSING


class DeviceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    hostname: str | None
    ip_address: IPv4Address | IPv6Address | IPv4Interface | IPv6Interface
    mac_address: str | None
    device_type: DeviceType
    manufacturer: str | None
    model: str | None
    location: str | None
    status: DeviceStatus
    monitoring_enabled: bool
    description: str | None
    last_seen_at: datetime | None
    created_at: datetime
    updated_at: datetime


class DeviceQuery(BaseModel):
    offset: int = Field(default=0, ge=0, le=2**63 - 1)
    limit: int = Field(default=20, ge=1, le=100)
    name: str | None = None
    ip_address: HostAddress | None = None
    device_type: DeviceType | None = None
    status: DeviceStatus | None = None
    monitoring_enabled: bool | None = None


class DeviceListResponse(BaseModel):
    items: list[DeviceResponse]
    total: int
    offset: int
    limit: int
