export type CommandName =
  | 'MOVE_FORWARD'
  | 'MOVE_BACKWARD'
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'STOP'
  | 'SLOW_SPEED'
  | 'NORMAL_SPEED'
  | 'HIGH_SPEED'
  | 'INCREASE_SPEED'
  | 'DECREASE_SPEED';

export interface TelemetryView {
  available: boolean;
  device_id: string | null;
  distance_cm: number | null;
  battery_voltage: number | null;
  rssi_dbm: number | null;
  motor_temp_c: number | null;
  obstacle_detected: boolean | null;
  raw_status: string | null;
  recorded_at: string | null;
}

export interface RobotConfig {
  slow_speed: number;
  normal_speed: number;
  high_speed: number;
  default_duration_ms: number;
  max_duration_ms: number;
  confidence_threshold: number;
  heartbeat_timeout_seconds: number;
}

export interface RobotStatus {
  backend_online: boolean;
  mode: 'SIMULATION' | 'HARDWARE';
  simulation_mode: boolean;
  connected: boolean;
  connection_state: 'CONNECTED' | 'SIMULATED' | 'DISCONNECTED';
  current_command: string;
  current_speed: number;
  active_remaining_ms?: number;
  pending_commands: number;
  last_command_id: string | null;
  last_command_text: string | null;
  last_heartbeat: string | null;
  last_ack_command_id: string | null;
  last_ack_status: string | null;
  last_ack_at: string | null;
  esp32_ip: string | null;
  config?: RobotConfig;
  telemetry: TelemetryView;
}

export interface VoiceInterpretResponse {
  raw_text: string;
  normalized_text: string;
  command: string;
  speed: number;
  duration_ms: number;
  confidence: number;
  accepted: boolean;
  is_emergency: boolean;
  is_negated: boolean;
  is_ambiguous: boolean;
  matched_phrase: string | null;
  alternatives: Array<[string, number]>;
  reason: string;
  executed: boolean;
  command_id: string | null;
  execution_mode: string | null;
  execution_status: string | null;
}

export interface HistoryItem {
  id: number;
  command_id: string | null;
  source: string;
  raw_input: string;
  normalized_text: string;
  interpreted_command: string;
  speed: number;
  duration_ms: number;
  confidence: number;
  accepted: boolean;
  is_emergency: boolean;
  execution_mode: string;
  status: string;
  reason: string;
  created_at: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  runtime?: string;
  simulation_mode: boolean;
  api_key_configured: boolean;
  timestamp: string;
}
