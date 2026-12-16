"""Abstract and simulated hardware interfaces for VOXBOT AI."""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional

from .command_queue import QueuedCommand


@dataclass
class ExecutionReceipt:
    """Result returned by either the simulation engine or ESP32 adapter."""

    command_id: str
    command: str
    status: str  # SIMULATED | QUEUED | EXECUTED | REJECTED | FAILED
    mode: str    # SIMULATION | HARDWARE
    detail: str


class HardwareInterface(ABC):
    """Defines a uniform contract for simulation and physical ESP32 hardware."""

    @abstractmethod
    def dispatch(self, queued_command: QueuedCommand) -> ExecutionReceipt:
        raise NotImplementedError

    @abstractmethod
    def is_connected(self) -> bool:
        raise NotImplementedError

    @abstractmethod
    def emergency_stop(self) -> Optional[ExecutionReceipt]:
        raise NotImplementedError


class SimulatedHardwareInterface(HardwareInterface):
    """Executes commands virtually without touching physical motors."""

    def __init__(self) -> None:
        self.current_command: str = "STOP"
        self.current_speed: int = 150

    def dispatch(self, queued_command: QueuedCommand) -> ExecutionReceipt:
        if queued_command.command in {"MOVE_FORWARD", "MOVE_BACKWARD", "TURN_LEFT", "TURN_RIGHT", "STOP"}:
            self.current_command = queued_command.command
        if queued_command.command == "STOP":
            self.current_speed = 0
        elif queued_command.speed > 0:
            self.current_speed = queued_command.speed

        return ExecutionReceipt(
            command_id=queued_command.command_id,
            command=queued_command.command,
            status="SIMULATED",
            mode="SIMULATION",
            detail=f"Virtual robot executed {queued_command.command} (simulated, not physical hardware).",
        )

    def is_connected(self) -> bool:
        # Simulation never impersonates a real physical ESP32 connection
        return False

    def emergency_stop(self) -> ExecutionReceipt:
        self.current_command = "STOP"
        self.current_speed = 0
        return ExecutionReceipt(
            command_id="sim_estop",
            command="STOP",
            status="SIMULATED",
            mode="SIMULATION",
            detail="Virtual robot halted immediately (simulation mode).",
        )
