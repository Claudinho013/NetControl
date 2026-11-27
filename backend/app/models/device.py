from datetime import datetime
from enum import StrEnum
from ipaddress import IPv4Address, IPv4Interface, IPv6Address, IPv6Interface
from uuid import UUID

from sqlalchemy import Boolean, DateTime, Enum, String, Text, func, text, true
from sqlalchemy.dialects.postgresql import INET, MACADDR
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class DeviceType(StrEnum):
    ROUTER = "router"
    SWITCH = "switch"
    FIREWALL = "firewall"
    SERVER = "server"
    WORKSTATION = "workstation"
    ACCESS_POINT = "access_point"
    PRINTER = "printer"
    IOT = "iot"
    OTHER = "other"


class DeviceStatus(StrEnum):
    ONLINE = "online"
    OFFLINE = "offline"
    UNKNOWN = "unknown"


def enum_values(enum_class: type[StrEnum]) -> list[str]:
    return [member.value for member in enum_class]


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    name: Mapped[str] = mapped_column(String(150))
    hostname: Mapped[str | None] = mapped_column(String(253))
    ip_address: Mapped[IPv4Address | IPv6Address | IPv4Interface | IPv6Interface] = mapped_column(
        INET, index=True
    )
    mac_address: Mapped[str | None] = mapped_column(MACADDR)
    device_type: Mapped[DeviceType] = mapped_column(
        Enum(DeviceType, native_enum=False, create_constraint=True,
             values_callable=enum_values, name="ck_devices_device_type"),
        index=True,
    )
    manufacturer: Mapped[str | None] = mapped_column(String)
    model: Mapped[str | None] = mapped_column(String)
    location: Mapped[str | None] = mapped_column(String)
    status: Mapped[DeviceStatus] = mapped_column(
        Enum(DeviceStatus, native_enum=False, create_constraint=True,
             values_callable=enum_values, name="ck_devices_status"),
        index=True,
        server_default=text("'unknown'"),
    )
    monitoring_enabled: Mapped[bool] = mapped_column(Boolean, server_default=true())
    description: Mapped[str | None] = mapped_column(Text)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.statement_timestamp()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.statement_timestamp(),
        onupdate=func.statement_timestamp(),
    )
