# Troubleshooting Guide

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| ESP32 prints HTTP `-1` (connection refused/timeout) | Using `localhost`, wrong IP, 5 GHz Wi-Fi, or Windows Firewall blocking port 8000 | Use laptop's IPv4 from `ipconfig`, ensure 2.4 GHz Wi-Fi, run backend with `--host 0.0.0.0`, allow port 8000 in Firewall |
| ESP32 prints HTTP `401 Unauthorized` | `VOXBOT_API_KEY` mismatch between `backend/.env` and `esp32/esp32_config.h` | Compare keys carefully with no trailing spaces; restart backend after editing `.env` |
| Backend returns HTTP `503` on hardware routes | `VOXBOT_API_KEY` is blank in `backend/.env` | Run `python scripts/generate_api_key.py --write-env` and restart backend |
| Voice microphone button says unsupported | Browser lacks Web Speech API | Use Chrome/Edge, use the text-command fallback box, or configure optional offline Vosk |
| Voice command rejected as ambiguous | Conflicting instructions (`"turn left and right"`) or low confidence | Speak one short command clearly (e.g., `"Move forward"`, `"Turn left"`) |
| Negated command rejected | Safety rule caught `"don't"`, `"never"`, `"not"` | Expected safety behavior — issue an explicit positive command or `"Stop"` |
| Telemetry shows `Unavailable` | No real ESP32 has posted sensor readings yet | Expected honesty behavior — real values populate once hardware sends `/api/v1/robot/telemetry` |
| Robot stops after a few seconds automatically | Bounded duration safety timer or heartbeat loss | Normal safety feature preventing runaway cars |
