"""Final safety gate validating every classified command before queuing."""

from dataclasses import dataclass
from typing import Optional

from .command_mapper import MappedCommand
from .intent_classifier import ClassificationResult
from .safety_rules import VALID_COMMANDS, SafetyRules


@dataclass
class ValidationResult:
    """Decision produced by CommandValidator."""

    accepted: bool
    command: str
    speed: int
    duration_ms: int
    confidence: float
    reason: str
    is_emergency: bool = False


class CommandValidator:
    """Ensures neither NLP nor manual callers can bypass safety rules."""

    def __init__(self, safety_rules: SafetyRules) -> None:
        self.safety_rules = safety_rules

    def validate(
        self,
        classification: ClassificationResult,
        mapped: MappedCommand,
    ) -> ValidationResult:
        # Emergency STOP always passes through safety gate with priority
        if classification.is_emergency or mapped.is_emergency or mapped.command == "STOP":
            return ValidationResult(
                accepted=True,
                command="STOP",
                speed=0,
                duration_ms=0,
                confidence=max(classification.confidence, 0.99 if classification.is_emergency else classification.confidence),
                reason=classification.reason or "Stop command validated.",
                is_emergency=classification.is_emergency or mapped.is_emergency,
            )

        if classification.is_negated:
            return ValidationResult(
                accepted=False,
                command="UNKNOWN",
                speed=0,
                duration_ms=0,
                confidence=classification.confidence,
                reason=classification.reason or "Negated command rejected for safety.",
            )

        if classification.is_ambiguous:
            return ValidationResult(
                accepted=False,
                command="UNKNOWN",
                speed=0,
                duration_ms=0,
                confidence=classification.confidence,
                reason=classification.reason or "Ambiguous command rejected. Please repeat clearly.",
            )

        if mapped.command not in VALID_COMMANDS or mapped.command == "UNKNOWN":
            return ValidationResult(
                accepted=False,
                command="UNKNOWN",
                speed=0,
                duration_ms=0,
                confidence=classification.confidence,
                reason=classification.reason or "Unsupported or unrecognized command.",
            )

        if classification.confidence < self.safety_rules.confidence_threshold:
            return ValidationResult(
                accepted=False,
                command="UNKNOWN",
                speed=0,
                duration_ms=0,
                confidence=classification.confidence,
                reason=(
                    f"Confidence {classification.confidence:.2f} below required threshold "
                    f"{self.safety_rules.confidence_threshold:.2f}. Please repeat."
                ),
            )

        speed_ok, speed_err = self.safety_rules.validate_speed(mapped.speed)
        if not speed_ok:
            return ValidationResult(
                accepted=False,
                command=mapped.command,
                speed=0,
                duration_ms=0,
                confidence=classification.confidence,
                reason=speed_err or "Invalid speed value.",
            )

        dur_ok, safe_duration, dur_err = self.safety_rules.validate_duration(
            mapped.command, mapped.duration_ms
        )
        if not dur_ok:
            return ValidationResult(
                accepted=False,
                command=mapped.command,
                speed=mapped.speed,
                duration_ms=safe_duration,
                confidence=classification.confidence,
                reason=dur_err or "Invalid movement duration.",
            )

        return ValidationResult(
            accepted=True,
            command=mapped.command,
            speed=mapped.speed,
            duration_ms=safe_duration,
            confidence=classification.confidence,
            reason=mapped.description or "Command validated.",
            is_emergency=False,
        )
