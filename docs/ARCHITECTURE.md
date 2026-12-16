# VOXBOT AI — System Architecture

## End-to-End Pipeline

```mermaid
flowchart LR
    U[User Voice / Manual Input] --> STT[Web Speech API or Offline Vosk]
    STT --> FE[React Dashboard]
    FE -->|POST /api/v1/voice/interpret| API[FastAPI Backend]
    API --> NLP[Local AI Engine<br/>Normalization · Negation · Synonyms · Confidence]
    NLP --> SAFE[Safety Validator<br/>Speed · Duration · STOP Override]
    SAFE --> Q[Priority Command Queue<br/>Dedup · Expiry]
    Q -->|Simulation Mode| SIM[Virtual Robot Chassis]
    Q -->|Hardware Mode: GET /api/v1/robot/command<br/>X-API-Key| ESP[ESP32 Robot Car]
    ESP -->|POST /api/v1/robot/acknowledge| API
    ESP -->|POST /api/v1/robot/telemetry| API
    API --> DB[(SQLite Database)]
```

## Security & AI Separation

- **AI Command Engine (`backend/ai_engine/`)**: Runs 100% locally with zero external API keys, zero Gemini/OpenAI calls, and zero recurring costs.
- **API Authentication (`backend/app/security/auth.py`)**: Protects ESP32 hardware communication routes (`GET /api/v1/robot/command`, `POST /api/v1/robot/acknowledge`, `POST /api/v1/robot/telemetry`, `POST /api/v1/auth/verify`) using a cryptographically random `VOXBOT_<hex>` key stored only in `backend/.env` and `esp32/esp32_config.h`, compared with `hmac.compare_digest`.
- **Browser Safety**: The API secret is never included in frontend code, Vite env vars, or public API responses.

## Safety Architecture

1. **STOP Priority**: Emergency stop immediately clears pending movement commands and takes the front of the queue.
2. **Negation Rejection**: Phrases like `"Don't move forward"` or `"Never reverse"` are blocked before execution.
3. **Bounded Duration**: Every movement command requires a duration between `100 ms` and `5000 ms`.
4. **Heartbeat Watchdog**: Loss of ESP32 heartbeat past `HEARTBEAT_TIMEOUT_SECONDS` queues an automatic `STOP`.
5. **Independent Firmware Safety**: The ESP32 enforces its own movement timer and communication timeout independently of the laptop backend.
