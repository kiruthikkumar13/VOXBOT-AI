"""Core orchestration service connecting AI engine, safety gate, queue, ESP32, and SQLite."""

from datetime import datetime, timezone
from typing import List, Optional, Tuple

from sqlalchemy import desc
from sqlalchemy.orm import Session

from ai_engine import (
    CommandMapper,
    CommandValidator,
    IntentClassifier,
    SafetyRules,
)
from communication import CommandQueue, ESP32ProtocolAdapter, SimulatedHardwareInterface

from ..config import Settings
from ..models import (
    ApplicationSetting,
    CommandAcknowledgment,
    CommandHistory,
    RobotStatus,
    TelemetryRecord,
)
from ..schemas.api_schemas import (
    AcknowledgeRequest,
    CommandRequest,
    HistoryItem,
    RobotStatusResponse,
    TelemetryPayload,
    TelemetryView,
    VoiceInterpretResponse,
)

MOVEMENT_SET = {"MOVE_FORWARD", "MOVE_BACKWARD", "TURN_LEFT", "TURN_RIGHT", "STOP"}
SPEED_SET = {"SLOW_SPEED", "NORMAL_SPEED", "HIGH_SPEED", "INCREASE_SPEED", "DECREASE_SPEED"}


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class RobotService:
    """Single source of truth for robot command processing, execution, and persistence."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.simulation_mode: bool = settings.simulation_mode

        self.safety_rules = SafetyRules(
            max_duration_ms=settings.max_duration_ms,
            default_duration_ms=settings.default_duration_ms,
            confidence_threshold=settings.confidence_threshold,
        )
        self.classifier = IntentClassifier(confidence_threshold=settings.confidence_threshold)
        self.mapper = CommandMapper(
            slow_speed=settings.slow_speed,
            normal_speed=settings.normal_speed,
            high_speed=settings.high_speed,
            speed_step=settings.speed_step,
            default_duration_ms=settings.default_duration_ms,
        )
        self.validator = CommandValidator(self.safety_rules)

        self.command_queue = CommandQueue(expiry_ms=settings.command_expiry_ms)
        self.simulator = SimulatedHardwareInterface()
        self.simulator.current_speed = settings.default_speed
        self.esp32 = ESP32ProtocolAdapter(
            command_queue=self.command_queue,
            heartbeat_timeout_seconds=settings.heartbeat_timeout_seconds,
        )

    def _get_or_create_status(self, db: Session) -> RobotStatus:
        status = db.get(RobotStatus, 1)
        if status is None:
            status = RobotStatus(
                id=1,
                mode="SIMULATION" if self.simulation_mode else "HARDWARE",
                connected=False,
                current_command="STOP",
                current_speed=self.settings.default_speed,
            )
            db.add(status)
            db.commit()
            db.refresh(status)
        return status

    def _record_history(
        self,
        db: Session,
        *,
        command_id: Optional[str],
        source: str,
        raw_input: str,
        normalized_text: str,
        interpreted_command: str,
        speed: int,
        duration_ms: int,
        confidence: float,
        accepted: bool,
        is_emergency: bool,
        execution_mode: str,
        status: str,
        reason: str,
    ) -> CommandHistory:
        row = CommandHistory(
            command_id=command_id,
            source=source,
            raw_input=raw_input,
            normalized_text=normalized_text,
            interpreted_command=interpreted_command,
            speed=speed,
            duration_ms=duration_ms,
            confidence=confidence,
            accepted=accepted,
            is_emergency=is_emergency,
            execution_mode=execution_mode,
            status=status,
            reason=reason,
            created_at=utc_now(),
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return row

    def set_simulation_mode(self, db: Session, enabled: bool) -> RobotStatusResponse:
        self.simulation_mode = enabled
        row = self._get_or_create_status(db)
        row.mode = "SIMULATION" if enabled else "HARDWARE"
        row.connected = self.esp32.is_connected()
        setting = db.get(ApplicationSetting, "simulation_mode")
        if setting is None:
            db.add(ApplicationSetting(key="simulation_mode", value=str(enabled).lower()))
        else:
            setting.value = str(enabled).lower()
        db.commit()
        return self.get_status(db)

    def _dispatch_validated(
        self,
        db: Session,
        *,
        command: str,
        speed: int,
        duration_ms: int,
        confidence: float,
        source: str,
        raw_input: str,
        normalized_text: str,
        is_emergency: bool,
        reason: str,
        requested_command_id: Optional[str] = None,
    ) -> Tuple[bool, Optional[str], str, str, str]:
        mode = "SIMULATION" if self.simulation_mode else "HARDWARE"
        queued = self.command_queue.enqueue(
            command=command,
            speed=speed,
            duration_ms=duration_ms,
            mode=mode,
            is_emergency=is_emergency,
            command_id=requested_command_id,
        )
        if queued is None:
            self._record_history(
                db,
                command_id=None,
                source=source,
                raw_input=raw_input,
                normalized_text=normalized_text,
                interpreted_command=command,
                speed=speed,
                duration_ms=duration_ms,
                confidence=confidence,
                accepted=False,
                is_emergency=is_emergency,
                execution_mode=mode,
                status="DUPLICATE",
                reason=f"Duplicate command_id '{requested_command_id}' rejected.",
            )
            return False, requested_command_id, mode, "DUPLICATE", "Duplicate command rejected."

        status_row = self._get_or_create_status(db)
        if command in MOVEMENT_SET:
            status_row.current_command = command
        if command == "STOP":
            status_row.current_speed = 0
        elif command in SPEED_SET or speed > 0:
            status_row.current_speed = speed
        status_row.mode = mode
        status_row.last_command_id = queued.command_id

        if self.simulation_mode:
            # Pop immediately in simulation so virtual robot reflects execution without faking ESP32 polling
            self.command_queue.pop_next_for_hardware()
            receipt = self.simulator.dispatch(queued)
            self.command_queue.acknowledge(queued.command_id, "SIMULATED")
            status_row.connected = False
            status_row.last_ack_command_id = queued.command_id
            status_row.last_ack_status = "SIMULATED"
            db.commit()

            self._record_history(
                db,
                command_id=queued.command_id,
                source=source,
                raw_input=raw_input,
                normalized_text=normalized_text,
                interpreted_command=command,
                speed=speed,
                duration_ms=duration_ms,
                confidence=confidence,
                accepted=True,
                is_emergency=is_emergency,
                execution_mode="SIMULATION",
                status="SIMULATED",
                reason=receipt.detail,
            )
            return True, queued.command_id, "SIMULATION", "SIMULATED", receipt.detail

        # Real hardware mode: leave queued for ESP32 HTTP polling
        receipt = self.esp32.dispatch(queued)
        status_row.connected = self.esp32.is_connected()
        db.commit()

        self._record_history(
            db,
            command_id=queued.command_id,
            source=source,
            raw_input=raw_input,
            normalized_text=normalized_text,
            interpreted_command=command,
            speed=speed,
            duration_ms=duration_ms,
            confidence=confidence,
            accepted=True,
            is_emergency=is_emergency,
            execution_mode="HARDWARE",
            status="QUEUED",
            reason=receipt.detail,
        )
        return True, queued.command_id, "HARDWARE", "QUEUED", receipt.detail

    def submit_manual_command(self, db: Session, req: CommandRequest):
        status_row = self._get_or_create_status(db)
        classification = self.classifier.classify(req.command.replace("_", " "))
        # Manual structured API calls are explicit operator actions
        classification.confidence = 1.0
        classification.is_ambiguous = False
        classification.is_negated = False
        classification.is_emergency = req.command == "STOP"

        mapped = self.mapper.resolve(
            intent=req.command,
            current_speed=status_row.current_speed if status_row.current_speed > 0 else self.settings.default_speed,
            requested_speed=req.speed,
            requested_duration_ms=req.duration_ms,
            is_emergency=req.command == "STOP",
        )
        validation = self.validator.validate(classification, mapped)
        if not validation.accepted:
            self._record_history(
                db,
                command_id=None,
                source=req.source,
                raw_input=req.command,
                normalized_text=req.command.lower(),
                interpreted_command=validation.command,
                speed=validation.speed,
                duration_ms=validation.duration_ms,
                confidence=1.0,
                accepted=False,
                is_emergency=validation.is_emergency,
                execution_mode="SIMULATION" if self.simulation_mode else "HARDWARE",
                status="REJECTED",
                reason=validation.reason,
            )
            return False, None, validation.command, validation.speed, validation.duration_ms, (
                "SIMULATION" if self.simulation_mode else "HARDWARE"
            ), "REJECTED", validation.reason

        accepted, cid, mode, exec_status, detail = self._dispatch_validated(
            db,
            command=validation.command,
            speed=validation.speed,
            duration_ms=validation.duration_ms,
            confidence=1.0,
            source=req.source,
            raw_input=req.command,
            normalized_text=req.command.lower().replace("_", " "),
            is_emergency=validation.is_emergency,
            reason=validation.reason,
            requested_command_id=req.command_id,
        )
        return accepted, cid, validation.command, validation.speed, validation.duration_ms, mode, exec_status, detail

    def interpret_voice(
        self,
        db: Session,
        text: str,
        execute: bool = False,
        requested_speed: Optional[int] = None,
        requested_duration_ms: Optional[int] = None,
        source: str = "voice",
    ) -> VoiceInterpretResponse:
        status_row = self._get_or_create_status(db)
        base_speed = status_row.current_speed if status_row.current_speed > 0 else self.settings.default_speed

        classification = self.classifier.classify(text)
        mapped = self.mapper.resolve(
            intent=classification.intent,
            current_speed=base_speed,
            requested_speed=requested_speed,
            requested_duration_ms=requested_duration_ms,
            is_emergency=classification.is_emergency,
        )
        validation = self.validator.validate(classification, mapped)

        if not validation.accepted:
            if execute:
                self._record_history(
                    db,
                    command_id=None,
                    source=source,
                    raw_input=text,
                    normalized_text=classification.normalized_text,
                    interpreted_command=validation.command,
                    speed=0,
                    duration_ms=0,
                    confidence=validation.confidence,
                    accepted=False,
                    is_emergency=False,
                    execution_mode="SIMULATION" if self.simulation_mode else "HARDWARE",
                    status="REJECTED",
                    reason=validation.reason,
                )
            return VoiceInterpretResponse(
                raw_text=text,
                normalized_text=classification.normalized_text,
                command=validation.command,
                speed=0,
                duration_ms=0,
                confidence=validation.confidence,
                accepted=False,
                is_emergency=False,
                is_negated=classification.is_negated,
                is_ambiguous=classification.is_ambiguous,
                matched_phrase=classification.matched_phrase,
                alternatives=classification.alternatives,
                reason=validation.reason,
                executed=False,
            )

        executed = False
        cid: Optional[str] = None
        exec_mode: Optional[str] = None
        exec_status: Optional[str] = None
        reason = validation.reason

        if execute:
            accepted, cid, exec_mode, exec_status, detail = self._dispatch_validated(
                db,
                command=validation.command,
                speed=validation.speed,
                duration_ms=validation.duration_ms,
                confidence=validation.confidence,
                source=source,
                raw_input=text,
                normalized_text=classification.normalized_text,
                is_emergency=validation.is_emergency,
                reason=validation.reason,
            )
            executed = accepted
            reason = detail

        return VoiceInterpretResponse(
            raw_text=text,
            normalized_text=classification.normalized_text,
            command=validation.command,
            speed=validation.speed,
            duration_ms=validation.duration_ms,
            confidence=validation.confidence,
            accepted=True,
            is_emergency=validation.is_emergency,
            is_negated=classification.is_negated,
            is_ambiguous=classification.is_ambiguous,
            matched_phrase=classification.matched_phrase,
            alternatives=classification.alternatives,
            reason=reason,
            executed=executed,
            command_id=cid,
            execution_mode=exec_mode,
            execution_status=exec_status,
        )

    def emergency_stop(self, db: Session, source: str = "system"):
        cleared = self.command_queue.clear_pending()
        mode = "SIMULATION" if self.simulation_mode else "HARDWARE"
        accepted, cid, mode, exec_status, detail = self._dispatch_validated(
            db,
            command="STOP",
            speed=0,
            duration_ms=0,
            confidence=1.0,
            source=source,
            raw_input="EMERGENCY_STOP",
            normalized_text="emergency stop",
            is_emergency=True,
            reason=f"Emergency stop triggered. Cleared {cleared} pending command(s).",
        )
        return accepted, cid, cleared, mode, exec_status, detail

    def poll_next_command(self, db: Session, client_ip: Optional[str] = None):
        self.esp32.record_heartbeat(client_ip=client_ip)
        status_row = self._get_or_create_status(db)
        status_row.last_heartbeat = self.esp32.last_heartbeat
        status_row.connected = True
        if client_ip:
            status_row.esp32_ip = client_ip

        expired = self.command_queue.get_expired_and_purge()
        for exp in expired:
            hist = db.query(CommandHistory).filter(CommandHistory.command_id == exp.command_id).first()
            if hist and hist.status == "QUEUED":
                hist.status = "EXPIRED"
                hist.reason = "Command expired before ESP32 polled it."

        nxt = self.command_queue.pop_next_for_hardware()
        if nxt is not None:
            hist = db.query(CommandHistory).filter(CommandHistory.command_id == nxt.command_id).first()
            if hist:
                hist.status = "DISPATCHED"
        db.commit()
        return nxt

    def acknowledge_command(self, db: Session, req: AcknowledgeRequest) -> Tuple[bool, str]:
        self.esp32.record_heartbeat()
        existing = db.query(CommandAcknowledgment).filter(CommandAcknowledgment.command_id == req.command_id).first()
        if existing is not None:
            return False, "Duplicate acknowledgment ignored."

        item = self.esp32.record_acknowledgment(req.command_id, req.status)
        if item is None:
            return False, "Command ID not found in active queue."

        ack_row = CommandAcknowledgment(
            command_id=req.command_id,
            status=req.status,
            detail=req.detail,
            acknowledged_at=utc_now(),
        )
        db.add(ack_row)

        hist = db.query(CommandHistory).filter(CommandHistory.command_id == req.command_id).first()
        if hist:
            hist.status = req.status
            if req.detail:
                hist.reason = req.detail

        status_row = self._get_or_create_status(db)
        status_row.last_ack_command_id = req.command_id
        status_row.last_ack_status = req.status
        status_row.last_heartbeat = self.esp32.last_heartbeat
        status_row.connected = True
        db.commit()
        return True, f"Acknowledgment recorded for {req.command_id}."

    def record_telemetry(self, db: Session, payload: TelemetryPayload, client_ip: Optional[str] = None) -> TelemetryRecord:
        self.esp32.record_heartbeat(client_ip=client_ip)
        rec = TelemetryRecord(
            device_id=payload.device_id,
            distance_cm=payload.distance_cm,
            battery_voltage=payload.battery_voltage,
            rssi_dbm=payload.rssi_dbm,
            motor_temp_c=payload.motor_temp_c,
            obstacle_detected=payload.obstacle_detected,
            raw_status=payload.raw_status,
            recorded_at=utc_now(),
        )
        db.add(rec)
        status_row = self._get_or_create_status(db)
        status_row.last_heartbeat = self.esp32.last_heartbeat
        status_row.connected = True
        if client_ip:
            status_row.esp32_ip = client_ip
        db.commit()
        db.refresh(rec)
        return rec

    def get_status(self, db: Session) -> RobotStatusResponse:
        # Enforce automatic stop if a previously connected ESP32 drops off
        if self.esp32.check_connection_loss():
            self._record_history(
                db,
                command_id=None,
                source="system",
                raw_input="HEARTBEAT_TIMEOUT",
                normalized_text="heartbeat timeout",
                interpreted_command="STOP",
                speed=0,
                duration_ms=0,
                confidence=1.0,
                accepted=True,
                is_emergency=True,
                execution_mode="HARDWARE",
                status="AUTO_STOP",
                reason="ESP32 heartbeat timed out. Automatic STOP queued.",
            )

        status_row = self._get_or_create_status(db)
        hw_connected = self.esp32.is_connected()
        status_row.connected = hw_connected
        db.commit()

        latest_telemetry = db.query(TelemetryRecord).order_by(desc(TelemetryRecord.recorded_at)).first()
        telemetry_view = (
            TelemetryView(
                available=True,
                device_id=latest_telemetry.device_id,
                distance_cm=latest_telemetry.distance_cm,
                battery_voltage=latest_telemetry.battery_voltage,
                rssi_dbm=latest_telemetry.rssi_dbm,
                motor_temp_c=latest_telemetry.motor_temp_c,
                obstacle_detected=latest_telemetry.obstacle_detected,
                raw_status=latest_telemetry.raw_status,
                recorded_at=latest_telemetry.recorded_at,
            )
            if latest_telemetry is not None
            else TelemetryView(available=False)
        )

        last_hist = db.query(CommandHistory).order_by(desc(CommandHistory.created_at)).first()
        connection_state = (
            "CONNECTED"
            if hw_connected
            else ("SIMULATED" if self.simulation_mode else "DISCONNECTED")
        )

        return RobotStatusResponse(
            backend_online=True,
            mode="SIMULATION" if self.simulation_mode else "HARDWARE",
            simulation_mode=self.simulation_mode,
            connected=hw_connected,
            connection_state=connection_state,
            current_command=status_row.current_command,
            current_speed=status_row.current_speed,
            pending_commands=self.command_queue.pending_count(),
            last_command_id=status_row.last_command_id,
            last_command_text=last_hist.raw_input if last_hist else None,
            last_heartbeat=self.esp32.last_heartbeat,
            last_ack_command_id=self.esp32.last_ack_command_id or status_row.last_ack_command_id,
            last_ack_status=self.esp32.last_ack_status or status_row.last_ack_status,
            last_ack_at=self.esp32.last_ack_at,
            esp32_ip=self.esp32.esp32_ip or status_row.esp32_ip,
            telemetry=telemetry_view,
        )

    def get_history(self, db: Session, limit: int = 100) -> List[HistoryItem]:
        safe_limit = max(1, min(limit, 500))
        rows = db.query(CommandHistory).order_by(desc(CommandHistory.created_at)).limit(safe_limit).all()
        return [
            HistoryItem(
                id=r.id,
                command_id=r.command_id,
                source=r.source,
                raw_input=r.raw_input,
                normalized_text=r.normalized_text,
                interpreted_command=r.interpreted_command,
                speed=r.speed,
                duration_ms=r.duration_ms,
                confidence=r.confidence,
                accepted=r.accepted,
                is_emergency=r.is_emergency,
                execution_mode=r.execution_mode,
                status=r.status,
                reason=r.reason,
                created_at=r.created_at,
            )
            for r in rows
        ]

    def clear_history(self, db: Session) -> int:
        deleted = db.query(CommandHistory).delete()
        db.commit()
        return int(deleted)
