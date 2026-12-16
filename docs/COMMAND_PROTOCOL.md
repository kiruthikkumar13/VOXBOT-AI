# VOXBOT AI — Command Protocol Specification

## Canonical Commands

| Command | Category | Default PWM | Duration Required | Description |
| --- | --- | --- | --- | --- |
| `MOVE_FORWARD` | Movement | Current (default `150`) | Yes (`100–5000 ms`) | Drive forward |
| `MOVE_BACKWARD` | Movement | Current (default `150`) | Yes (`100–5000 ms`) | Drive in reverse |
| `TURN_LEFT` | Movement | Current (default `150`) | Yes (`100–5000 ms`) | Turn left |
| `TURN_RIGHT` | Movement | Current (default `150`) | Yes (`100–5000 ms`) | Turn right |
| `STOP` | Safety Override | `0` | `0 ms` | Halt immediately, purge pending queue |
| `SLOW_SPEED` | Speed Control | `90` | `0 ms` | Set slow target speed |
| `NORMAL_SPEED` | Speed Control | `150` | `0 ms` | Set normal target speed |
| `HIGH_SPEED` | Speed Control | `220` | `0 ms` | Set fast target speed |
| `INCREASE_SPEED` | Speed Control | `+30` (max `255`) | `0 ms` | Increment target speed |
| `DECREASE_SPEED` | Speed Control | `-30` (min `50`) | `0 ms` | Decrement target speed |

## Polling Lifecycle

```mermaid
sequenceDiagram
    participant Op as Operator Dashboard
    participant BE as FastAPI Backend
    participant ESP as ESP32 Firmware

    Op->>BE: POST /api/v1/voice/interpret (execute=true)
    BE->>BE: Classify, Validate, Enqueue cmd_0001
    ESP->>BE: GET /api/v1/robot/command (X-API-Key)
    BE-->>ESP: 200 { command_id, command, speed, duration_ms }
    ESP->>ESP: Execute with hardware duration cap
    ESP->>BE: POST /api/v1/robot/acknowledge { command_id, status: EXECUTED }
    BE-->>ESP: 200 { acknowledged: true }
```

## Reliability Rules

- **Unique IDs**: Every queued command receives a unique `command_id` (`cmd_<seq>_<hex>`).
- **Deduplication**: Duplicate `command_id` submissions return HTTP `409`; ESP32 ignores duplicate non-`STOP` IDs.
- **Expiration**: Movement commands expire after `COMMAND_EXPIRY_MS` (default `5000 ms`) if unpolled.
- **STOP Override**: Any `STOP` or emergency stop clears pending movement commands immediately.
- **Heartbeat Timeout**: If no poll/telemetry arrives within `HEARTBEAT_TIMEOUT_SECONDS` (default `10 s`), status drops to `DISCONNECTED` and an automatic `STOP` is queued.
