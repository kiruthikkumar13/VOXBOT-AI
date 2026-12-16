import React, { useState } from 'react';
import { Mic, MicOff, Send, ShieldAlert } from 'lucide-react';
import { VoiceInterpretResponse } from '../types/voxbot';

interface VoiceControlPanelProps {
  supported: boolean;
  listening: boolean;
  interimText: string;
  micError: string | null;
  autoExecute: boolean;
  lastTranscript: string;
  interpretation: VoiceInterpretResponse | null;
  busy: boolean;
  onToggleMic: () => void;
  onSubmitText: (text: string, source: 'text' | 'voice') => void;
  onExecuteInterpreted: (text: string) => void;
}

const SAMPLE_PHRASES = [
  'Hey robot, please move forward',
  'Move slowly',
  'Turn left',
  'Stop the car',
  "Don't move forward",
  'Turn left and right',
];

export function VoiceControlPanel({
  supported,
  listening,
  interimText,
  micError,
  autoExecute,
  lastTranscript,
  interpretation,
  busy,
  onToggleMic,
  onSubmitText,
  onExecuteInterpreted,
}: VoiceControlPanelProps) {
  const [textInput, setTextInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || busy) return;
    onSubmitText(textInput.trim(), 'text');
    setTextInput('');
  };

  return (
    <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#E6EDF3]">Voice Command Engine</h2>
          <p className="text-xs text-[#9BA5B1] mt-1">
            Local rule-based NLP · {supported ? 'Web Speech API ready' : 'Text fallback active'}
          </p>
        </div>
        <span className="text-xs font-mono text-[#6E7885] whitespace-nowrap">
          {autoExecute ? 'Auto-execute' : 'Preview first'}
        </span>
      </div>

      {/* Prominent Microphone Capture Trigger */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onToggleMic}
          className={`shrink-0 w-16 h-16 rounded-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4] cursor-pointer ${
            listening
              ? 'bg-[#06B6D4] text-[#0B0E11]'
              : 'bg-[#171C22] hover:bg-[#1F262E] text-[#E6EDF3] border border-[#2D3640]'
          }`}
          aria-label={listening ? 'Stop voice recognition' : 'Start voice recognition'}
        >
          {listening ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {listening ? (
              <>
                <span className="text-sm font-medium text-[#06B6D4]">Listening for instruction…</span>
                <span className="flex items-center gap-1 h-4" aria-hidden="true">
                  {[0, 1, 2, 3].map((idx) => (
                    <span
                      key={idx}
                      className="w-1 h-3.5 rounded-full bg-[#06B6D4] animate-mic-bar"
                      style={{ animationDelay: `${idx * 0.12}s` }}
                    />
                  ))}
                </span>
              </>
            ) : (
              <span className="text-sm font-medium text-[#E6EDF3]">
                {lastTranscript ? `"${lastTranscript}"` : 'Tap microphone and speak a command'}
              </span>
            )}
          </div>
          <p className="text-xs text-[#9BA5B1] mt-1 truncate">
            {interimText
              ? `Hearing: "${interimText}"`
              : 'Say "Move forward", "Turn left", "Move slowly", or "Emergency stop"'}
          </p>
        </div>
      </div>

      {micError && (
        <div className="text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded-lg px-3 py-2 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{micError}</span>
        </div>
      )}

      {/* Text Command Fallback */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder="Type a voice command to test NLP engine…"
          maxLength={300}
          className="flex-1 min-w-0 bg-[#0B0E11] border border-[#1F262E] focus:border-[#06B6D4] rounded-lg px-3.5 py-2.5 text-sm text-[#E6EDF3] placeholder:text-[#6E7885] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!textInput.trim() || busy}
          className="px-4 py-2.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-40 disabled:cursor-not-allowed text-[#0B0E11] text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span>Run</span>
        </button>
      </form>

      {/* Quick Test Phrases */}
      <div className="flex flex-wrap gap-1.5">
        {SAMPLE_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            disabled={busy}
            onClick={() => onSubmitText(phrase, 'text')}
            className="text-xs px-2.5 py-1.5 rounded-md bg-[#171C22] hover:bg-[#1F262E] text-[#9BA5B1] hover:text-[#E6EDF3] border border-[#1F262E] transition-colors whitespace-nowrap cursor-pointer"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Interpreted Result Readout */}
      {interpretation && (
        <div className="border-t border-[#1F262E] pt-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`text-xs font-mono font-semibold ${
                  interpretation.accepted ? 'text-[#22C55E]' : 'text-[#EF4444]'
                }`}
              >
                {interpretation.accepted ? 'ACCEPTED' : 'REJECTED'}
              </span>
              <span className="text-[#6E7885]" aria-hidden="true">·</span>
              <span className="text-sm font-mono font-medium text-[#E6EDF3] truncate">
                {interpretation.command}
              </span>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#9BA5B1] whitespace-nowrap">
              {(interpretation.confidence * 100).toFixed(0)}% confidence
            </span>
          </div>

          {/* Confidence Meter */}
          <div className="h-1.5 w-full rounded-full bg-[#1F262E] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                interpretation.accepted ? 'bg-[#22C55E]' : 'bg-[#EF4444]'
              }`}
              style={{ width: `${Math.min(100, Math.round(interpretation.confidence * 100))}%` }}
            />
          </div>

          <div className="text-xs text-[#9BA5B1] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Normalized: <span className="font-mono text-[#E6EDF3]">{interpretation.normalized_text || '—'}</span></span>
            {interpretation.speed > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">PWM {interpretation.speed}</span>
              </>
            )}
            {interpretation.duration_ms > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{interpretation.duration_ms} ms</span>
              </>
            )}
            {interpretation.execution_mode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#F59E0B]">{interpretation.execution_status}</span>
              </>
            )}
          </div>

          <p className="text-xs text-[#9BA5B1]">{interpretation.reason}</p>

          {!autoExecute && interpretation.accepted && !interpretation.executed && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onExecuteInterpreted(interpretation.raw_text)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#0B0E11] transition-colors cursor-pointer"
              >
                Execute {interpretation.command}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
