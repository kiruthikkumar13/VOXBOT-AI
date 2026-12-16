import { useCallback, useEffect, useState } from 'react';
import { OctagonX } from 'lucide-react';
import { DocsAndEsp32View } from './components/DocsAndEsp32View';
import { HistoryView } from './components/HistoryView';
import { ManualControlPanel } from './components/ManualControlPanel';
import { RobotVisualizer } from './components/RobotVisualizer';
import { SettingsView } from './components/SettingsView';
import { VoiceControlPanel } from './components/VoiceControlPanel';
import { useSpeechRecognition } from './hooks/useSpeechRecognition';
import { voxbotApi } from './services/api';
import { CommandName, HistoryItem, RobotStatus, VoiceInterpretResponse } from './types/voxbot';

type TabKey = 'control' | 'history' | 'docs' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('control');
  const [backendUrl, setBackendUrl] = useState<string>('');
  const [status, setStatus] = useState<RobotStatus | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [targetSpeed, setTargetSpeed] = useState<number>(150);
  const [durationMs, setDurationMs] = useState<number>(1000);
  const [autoExecuteVoice, setAutoExecuteVoice] = useState<boolean>(true);
  const [voiceLang, setVoiceLang] = useState<string>('en-US');

  const [lastTranscript, setLastTranscript] = useState<string>('');
  const [interpretation, setInterpretation] = useState<VoiceInterpretResponse | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const refreshState = useCallback(async () => {
    try {
      const [s, h] = await Promise.all([
        voxbotApi.getStatus(backendUrl),
        voxbotApi.getHistory(backendUrl, 100),
      ]);
      setStatus(s);
      setHistory(h);
      setBackendError(null);
    } catch {
      setBackendError('Unable to reach backend API.');
    }
  }, [backendUrl]);

  useEffect(() => {
    refreshState();
    const timer = window.setInterval(refreshState, 900);
    return () => window.clearInterval(timer);
  }, [refreshState]);

  const handleVoiceText = useCallback(
    async (text: string, source: 'voice' | 'text', forceExecute?: boolean) => {
      setBusy(true);
      setLastTranscript(text);
      try {
        const res = await voxbotApi.interpretVoice(backendUrl, {
          text,
          execute: forceExecute ?? autoExecuteVoice,
          speed: targetSpeed,
          duration_ms: durationMs,
          source,
        });
        setInterpretation(res);
        if (res.executed && res.speed > 0 && res.command !== 'STOP') {
          setTargetSpeed(res.speed);
        }
        await refreshState();
      } catch (err) {
        setBackendError(err instanceof Error ? err.message : 'Failed to interpret command.');
      } finally {
        setBusy(false);
      }
    },
    [autoExecuteVoice, backendUrl, durationMs, refreshState, targetSpeed]
  );

  const speech = useSpeechRecognition({
    lang: voiceLang,
    onFinalTranscript: (transcript) => {
      void handleVoiceText(transcript, 'voice');
    },
  });

  const handleManualCommand = useCallback(
    async (cmd: CommandName, customSpeed?: number) => {
      setBusy(true);
      try {
        await voxbotApi.sendCommand(backendUrl, {
          command: cmd,
          speed: cmd === 'STOP' ? 0 : (customSpeed ?? targetSpeed),
          duration_ms: cmd === 'STOP' ? 0 : durationMs,
          source: 'manual',
        });
        await refreshState();
      } catch (err) {
        setBackendError(err instanceof Error ? err.message : 'Failed to send command.');
      } finally {
        setBusy(false);
      }
    },
    [backendUrl, durationMs, refreshState, targetSpeed]
  );

  const handleEmergencyStop = useCallback(async () => {
    setBusy(true);
    try {
      await voxbotApi.emergencyStop(backendUrl);
      await refreshState();
    } catch (err) {
      setBackendError(err instanceof Error ? err.message : 'Emergency stop failed.');
    } finally {
      setBusy(false);
    }
  }, [backendUrl, refreshState]);

  // Keyboard teleoperation shortcuts (ignored while typing inside form inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (activeTab !== 'control') return;

      if (e.code === 'Space') {
        e.preventDefault();
        void handleEmergencyStop();
      } else if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        e.preventDefault();
        void handleManualCommand('MOVE_FORWARD');
      } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleManualCommand('MOVE_BACKWARD');
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        void handleManualCommand('TURN_LEFT');
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        void handleManualCommand('TURN_RIGHT');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, handleEmergencyStop, handleManualCommand]);

  const handleToggleSimulation = async (enabled: boolean) => {
    const next = await voxbotApi.setSimulationMode(backendUrl, enabled);
    setStatus(next);
    await refreshState();
  };

  const handleSaveSafety = async (payload: {
    default_duration_ms: number;
    confidence_threshold: number;
    heartbeat_timeout_seconds: number;
  }) => {
    const next = await voxbotApi.updateSettings(backendUrl, payload);
    setStatus(next);
    setDurationMs(payload.default_duration_ms);
  };

  const handleClearHistory = async () => {
    await voxbotApi.clearHistory(backendUrl);
    await refreshState();
  };

  const mode = status?.mode ?? 'SIMULATION';
  const currentCommand = status?.current_command ?? 'STOP';
  const telemetry = status?.telemetry;

  return (
    <div className="min-h-screen bg-[#0B0E11] text-[#E6EDF3] flex flex-col">
      {/* Top Bar Contract: Single row, 3 balanced zones */}
      <header className="sticky top-0 z-30 bg-[#0B0E11]/95 backdrop-blur border-b border-[#1F262E]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('control')}
            className="text-lg font-bold tracking-tight text-[#E6EDF3] whitespace-nowrap shrink-0 cursor-pointer"
          >
            VOXBOT AI
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {[
              { id: 'control' as TabKey, label: 'Control' },
              { id: 'history' as TabKey, label: 'History' },
              { id: 'docs' as TabKey, label: 'ESP32 & Docs' },
              { id: 'settings' as TabKey, label: 'Settings' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'border-[#22C55E] text-[#E6EDF3]'
                    : 'border-transparent text-[#9BA5B1] hover:text-[#E6EDF3]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single primary safety action */}
          <button
            type="button"
            onClick={handleEmergencyStop}
            className="px-4 py-2 rounded-lg bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <OctagonX className="w-4 h-4" />
            <span>Emergency Stop</span>
          </button>
        </div>

        {/* Compact mobile navigation row */}
        <div className="md:hidden border-t border-[#1F262E] px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {[
            { id: 'control' as TabKey, label: 'Control' },
            { id: 'history' as TabKey, label: 'History' },
            { id: 'docs' as TabKey, label: 'ESP32 & Docs' },
            { id: 'settings' as TabKey, label: 'Settings' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 ${
                activeTab === item.id ? 'text-[#22C55E]' : 'text-[#9BA5B1]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
        {backendError && (
          <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg px-4 py-2.5 text-xs text-[#EF4444] flex items-center justify-between gap-4">
            <span>{backendError}</span>
            <button
              type="button"
              onClick={refreshState}
              className="underline font-medium whitespace-nowrap cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Operational Summary Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 bg-[#12161B] border border-[#1F262E] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#1F262E]">
          <div className="p-4">
            <div className="text-xs text-[#6E7885]">Backend API</div>
            <div className={`text-sm font-semibold mt-1 ${backendError ? 'text-[#EF4444]' : 'text-[#22C55E]'}`}>
              {backendError ? 'Offline' : 'Connected'}
            </div>
            <div className="text-xs text-[#9BA5B1] mt-0.5 font-mono">Local NLP · No paid AI</div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[#6E7885]">Robot Link</div>
            <div
              className={`text-sm font-semibold mt-1 ${
                status?.connected
                  ? 'text-[#22C55E]'
                  : mode === 'SIMULATION'
                    ? 'text-[#F59E0B]'
                    : 'text-[#9BA5B1]'
              }`}
            >
              {status?.connected
                ? 'ESP32 Connected'
                : mode === 'SIMULATION'
                  ? 'Simulation Mode'
                  : 'Disconnected'}
            </div>
            <div className="text-xs text-[#9BA5B1] mt-0.5 font-mono">
              {status?.esp32_ip ?? (mode === 'SIMULATION' ? 'Virtual chassis active' : 'Awaiting poll')}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[#6E7885]">Current Command</div>
            <div className="text-sm font-mono font-semibold text-[#E6EDF3] mt-1">{currentCommand}</div>
            <div className="text-xs text-[#9BA5B1] mt-0.5 font-mono tabular-nums">
              {status?.pending_commands ?? 0} queued
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[#6E7885]">Target Speed</div>
            <div className="text-sm font-mono tabular-nums font-semibold text-[#E6EDF3] mt-1">
              {currentCommand === 'STOP' ? 0 : (status?.current_speed ?? targetSpeed)} / 255 PWM
            </div>
            <div className="text-xs text-[#9BA5B1] mt-0.5 font-mono">
              Ack: {status?.last_ack_status ?? 'None'}
            </div>
          </div>
        </section>

        {activeTab === 'control' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left Column: Voice & Manual Control */}
            <div className="lg:col-span-6 flex flex-col gap-5">
              <VoiceControlPanel
                supported={speech.supported}
                listening={speech.listening}
                interimText={speech.interimText}
                micError={speech.error}
                autoExecute={autoExecuteVoice}
                lastTranscript={lastTranscript}
                interpretation={interpretation}
                busy={busy}
                onToggleMic={() => (speech.listening ? speech.stop() : speech.start())}
                onSubmitText={(text, source) => void handleVoiceText(text, source)}
                onExecuteInterpreted={(text) => void handleVoiceText(text, 'voice', true)}
              />

              <ManualControlPanel
                currentCommand={currentCommand}
                speed={targetSpeed}
                durationMs={durationMs}
                busy={busy}
                onSpeedChange={setTargetSpeed}
                onDurationChange={setDurationMs}
                onSendCommand={(cmd, customSpeed) => void handleManualCommand(cmd, customSpeed)}
              />
            </div>

            {/* Right Column: Visualizer, Honest Telemetry & Recent Activity */}
            <div className="lg:col-span-6 flex flex-col gap-5">
              <RobotVisualizer
                command={currentCommand}
                speed={status?.current_speed ?? targetSpeed}
                mode={mode}
                connected={Boolean(status?.connected)}
                telemetry={
                  telemetry ?? {
                    available: false,
                    device_id: null,
                    distance_cm: null,
                    battery_voltage: null,
                    rssi_dbm: null,
                    motor_temp_c: null,
                    obstacle_detected: null,
                    raw_status: null,
                    recorded_at: null,
                  }
                }
                activeRemainingMs={status?.active_remaining_ms ?? 0}
              />

              {/* Honest Hardware Telemetry Table */}
              <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#E6EDF3]">Hardware Status & Telemetry</h2>
                    <p className="text-xs text-[#9BA5B1] mt-1">
                      {telemetry?.available
                        ? `Live from ${telemetry.device_id ?? 'ESP32'}`
                        : 'No physical ESP32 telemetry reported — values stay unavailable'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleSimulation(!status?.simulation_mode)}
                    className="text-xs font-medium text-[#06B6D4] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Switch to {mode === 'SIMULATION' ? 'Hardware' : 'Simulation'}
                  </button>
                </div>

                <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs pt-2 border-t border-[#1F262E]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6E7885]">Last Heartbeat</dt>
                    <dd className="font-mono tabular-nums text-[#E6EDF3]">
                      {status?.last_heartbeat ? new Date(status.last_heartbeat).toLocaleTimeString() : 'Unavailable'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6E7885]">Last Ack</dt>
                    <dd className="font-mono text-[#E6EDF3] truncate">
                      {status?.last_ack_status ?? 'Unavailable'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6E7885]">Ultrasonic</dt>
                    <dd className="font-mono tabular-nums text-[#E6EDF3]">
                      {telemetry?.distance_cm != null ? `${telemetry.distance_cm.toFixed(1)} cm` : 'Unavailable'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6E7885]">Battery</dt>
                    <dd className="font-mono tabular-nums text-[#E6EDF3]">
                      {telemetry?.battery_voltage != null ? `${telemetry.battery_voltage.toFixed(2)} V` : 'Unavailable'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6E7885]">Wi-Fi RSSI</dt>
                    <dd className="font-mono tabular-nums text-[#E6EDF3]">
                      {telemetry?.rssi_dbm != null ? `${telemetry.rssi_dbm} dBm` : 'Unavailable'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6E7885]">Motor Temp</dt>
                    <dd className="font-mono tabular-nums text-[#E6EDF3]">
                      {telemetry?.motor_temp_c != null ? `${telemetry.motor_temp_c.toFixed(1)} °C` : 'Unavailable'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Recent Commands Feed */}
              <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-3 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-[#E6EDF3]">Recent Commands</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className="text-xs text-[#9BA5B1] hover:text-[#E6EDF3] cursor-pointer"
                  >
                    View all ({history.length})
                  </button>
                </div>

                {history.length === 0 ? (
                  <p className="text-xs text-[#6E7885] py-4">
                    No commands yet. Speak into the microphone or tap a manual direction button.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#1F262E] text-xs">
                    {history.slice(0, 5).map((item) => (
                      <li key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[#E6EDF3] truncate">{item.raw_input}</div>
                          <div className="text-[#6E7885] font-mono mt-0.5">
                            {item.interpreted_command} · {Math.round(item.confidence * 100)}%
                          </div>
                        </div>
                        <span
                          className={`font-mono whitespace-nowrap shrink-0 ${
                            item.status === 'REJECTED' || item.is_emergency
                              ? 'text-[#EF4444]'
                              : item.status === 'SIMULATED'
                                ? 'text-[#F59E0B]'
                                : 'text-[#22C55E]'
                          }`}
                        >
                          {item.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'history' && <HistoryView items={history} onClear={() => void handleClearHistory()} />}

        {activeTab === 'docs' && <DocsAndEsp32View backendUrl={backendUrl} />}

        {activeTab === 'settings' && (
          <SettingsView
            backendUrl={backendUrl}
            onBackendUrlChange={setBackendUrl}
            status={status}
            autoExecuteVoice={autoExecuteVoice}
            onAutoExecuteVoiceChange={setAutoExecuteVoice}
            voiceLang={voiceLang}
            onVoiceLangChange={setVoiceLang}
            onToggleSimulation={handleToggleSimulation}
            onSaveSafetyConfig={handleSaveSafety}
          />
        )}
      </main>
    </div>
  );
}
