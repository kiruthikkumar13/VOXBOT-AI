"""Pydantic request and response schemas for VOXBOT AI REST API."""

from datetime import datetime
from typing import Dict, List, Literal, Optional, Tuple

from pydantic import BaseModel, Field

CommandLiteral = Literal[
    "MOVE_FORWARD",
    "MOVE_BACKWARD",
    "TURN_LEFT",
    "TURN_RIGHT",
    "STOP",
    "SLOW_SPEED",
    "NORMAL_SPEED",
    "HIGH_SPEED",
    "INCREASE_SPEED",
    "DECREASE_SPEED",
]


class CommandRequest(BaseModel):
    command: CommandLiteral
    speed: Optional[int] = Field(default=None, ge=0, le=255)
    duration_ms: Optional[int] = Field(default=None, ge=0, le=5000)
    source: Literal["manual", "voice", "text", "system"] = "manual"
    command_id: Optional[str] = Field(default=None, max_length=64)


class CommandResponse(BaseModel):
    accepted: bool
    command_id: Optional[str] = None
    command: str
    speed: int
    duration_ms: int
    mode: str
    status: str
    reason: str
    timestamp: datetime


class VoiceInterpretRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=300)
    execute: bool = False
    speed: Optional[int] = Field(default=None, ge=0, le=255)
    duration_ms: Optional[int] = Field(default=None, ge=0, le=5000)
    source: Literal["voice", "text"] = "voice"


class VoiceInterpretResponse(BaseModel):
    raw_text: str
    normalized_text: str
    command: str
    speed: int
    duration_ms: int
    confidence: float
    accepted: bool
    is_emergency: bool
    is_negated: bool
    is_ambiguous: bool
    matched_phrase: Optional[str] = None
    alternatives: List[Tuple[str, float]] = []
    reason: str
    executed: bool = False
    command_id: Optional[str] = None
    execution_mode: Optional[str] = None
    execution_status: Optional[str] = None


class RobotCommandPollResponse(BaseModel):
    command_id: str
    command: str
    speed: int
    duration_ms: int


class AcknowledgeRequest(BaseModel):
    command_id: str = Field(..., min_length=1, max_length=64)
    status: Literal["EXECUTED", "REJECTED", "FAILED", "TIMEOUT"]
    detail: Optional[str] = Field(default=None, max_length=240)


class AcknowledgeResponse(BaseModel):
    acknowledged: bool
    command_id: str
    status: str
    message: str


class TelemetryPayload(BaseModel):
    device_id: str = Field(default="esp32_robot", max_length=64)
    distance_cm: Optional[float] = Field(default=None, ge=0.0, le=1000.0)
    battery_voltage: Optional[float] = Field(default=None, ge=0.0, le=30.0)
    rssi_dbm: Optional[int] = Field(default=None, ge=-120, le=0)
    motor_temp_c: Optional[float] = Field(default=None, ge=-40.0, le=150.0)
    obstacle_detected: Optional[bool] = None
    raw_status: Optional[str] = Field(default=None, max_length=64)


class TelemetryView(BaseModel):
    available: bool
    device_id: Optional[str] = None
    distance_cm: Optional[float] = None
    battery_voltage: Optional[float] = None
    rssi_dbm: Optional[int] = None
    motor_temp_c: Optional[float] = None
    obstacle_detected: Optional[bool] = None
    raw_status: Optional[str] = None
    recorded_at: Optional[datetime] = None


class RobotStatusResponse(BaseModel):
    backend_online: bool
    mode: str
    simulation_mode: bool
    connected: bool
    connection_state: str
    current_command: str
    current_speed: int
    pending_commands: int
    last_command_id: Optional[str] = None
    last_command_text: Optional[str] = None
    last_heartbeat: Optional[datetime] = None
    last_ack_command_id: Optional[str] = None
    last_ack_status: Optional[str] = None
    last_ack_at: Optional[datetime] = None
    esp32_ip: Optional[str] = None
    telemetry: TelemetryView


class EmergencyStopResponse(BaseModel):
    triggered: bool
    command_id: Optional[str] = None
    cleared_pending: int
    mode: str
    status: str
    message: str


class HistoryItem(BaseModel):
    id: int
    command_id: Optional[str]
    source: str
    raw_input: str
    normalized_text: str
    interpreted_command: str
    speed: int
    duration_ms: int
    confidence: float
    accepted: bool
    is_emergency: bool
    execution_mode: str
    status: str
    reason: str
    created_at: datetime


class AuthVerifyResponse(BaseModel):
    authenticated: bool
    message: str
    key_configured: bool


class ModeToggleRequest(BaseModel):
    simulation_mode: bool
