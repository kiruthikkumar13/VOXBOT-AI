# VOXBOT AI — REST API Documentation

Base URL (Local LAN): `http://<LAPTOP_IPV4>:8000`

Hardware endpoints require header:
```http
X-API-Key: VOXBOT_<your_32_hex_chars>
```

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Service metadata and engine info |
| `GET` | `/health` | Public | Liveness check, simulation state, key configured flag |
| `POST` | `/api/v1/auth/verify` | `X-API-Key` | Verify API key using constant-time comparison |
| `POST` | `/api/v1/command` | Local operator | Submit a validated structured command |
| `POST` | `/api/v1/voice/interpret` | Local operator | Classify natural-language text and optionally execute |
| `GET` | `/api/v1/robot/status` | Local operator | Current connection, mode, speed, queue count, and telemetry |
| `POST` | `/api/v1/robot/mode` | Local operator | Switch between `SIMULATION` and `HARDWARE` mode |
| `GET` | `/api/v1/robot/command` | `X-API-Key` | ESP32 polls next pending command (`200` JSON or `204` empty) |
| `POST` | `/api/v1/robot/acknowledge` | `X-API-Key` | ESP32 confirms command execution |
| `POST` | `/api/v1/robot/telemetry` | `X-API-Key` | ESP32 uploads real sensor readings |
| `POST` | `/api/v1/robot/emergency-stop` | Local operator | Immediately purge queue and trigger STOP |
| `GET` | `/api/v1/history` | Local operator | Retrieve command history (`?limit=100`) |
| `DELETE` | `/api/v1/history` | Local operator | Clear stored history logs |

## Example Payloads

### `POST /api/v1/voice/interpret`
Request:
```json
{
  "text": "Hey robot, please move forward.",
  "execute": true
}
```
Response:
```json
{
  "raw_text": "Hey robot, please move forward.",
  "normalized_text": "move forward",
  "command": "MOVE_FORWARD",
  "speed": 150,
  "duration_ms": 1000,
  "confidence": 0.96,
  "accepted": true,
  "is_emergency": false,
  "is_negated": false,
  "is_ambiguous": false,
  "executed": true,
  "execution_mode": "SIMULATION",
  "execution_status": "SIMULATED"
}
```

### `GET /api/v1/robot/command` (ESP32 Polling)
Headers: `X-API-Key: VOXBOT_...`

Response (`200 OK`):
```json
{
  "command_id": "cmd_0001_a4f912",
  "command": "MOVE_FORWARD",
  "speed": 150,
  "duration_ms": 1000
}
```
Response when idle: `204 No Content`.

### `POST /api/v1/robot/acknowledge`
```json
{
  "command_id": "cmd_0001_a4f912",
  "status": "EXECUTED",
  "detail": "Motors ran for 1000 ms"
}
```

### `POST /api/v1/robot/telemetry`
```json
{
  "device_id": "esp32_voxbot_01",
  "distance_cm": 38.4,
  "battery_voltage": 7.6,
  "rssi_dbm": -54,
  "obstacle_detected": false,
  "raw_status": "STOPPED"
}
```
