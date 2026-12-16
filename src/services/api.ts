import { CommandName, HealthResponse, HistoryItem, RobotStatus, VoiceInterpretResponse } from '../types/voxbot';

function buildUrl(baseUrl: string, path: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  return `${clean}${path}`;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') message = data.detail;
      else if (typeof data?.message === 'string') message = data.message;
    } catch {
      // keep default error text
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const voxbotApi = {
  async health(baseUrl: string): Promise<HealthResponse> {
    const res = await fetch(buildUrl(baseUrl, '/health'));
    return parseJsonOrThrow<HealthResponse>(res);
  },

  async getStatus(baseUrl: string): Promise<RobotStatus> {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/robot/status'));
    return parseJsonOrThrow<RobotStatus>(res);
  },

  async setSimulationMode(baseUrl: string, simulationMode: boolean): Promise<RobotStatus> {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/robot/mode'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ simulation_mode: simulationMode }),
    });
    return parseJsonOrThrow<RobotStatus>(res);
  },

  async updateSettings(
    baseUrl: string,
    payload: {
      default_duration_ms?: number;
      confidence_threshold?: number;
      heartbeat_timeout_seconds?: number;
    }
  ): Promise<RobotStatus> {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/settings'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow<RobotStatus>(res);
  },

  async interpretVoice(
    baseUrl: string,
    payload: {
      text: string;
      execute: boolean;
      speed?: number;
      duration_ms?: number;
      source?: 'voice' | 'text';
    }
  ): Promise<VoiceInterpretResponse> {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/voice/interpret'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow<VoiceInterpretResponse>(res);
  },

  async sendCommand(
    baseUrl: string,
    payload: {
      command: CommandName;
      speed?: number;
      duration_ms?: number;
      source?: 'manual' | 'voice' | 'text' | 'system';
    }
  ) {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/command'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow<{
      accepted: boolean;
      command_id: string | null;
      command: string;
      speed: number;
      duration_ms: number;
      mode: string;
      status: string;
      reason: string;
      timestamp: string;
    }>(res);
  },

  async emergencyStop(baseUrl: string) {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/robot/emergency-stop'), {
      method: 'POST',
    });
    return parseJsonOrThrow<{
      triggered: boolean;
      command_id: string | null;
      cleared_pending: number;
      mode: string;
      status: string;
      message: string;
    }>(res);
  },

  async getHistory(baseUrl: string, limit = 100): Promise<HistoryItem[]> {
    const res = await fetch(buildUrl(baseUrl, `/api/v1/history?limit=${limit}`));
    return parseJsonOrThrow<HistoryItem[]>(res);
  },

  async clearHistory(baseUrl: string): Promise<{ cleared: number }> {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/history'), { method: 'DELETE' });
    return parseJsonOrThrow<{ cleared: number }>(res);
  },

  async verifyApiKey(baseUrl: string, apiKey: string): Promise<{ authenticated: boolean; message: string; key_configured: boolean }> {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/auth/verify'), {
      method: 'POST',
      headers: { 'X-API-Key': apiKey },
    });
    return parseJsonOrThrow<{ authenticated: boolean; message: string; key_configured: boolean }>(res);
  },

  async listProjectFiles(baseUrl: string): Promise<{ files: string[] }> {
    const res = await fetch(buildUrl(baseUrl, '/api/v1/project/files'));
    return parseJsonOrThrow<{ files: string[] }>(res);
  },

  async readProjectFile(baseUrl: string, filePath: string): Promise<{ path: string; content: string }> {
    const res = await fetch(buildUrl(baseUrl, `/api/v1/project/file?path=${encodeURIComponent(filePath)}`));
    return parseJsonOrThrow<{ path: string; content: string }>(res);
  },
};
