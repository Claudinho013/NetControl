from datetime import datetime
from sqlalchemy import String, DateTime, ForeignKey, CheckConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base

class User(Base):
    __tablename__ = 'auth_users'
    __table_args__ = (CheckConstraint("role IN ('administrator','operator','viewer')", name='ck_auth_role'),)
    username: Mapped[str] = mapped_column(String(64), primary_key=True)
    password_hash: Mapped[str] = mapped_column(String(512))
    role: Mapped[str] = mapped_column(String(20))
    active: Mapped[bool]

class LoginSession(Base):
    __tablename__ = 'auth_sessions'
    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    username: Mapped[str] = mapped_column(ForeignKey('auth_users.username', ondelete='CASCADE'), index=True)
    expires: Mapped[datetime] = mapped_column(DateTime(timezone=True))

class AuthEvent(Base):
    __tablename__ = 'auth_events'
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64))
    event: Mapped[str] = mapped_column(String(40))
    created: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
