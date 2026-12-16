import { TelemetryView } from '../types/voxbot';

interface RobotVisualizerProps {
  command: string;
  speed: number;
  mode: 'SIMULATION' | 'HARDWARE';
  connected: boolean;
  telemetry: TelemetryView;
  activeRemainingMs?: number;
}

export function RobotVisualizer({
  command,
  speed,
  mode,
  connected,
  telemetry,
  activeRemainingMs = 0,
}: RobotVisualizerProps) {
  const isMoving = command === 'MOVE_FORWARD' || command === 'MOVE_BACKWARD' || command === 'TURN_LEFT' || command === 'TURN_RIGHT';
  const treadDuration = `${Math.max(0.18, 0.9 - (speed / 255) * 0.65).toFixed(2)}s`;

  const leftWheelClass =
    command === 'MOVE_FORWARD' || command === 'TURN_RIGHT'
      ? 'animate-tread-forward'
      : command === 'MOVE_BACKWARD' || command === 'TURN_LEFT'
        ? 'animate-tread-backward'
        : '';

  const rightWheelClass =
    command === 'MOVE_FORWARD' || command === 'TURN_LEFT'
      ? 'animate-tread-forward'
      : command === 'MOVE_BACKWARD' || command === 'TURN_RIGHT'
        ? 'animate-tread-backward'
        : '';

  const rotationDeg = command === 'TURN_LEFT' ? -22 : command === 'TURN_RIGHT' ? 22 : 0;
  const shiftY = command === 'MOVE_FORWARD' ? -10 : command === 'MOVE_BACKWARD' ? 10 : 0;

  const stateLabel =
    command === 'MOVE_FORWARD'
      ? 'Moving Forward'
      : command === 'MOVE_BACKWARD'
        ? 'Moving Backward'
        : command === 'TURN_LEFT'
          ? 'Turning Left'
          : command === 'TURN_RIGHT'
            ? 'Turning Right'
            : 'Stopped';

  const modeNote =
    mode === 'SIMULATION'
      ? 'Simulated Execution · Not Physical Hardware'
      : connected
        ? 'Hardware Mode · ESP32 Connected'
        : 'Hardware Mode · Waiting for ESP32';

  const accentStroke =
    command === 'STOP'
      ? '#6E7885'
      : mode === 'SIMULATION'
        ? '#F59E0B'
        : '#22C55E';

  return (
    <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#E6EDF3]">Chassis Orientation</h2>
          <p className="text-xs text-[#9BA5B1] mt-1">{modeNote}</p>
        </div>
        <div className="text-right font-mono tabular-nums">
          <div className="text-xs font-medium text-[#E6EDF3]">{stateLabel}</div>
          <div className="text-xs text-[#6E7885]">
            {command === 'STOP' ? '0 PWM' : `${speed} PWM`}
            {activeRemainingMs > 0 ? ` · ${(activeRemainingMs / 1000).toFixed(1)}s` : ''}
          </div>
        </div>
      </div>

      {/* Top-down SVG Chassis Stage */}
      <div className="relative rounded-lg bg-[#0B0E11] border border-[#1F262E] overflow-hidden h-[280px] flex items-center justify-center">
        <svg
          viewBox="0 0 360 280"
          className="w-full h-full max-w-[380px]"
          role="img"
          aria-label={`Robot car chassis state: ${stateLabel}`}
        >
          <defs>
            <pattern id="voxbot-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#182028" strokeWidth="1" />
            </pattern>
            <clipPath id="wheel-clip-fl">
              <rect x="108" y="88" width="18" height="44" rx="4" />
            </clipPath>
            <clipPath id="wheel-clip-rl">
              <rect x="108" y="152" width="18" height="44" rx="4" />
            </clipPath>
            <clipPath id="wheel-clip-fr">
              <rect x="234" y="88" width="18" height="44" rx="4" />
            </clipPath>
            <clipPath id="wheel-clip-rr">
              <rect x="234" y="152" width="18" height="44" rx="4" />
            </clipPath>
          </defs>

          {/* Reference Grid */}
          <rect width="360" height="280" fill="url(#voxbot-grid)" />

          {/* Subtle Axis Guides */}
          <line x1="180" y1="16" x2="180" y2="264" stroke="#1F262E" strokeDasharray="3 5" />
          <line x1="28" y1="140" x2="332" y2="140" stroke="#1F262E" strokeDasharray="3 5" />

          {/* Real Ultrasonic Range Arc — shown ONLY if actual telemetry is received */}
          {telemetry.available && telemetry.distance_cm !== null && (
            <g>
              <path
                d="M 122 68 Q 180 34 238 68"
                fill="none"
                stroke={telemetry.obstacle_detected ? '#EF4444' : '#06B6D4'}
                strokeWidth="1.5"
                strokeDasharray="4 4"
                opacity="0.85"
              />
              <text
                x="180"
                y="34"
                textAnchor="middle"
                fill={telemetry.obstacle_detected ? '#EF4444' : '#06B6D4'}
                className="font-mono text-[10px]"
              >
                {telemetry.distance_cm.toFixed(1)} cm
              </text>
            </g>
          )}

          {/* Animated Chassis Assembly */}
          <g
            style={{
              transform: `translate(0px, ${shiftY}px) rotate(${rotationDeg}deg)`,
              transformOrigin: '180px 142px',
              transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
              ['--tread-duration' as string]: treadDuration,
            }}
          >
            {/* Direction Vector Arrow */}
            {isMoving && (
              <g>
                {command === 'MOVE_FORWARD' && (
                  <g stroke={accentStroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="180" y1="74" x2="180" y2="38" />
                    <polyline points="171,48 180,38 189,48" fill="none" />
                  </g>
                )}
                {command === 'MOVE_BACKWARD' && (
                  <g stroke={accentStroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="180" y1="210" x2="180" y2="244" />
                    <polyline points="171,234 180,244 189,234" fill="none" />
                  </g>
                )}
                {command === 'TURN_LEFT' && (
                  <g stroke={accentStroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
                    <path d="M 180 68 Q 162 40 132 48" />
                    <polyline points="139,39 131,49 143,53" />
                  </g>
                )}
                {command === 'TURN_RIGHT' && (
                  <g stroke={accentStroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
                    <path d="M 180 68 Q 198 40 228 48" />
                    <polyline points="221,39 229,49 217,53" />
                  </g>
                )}
              </g>
            )}

            {/* Axles */}
            <rect x="122" y="106" width="116" height="8" rx="2" fill="#1F262E" />
            <rect x="122" y="170" width="116" height="8" rx="2" fill="#1F262E" />

            {/* Wheels with animated treads */}
            {[
              { x: 108, y: 88, clip: 'wheel-clip-fl', cls: leftWheelClass },
              { x: 108, y: 152, clip: 'wheel-clip-rl', cls: leftWheelClass },
              { x: 234, y: 88, clip: 'wheel-clip-fr', cls: rightWheelClass },
              { x: 234, y: 152, clip: 'wheel-clip-rr', cls: rightWheelClass },
            ].map((w) => (
              <g key={w.clip}>
                <rect x={w.x} y={w.y} width="18" height="44" rx="4" fill="#171C22" stroke="#364150" strokeWidth="1.2" />
                <g clipPath={`url(#${w.clip})`}>
                  <g className={w.cls}>
                    {[-12, 0, 12, 24, 36, 48].map((offset) => (
                      <rect
                        key={offset}
                        x={w.x + 2}
                        y={w.y + offset}
                        width="14"
                        height="4"
                        rx="1"
                        fill={isMoving ? accentStroke : '#303A46'}
                        opacity={isMoving ? 0.78 : 0.7}
                      />
                    ))}
                  </g>
                </g>
              </g>
            ))}

            {/* Main Chassis Plate */}
            <rect
              x="134"
              y="76"
              width="92"
              height="132"
              rx="14"
              fill="#151B22"
              stroke={accentStroke}
              strokeWidth="1.6"
            />

            {/* Front Heading Notch */}
            <polygon points="166,76 194,76 186,86 174,86" fill={accentStroke} opacity="0.85" />

            {/* ESP32 Controller Bay */}
            <rect x="150" y="96" width="60" height="42" rx="4" fill="#0B0E11" stroke="#26303B" />
            <text x="180" y="114" textAnchor="middle" fill="#9BA5B1" className="font-mono text-[8.5px] font-medium">
              ESP32
            </text>
            <text x="180" y="128" textAnchor="middle" fill="#6E7885" className="font-mono text-[7.5px]">
              {mode === 'SIMULATION' ? 'SIM' : connected ? 'LINK' : 'WAIT'}
            </text>

            {/* Motor Driver Bay */}
            <rect x="150" y="148" width="60" height="44" rx="4" fill="#0B0E11" stroke="#26303B" />
            <text x="180" y="167" textAnchor="middle" fill="#6E7885" className="font-mono text-[7.5px]">
              PWM
            </text>
            <text x="180" y="182" textAnchor="middle" fill="#E6EDF3" className="font-mono text-[10px] font-semibold">
              {command === 'STOP' ? '0' : speed}
            </text>
          </g>

          {/* Compass reference */}
          <text x="180" y="20" textAnchor="middle" fill="#6E7885" className="font-mono text-[9px]">
            FRONT
          </text>
          <text x="180" y="272" textAnchor="middle" fill="#6E7885" className="font-mono text-[9px]">
            REAR
          </text>
        </svg>
      </div>
    </div>
  );
}
