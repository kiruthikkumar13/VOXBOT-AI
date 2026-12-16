"""Integration tests for VOXBOT AI FastAPI REST API, authentication, and ESP32 polling.

Run on Windows/Linux after installing backend/requirements.txt:
    cd backend
    pytest -v
"""

import os
import secrets
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

# Configure an isolated test database and ephemeral test API key before app import
TEST_API_KEY = f"VOXBOT_{secrets.token_hex(16)}"
os.environ["VOXBOT_API_KEY"] = TEST_API_KEY
os.environ["DATABASE_URL"] = "sqlite:///./test_voxbot.db"
os.environ["SIMULATION_MODE"] = "false"

from app.config import get_settings  # noqa: E402

get_settings.cache_clear()
from app.main import create_app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    app = create_app()
    with TestClient(app) as c:
        yield c
    db_file = Path("test_voxbot.db")
    if db_file.exists():
        db_file.unlink()


def test_health_endpoint(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_missing_and_invalid_api_key(client: TestClient):
    assert client.get("/api/v1/robot/command").status_code == 401
    assert client.get("/api/v1/robot/command", headers={"X-API-Key": "VOXBOT_wrong"}).status_code == 401
    assert client.post("/api/v1/auth/verify", headers={"X-API-Key": TEST_API_KEY}).status_code == 200


def test_command_poll_and_acknowledge_lifecycle(client: TestClient):
    headers = {"X-API-Key": TEST_API_KEY}

    # Queue movement command
    res = client.post("/api/v1/command", json={"command": "MOVE_FORWARD", "speed": 160, "duration_ms": 1000})
    assert res.status_code == 200
    cid = res.json()["command_id"]
    assert res.json()["status"] == "QUEUED"

    # Duplicate command_id rejected
    dup = client.post(
        "/api/v1/command",
        json={"command": "MOVE_FORWARD", "speed": 160, "duration_ms": 1000, "command_id": cid},
    )
    assert dup.status_code == 409

    # ESP32 polls pending command
    polled = client.get("/api/v1/robot/command", headers=headers)
    assert polled.status_code == 200
    assert polled.json()["command_id"] == cid
    assert polled.json()["command"] == "MOVE_FORWARD"

    # Empty queue returns 204
    empty = client.get("/api/v1/robot/command", headers=headers)
    assert empty.status_code == 204

    # Acknowledge execution
    ack = client.post(
        "/api/v1/robot/acknowledge",
        headers=headers,
        json={"command_id": cid, "status": "EXECUTED"},
    )
    assert ack.status_code == 200

    # Duplicate acknowledgment rejected
    ack_dup = client.post(
        "/api/v1/robot/acknowledge",
        headers=headers,
        json={"command_id": cid, "status": "EXECUTED"},
    )
    assert ack_dup.status_code == 409


def test_voice_interpret_and_emergency_stop(client: TestClient):
    bad = client.post("/api/v1/voice/interpret", json={"text": "Don't move forward", "execute": True})
    assert bad.status_code == 200
    assert bad.json()["accepted"] is False
    assert bad.json()["is_negated"] is True

    good = client.post("/api/v1/voice/interpret", json={"text": "Hey robot, please move forward", "execute": True})
    assert good.status_code == 200
    assert good.json()["command"] == "MOVE_FORWARD"
    assert good.json()["accepted"] is True

    estop = client.post("/api/v1/robot/emergency-stop")
    assert estop.status_code == 200
    assert estop.json()["triggered"] is True


def test_telemetry_and_history(client: TestClient):
    headers = {"X-API-Key": TEST_API_KEY}
    tel = client.post(
        "/api/v1/robot/telemetry",
        headers=headers,
        json={"device_id": "esp32_test", "distance_cm": 42.5, "battery_voltage": 7.8, "rssi_dbm": -58},
    )
    assert tel.status_code == 200

    status_res = client.get("/api/v1/robot/status")
    assert status_res.status_code == 200
    assert status_res.json()["telemetry"]["available"] is True
    assert status_res.json()["telemetry"]["distance_cm"] == 42.5

    hist = client.get("/api/v1/history")
    assert hist.status_code == 200
    assert len(hist.json()) > 0
