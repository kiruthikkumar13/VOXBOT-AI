import crypto from 'crypto';
import { CommandName, MOVEMENT_COMMANDS, SafetyConfig } from './aiEngine.ts';

export interface HistoryEntry {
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
  execution_mode: 'SIMULATION' | 'HARDWARE';
  status: string;
  reason: string;
  created_at: string;
}

export interface QueuedCommand {
  command_id: string;
  command: string;
  speed: number;
  duration_ms: number;
  created_at: number;
  expires_at: number;
  is_emergency: boolean;
  mode: 'SIMULATION' | 'HARDWARE';
}

export interface TelemetryState {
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

const SPEED_COMMANDS = new Set<string>([
  'SLOW_SPEED',
  'NORMAL_SPEED',
  'HIGH_SPEED',
  'INCREASE_SPEED',
  'DECREASE_SPEED',
]);

export class RobotStore {
  public config: SafetyConfig;
  public simulationMode: boolean;
  public commandExpiryMs: number;
  public heartbeatTimeoutSeconds: number;

  public currentCommand: string = 'STOP';
  public currentSpeed: number;
  public activeUntilMs: number = 0;
  public lastCommandId: string | null = null;
  public lastAckCommandId: string | null = null;
  public lastAckStatus: string | null = null;
  public lastAckAt: string | null = null;
  public lastHeartbeatMs: number | null = null;
  public esp32Ip: string | null = null;
  public autoStoppedOnLoss: boolean = false;

  public telemetry: TelemetryState = {
    available: false,
    device_id: null,
    distance_cm: null,
    battery_voltage: null,
    rssi_dbm: null,
    motor_temp_c: null,
    obstacle_detected: null,
    raw_status: null,
    recorded_at: null,
  };

  private queue: QueuedCommand[] = [];
  private inFlight = new Map<string, QueuedCommand>();
  private ackedIds = new Set<string>();
  private seenIds = new Set<string>();
  private history: HistoryEntry[] = [];
  private nextHistoryId = 1;
  private sequence = 0;

  constructor() {
    this.simulationMode = (process.env.SIMULATION_MODE ?? 'true').toLowerCase() !== 'false';
    this.config = {
      slowSpeed: Number(process.env.SLOW_SPEED ?? 90),
      normalSpeed: Number(process.env.NORMAL_SPEED ?? 150),
      highSpeed: Number(process.env.HIGH_SPEED ?? 220),
      speedStep: Number(process.env.SPEED_STEP ?? 30),
      defaultDurationMs: Number(process.env.DEFAULT_DURATION_MS ?? 1000),
      maxDurationMs: Number(process.env.MAX_DURATION_MS ?? 5000),
      confidenceThreshold: Number(process.env.CONFIDENCE_THRESHOLD ?? 0.65),
    };
    this.currentSpeed = this.config.normalSpeed;
    this.commandExpiryMs = Number(process.env.COMMAND_EXPIRY_MS ?? 5000);
    this.heartbeatTimeoutSeconds = Number(process.env.HEARTBEAT_TIMEOUT_SECONDS ?? 10);
  }

  private generateCommandId(): string {
    this.sequence += 1;
    const seq = String(this.sequence).padStart(4, '0');
    return `cmd_${seq}_${crypto.randomBytes(3).toString('hex')}`;
  }

  private purgeExpired(): QueuedCommand[] {
    const now = Date.now();
    const expired: QueuedCommand[] = [];
    this.queue = this.queue.filter((item) => {
      if (!item.is_emergency && now >= item.expires_at) {
        expired.push(item);
        return false;
      }
      return true;
    });
    for (const exp of expired) {
      const h = this.history.find((r) => r.command_id === exp.command_id && r.status === 'QUEUED');
      if (h) {
        h.status = 'EXPIRED';
        h.reason = 'Command expired before ESP32 polled it.';
      }
    }
    return expired;
  }

  public addHistory(entry: Omit<HistoryEntry, 'id' | 'created_at'>): HistoryEntry {
    const row: HistoryEntry = {
      ...entry,
      id: this.nextHistoryId++,
      created_at: new Date().toISOString(),
    };
    this.history.unshift(row);
    if (this.history.length > 500) {
      this.history.length = 500;
    }
    return row;
  }

  public dispatchValidated(params: {
    command: CommandName | string;
    speed: number;
    duration_ms: number;
    confidence: number;
    source: string;
    raw_input: string;
    normalized_text: string;
    is_emergency: boolean;
    reason: string;
    requested_command_id?: string;
  }) {
    this.purgeExpired();
    const mode: 'SIMULATION' | 'HARDWARE' = this.simulationMode ? 'SIMULATION' : 'HARDWARE';
    const cid = params.requested_command_id || this.generateCommandId();

    if (this.seenIds.has(cid) || this.inFlight.has(cid) || this.ackedIds.has(cid)) {
      this.addHistory({
        command_id: null,
        source: params.source,
        raw_input: params.raw_input,
        normalized_text: params.normalized_text,
        interpreted_command: params.command,
        speed: params.speed,
        duration_ms: params.duration_ms,
        confidence: params.confidence,
        accepted: false,
        is_emergency: params.is_emergency,
        execution_mode: mode,
        status: 'DUPLICATE',
        reason: `Duplicate command_id '${cid}' rejected.`,
      });
      return {
        accepted: false,
        command_id: cid,
        mode,
        status: 'DUPLICATE',
        detail: 'Duplicate command rejected.',
      };
    }

    const now = Date.now();
    const ttl = params.command === 'STOP' || params.is_emergency ? Math.max(this.commandExpiryMs, 30000) : this.commandExpiryMs;
    const queued: QueuedCommand = {
      command_id: cid,
      command: params.command,
      speed: params.command === 'STOP' ? 0 : params.speed,
      duration_ms: params.command === 'STOP' ? 0 : params.duration_ms,
      created_at: now,
      expires_at: now + ttl,
      is_emergency: params.is_emergency,
      mode,
    };

    this.seenIds.add(cid);
    if (this.seenIds.size > 1000) {
      const oldest = this.seenIds.values().next().value;
      if (oldest) this.seenIds.delete(oldest);
    }

    if (params.command === 'STOP' || params.is_emergency) {
      this.queue = [queued];
    } else {
      this.queue.push(queued);
    }

    this.lastCommandId = cid;
    if (MOVEMENT_COMMANDS.has(params.command) || params.command === 'STOP') {
      this.currentCommand = params.command;
      if (params.command === 'STOP') {
        this.activeUntilMs = 0;
      } else {
        this.activeUntilMs = now + params.duration_ms;
      }
    }
    if (params.command === 'STOP') {
      this.currentSpeed = 0;
    } else if (SPEED_COMMANDS.has(params.command) || params.speed > 0) {
      this.currentSpeed = params.speed;
    }

    if (this.simulationMode) {
      this.queue.shift();
      this.ackedIds.add(cid);
      this.lastAckCommandId = cid;
      this.lastAckStatus = 'SIMULATED';
      this.lastAckAt = new Date().toISOString();
      const detail = `Virtual robot executed ${params.command} (simulated, not physical hardware).`;
      this.addHistory({
        command_id: cid,
        source: params.source,
        raw_input: params.raw_input,
        normalized_text: params.normalized_text,
        interpreted_command: params.command,
        speed: queued.speed,
        duration_ms: queued.duration_ms,
        confidence: params.confidence,
        accepted: true,
        is_emergency: params.is_emergency,
        execution_mode: 'SIMULATION',
        status: 'SIMULATED',
        reason: detail,
      });
      return { accepted: true, command_id: cid, mode: 'SIMULATION', status: 'SIMULATED', detail };
    }

    const detail = 'Command queued for ESP32 HTTP polling.';
    this.addHistory({
      command_id: cid,
      source: params.source,
      raw_input: params.raw_input,
      normalized_text: params.normalized_text,
      interpreted_command: params.command,
      speed: queued.speed,
      duration_ms: queued.duration_ms,
      confidence: params.confidence,
      accepted: true,
      is_emergency: params.is_emergency,
      execution_mode: 'HARDWARE',
      status: 'QUEUED',
      reason: detail,
    });
    return { accepted: true, command_id: cid, mode: 'HARDWARE', status: 'QUEUED', detail };
  }

  public emergencyStop() {
    const cleared = this.queue.length;
    this.queue = [];
    const res = this.dispatchValidated({
      command: 'STOP',
      speed: 0,
      duration_ms: 0,
      confidence: 1.0,
      source: 'system',
      raw_input: 'EMERGENCY_STOP',
      normalized_text: 'emergency stop',
      is_emergency: true,
      reason: `Emergency stop triggered. Cleared ${cleared} pending command(s).`,
    });
    return { ...res, cleared_pending: cleared };
  }

  public pollNextForHardware(clientIp?: string): QueuedCommand | null {
    this.lastHeartbeatMs = Date.now();
    this.autoStoppedOnLoss = false;
    if (clientIp) this.esp32Ip = clientIp;

    this.purgeExpired();
    const next = this.queue.shift();
    if (!next) return null;
    this.inFlight.set(next.command_id, next);
    const h = this.history.find((r) => r.command_id === next.command_id);
    if (h) h.status = 'DISPATCHED';
    return next;
  }

  public acknowledge(commandId: string, status: string, detail?: string): { ok: boolean; code: number; message: string } {
    this.lastHeartbeatMs = Date.now();
    this.autoStoppedOnLoss = false;

    if (this.ackedIds.has(commandId)) {
      return { ok: false, code: 409, message: 'Duplicate acknowledgment ignored.' };
    }
    const item = this.inFlight.get(commandId);
    if (!item) {
      return { ok: false, code: 404, message: 'Command ID not found in active queue.' };
    }
    this.inFlight.delete(commandId);
    this.ackedIds.add(commandId);
    this.lastAckCommandId = commandId;
    this.lastAckStatus = status;
    this.lastAckAt = new Date().toISOString();

    const h = this.history.find((r) => r.command_id === commandId);
    if (h) {
      h.status = status;
      if (detail) h.reason = detail;
    }
    return { ok: true, code: 200, message: `Acknowledgment recorded for ${commandId}.` };
  }

  public recordTelemetry(payload: Partial<TelemetryState>, clientIp?: string) {
    this.lastHeartbeatMs = Date.now();
    this.autoStoppedOnLoss = false;
    if (clientIp) this.esp32Ip = clientIp;
    this.telemetry = {
      available: true,
      device_id: payload.device_id ?? 'esp32_robot',
      distance_cm: payload.distance_cm ?? null,
      battery_voltage: payload.battery_voltage ?? null,
      rssi_dbm: payload.rssi_dbm ?? null,
      motor_temp_c: payload.motor_temp_c ?? null,
      obstacle_detected: payload.obstacle_detected ?? null,
      raw_status: payload.raw_status ?? null,
      recorded_at: new Date().toISOString(),
    };
    return this.telemetry;
  }

  public isConnected(): boolean {
    if (this.lastHeartbeatMs === null) return false;
    return (Date.now() - this.lastHeartbeatMs) / 1000 <= this.heartbeatTimeoutSeconds;
  }

  public getStatus() {
    this.purgeExpired();
    const now = Date.now();
    if (this.activeUntilMs > 0 && now >= this.activeUntilMs && MOVEMENT_COMMANDS.has(this.currentCommand)) {
      this.currentCommand = 'STOP';
      this.activeUntilMs = 0;
    }

    if (this.lastHeartbeatMs !== null && !this.isConnected() && !this.autoStoppedOnLoss) {
      this.autoStoppedOnLoss = true;
      this.queue = [];
      this.currentCommand = 'STOP';
      this.currentSpeed = 0;
      this.addHistory({
        command_id: null,
        source: 'system',
        raw_input: 'HEARTBEAT_TIMEOUT',
        normalized_text: 'heartbeat timeout',
        interpreted_command: 'STOP',
        speed: 0,
        duration_ms: 0,
        confidence: 1,
        accepted: true,
        is_emergency: true,
        execution_mode: 'HARDWARE',
        status: 'AUTO_STOP',
        reason: 'ESP32 heartbeat timed out. Automatic STOP triggered.',
      });
    }

    const connected = this.isConnected();
    const connectionState = connected ? 'CONNECTED' : this.simulationMode ? 'SIMULATED' : 'DISCONNECTED';

    return {
      backend_online: true,
      mode: this.simulationMode ? 'SIMULATION' : 'HARDWARE',
      simulation_mode: this.simulationMode,
      connected,
      connection_state: connectionState,
      current_command: this.currentCommand,
      current_speed: this.currentSpeed,
      active_remaining_ms: this.activeUntilMs > now ? this.activeUntilMs - now : 0,
      pending_commands: this.queue.length,
      last_command_id: this.lastCommandId,
      last_command_text: this.history[0]?.raw_input ?? null,
      last_heartbeat: this.lastHeartbeatMs ? new Date(this.lastHeartbeatMs).toISOString() : null,
      last_ack_command_id: this.lastAckCommandId,
      last_ack_status: this.lastAckStatus,
      last_ack_at: this.lastAckAt,
      esp32_ip: this.esp32Ip,
      config: {
        slow_speed: this.config.slowSpeed,
        normal_speed: this.config.normalSpeed,
        high_speed: this.config.highSpeed,
        default_duration_ms: this.config.defaultDurationMs,
        max_duration_ms: this.config.maxDurationMs,
        confidence_threshold: this.config.confidenceThreshold,
        heartbeat_timeout_seconds: this.heartbeatTimeoutSeconds,
      },
      telemetry: this.telemetry,
    };
  }

  public getHistory(limit = 100): HistoryEntry[] {
    const safeLimit = Math.max(1, Math.min(500, limit));
    return this.history.slice(0, safeLimit);
  }

  public clearHistory(): number {
    const count = this.history.length;
    this.history = [];
    return count;
  }
}
