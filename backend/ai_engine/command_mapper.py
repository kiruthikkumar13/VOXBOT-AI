"""Maps classified NLP intents into concrete robot commands, speeds, and durations."""

from dataclasses import dataclass
from typing import Optional

from .safety_rules import MOVEMENT_COMMANDS


@dataclass
class MappedCommand:
    """Hardware-ready command payload derived from an intent."""

    command: str
    speed: int
    duration_ms: int
    is_speed_preset: bool
    is_emergency: bool = False
    description: str = ""


class CommandMapper:
    """Resolves relative and absolute speed intents using current robot state."""

    def __init__(
        self,
        slow_speed: int = 90,
        normal_speed: int = 150,
        high_speed: int = 220,
        speed_step: int = 30,
        default_duration_ms: int = 1000,
    ) -> None:
        self.slow_speed = slow_speed
        self.normal_speed = normal_speed
        self.high_speed = high_speed
        self.speed_step = speed_step
        self.default_duration_ms = default_duration_ms

    def resolve(
        self,
        intent: str,
        current_speed: int,
        requested_speed: Optional[int] = None,
        requested_duration_ms: Optional[int] = None,
        is_emergency: bool = False,
    ) -> MappedCommand:
        if intent == "STOP":
            return MappedCommand(
                command="STOP",
                speed=0,
                duration_ms=0,
                is_speed_preset=False,
                is_emergency=is_emergency,
                description="All motors halted immediately.",
            )

        if intent == "SLOW_SPEED":
            return MappedCommand(
                command="SLOW_SPEED",
                speed=self.slow_speed,
                duration_ms=0,
                is_speed_preset=True,
                description=f"Speed preset set to slow ({self.slow_speed} PWM).",
            )

        if intent == "NORMAL_SPEED":
            return MappedCommand(
                command="NORMAL_SPEED",
                speed=self.normal_speed,
                duration_ms=0,
                is_speed_preset=True,
                description=f"Speed preset set to normal ({self.normal_speed} PWM).",
            )

        if intent == "HIGH_SPEED":
            return MappedCommand(
                command="HIGH_SPEED",
                speed=self.high_speed,
                duration_ms=0,
                is_speed_preset=True,
                description=f"Speed preset set to high ({self.high_speed} PWM).",
            )

        if intent == "INCREASE_SPEED":
            new_speed = min(255, current_speed + self.speed_step)
            return MappedCommand(
                command="INCREASE_SPEED",
                speed=new_speed,
                duration_ms=0,
                is_speed_preset=True,
                description=f"Speed increased from {current_speed} to {new_speed} PWM.",
            )

        if intent == "DECREASE_SPEED":
            new_speed = max(50, current_speed - self.speed_step)
            return MappedCommand(
                command="DECREASE_SPEED",
                speed=new_speed,
                duration_ms=0,
                is_speed_preset=True,
                description=f"Speed decreased from {current_speed} to {new_speed} PWM.",
            )

        target_speed = requested_speed if requested_speed is not None else current_speed
        target_duration = (
            requested_duration_ms
            if requested_duration_ms is not None
            else self.default_duration_ms
        )

        if intent in MOVEMENT_COMMANDS:
            return MappedCommand(
                command=intent,
                speed=target_speed,
                duration_ms=target_duration,
                is_speed_preset=False,
                description=f"{intent} at PWM {target_speed} for {target_duration} ms.",
            )

        return MappedCommand(
            command="UNKNOWN",
            speed=0,
            duration_ms=0,
            is_speed_preset=False,
            description="Unrecognized intent.",
        )
