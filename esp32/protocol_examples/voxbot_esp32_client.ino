/*
 * VOXBOT AI — ESP32 HTTP Polling Communication Example
 * -------------------------------------------------------------------------
 * PURPOSE:
 *   Demonstrates the complete Wi-Fi + HTTP + JSON communication contract
 *   between an ESP32 microcontroller and the VOXBOT AI Python backend.
 *
 * IMPORTANT:
 *   This is a communication protocol reference sketch. Motor GPIO pins are
 *   intentionally NOT pre-assigned. Replace the stub motor functions below
 *   with your team's verified motor-driver control code (e.g., L298N/TB6612FNG).
 *
 * REQUIRED ARDUINO LIBRARIES:
 *   - WiFi (built into ESP32 Arduino core)
 *   - HTTPClient (built into ESP32 Arduino core)
 *   - ArduinoJson (install v7.x from Arduino Library Manager)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include "esp32_config.h"

// Runtime state & safety watchdog timers
unsigned long lastPollMs = 0;
unsigned long lastTelemetryMs = 0;
unsigned long lastBackendContactMs = 0;
unsigned long movementEndsAtMs = 0;
bool isMoving = false;
String lastExecutedCommandId = "";

// -------------------------------------------------------------------------
// MOTOR DRIVER ABSTRACTION (Implement for your physical hardware wiring)
// -------------------------------------------------------------------------
void motorStopImmediate() {
  isMoving = false;
  movementEndsAtMs = 0;
  // TODO: Set all motor direction pins LOW and PWM duty cycles to 0.
  Serial.println("[MOTOR] STOP (all motors disabled)");
}

void motorApplyCommand(const String& cmd, int speed, unsigned long durationMs) {
  int clampedSpeed = constrain(speed, 0, 255);
  unsigned long safeDuration = min(durationMs, MAX_HARDWARE_RUN_MS);

  if (cmd == "STOP") {
    motorStopImmediate();
    return;
  }

  if (cmd == "MOVE_FORWARD" || cmd == "MOVE_BACKWARD" || cmd == "TURN_LEFT" || cmd == "TURN_RIGHT") {
    // TODO: Drive your H-bridge pins according to cmd and clampedSpeed.
    isMoving = true;
    movementEndsAtMs = millis() + safeDuration;
    Serial.printf("[MOTOR] %s | PWM=%d | duration=%lu ms\n", cmd.c_str(), clampedSpeed, safeDuration);
    return;
  }

  if (cmd == "SLOW_SPEED" || cmd == "NORMAL_SPEED" || cmd == "HIGH_SPEED" ||
      cmd == "INCREASE_SPEED" || cmd == "DECREASE_SPEED") {
    // TODO: Store target default PWM speed for subsequent movement instructions.
    Serial.printf("[MOTOR] SPEED PRESET %s | target PWM=%d\n", cmd.c_str(), clampedSpeed);
    return;
  }

  Serial.printf("[MOTOR] Ignored unsupported command: %s\n", cmd.c_str());
}

// -------------------------------------------------------------------------
// WI-FI CONNECTION HELPER
// -------------------------------------------------------------------------
void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) {
    return;
  }

  motorStopImmediate(); // Safety: never keep driving while disconnected
  Serial.printf("[WIFI] Connecting to %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(300);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("\n[WIFI] Connected. ESP32 IP: %s\n", WiFi.localIP().toString().c_str());
  } else {
    Serial.println("\n[WIFI] Connection failed. Retrying next cycle.");
  }
}

// -------------------------------------------------------------------------
// SEND COMMAND ACKNOWLEDGMENT TO BACKEND
// -------------------------------------------------------------------------
void sendAcknowledge(const String& commandId, const char* status, const char* detail = "") {
  if (WiFi.status() != WL_CONNECTED || commandId.isEmpty()) {
    return;
  }

  HTTPClient http;
  String url = String(BACKEND_BASE_URL) + "/api/v1/robot/acknowledge";
  http.begin(url);
  http.setTimeout(2000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-API-Key", VOXBOT_API_KEY);

  JsonDocument doc;
  doc["command_id"] = commandId;
  doc["status"] = status;
  if (strlen(detail) > 0) {
    doc["detail"] = detail;
  }

  String body;
  serializeJson(doc, body);

  int code = http.POST(body);
  Serial.printf("[ACK] %s -> %s (HTTP %d)\n", commandId.c_str(), status, code);
  http.end();
}

// -------------------------------------------------------------------------
// OPTIONAL SENSOR TELEMETRY UPLOAD (Only send REAL sensor readings!)
// -------------------------------------------------------------------------
void sendTelemetryIfAvailable() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  HTTPClient http;
  String url = String(BACKEND_BASE_URL) + "/api/v1/robot/telemetry";
  http.begin(url);
  http.setTimeout(2000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-API-Key", VOXBOT_API_KEY);

  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  doc["rssi_dbm"] = WiFi.RSSI();
  doc["raw_status"] = isMoving ? "MOVING" : "STOPPED";
  // Populate optional real sensor fields once attached:
  // doc["distance_cm"] = readUltrasonicCm();
  // doc["battery_voltage"] = readBatteryVoltage();
  // doc["obstacle_detected"] = (distanceCm < 15.0);

  String body;
  serializeJson(doc, body);

  int code = http.POST(body);
  if (code == 200) {
    lastBackendContactMs = millis();
  }
  http.end();
}

// -------------------------------------------------------------------------
// POLL BACKEND FOR PENDING COMMAND
// -------------------------------------------------------------------------
void pollPendingCommand() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  HTTPClient http;
  String url = String(BACKEND_BASE_URL) + "/api/v1/robot/command";
  http.begin(url);
  http.setTimeout(2000);
  http.addHeader("X-API-Key", VOXBOT_API_KEY);

  int code = http.GET();

  if (code == 204) {
    // Healthy heartbeat, no pending command
    lastBackendContactMs = millis();
    http.end();
    return;
  }

  if (code == 200) {
    lastBackendContactMs = millis();
    String payload = http.getString();
    http.end();

    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, payload);
    if (err) {
      Serial.printf("[JSON] Parse error: %s\n", err.c_str());
      return;
    }

    String commandId = doc["command_id"] | "";
    String command = doc["command"] | "";
    int speed = doc["speed"] | 0;
    unsigned long durationMs = doc["duration_ms"] | 0;

    if (commandId.isEmpty() || command.isEmpty()) {
      Serial.println("[CMD] Incomplete command payload ignored.");
      return;
    }

    // Duplicate command guard (STOP always executes even if duplicated)
    if (command != "STOP" && commandId == lastExecutedCommandId) {
      Serial.printf("[CMD] Duplicate ignored: %s\n", commandId.c_str());
      return;
    }

    lastExecutedCommandId = commandId;
    motorApplyCommand(command, speed, durationMs);
    sendAcknowledge(commandId, "EXECUTED", "Processed by ESP32 client");
    return;
  }

  if (code == 401) {
    Serial.println("[AUTH] HTTP 401: Check VOXBOT_API_KEY in esp32_config.h!");
    motorStopImmediate();
  } else {
    Serial.printf("[POLL] Unexpected HTTP status: %d\n", code);
  }
  http.end();
}

// -------------------------------------------------------------------------
// SETUP & MAIN SAFETY LOOP
// -------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== VOXBOT AI ESP32 Client Starting ===");
  motorStopImmediate();
  ensureWifiConnected();
  lastBackendContactMs = millis();
}

void loop() {
  ensureWifiConnected();

  unsigned long now = millis();

  // Independent firmware safety rule 1: stop when movement duration expires
  if (isMoving && now >= movementEndsAtMs) {
    Serial.println("[SAFETY] Movement duration elapsed -> auto-STOP.");
    motorStopImmediate();
  }

  // Independent firmware safety rule 2: stop if communication is lost
  if (isMoving && (now - lastBackendContactMs > COMM_TIMEOUT_MS)) {
    Serial.println("[SAFETY] Backend communication timeout -> auto-STOP.");
    motorStopImmediate();
  }

  // Poll backend periodically for next command
  if (now - lastPollMs >= POLL_INTERVAL_MS) {
    lastPollMs = now;
    pollPendingCommand();
  }

  // Upload optional real telemetry periodically
  if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = now;
    sendTelemetryIfAvailable();
  }
}
