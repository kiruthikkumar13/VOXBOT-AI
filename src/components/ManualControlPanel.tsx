import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Square } from 'lucide-react';
import { CommandName } from '../types/voxbot';

interface ManualControlPanelProps {
  currentCommand: string;
  speed: number;
  durationMs: number;
  busy: boolean;
  onSpeedChange: (val: number) => void;
  onDurationChange: (val: number) => void;
  onSendCommand: (cmd: CommandName, customSpeed?: number) => void;
}

export function ManualControlPanel({
  currentCommand,
  speed,
  durationMs,
  busy,
  onSpeedChange,
  onDurationChange,
  onSendCommand,
}: ManualControlPanelProps) {
  const dirButtonClass = (cmd: CommandName) => {
    const active = currentCommand === cmd;
    return `h-14 rounded-lg flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E] cursor-pointer ${
      active
        ? 'bg-[#22C55E] text-[#0B0E11]'
        : 'bg-[#171C22] hover:bg-[#1F262E] text-[#E6EDF3] border border-[#26303B]'
    }`;
  };

  return (
    <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#E6EDF3]">Manual & Speed Control</h2>
          <p className="text-xs text-[#9BA5B1] mt-1">Keys: W/A/S/D or Arrows · Space to Stop</p>
        </div>
        <span className="text-xs font-mono tabular-nums text-[#9BA5B1] whitespace-nowrap">
          {durationMs} ms / move
        </span>
      </div>

      {/* D-Pad Controls */}
      <div className="grid grid-cols-3 gap-2.5 max-w-[300px] w-full mx-auto">
        <div />
        <button
          type="button"
          disabled={busy}
          onClick={() => onSendCommand('MOVE_FORWARD')}
          className={dirButtonClass('MOVE_FORWARD')}
          aria-label="Move forward"
        >
          <ArrowUp className="w-5 h-5" />
          <span>Forward</span>
        </button>
        <div />

        <button
          type="button"
          disabled={busy}
          onClick={() => onSendCommand('TURN_LEFT')}
          className={dirButtonClass('TURN_LEFT')}
          aria-label="Turn left"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Left</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSendCommand('STOP', 0)}
          className="h-14 rounded-lg bg-[#EF4444]/15 hover:bg-[#EF4444]/25 border border-[#EF4444]/40 text-[#EF4444] flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors cursor-pointer"
          aria-label="Stop robot"
        >
          <Square className="w-4 h-4 fill-current" />
          <span>Stop</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSendCommand('TURN_RIGHT')}
          className={dirButtonClass('TURN_RIGHT')}
          aria-label="Turn right"
        >
          <ArrowRight className="w-5 h-5" />
          <span>Right</span>
        </button>

        <div />
        <button
          type="button"
          disabled={busy}
          onClick={() => onSendCommand('MOVE_BACKWARD')}
          className={dirButtonClass('MOVE_BACKWARD')}
          aria-label="Move backward"
        >
          <ArrowDown className="w-5 h-5" />
          <span>Backward</span>
        </button>
        <div />
      </div>

      {/* Speed Presets + Continuous Slider */}
      <div className="border-t border-[#1F262E] pt-4 flex flex-col gap-3.5">
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0E11] border border-[#1F262E] rounded-lg">
          {[
            { label: 'Slow', value: 90, cmd: 'SLOW_SPEED' as CommandName },
            { label: 'Normal', value: 150, cmd: 'NORMAL_SPEED' as CommandName },
            { label: 'Fast', value: 220, cmd: 'HIGH_SPEED' as CommandName },
          ].map((preset) => {
            const active = Math.abs(speed - preset.value) <= 10;
            return (
              <button
                key={preset.cmd}
                type="button"
                onClick={() => {
                  onSpeedChange(preset.value);
                  onSendCommand(preset.cmd, preset.value);
                }}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#1F262E] text-[#E6EDF3]'
                    : 'text-[#9BA5B1] hover:text-[#E6EDF3]'
                }`}
              >
                {preset.label} · {preset.value}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="pwm-speed-slider" className="text-[#9BA5B1]">
              Target Speed (PWM)
            </label>
            <span className="font-mono tabular-nums text-[#E6EDF3]">{speed} / 255</span>
          </div>
          <input
            id="pwm-speed-slider"
            type="range"
            min={50}
            max={255}
            step={5}
            value={speed}
            onChange={(e) => onSpeedChange(Number(e.target.value))}
            className="voxbot-slider w-full"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="duration-slider" className="text-[#9BA5B1]">
              Bounded Move Duration
            </label>
            <span className="font-mono tabular-nums text-[#E6EDF3]">{durationMs} ms</span>
          </div>
          <input
            id="duration-slider"
            type="range"
            min={200}
            max={5000}
            step={100}
            value={durationMs}
            onChange={(e) => onDurationChange(Number(e.target.value))}
            className="voxbot-slider w-full"
          />
        </div>
      </div>
    </div>
  );
}
