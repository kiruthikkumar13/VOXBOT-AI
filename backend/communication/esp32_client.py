"""ESP32 HTTP polling adapter tracking real heartbeats and hardware execution state."""

from datetime import datetime, timezone
from typing import Optional

from .command_queue import CommandQueue, QueuedCommand
from .hardware_interface import ExecutionReceipt, HardwareInterface


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ESP32ProtocolAdapter(HardwareInterface):
    """Manages polling, heartbeat timeouts, and command acknowledgments for ESP32."""

    def __init__(self, command_queue: CommandQueue, heartbeat_timeout_seconds: int = 10) -> None:
        self.command_queue = command_queue
        self.heartbeat_timeout_seconds = max(3, heartbeat_timeout_seconds)
        self.last_heartbeat: Optional[datetime] = None
        self.last_ack_at: Optional[datetime] = None
        self.last_ack_command_id: Optional[str] = None
        self.last_ack_status: Optional[str] = None
        self.esp32_ip: Optional[str] = None
        self.auto_stopped_on_loss: bool = False

    def record_heartbeat(self, client_ip: Optional[str] = None) -> None:
        self.last_heartbeat = _utc_now()
        self.auto_stopped_on_loss = False
        if client_ip:
            self.esp32_ip = client_ip

    def is_connected(self) -> bool:
        if self.last_heartbeat is None:
            return False
        elapsed = (_utc_now() - self.last_heartbeat).total_seconds()
        return elapsed <= self.heartbeat_timeout_seconds

    def check_connection_loss(self) -> bool:
        """Return True the moment a previously connected ESP32 drops past timeout."""
        if self.last_heartbeat is None:
            return False
        if not self.is_connected() and not self.auto_stopped_on_loss:
            self.auto_stopped_on_loss = True
            self.command_queue.clear_pending()
            self.command_queue.enqueue(
                command="STOP",
                speed=0,
                duration_ms=0,
                mode="HARDWARE",
                is_emergency=True,
            )
            return True
        return False

    def dispatch(self, queued_command: QueuedCommand) -> ExecutionReceipt:
        return ExecutionReceipt(
            command_id=queued_command.command_id,
            command=queued_command.command,
            status="QUEUED",
            mode="HARDWARE",
            detail="Command queued for ESP32 HTTP polling.",
        )

    def emergency_stop(self) -> ExecutionReceipt:
        item = self.command_queue.enqueue(
            command="STOP",
            speed=0,
            duration_ms=0,
            mode="HARDWARE",
            is_emergency=True,
        )
        return ExecutionReceipt(
            command_id=item.command_id if item else "estop_override",
            command="STOP",
            status="QUEUED",
            mode="HARDWARE",
            detail="Emergency STOP queued with highest priority, clearing pending commands.",
        )

    def record_acknowledgment(self, command_id: str, status: str) -> Optional[QueuedCommand]:
        item = self.command_queue.acknowledge(command_id, status)
        if item is not None:
            self.last_ack_at = _utc_now()
            self.last_ack_command_id = command_id
            self.last_ack_status = status
        return item
