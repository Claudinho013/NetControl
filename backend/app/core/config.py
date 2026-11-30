from ipaddress import IPv4Network, IPv6Network
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL


ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    POSTGRES_DB: str
    POSTGRES_USER: str
    POSTGRES_PASSWORD: str
    POSTGRES_PORT: int = 5432
    POSTGRES_HOST: str = "127.0.0.1"
    ICMP_ALLOWED_NETWORKS: list[IPv4Network | IPv6Network] = [
        IPv4Network("127.0.0.1/32"), IPv6Network("::1/128"),
    ]

    AUTH_COOKIE_SECURE: bool = False

    MONITORING_ENABLED: bool = False
    MONITORING_INTERVAL_SECONDS: int = Field(60, ge=30, le=86400)
    MONITORING_CONCURRENCY: int = Field(2, ge=1, le=2)
    MONITORING_POLL_SECONDS: int = Field(3, ge=1, le=300)
    MONITORING_BACKOFF_INITIAL_SECONDS: int = Field(2, ge=1, le=300)
    MONITORING_BACKOFF_MAX_SECONDS: int = Field(60, ge=1, le=3600)

    @model_validator(mode="after")
    def validate_backoff(self):
        if self.MONITORING_BACKOFF_MAX_SECONDS < self.MONITORING_BACKOFF_INITIAL_SECONDS:
            raise ValueError("Maximum backoff must be at least the initial backoff")
        return self

    model_config = SettingsConfigDict(
        env_file=ROOT_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def database_url(self) -> URL:
        return URL.create(
            drivername="postgresql+psycopg",
            username=self.POSTGRES_USER,
            password=self.POSTGRES_PASSWORD,
            host=self.POSTGRES_HOST,
            port=self.POSTGRES_PORT,
            database=self.POSTGRES_DB,
        )


settings = Settings()