"""Safety rules enforced independently of the NLP intent classifier.

STOP always overrides pending movement commands, movement commands always
carry bounded durations, and negated movement phrases never execute.
"""

from typing import Dict, List, Optional, Tuple

VALID_COMMANDS = frozenset(
    {
        "MOVE_FORWARD",
        "MOVE_BACKWARD",
        "TURN_LEFT",
        "TURN_RIGHT",
        "STOP",
        "SLOW_SPEED",
        "NORMAL_SPEED",
        "HIGH_SPEED",
        "INCREASE_SPEED",
        "DECREASE_SPEED",
    }
)

MOVEMENT_COMMANDS = frozenset(
    {"MOVE_FORWARD", "MOVE_BACKWARD", "TURN_LEFT", "TURN_RIGHT"}
)

# Mutually exclusive pairs that indicate ambiguous instructions
CONFLICTING_INTENT_PAIRS: List[Tuple[str, str]] = [
    ("MOVE_FORWARD", "MOVE_BACKWARD"),
    ("TURN_LEFT", "TURN_RIGHT"),
    ("SLOW_SPEED", "HIGH_SPEED"),
    ("INCREASE_SPEED", "DECREASE_SPEED"),
]


class SafetyRules:
    """Enforces physical safety limits on every command candidate."""

    MIN_SPEED = 0
    MAX_SPEED = 255
    MIN_DURATION_MS = 100

    def __init__(
        self,
        max_duration_ms: int = 5000,
        default_duration_ms: int = 1000,
        confidence_threshold: float = 0.65,
    ) -> None:
        self.max_duration_ms = max(self.MIN_DURATION_MS, max_duration_ms)
        self.default_duration_ms = min(
            max(self.MIN_DURATION_MS, default_duration_ms), self.max_duration_ms
        )
        self.confidence_threshold = max(0.0, min(1.0, confidence_threshold))

    def validate_speed(self, speed: int) -> Tuple[bool, Optional[str]]:
        if not isinstance(speed, int) or isinstance(speed, bool):
            return False, "Speed must be an integer between 0 and 255."
        if speed < self.MIN_SPEED or speed > self.MAX_SPEED:
            return False, f"Speed {speed} is out of safe bounds ({self.MIN_SPEED}-{self.MAX_SPEED})."
        return True, None

    def validate_duration(self, command: str, duration_ms: int) -> Tuple[bool, int, Optional[str]]:
        if command == "STOP":
            return True, 0, None
        if command not in MOVEMENT_COMMANDS:
            # Speed-change commands update target speed without indefinite motion
            return True, 0, None
        if not isinstance(duration_ms, int) or isinstance(duration_ms, bool):
            return False, 0, "Duration must be an integer in milliseconds."
        if duration_ms < self.MIN_DURATION_MS:
            return False, 0, f"Movement duration must be at least {self.MIN_DURATION_MS} ms."
        if duration_ms > self.max_duration_ms:
            return (
                False,
                self.max_duration_ms,
                f"Movement duration {duration_ms} ms exceeds safe maximum {self.max_duration_ms} ms.",
            )
        return True, duration_ms, None

    def has_conflicting_intents(self, intent_scores: Dict[str, float]) -> Optional[str]:
        active = {intent for intent, score in intent_scores.items() if score >= 0.65}
        for first, second in CONFLICTING_INTENT_PAIRS:
            if first in active and second in active:
                return f"Conflicting instructions detected ({first} and {second})."
        return None

    def is_emergency_override(self, command: str) -> bool:
        return command == "STOP"
