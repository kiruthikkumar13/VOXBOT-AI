/**
 * TypeScript mirror of backend/ai_engine/ so the live preview server runs the
 * exact same zero-external-AI rule-based NLP, negation guard, confidence scoring,
 * command mapping, and safety validation pipeline.
 */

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

export const VALID_COMMANDS = new Set<CommandName>([
  'MOVE_FORWARD',
  'MOVE_BACKWARD',
  'TURN_LEFT',
  'TURN_RIGHT',
  'STOP',
  'SLOW_SPEED',
  'NORMAL_SPEED',
  'HIGH_SPEED',
  'INCREASE_SPEED',
  'DECREASE_SPEED',
]);

export const MOVEMENT_COMMANDS = new Set<string>([
  'MOVE_FORWARD',
  'MOVE_BACKWARD',
  'TURN_LEFT',
  'TURN_RIGHT',
]);

const FILLER_PHRASES: string[] = [
  'hey voxbot',
  'okay voxbot',
  'ok voxbot',
  'hey robot',
  'okay robot',
  'ok robot',
  'hey car',
  'robot car',
  'voxbot',
  'robot',
  'please',
  'could you',
  'can you',
  'would you',
  'kindly',
  'for me',
  'just',
  'right now',
  'the car',
  'the robot',
  'my car',
];

const EMERGENCY_STOP_PHRASES: string[] = [
  'emergency stop',
  'e stop',
  'estop',
  'abort',
  'freeze',
  'halt immediately',
  'stop immediately',
  'stop right now',
  'kill motors',
  'cut power',
];

const CONTRACTIONS: Record<string, string> = {
  "don't": 'dont',
  "doesn't": 'doesnt',
  "didn't": 'didnt',
  "can't": 'cant',
  "won't": 'wont',
  "shouldn't": 'shouldnt',
  "wouldn't": 'wouldnt',
  "isn't": 'isnt',
  "aren't": 'arent',
  "i'm": 'im',
  "let's": 'lets',
};

const INTENT_PHRASES: Record<CommandName, Array<[string, number]>> = {
  STOP: [
    ['emergency stop', 1.0],
    ['e stop', 1.0],
    ['estop', 1.0],
    ['stop immediately', 0.99],
    ['halt immediately', 0.99],
    ['stop the car', 0.98],
    ['stop moving', 0.97],
    ['stop going', 0.96],
    ['stop driving', 0.96],
    ['stop turning', 0.96],
    ['full stop', 0.96],
    ['hard stop', 0.96],
    ['stop', 0.95],
    ['halt', 0.94],
    ['freeze', 0.93],
    ['brake', 0.9],
    ['abort', 0.92],
    ['hold position', 0.88],
    ['stay there', 0.85],
  ],
  MOVE_FORWARD: [
    ['move forward', 0.96],
    ['go forward', 0.95],
    ['drive forward', 0.95],
    ['move ahead', 0.93],
    ['go ahead', 0.92],
    ['drive ahead', 0.92],
    ['move straight', 0.93],
    ['go straight', 0.92],
    ['drive straight', 0.92],
    ['head forward', 0.9],
    ['advance forward', 0.9],
    ['proceed forward', 0.9],
    ['forward', 0.88],
    ['ahead', 0.82],
    ['straight', 0.8],
    ['advance', 0.82],
  ],
  MOVE_BACKWARD: [
    ['move backward', 0.96],
    ['go backward', 0.95],
    ['drive backward', 0.95],
    ['move backwards', 0.95],
    ['go backwards', 0.94],
    ['move back', 0.93],
    ['go back', 0.92],
    ['drive back', 0.92],
    ['back up', 0.92],
    ['backup', 0.91],
    ['reverse', 0.94],
    ['go in reverse', 0.95],
    ['move in reverse', 0.95],
    ['backward', 0.88],
    ['backwards', 0.87],
    ['back', 0.72],
  ],
  TURN_LEFT: [
    ['turn left', 0.96],
    ['take a left', 0.95],
    ['move towards left', 0.94],
    ['move toward left', 0.94],
    ['move to the left', 0.94],
    ['go to the left', 0.93],
    ['go left', 0.94],
    ['move left', 0.93],
    ['steer left', 0.93],
    ['rotate left', 0.92],
    ['spin left', 0.9],
    ['bear left', 0.88],
    ['left turn', 0.92],
    ['left', 0.86],
  ],
  TURN_RIGHT: [
    ['turn right', 0.96],
    ['take a right', 0.95],
    ['move towards right', 0.94],
    ['move toward right', 0.94],
    ['move to the right', 0.94],
    ['go to the right', 0.93],
    ['go right', 0.94],
    ['move right', 0.93],
    ['steer right', 0.93],
    ['rotate right', 0.92],
    ['spin right', 0.9],
    ['bear right', 0.88],
    ['right turn', 0.92],
    ['right', 0.86],
  ],
  SLOW_SPEED: [
    ['move slowly', 0.96],
    ['go slowly', 0.95],
    ['drive slowly', 0.95],
    ['slow speed', 0.96],
    ['low speed', 0.95],
    ['minimum speed', 0.92],
    ['slow down', 0.95],
    ['reduce speed', 0.94],
    ['set slow speed', 0.96],
    ['creep speed', 0.88],
    ['slow', 0.84],
    ['slowly', 0.85],
  ],
  NORMAL_SPEED: [
    ['normal speed', 0.96],
    ['maintain normal speed', 0.97],
    ['set normal speed', 0.96],
    ['medium speed', 0.94],
    ['regular speed', 0.93],
    ['standard speed', 0.93],
    ['default speed', 0.93],
    ['moderate speed', 0.92],
    ['normal', 0.78],
    ['medium', 0.78],
  ],
  HIGH_SPEED: [
    ['high speed', 0.96],
    ['maximum speed', 0.95],
    ['max speed', 0.95],
    ['full speed', 0.94],
    ['fast speed', 0.94],
    ['top speed', 0.93],
    ['move fast', 0.95],
    ['go fast', 0.95],
    ['drive fast', 0.95],
    ['set high speed', 0.96],
    ['fast', 0.84],
  ],
  INCREASE_SPEED: [
    ['increase speed', 0.96],
    ['speed up', 0.95],
    ['go faster', 0.95],
    ['move faster', 0.95],
    ['drive faster', 0.94],
    ['accelerate', 0.93],
    ['faster', 0.87],
    ['raise speed', 0.92],
    ['bump speed up', 0.9],
  ],
  DECREASE_SPEED: [
    ['decrease speed', 0.96],
    ['lower speed', 0.94],
    ['drop speed', 0.92],
    ['go slower', 0.95],
    ['move slower', 0.94],
    ['decelerate', 0.93],
    ['slower', 0.86],
    ['ease off', 0.82],
  ],
};

const CONFLICTING_PAIRS: Array<[CommandName, CommandName]> = [
  ['MOVE_FORWARD', 'MOVE_BACKWARD'],
  ['TURN_LEFT', 'TURN_RIGHT'],
  ['SLOW_SPEED', 'HIGH_SPEED'],
  ['INCREASE_SPEED', 'DECREASE_SPEED'],
];

const SORTED_FILLERS = [...FILLER_PHRASES].sort((a, b) => b.length - a.length);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function similarityRatio(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp: number[] = new Array(rows * cols).fill(0);
  for (let i = 0; i < rows; i++) dp[i * cols] = i;
  for (let j = 0; j < cols; j++) dp[j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i * cols + j] = Math.min(
        dp[(i - 1) * cols + j] + 1,
        dp[i * cols + (j - 1)] + 1,
        dp[(i - 1) * cols + (j - 1)] + cost
      );
    }
  }
  const dist = dp[(rows - 1) * cols + (cols - 1)];
  return 1 - dist / Math.max(a.length, b.length);
}

export function cleanRawText(text: string): string {
  let cleaned = (text || '').trim().toLowerCase();
  for (const [c, repl] of Object.entries(CONTRACTIONS)) {
    cleaned = cleaned.split(c).join(repl);
  }
  cleaned = cleaned.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned;
}

export function normalizeText(text: string): string {
  let cleaned = cleanRawText(text);
  for (const filler of SORTED_FILLERS) {
    const pattern = new RegExp(`\\b${escapeRegex(filler)}\\b`, 'g');
    cleaned = cleaned.replace(pattern, ' ');
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

function scorePhraseMatch(utterance: string, phrase: string, baseWeight: number): number {
  if (!utterance || !phrase) return 0;
  if (utterance === phrase) {
    return Number(Math.min(0.99, baseWeight + 0.03).toFixed(4));
  }
  const uTokens = utterance.split(' ');
  const pTokens = phrase.split(' ');
  const paddedU = ` ${utterance} `;
  const paddedP = ` ${phrase} `;
  if (paddedU.includes(paddedP)) {
    const coverage = pTokens.length / Math.max(uTokens.length, 1);
    const factor = 0.78 + 0.22 * Math.min(1, coverage);
    return Number(Math.min(0.98, Math.max(0, baseWeight * factor)).toFixed(4));
  }

  const uSet = new Set(uTokens);
  let overlap = 0;
  for (const t of pTokens) {
    if (uSet.has(t)) overlap += 1;
  }
  const recall = overlap / Math.max(pTokens.length, 1);
  const precision = overlap / Math.max(uTokens.length, 1);
  const sim = similarityRatio(utterance, phrase);
  if (recall >= 0.5 || sim >= 0.76) {
    const blended = 0.45 * sim + 0.35 * recall + 0.2 * precision;
    return Number(Math.min(0.91, Math.max(0, baseWeight * blended * 0.9)).toFixed(4));
  }
  return 0;
}

function detectEmergencyStop(text: string): string | null {
  const padded = ` ${text} `;
  for (const phrase of EMERGENCY_STOP_PHRASES) {
    if (padded.includes(` ${phrase} `)) return phrase;
  }
  return null;
}

function detectNegation(rawLower: string, normalized: string): [boolean, string | null] {
  const paddedRaw = ` ${rawLower} `;
  const paddedNorm = ` ${normalized} `;
  for (const stopVerb of ['stop moving', 'stop going', 'stop turning', 'stop driving']) {
    if (paddedRaw.includes(` ${stopVerb} `) || paddedNorm.includes(` ${stopVerb} `)) {
      return [false, null];
    }
  }
  for (const neg of ['dont', 'do not', 'doesnt', 'didnt', 'never', 'cannot', 'cant', 'wont', 'shouldnt', 'avoid', 'not']) {
    if (paddedRaw.includes(` ${neg} `) || paddedNorm.includes(` ${neg} `)) {
      return [true, neg];
    }
  }
  if (paddedNorm.startsWith(' no ')) {
    return [true, 'no'];
  }
  return [false, null];
}

export interface SafetyConfig {
  slowSpeed: number;
  normalSpeed: number;
  highSpeed: number;
  speedStep: number;
  defaultDurationMs: number;
  maxDurationMs: number;
  confidenceThreshold: number;
}

export interface InterpretedResult {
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
}

export function interpretAndValidate(
  rawInput: string,
  currentSpeed: number,
  config: SafetyConfig,
  requestedSpeed?: number,
  requestedDurationMs?: number
): InterpretedResult {
  const raw_text = (rawInput || '').trim();
  if (!raw_text) {
    return {
      raw_text,
      normalized_text: '',
      command: 'UNKNOWN',
      speed: 0,
      duration_ms: 0,
      confidence: 0,
      accepted: false,
      is_emergency: false,
      is_negated: false,
      is_ambiguous: false,
      matched_phrase: null,
      alternatives: [],
      reason: 'Empty command text received.',
    };
  }

  const rawLower = cleanRawText(raw_text);
  const normalized = normalizeText(raw_text);

  // Priority 1: Emergency stop always wins
  const emergencyPhrase = detectEmergencyStop(normalized) || detectEmergencyStop(rawLower);
  if (emergencyPhrase) {
    return {
      raw_text,
      normalized_text: normalized,
      command: 'STOP',
      speed: 0,
      duration_ms: 0,
      confidence: 0.99,
      accepted: true,
      is_emergency: true,
      is_negated: false,
      is_ambiguous: false,
      matched_phrase: emergencyPhrase,
      alternatives: [['STOP', 0.99]],
      reason: 'Emergency stop override triggered with highest priority.',
    };
  }

  // Priority 2: Negation safety check
  const [isNegated, negToken] = detectNegation(rawLower, normalized);
  if (isNegated) {
    let negatedIntent: string | null = null;
    for (const intent of MOVEMENT_COMMANDS) {
      const phrases = INTENT_PHRASES[intent as CommandName];
      if (phrases.some(([p]) => ` ${normalized} `.includes(` ${p} `) || ` ${rawLower} `.includes(` ${p} `))) {
        negatedIntent = intent;
        break;
      }
    }
    return {
      raw_text,
      normalized_text: normalized,
      command: 'UNKNOWN',
      speed: 0,
      duration_ms: 0,
      confidence: 0,
      accepted: false,
      is_emergency: false,
      is_negated: true,
      is_ambiguous: false,
      matched_phrase: negToken,
      alternatives: [],
      reason: negatedIntent
        ? `Negated command rejected ('${negToken}' paired with ${negatedIntent}).`
        : `Negated instruction ('${negToken}') rejected for safety.`,
    };
  }

  if (!normalized) {
    return {
      raw_text,
      normalized_text: '',
      command: 'UNKNOWN',
      speed: 0,
      duration_ms: 0,
      confidence: 0,
      accepted: false,
      is_emergency: false,
      is_negated: false,
      is_ambiguous: true,
      matched_phrase: null,
      alternatives: [],
      reason: 'Only wake words or filler phrases were detected. Please specify a command.',
    };
  }

  // Priority 3: Score all candidate intents
  const scores: Record<string, number> = {};
  const matchedPhrases: Record<string, string> = {};
  for (const intent of Object.keys(INTENT_PHRASES) as CommandName[]) {
    let bestScore = 0;
    let bestPhrase = '';
    for (const [phrase, weight] of INTENT_PHRASES[intent]) {
      const s = scorePhraseMatch(normalized, phrase, weight);
      if (s > bestScore) {
        bestScore = s;
        bestPhrase = phrase;
      }
    }
    if (bestScore > 0) {
      scores[intent] = bestScore;
      matchedPhrases[intent] = bestPhrase;
    }
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);

  // Priority 4: Reject conflicting compound directives unless STOP is also strong
  for (const [first, second] of CONFLICTING_PAIRS) {
    if ((scores[first] ?? 0) >= 0.65 && (scores[second] ?? 0) >= 0.65 && (scores.STOP ?? 0) < 0.85) {
      return {
        raw_text,
        normalized_text: normalized,
        command: 'UNKNOWN',
        speed: 0,
        duration_ms: 0,
        confidence: Number(Math.min(0.45, (ranked[0]?.[1] ?? 0.4) * 0.5).toFixed(4)),
        accepted: false,
        is_emergency: false,
        is_negated: false,
        is_ambiguous: true,
        matched_phrase: null,
        alternatives: ranked.slice(0, 4),
        reason: `Conflicting commands detected: ${first} and ${second}.`,
      };
    }
  }

  // Priority 5: STOP override
  if ((scores.STOP ?? 0) >= 0.88) {
    return {
      raw_text,
      normalized_text: normalized,
      command: 'STOP',
      speed: 0,
      duration_ms: 0,
      confidence: scores.STOP,
      accepted: true,
      is_emergency: false,
      is_negated: false,
      is_ambiguous: false,
      matched_phrase: matchedPhrases.STOP ?? 'stop',
      alternatives: ranked.slice(0, 4),
      reason: 'Stop instruction recognized.',
    };
  }

  if (!ranked.length) {
    return {
      raw_text,
      normalized_text: normalized,
      command: 'UNKNOWN',
      speed: 0,
      duration_ms: 0,
      confidence: 0,
      accepted: false,
      is_emergency: false,
      is_negated: false,
      is_ambiguous: false,
      matched_phrase: null,
      alternatives: [],
      reason: 'No recognized robot command matched your instruction.',
    };
  }

  const [bestIntent, bestScore] = ranked[0];
  if (ranked.length > 1) {
    const [secondIntent, secondScore] = ranked[1];
    const margin = bestScore - secondScore;
    if (bestIntent !== 'STOP' && secondScore >= config.confidenceThreshold * 0.85 && margin < 0.12) {
      const adjusted = Number(Math.max(0, bestScore - (0.18 - margin)).toFixed(4));
      return {
        raw_text,
        normalized_text: normalized,
        command: 'UNKNOWN',
        speed: 0,
        duration_ms: 0,
        confidence: adjusted,
        accepted: false,
        is_emergency: false,
        is_negated: false,
        is_ambiguous: true,
        matched_phrase: matchedPhrases[bestIntent] ?? null,
        alternatives: ranked.slice(0, 4),
        reason: `Ambiguous instruction between ${bestIntent} and ${secondIntent}. Please repeat clearly.`,
      };
    }
  }

  if (bestScore < config.confidenceThreshold) {
    return {
      raw_text,
      normalized_text: normalized,
      command: 'UNKNOWN',
      speed: 0,
      duration_ms: 0,
      confidence: bestScore,
      accepted: false,
      is_emergency: false,
      is_negated: false,
      is_ambiguous: true,
      matched_phrase: matchedPhrases[bestIntent] ?? null,
      alternatives: ranked.slice(0, 4),
      reason: `Low confidence (${bestScore.toFixed(2)} < ${config.confidenceThreshold.toFixed(2)}). Please repeat clearly.`,
    };
  }

  // Resolve target speed & bounded duration
  let speed = requestedSpeed ?? (currentSpeed > 0 ? currentSpeed : config.normalSpeed);
  let durationMs = 0;
  let description = '';

  switch (bestIntent) {
    case 'SLOW_SPEED':
      speed = config.slowSpeed;
      description = `Speed preset set to slow (${speed} PWM).`;
      break;
    case 'NORMAL_SPEED':
      speed = config.normalSpeed;
      description = `Speed preset set to normal (${speed} PWM).`;
      break;
    case 'HIGH_SPEED':
      speed = config.highSpeed;
      description = `Speed preset set to high (${speed} PWM).`;
      break;
    case 'INCREASE_SPEED':
      speed = Math.min(255, Math.max(config.normalSpeed, currentSpeed) + config.speedStep);
      description = `Speed increased to ${speed} PWM.`;
      break;
    case 'DECREASE_SPEED':
      speed = Math.max(50, (currentSpeed > 0 ? currentSpeed : config.normalSpeed) - config.speedStep);
      description = `Speed decreased to ${speed} PWM.`;
      break;
    default:
      durationMs = requestedDurationMs ?? config.defaultDurationMs;
      description = `${bestIntent} at PWM ${speed} for ${durationMs} ms.`;
      break;
  }

  if (!Number.isInteger(speed) || speed < 0 || speed > 255) {
    return {
      raw_text,
      normalized_text: normalized,
      command: bestIntent,
      speed: 0,
      duration_ms: 0,
      confidence: bestScore,
      accepted: false,
      is_emergency: false,
      is_negated: false,
      is_ambiguous: false,
      matched_phrase: matchedPhrases[bestIntent] ?? null,
      alternatives: ranked.slice(0, 4),
      reason: `Speed ${speed} is out of safe bounds (0-255).`,
    };
  }

  if (MOVEMENT_COMMANDS.has(bestIntent) && (durationMs < 100 || durationMs > config.maxDurationMs)) {
    return {
      raw_text,
      normalized_text: normalized,
      command: bestIntent,
      speed,
      duration_ms: Math.min(Math.max(100, durationMs), config.maxDurationMs),
      confidence: bestScore,
      accepted: false,
      is_emergency: false,
      is_negated: false,
      is_ambiguous: false,
      matched_phrase: matchedPhrases[bestIntent] ?? null,
      alternatives: ranked.slice(0, 4),
      reason: `Movement duration ${durationMs} ms exceeds safe bounds (100-${config.maxDurationMs} ms).`,
    };
  }

  return {
    raw_text,
    normalized_text: normalized,
    command: bestIntent,
    speed,
    duration_ms: durationMs,
    confidence: bestScore,
    accepted: true,
    is_emergency: false,
    is_negated: false,
    is_ambiguous: false,
    matched_phrase: matchedPhrases[bestIntent] ?? null,
    alternatives: ranked.slice(0, 4),
    reason: description,
  };
}
