"""REST API routes for VOXBOT AI dashboard and ESP32 microcontroller communication."""

from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..schemas.api_schemas import (
    AcknowledgeRequest,
    AcknowledgeResponse,
    AuthVerifyResponse,
    CommandRequest,
    CommandResponse,
    EmergencyStopResponse,
    HistoryItem,
    ModeToggleRequest,
    RobotCommandPollResponse,
    RobotStatusResponse,
    TelemetryPayload,
    VoiceInterpretRequest,
    VoiceInterpretResponse,
)
from ..security.auth import verify_api_key
from ..services.robot_service import RobotService

router = APIRouter()


def get_service(request: Request) -> RobotService:
    return request.app.state.robot_service


@router.get("/", tags=["Health"])
def root():
    settings = get_settings()
    return {
        "service": settings.app_name,
        "version": settings.version,
        "status": "online",
        "ai_engine": "local-rule-based-nlp",
        "external_ai_api_required": False,
        "docs_url": "/docs",
    }


@router.get("/health", tags=["Health"])
def health(service: RobotService = Depends(get_service)):
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "simulation_mode": service.simulation_mode,
        "api_key_configured": bool(settings.api_key),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/api/v1/auth/verify", response_model=AuthVerifyResponse, tags=["Authentication"])
def auth_verify(_auth: str = Depends(verify_api_key)):
    return AuthVerifyResponse(
        authenticated=True,
        message="X-API-Key verified successfully.",
        key_configured=True,
    )


@router.post("/api/v1/command", response_model=CommandResponse, tags=["Commands"])
def submit_command(
    payload: CommandRequest,
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
):
    accepted, cid, cmd, speed, duration_ms, mode, exec_status, reason = service.submit_manual_command(db, payload)
    if exec_status == "DUPLICATE":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=reason)
    if not accepted:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=reason)

    return CommandResponse(
        accepted=accepted,
        command_id=cid,
        command=cmd,
        speed=speed,
        duration_ms=duration_ms,
        mode=mode,
        status=exec_status,
        reason=reason,
        timestamp=datetime.now(timezone.utc),
    )


@router.post("/api/v1/voice/interpret", response_model=VoiceInterpretResponse, tags=["Voice & NLP"])
def interpret_voice(
    payload: VoiceInterpretRequest,
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
):
    return service.interpret_voice(
        db,
        text=payload.text,
        execute=payload.execute,
        requested_speed=payload.speed,
        requested_duration_ms=payload.duration_ms,
        source=payload.source,
    )


@router.get("/api/v1/robot/status", response_model=RobotStatusResponse, tags=["Robot"])
def robot_status(
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
):
    return service.get_status(db)


@router.post("/api/v1/robot/mode", response_model=RobotStatusResponse, tags=["Robot"])
def toggle_simulation_mode(
    payload: ModeToggleRequest,
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
):
    return service.set_simulation_mode(db, payload.simulation_mode)


@router.get(
    "/api/v1/robot/command",
    response_model=Optional[RobotCommandPollResponse],
    responses={204: {"description": "No pending command"}},
    tags=["ESP32 Hardware"],
)
def poll_command(
    request: Request,
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
    _auth: str = Depends(verify_api_key),
):
    client_ip = request.client.host if request.client else None
    item = service.poll_next_command(db, client_ip=client_ip)
    if item is None:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    return RobotCommandPollResponse(**item.to_esp32_payload())


@router.post("/api/v1/robot/acknowledge", response_model=AcknowledgeResponse, tags=["ESP32 Hardware"])
def acknowledge_command(
    payload: AcknowledgeRequest,
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
    _auth: str = Depends(verify_api_key),
):
    ok, message = service.acknowledge_command(db, payload)
    if not ok:
        code = status.HTTP_409_CONFLICT if "Duplicate" in message else status.HTTP_404_NOT_FOUND
        raise HTTPException(status_code=code, detail=message)
    return AcknowledgeResponse(
        acknowledged=True,
        command_id=payload.command_id,
        status=payload.status,
        message=message,
    )


@router.post("/api/v1/robot/telemetry", tags=["ESP32 Hardware"])
def submit_telemetry(
    payload: TelemetryPayload,
    request: Request,
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
    _auth: str = Depends(verify_api_key),
):
    client_ip = request.client.host if request.client else None
    rec = service.record_telemetry(db, payload, client_ip=client_ip)
    return {
        "accepted": True,
        "id": rec.id,
        "device_id": rec.device_id,
        "recorded_at": rec.recorded_at.isoformat(),
    }


@router.post("/api/v1/robot/emergency-stop", response_model=EmergencyStopResponse, tags=["Safety"])
def emergency_stop(
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
):
    triggered, cid, cleared, mode, exec_status, detail = service.emergency_stop(db, source="system")
    return EmergencyStopResponse(
        triggered=triggered,
        command_id=cid,
        cleared_pending=cleared,
        mode=mode,
        status=exec_status,
        message=detail,
    )


@router.get("/api/v1/history", response_model=List[HistoryItem], tags=["History"])
def get_history(
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
):
    return service.get_history(db, limit=limit)


@router.delete("/api/v1/history", tags=["History"])
def clear_history(
    db: Session = Depends(get_db),
    service: RobotService = Depends(get_service),
):
    deleted = service.clear_history(db)
    return {"cleared": deleted}
