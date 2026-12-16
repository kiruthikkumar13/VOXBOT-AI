"""SQLAlchemy ORM tables for VOXBOT AI."""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ..database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class CommandHistory(Base):
    __tablename__ = "command_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    command_id: Mapped[Optional[str]] = mapped_column(String(64), unique=True, nullable=True, index=True)
    source: Mapped[str] = mapped_column(String(24), default="voice")  # voice | manual | text | system
    raw_input: Mapped[str] = mapped_column(Text, default="")
    normalized_text: Mapped[str] = mapped_column(Text, default="")
    interpreted_command: Mapped[str] = mapped_column(String(32), index=True)
    speed: Mapped[int] = mapped_column(Integer, default=0)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    accepted: Mapped[bool] = mapped_column(Boolean, default=False)
    is_emergency: Mapped[bool] = mapped_column(Boolean, default=False)
    execution_mode: Mapped[str] = mapped_column(String(24), default="SIMULATION")  # SIMULATION | HARDWARE
    status: Mapped[str] = mapped_column(String(32), default="PENDING", index=True)
    reason: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, index=True)


class RobotStatus(Base):
    __tablename__ = "robot_status"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    mode: Mapped[str] = mapped_column(String(24), default="SIMULATION")
    connected: Mapped[bool] = mapped_column(Boolean, default=False)
    current_command: Mapped[str] = mapped_column(String(32), default="STOP")
    current_speed: Mapped[int] = mapped_column(Integer, default=150)
    last_command_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    last_ack_command_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    last_ack_status: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    last_heartbeat: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    esp32_ip: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class CommandAcknowledgment(Base):
    __tablename__ = "command_acknowledgments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    command_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    status: Mapped[str] = mapped_column(String(32))  # EXECUTED | REJECTED | FAILED | TIMEOUT
    detail: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    acknowledged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class TelemetryRecord(Base):
    __tablename__ = "telemetry"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    device_id: Mapped[str] = mapped_column(String(64), default="esp32_robot")
    distance_cm: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    battery_voltage: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    rssi_dbm: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    motor_temp_c: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    obstacle_detected: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    raw_status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, index=True)


class ApplicationSetting(Base):
    __tablename__ = "application_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)
