"""Thread-safe priority command queue with expiration, deduplication, and STOP override."""

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Deque, Dict, List, Optional, Set
from uuid import uuid4


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class QueuedCommand:
    """Single hardware command waiting for ESP32 polling or simulated execution."""

    command_id: str
    command: str
    speed: int
    duration_ms: int
    created_at: datetime
    expires_at: datetime
    is_emergency: bool = False
    mode: str = "SIMULATION"
    dispatched: bool = False
    acknowledged: bool = False
    ack_status: Optional[str] = None
    metadata: Dict[str, object] = field(default_factory=dict)

    def is_expired(self, now: Optional[datetime] = None) -> bool:
        current = now or utc_now()
        return current >= self.expires_at

    def to_esp32_payload(self) -> Dict[str, object]:
        return {
            "command_id": self.command_id,
            "command": self.command,
            "speed": self.speed,
            "duration_ms": self.duration_ms,
        }


class CommandQueue:
    """Manages pending commands for ESP32 HTTP polling with strict safety guarantees."""

    def __init__(self, expiry_ms: int = 5000, max_seen_ids: int = 500) -> None:
        self._lock = Lock()
        self._queue: Deque[QueuedCommand] = deque()
        self._in_flight: Dict[str, QueuedCommand] = {}
        self._acknowledged_ids: Set[str] = set()
        self._seen_ids: Deque[str] = deque(maxlen=max_seen_ids)
        self._expiry_ms = max(1000, expiry_ms)
        self._sequence = 0

    def _next_command_id(self) -> str:
        self._sequence += 1
        return f"cmd_{self._sequence:04d}_{uuid4().hex[:6]}"

    def _purge_expired_locked(self, now: Optional[datetime] = None) -> List[QueuedCommand]:
        current = now or utc_now()
        expired: List[QueuedCommand] = []
        kept: Deque[QueuedCommand] = deque()
        while self._queue:
            item = self._queue.popleft()
            if not item.is_emergency and item.is_expired(current):
                expired.append(item)
            else:
                kept.append(item)
        self._queue = kept
        return expired

    def enqueue(
        self,
        command: str,
        speed: int,
        duration_ms: int,
        mode: str = "SIMULATION",
        is_emergency: bool = False,
        command_id: Optional[str] = None,
        expiry_ms: Optional[int] = None,
    ) -> Optional[QueuedCommand]:
        """Insert a validated command. Returns None if duplicate command_id is supplied."""
        with self._lock:
            self._purge_expired_locked()
            cid = command_id or self._next_command_id()

            if cid in self._seen_ids or cid in self._in_flight or cid in self._acknowledged_ids:
                return None

            now = utc_now()
            ttl = expiry_ms if expiry_ms is not None else self._expiry_ms
            # STOP commands live longer so a reconnecting robot still sees them
            if command == "STOP" or is_emergency:
                ttl = max(ttl, 30000)

            item = QueuedCommand(
                command_id=cid,
                command=command,
                speed=0 if command == "STOP" else speed,
                duration_ms=0 if command == "STOP" else duration_ms,
                created_at=now,
                expires_at=now + timedelta(milliseconds=ttl),
                is_emergency=is_emergency,
                mode=mode,
            )

            self._seen_ids.append(cid)

            # STOP / Emergency STOP immediately purges all pending movement commands
            if command == "STOP" or is_emergency:
                self._queue.clear()
                self._queue.appendleft(item)
            else:
                self._queue.append(item)

            return item

    def pop_next_for_hardware(self) -> Optional[QueuedCommand]:
        """Return next non-expired command for ESP32 polling and mark it in-flight."""
        with self._lock:
            self._purge_expired_locked()
            if not self._queue:
                return None
            item = self._queue.popleft()
            item.dispatched = True
            self._in_flight[item.command_id] = item
            return item

    def acknowledge(self, command_id: str, status: str) -> Optional[QueuedCommand]:
        """Confirm execution of an in-flight command. Prevents duplicate acknowledgment."""
        with self._lock:
            if command_id in self._acknowledged_ids:
                return None
            item = self._in_flight.pop(command_id, None)
            if item is None:
                return None
            item.acknowledged = True
            item.ack_status = status
            self._acknowledged_ids.add(command_id)
            return item

    def pending_count(self) -> int:
        with self._lock:
            self._purge_expired_locked()
            return len(self._queue)

    def clear_pending(self) -> int:
        with self._lock:
            count = len(self._queue)
            self._queue.clear()
            return count

    def get_expired_and_purge(self) -> List[QueuedCommand]:
        with self._lock:
            return self._purge_expired_locked()

    def is_duplicate(self, command_id: str) -> bool:
        with self._lock:
            return (
                command_id in self._seen_ids
                or command_id in self._in_flight
                or command_id in self._acknowledged_ids
            )
