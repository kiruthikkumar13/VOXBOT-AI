import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { CommandName, interpretAndValidate, VALID_COMMANDS } from './server/aiEngine.ts';
import { RobotStore } from './server/robotStore.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname);

// Server-only API key: read from env or generate an ephemeral in-memory key for this session.
// Never exposed to frontend code, never returned in public responses, never written to disk.
const CONFIGURED_ENV_KEY = (process.env.VOXBOT_API_KEY ?? '').trim();
const SERVER_API_KEY = CONFIGURED_ENV_KEY || `VOXBOT_${crypto.randomBytes(16).toString('hex')}`;
const API_KEY_FROM_ENV = Boolean(CONFIGURED_ENV_KEY);

const ALLOWED_REPO_FILES = [
  'esp32/protocol_examples/voxbot_esp32_client.ino',
  'esp32/esp32_config.example.h',
  'esp32/README.md',
  'docs/ESP32_INTEGRATION.md',
  'docs/COMMAND_PROTOCOL.md',
  'docs/API_DOCUMENTATION.md',
  'docs/NETWORK_SETUP.md',
  'docs/ARCHITECTURE.md',
  'docs/TROUBLESHOOTING.md',
  'backend/ai_engine/intent_classifier.py',
  'backend/ai_engine/confidence_engine.py',
  'backend/ai_engine/synonym_dictionary.py',
  'backend/ai_engine/safety_rules.py',
  'backend/ai_engine/vosk_recognizer.py',
  'backend/app/main.py',
  'backend/app/api/routes.py',
  'backend/app/security/auth.py',
  'backend/communication/command_queue.py',
  'scripts/generate_api_key.py',
  'scripts/setup.py',
  'scripts/start_backend.py',
  'README.md',
];

function constantTimeKeyMatch(provided: string, expected: string): boolean {
  const digestA = crypto.createHash('sha256').update(provided.trim()).digest();
  const digestB = crypto.createHash('sha256').update(expected.trim()).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function requireHardwareApiKey(req: Request, res: Response, next: NextFunction): void {
  const provided = req.header('X-API-Key');
  if (!provided) {
    res.status(401).json({ detail: 'Missing X-API-Key header.' });
    return;
  }
  if (!constantTimeKeyMatch(provided, SERVER_API_KEY)) {
    res.status(401).json({ detail: 'Invalid API key.' });
    return;
  }
  next();
}

const app = express();
const store = new RobotStore();

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// Reject malformed JSON payloads cleanly
app.use((err: Error & { status?: number }, _req: Request, res: Response, next: NextFunction) => {
  if (err && err.status === 400 && 'body' in err) {
    res.status(400).json({ detail: 'Malformed JSON payload.' });
    return;
  }
  next(err);
});

// Explicit CORS allowlist (never wildcard on authenticated routes)
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

app.use((req, res, next) => {
  const origin = req.header('Origin');
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,X-API-Key');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Public health routes
app.get('/api/root', (_req, res) => {
  res.json({
    service: 'VOXBOT AI',
    version: '1.0.0',
    status: 'online',
    ai_engine: 'local-rule-based-nlp',
    external_ai_api_required: false,
  });
});

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'VOXBOT AI',
    runtime: 'preview-express-mirror',
    simulation_mode: store.simulationMode,
    api_key_configured: API_KEY_FROM_ENV,
    timestamp: new Date().toISOString(),
  });
});

// Auth verification route (never returns the secret!)
app.post('/api/v1/auth/verify', requireHardwareApiKey, (_req, res) => {
  res.json({
    authenticated: true,
    message: 'X-API-Key verified successfully.',
    key_configured: API_KEY_FROM_ENV,
  });
});

// Voice & NLP interpretation route
app.post('/api/v1/voice/interpret', (req, res) => {
  const body = req.body ?? {};
  const text = typeof body.text === 'string' ? body.text : '';
  const execute = Boolean(body.execute);
  const source = body.source === 'text' ? 'text' : 'voice';
  const reqSpeed = typeof body.speed === 'number' && Number.isInteger(body.speed) ? body.speed : undefined;
  const reqDur = typeof body.duration_ms === 'number' && Number.isInteger(body.duration_ms) ? body.duration_ms : undefined;

  if (!text.trim() || text.length > 300) {
    res.status(400).json({ detail: 'text must be a non-empty string up to 300 characters.' });
    return;
  }

  const baseSpeed = store.currentSpeed > 0 ? store.currentSpeed : store.config.normalSpeed;
  const result = interpretAndValidate(text, baseSpeed, store.config, reqSpeed, reqDur);

  if (!result.accepted) {
    if (execute) {
      store.addHistory({
        command_id: null,
        source,
        raw_input: text,
        normalized_text: result.normalized_text,
        interpreted_command: result.command,
        speed: 0,
        duration_ms: 0,
        confidence: result.confidence,
        accepted: false,
        is_emergency: false,
        execution_mode: store.simulationMode ? 'SIMULATION' : 'HARDWARE',
        status: 'REJECTED',
        reason: result.reason,
      });
    }
    res.json({
      ...result,
      executed: false,
      command_id: null,
      execution_mode: null,
      execution_status: null,
    });
    return;
  }

  if (!execute) {
    res.json({
      ...result,
      executed: false,
      command_id: null,
      execution_mode: null,
      execution_status: null,
    });
    return;
  }

  const dispatch = store.dispatchValidated({
    command: result.command,
    speed: result.speed,
    duration_ms: result.duration_ms,
    confidence: result.confidence,
    source,
    raw_input: text,
    normalized_text: result.normalized_text,
    is_emergency: result.is_emergency,
    reason: result.reason,
  });

  res.json({
    ...result,
    executed: dispatch.accepted,
    command_id: dispatch.command_id,
    execution_mode: dispatch.mode,
    execution_status: dispatch.status,
    reason: dispatch.detail,
  });
});

// Structured manual command submission
app.post('/api/v1/command', (req, res) => {
  const body = req.body ?? {};
  const cmd = typeof body.command === 'string' ? (body.command.toUpperCase() as CommandName) : null;
  if (!cmd || !VALID_COMMANDS.has(cmd)) {
    res.status(400).json({ detail: 'Invalid or unsupported robot command.' });
    return;
  }

  const requestedSpeed = body.speed !== undefined ? Number(body.speed) : undefined;
  const requestedDuration = body.duration_ms !== undefined ? Number(body.duration_ms) : undefined;
  const requestedId = typeof body.command_id === 'string' && body.command_id.length <= 64 ? body.command_id : undefined;
  const source = ['manual', 'voice', 'text', 'system'].includes(body.source) ? body.source : 'manual';

  if (requestedSpeed !== undefined && (!Number.isInteger(requestedSpeed) || requestedSpeed < 0 || requestedSpeed > 255)) {
    res.status(400).json({ detail: 'speed must be an integer between 0 and 255.' });
    return;
  }
  if (requestedDuration !== undefined && (!Number.isInteger(requestedDuration) || requestedDuration < 0 || requestedDuration > store.config.maxDurationMs)) {
    res.status(400).json({ detail: `duration_ms must be between 0 and ${store.config.maxDurationMs}.` });
    return;
  }

  let speed = requestedSpeed ?? (store.currentSpeed > 0 ? store.currentSpeed : store.config.normalSpeed);
  let durationMs = 0;
  if (cmd === 'STOP') {
    speed = 0;
    durationMs = 0;
  } else if (cmd === 'SLOW_SPEED') {
    speed = store.config.slowSpeed;
  } else if (cmd === 'NORMAL_SPEED') {
    speed = store.config.normalSpeed;
  } else if (cmd === 'HIGH_SPEED') {
    speed = store.config.highSpeed;
  } else if (cmd === 'INCREASE_SPEED') {
    speed = Math.min(255, Math.max(store.config.normalSpeed, store.currentSpeed) + store.config.speedStep);
  } else if (cmd === 'DECREASE_SPEED') {
    speed = Math.max(50, (store.currentSpeed > 0 ? store.currentSpeed : store.config.normalSpeed) - store.config.speedStep);
  } else {
    durationMs = requestedDuration && requestedDuration >= 100 ? requestedDuration : store.config.defaultDurationMs;
  }

  const dispatch = store.dispatchValidated({
    command: cmd,
    speed,
    duration_ms: durationMs,
    confidence: 1.0,
    source,
    raw_input: cmd,
    normalized_text: cmd.toLowerCase().replace(/_/g, ' '),
    is_emergency: cmd === 'STOP',
    reason: `Manual command ${cmd} validated.`,
    requested_command_id: requestedId,
  });

  if (dispatch.status === 'DUPLICATE') {
    res.status(409).json({ detail: dispatch.detail });
    return;
  }

  res.json({
    accepted: dispatch.accepted,
    command_id: dispatch.command_id,
    command: cmd,
    speed,
    duration_ms: durationMs,
    mode: dispatch.mode,
    status: dispatch.status,
    reason: dispatch.detail,
    timestamp: new Date().toISOString(),
  });
});

// Status & mode toggle
app.get('/api/v1/robot/status', (_req, res) => {
  res.json(store.getStatus());
});

app.post('/api/v1/robot/mode', (req, res) => {
  if (typeof req.body?.simulation_mode !== 'boolean') {
    res.status(400).json({ detail: 'simulation_mode boolean is required.' });
    return;
  }
  store.simulationMode = req.body.simulation_mode;
  res.json(store.getStatus());
});

// Safety parameter updates
app.post('/api/v1/settings', (req, res) => {
  const body = req.body ?? {};
  if (typeof body.default_duration_ms === 'number' && body.default_duration_ms >= 200 && body.default_duration_ms <= 5000) {
    store.config.defaultDurationMs = Math.round(body.default_duration_ms);
  }
  if (typeof body.confidence_threshold === 'number' && body.confidence_threshold >= 0.4 && body.confidence_threshold <= 0.95) {
    store.config.confidenceThreshold = Number(body.confidence_threshold.toFixed(2));
  }
  if (typeof body.heartbeat_timeout_seconds === 'number' && body.heartbeat_timeout_seconds >= 3 && body.heartbeat_timeout_seconds <= 60) {
    store.heartbeatTimeoutSeconds = Math.round(body.heartbeat_timeout_seconds);
  }
  res.json(store.getStatus());
});

// Emergency STOP
app.post('/api/v1/robot/emergency-stop', (_req, res) => {
  const out = store.emergencyStop();
  res.json({
    triggered: out.accepted,
    command_id: out.command_id,
    cleared_pending: out.cleared_pending,
    mode: out.mode,
    status: out.status,
    message: out.detail,
  });
});

// Authenticated ESP32 hardware polling routes
app.get('/api/v1/robot/command', requireHardwareApiKey, (req, res) => {
  const next = store.pollNextForHardware(req.ip);
  if (!next) {
    res.status(204).end();
    return;
  }
  res.json({
    command_id: next.command_id,
    command: next.command,
    speed: next.speed,
    duration_ms: next.duration_ms,
  });
});

app.post('/api/v1/robot/acknowledge', requireHardwareApiKey, (req, res) => {
  const commandId = typeof req.body?.command_id === 'string' ? req.body.command_id : '';
  const status = typeof req.body?.status === 'string' ? req.body.status : '';
  const detail = typeof req.body?.detail === 'string' ? req.body.detail.slice(0, 240) : undefined;
  if (!commandId || !['EXECUTED', 'REJECTED', 'FAILED', 'TIMEOUT'].includes(status)) {
    res.status(400).json({ detail: 'Valid command_id and status are required.' });
    return;
  }
  const result = store.acknowledge(commandId, status, detail);
  if (!result.ok) {
    res.status(result.code).json({ detail: result.message });
    return;
  }
  res.json({ acknowledged: true, command_id: commandId, status, message: result.message });
});

app.post('/api/v1/robot/telemetry', requireHardwareApiKey, (req, res) => {
  const b = req.body ?? {};
  const rec = store.recordTelemetry(
    {
      device_id: typeof b.device_id === 'string' ? b.device_id.slice(0, 64) : 'esp32_robot',
      distance_cm: typeof b.distance_cm === 'number' && b.distance_cm >= 0 && b.distance_cm <= 1000 ? b.distance_cm : null,
      battery_voltage: typeof b.battery_voltage === 'number' && b.battery_voltage >= 0 && b.battery_voltage <= 30 ? b.battery_voltage : null,
      rssi_dbm: typeof b.rssi_dbm === 'number' && b.rssi_dbm >= -120 && b.rssi_dbm <= 0 ? Math.round(b.rssi_dbm) : null,
      motor_temp_c: typeof b.motor_temp_c === 'number' && b.motor_temp_c >= -40 && b.motor_temp_c <= 150 ? b.motor_temp_c : null,
      obstacle_detected: typeof b.obstacle_detected === 'boolean' ? b.obstacle_detected : null,
      raw_status: typeof b.raw_status === 'string' ? b.raw_status.slice(0, 64) : null,
    },
    req.ip
  );
  res.json({ accepted: true, device_id: rec.device_id, recorded_at: rec.recorded_at });
});

// History routes
app.get('/api/v1/history', (req, res) => {
  const limit = Number(req.query.limit ?? 100);
  res.json(store.getHistory(Number.isFinite(limit) ? limit : 100));
});

app.delete('/api/v1/history', (_req, res) => {
  const cleared = store.clearHistory();
  res.json({ cleared });
});

// Strict allowlisted repository file browser for ESP32 & Documentation tab
app.get('/api/v1/project/files', (_req, res) => {
  res.json({ files: ALLOWED_REPO_FILES });
});

app.get('/api/v1/project/file', (req, res) => {
  const relPath = typeof req.query.path === 'string' ? req.query.path : '';
  if (!ALLOWED_REPO_FILES.includes(relPath)) {
    res.status(404).json({ detail: 'File not available in allowlisted documentation.' });
    return;
  }
  const fullPath = path.resolve(WORKSPACE_ROOT, relPath);
  if (!fullPath.startsWith(WORKSPACE_ROOT + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ detail: 'File not found.' });
    return;
  }
  const content = fs.readFileSync(fullPath, 'utf-8');
  res.json({ path: relPath, content });
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`VOXBOT AI server listening on http://0.0.0.0:${port}`);
    if (!API_KEY_FROM_ENV) {
      console.log('Notice: VOXBOT_API_KEY env var is unset; using an ephemeral in-memory session key for hardware routes.');
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start VOXBOT AI server:', err);
  process.exit(1);
});
