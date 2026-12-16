# VOXBOT AI — Intelligent Voice-Controlled Robot Car

A complete, zero-cost, open-source software platform for controlling an ESP32 robot car using natural voice commands — with **no external AI APIs**, **no Gemini/OpenAI keys**, and **full hardware simulation mode**.

```mermaid
flowchart LR
    Voice[Microphone / Text] --> STT[Web Speech API / Local Vosk]
    STT --> UI[React Control Dashboard]
    UI --> API[FastAPI Backend + SQLite]
    API --> NLP[Custom Python NLP Engine]
    NLP --> Safe[Safety Validator & Priority Queue]
    Safe --> Sim[Simulation Mode]
    Safe --> ESP[ESP32 Robot Car over Wi-Fi]
```

## Key Highlights

- **100% Zero-Cost & Local**: Runs completely on your machine using Python, FastAPI, SQLite, React, TypeScript, and Vite.
- **Custom Rule-Based AI Engine (`backend/ai_engine/`)**: Wake-word stripping, negation detection (`"don't move forward"` is blocked), synonym dictionary, real calibrated confidence scoring, conflict detection, and safety validation.
- **Custom API Key Authentication**: Random `VOXBOT_<32 hex>` secret generated via Python's `secrets` module, stored only in `.env`, verified in constant time (`hmac.compare_digest`), and never exposed in browser code.
- **ESP32 HTTP Polling Architecture**: Supports unique command IDs, command expiration, deduplication, acknowledgments, real sensor telemetry, heartbeat timeout auto-stop, and Emergency STOP override.
- **Honest Simulation Mode**: Test the entire voice-to-robot pipeline without hardware. Simulated executions are clearly labeled and never impersonate real ESP32 telemetry.
- **Offline Speech Ready**: Works with Browser Web Speech API and text fallback, plus an optional offline Vosk adapter (`backend/ai_engine/vosk_recognizer.py`).

## Windows Quick Start

### 1. Generate Environment & API Key

```cmd
python scripts/setup.py
```

This creates `backend/.env` with a randomly generated `VOXBOT_API_KEY`, creates `esp32/esp32_config.h`, and prints your laptop's LAN IPv4 address.

### 2. Start the Python FastAPI Backend

```cmd
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 3. Start the Frontend Dashboard

```cmd
npm install
npm run dev
```

Or run backend tests:

```cmd
cd backend
pytest -v
```

For pure-Python unit tests (no FastAPI install needed):

```cmd
python -m unittest discover -s backend/tests -p "test_ai_engine.py" -v
```

## Hardware Integration (ESP32)

Share the generated `VOXBOT_API_KEY` **separately** (never through Git) with your hardware teammate. Full instructions and Arduino example code live in:

- [`docs/ESP32_INTEGRATION.md`](docs/ESP32_INTEGRATION.md)
- [`docs/NETWORK_SETUP.md`](docs/NETWORK_SETUP.md)
- [`docs/COMMAND_PROTOCOL.md`](docs/COMMAND_PROTOCOL.md)
- [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md)
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md)
- [`esp32/protocol_examples/voxbot_esp32_client.ino`](esp32/protocol_examples/voxbot_esp32_client.ino)

## License

MIT — see [`LICENSE`](LICENSE).
