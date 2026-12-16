#ifndef VOXBOT_ESP32_CONFIG_H
#define VOXBOT_ESP32_CONFIG_H

// =========================================================================
// VOXBOT AI — ESP32 Configuration Template
// Copy this file to esp32_config.h (which is gitignored) and fill in values.
// Never commit your real Wi-Fi password or VOXBOT_API_KEY to GitHub.
// =========================================================================

// 1. Local Wi-Fi Credentials (must be the SAME network as the laptop backend)
static const char* WIFI_SSID = "YOUR_WIFI_NETWORK_NAME";
static const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// 2. Laptop FastAPI Backend LAN Address (DO NOT use localhost or 127.0.0.1!)
// Find your laptop IPv4 on Windows with: ipconfig
static const char* BACKEND_BASE_URL = "http://192.168.1.100:8000";

// 3. Secret API Key shared privately with the software developer
// Must match VOXBOT_API_KEY inside backend/.env
static const char* VOXBOT_API_KEY = "REPLACE_WITH_VOXBOT_API_KEY";

// 4. Polling & Hardware Safety Intervals
static const unsigned long POLL_INTERVAL_MS = 250;          // Request command every 250 ms
static const unsigned long TELEMETRY_INTERVAL_MS = 2500;    // Optional telemetry upload interval
static const unsigned long COMM_TIMEOUT_MS = 3000;          // Stop motors if backend unreachable > 3 s
static const unsigned long MAX_HARDWARE_RUN_MS = 5000;      // Hard independent firmware movement cap
static const char* DEVICE_ID = "esp32_voxbot_01";

// 5. Motor Driver Pins
// Configure according to YOUR actual wiring and motor driver (e.g., L298N, TB6612FNG).
// No pin numbers are pre-assumed here to prevent accidental hardware damage.
// Example placeholder macro:
// #define MOTOR_LEFT_IN1   <GPIO>
// #define MOTOR_LEFT_IN2   <GPIO>
// #define MOTOR_LEFT_PWM   <GPIO>
// #define MOTOR_RIGHT_IN1  <GPIO>
// #define MOTOR_RIGHT_IN2  <GPIO>
// #define MOTOR_RIGHT_PWM  <GPIO>

#endif // VOXBOT_ESP32_CONFIG_H
