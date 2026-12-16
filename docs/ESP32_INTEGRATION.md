# ESP32 Integration Guide

This guide is written for the hardware teammate building the physical ESP32 robot car.

## 1. Prerequisites

- ESP32 development board (ESP32-WROOM / NodeMCU-32S / similar)
- Motor driver matching your motors (e.g., L298N, TB6612FNG) + appropriate power supply
- Arduino IDE 2.x with ESP32 board support installed
- **ArduinoJson** library (v7.x) installed via Library Manager
- The laptop's local Wi-Fi IPv4 address and the privately shared `VOXBOT_API_KEY`

## 2. Connect ESP32 to the Same Wi-Fi Network

Ensure both the laptop running the FastAPI backend and the ESP32 join the **exact same 2.4 GHz Wi-Fi network** (ESP32 does not support 5 GHz). Avoid guest networks with client isolation enabled.

## 3. Configure `esp32_config.h`

Copy `esp32/esp32_config.example.h` to `esp32/esp32_config.h` and set:

```cpp
static const char* WIFI_SSID = "Your_2.4GHz_WiFi";
static const char* WIFI_PASSWORD = "Your_WiFi_Password";
static const char* BACKEND_BASE_URL = "http://192.168.1.42:8000"; // Laptop IPv4!
static const char* VOXBOT_API_KEY = "VOXBOT_..."; // Privately shared key
```

> Never commit `esp32_config.h` to GitHub. It is already listed in `.gitignore`.

## 4. Test Communication First (Without Motors)

Flash `esp32/protocol_examples/voxbot_esp32_client.ino` and open the Serial Monitor (`115200` baud).
You should see:
- `[WIFI] Connected. ESP32 IP: ...`
- On the dashboard, switch mode from **Simulation** to **Hardware**.
- Robot status changes to **Connected**.
- Click **Forward** on the dashboard and confirm Serial Monitor prints:
  `[MOTOR] MOVE_FORWARD | PWM=150 | duration=1000 ms`
  `[ACK] cmd_0001_... -> EXECUTED (HTTP 200)`

## 5. Wire and Implement Motor Control

Because pin layouts differ across chassis builds, this repo intentionally avoids hardcoding pins. Update `motorStopImmediate()` and `motorApplyCommand()` inside `voxbot_esp32_client.ino` with your verified motor-driver pins and PWM channels (`ledcWrite` on ESP32).

## 6. Independent Hardware Safety Checklist

Before placing the robot on the floor:
- Confirm `motorStopImmediate()` runs inside `setup()` on boot.
- Confirm movement stops automatically when `duration_ms` expires (even if Wi-Fi drops mid-move).
- Confirm communication timeout (`COMM_TIMEOUT_MS`) stops motors when the backend exits.
- Add a physical battery cutoff / emergency power switch accessible by hand.

## 7. Optional Sensor Telemetry

Only transmit real readings from physically connected sensors via `POST /api/v1/robot/telemetry`. Leave unconnected sensors omitted so the dashboard accurately displays them as **Unavailable**.
