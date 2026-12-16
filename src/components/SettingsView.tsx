import React, { useState } from 'react';
import { Check, Copy, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import { voxbotApi } from '../services/api';
import { HealthResponse, RobotStatus } from '../types/voxbot';

interface SettingsViewProps {
  backendUrl: string;
  onBackendUrlChange: (url: string) => void;
  status: RobotStatus | null;
  autoExecuteVoice: boolean;
  onAutoExecuteVoiceChange: (val: boolean) => void;
  voiceLang: string;
  onVoiceLangChange: (val: string) => void;
  onToggleSimulation: (enabled: boolean) => Promise<void>;
  onSaveSafetyConfig: (payload: {
    default_duration_ms: number;
    confidence_threshold: number;
    heartbeat_timeout_seconds: number;
  }) => Promise<void>;
}

const WINDOWS_COMMANDS = [
  { label: '1. Generate .env & random VOXBOT_API_KEY', cmd: 'python scripts/setup.py' },
  { label: '2. Setup Python virtual environment', cmd: 'cd backend && python -m venv venv && venv\\Scripts\\activate && pip install -r requirements.txt' },
  { label: '3. Start FastAPI backend on LAN', cmd: 'python -m uvicorn app.main:app --host 0.0.0.0 --port 8000' },
  { label: '4. Run automated pytest suite', cmd: 'cd backend && pytest -v' },
];

export function SettingsView({
  backendUrl,
  onBackendUrlChange,
  status,
  autoExecuteVoice,
  onAutoExecuteVoiceChange,
  voiceLang,
  onVoiceLangChange,
  onToggleSimulation,
  onSaveSafetyConfig,
}: SettingsViewProps) {
  const [urlInput, setUrlInput] = useState(backendUrl);
  const [healthResult, setHealthResult] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  // Ephemeral password input strictly for testing auth — never persisted to localStorage
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [authMessage, setAuthMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [durationMs, setDurationMs] = useState(status?.config?.default_duration_ms ?? 1000);
  const [confidenceThreshold, setConfidenceThreshold] = useState(status?.config?.confidence_threshold ?? 0.65);
  const [heartbeatSec, setHeartbeatSec] = useState(status?.config?.heartbeat_timeout_seconds ?? 10);
  const [savingSafety, setSavingSafety] = useState(false);
  const [safetySaved, setSafetySaved] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const runHealthTest = async () => {
    setTesting(true);
    setHealthError(null);
    try {
      const res = await voxbotApi.health(urlInput);
      setHealthResult(res);
      onBackendUrlChange(urlInput.trim().replace(/\/+$/, ''));
    } catch (err) {
      setHealthResult(null);
      setHealthError(err instanceof Error ? err.message : 'Unable to reach backend.');
    } finally {
      setTesting(false);
    }
  };

  const runKeyCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    setVerifying(true);
    setAuthMessage(null);
    try {
      const res = await voxbotApi.verifyApiKey(backendUrl, apiKeyInput.trim());
      setAuthMessage({ ok: true, text: res.message });
    } catch (err) {
      setAuthMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'API key verification failed.',
      });
    } finally {
      setVerifying(false);
      setApiKeyInput(''); // Immediately clear sensitive input from memory
    }
  };

  const handleSaveSafety = async () => {
    setSavingSafety(true);
    setSafetySaved(false);
    try {
      await onSaveSafetyConfig({
        default_duration_ms: durationMs,
        confidence_threshold: confidenceThreshold,
        heartbeat_timeout_seconds: heartbeatSec,
      });
      setSafetySaved(true);
      setTimeout(() => setSafetySaved(false), 2000);
    } finally {
      setSavingSafety(false);
    }
  };

  const copyCommand = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
      {/* Backend Connection */}
      <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#E6EDF3]">Backend Connection</h2>
          <p className="text-xs text-[#9BA5B1] mt-1">
            Leave blank for the built-in live preview API, or enter your local FastAPI URL (e.g.{' '}
            <span className="font-mono">http://192.168.1.42:8000</span>).
          </p>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Same-origin preview backend (default)"
            className="flex-1 min-w-0 bg-[#0B0E11] border border-[#1F262E] focus:border-[#06B6D4] rounded-lg px-3 py-2 text-xs font-mono text-[#E6EDF3] placeholder:text-[#6E7885] focus:outline-none"
          />
          <button
            type="button"
            onClick={runHealthTest}
            disabled={testing}
            className="px-3.5 py-2 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#0B0E11] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
            <span>Test</span>
          </button>
        </div>

        {healthResult && (
          <div className="text-xs font-mono text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/25 rounded-lg px-3 py-2">
            Connected · {healthResult.service} · status={healthResult.status}
          </div>
        )}
        {healthError && (
          <div className="text-xs text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-lg px-3 py-2">
            {healthError}
          </div>
        )}

        <div className="border-t border-[#1F262E] pt-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-[#E6EDF3]">Hardware Simulation Mode</div>
            <p className="text-xs text-[#9BA5B1] mt-0.5">
              When enabled, commands move the virtual chassis and are logged as SIMULATED.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onToggleSimulation(!(status?.simulation_mode ?? true))}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              status?.simulation_mode
                ? 'bg-[#F59E0B] text-[#0B0E11]'
                : 'bg-[#171C22] border border-[#26303B] text-[#E6EDF3] hover:bg-[#1F262E]'
            }`}
          >
            {status?.simulation_mode ? 'Simulation On' : 'Hardware Only'}
          </button>
        </div>
      </div>

      {/* API Key Verification */}
      <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <KeyRound className="w-4 h-4 text-[#06B6D4] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-[#E6EDF3]">ESP32 API Key Verification</h2>
            <p className="text-xs text-[#9BA5B1] mt-1">
              The secret <span className="font-mono">VOXBOT_API_KEY</span> stays only in your backend{' '}
              <span className="font-mono">.env</span> and ESP32 config. This test sends a one-time header
              and immediately clears the input.
            </p>
          </div>
        </div>

        <form onSubmit={runKeyCheck} className="flex gap-2">
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            autoComplete="off"
            placeholder="VOXBOT_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            className="flex-1 min-w-0 bg-[#0B0E11] border border-[#1F262E] focus:border-[#06B6D4] rounded-lg px-3 py-2 text-xs font-mono text-[#E6EDF3] placeholder:text-[#6E7885] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!apiKeyInput.trim() || verifying}
            className="px-3.5 py-2 rounded-lg bg-[#171C22] hover:bg-[#1F262E] border border-[#26303B] text-[#E6EDF3] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verify</span>
          </button>
        </form>

        {authMessage && (
          <div
            className={`text-xs rounded-lg px-3 py-2 border ${
              authMessage.ok
                ? 'text-[#22C55E] bg-[#22C55E]/10 border-[#22C55E]/25'
                : 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/25'
            }`}
          >
            {authMessage.text}
          </div>
        )}

        <div className="border-t border-[#1F262E] pt-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-[#E6EDF3]">Auto-execute voice commands</div>
              <p className="text-xs text-[#9BA5B1] mt-0.5">
                Turn off to preview NLP interpretation before dispatching.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onAutoExecuteVoiceChange(!autoExecuteVoice)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                autoExecuteVoice
                  ? 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40'
                  : 'bg-[#171C22] text-[#9BA5B1] border border-[#26303B]'
              }`}
            >
              {autoExecuteVoice ? 'Enabled' : 'Preview'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor="voice-lang" className="text-xs text-[#9BA5B1]">
              Speech Recognition Language
            </label>
            <select
              id="voice-lang"
              value={voiceLang}
              onChange={(e) => onVoiceLangChange(e.target.value)}
              className="bg-[#0B0E11] border border-[#1F262E] rounded-lg px-3 py-1.5 text-xs text-[#E6EDF3] focus:outline-none focus:border-[#06B6D4]"
            >
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="en-IN">English (India)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Safety Parameters */}
      <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#E6EDF3]">Safety Guardrails</h2>
          <p className="text-xs text-[#9BA5B1] mt-1">
            Server-side limits enforced on every voice and manual instruction.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#9BA5B1]">Default Move Duration</span>
              <span className="font-mono tabular-nums text-[#E6EDF3]">{durationMs} ms</span>
            </div>
            <input
              type="range"
              min={200}
              max={5000}
              step={100}
              value={durationMs}
              onChange={(e) => setDurationMs(Number(e.target.value))}
              className="voxbot-slider w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#9BA5B1]">Confidence Threshold</span>
              <span className="font-mono tabular-nums text-[#E6EDF3]">{(confidenceThreshold * 100).toFixed(0)}%</span>
            </div>
            <input
              type="range"
              min={0.45}
              max={0.95}
              step={0.05}
              value={confidenceThreshold}
              onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
              className="voxbot-slider w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#9BA5B1]">Heartbeat Auto-Stop Timeout</span>
              <span className="font-mono tabular-nums text-[#E6EDF3]">{heartbeatSec} s</span>
            </div>
            <input
              type="range"
              min={3}
              max={30}
              step={1}
              value={heartbeatSec}
              onChange={(e) => setHeartbeatSec(Number(e.target.value))}
              className="voxbot-slider w-full"
            />
          </div>
        </div>

        <div className="pt-1 flex items-center gap-3">
          <button
            type="button"
            disabled={savingSafety}
            onClick={handleSaveSafety}
            className="px-4 py-2 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#0B0E11] text-xs font-semibold transition-colors cursor-pointer"
          >
            {savingSafety ? 'Saving…' : 'Save Guardrails'}
          </button>
          {safetySaved && <span className="text-xs text-[#22C55E]">Saved</span>}
        </div>
      </div>

      {/* Windows Quick Start */}
      <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#E6EDF3]">Windows Local Setup Commands</h2>
          <p className="text-xs text-[#9BA5B1] mt-1">
            Run the Python FastAPI + SQLite backend locally with zero external API keys.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          {WINDOWS_COMMANDS.map((item, idx) => (
            <div key={item.label} className="bg-[#0B0E11] border border-[#1F262E] rounded-lg p-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs text-[#9BA5B1]">{item.label}</span>
                <button
                  type="button"
                  onClick={() => copyCommand(item.cmd, idx)}
                  className="text-xs text-[#6E7885] hover:text-[#E6EDF3] flex items-center gap-1 cursor-pointer"
                  aria-label={`Copy ${item.label}`}
                >
                  {copiedIdx === idx ? (
                    <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <code className="text-xs font-mono text-[#E6EDF3] break-all">{item.cmd}</code>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
