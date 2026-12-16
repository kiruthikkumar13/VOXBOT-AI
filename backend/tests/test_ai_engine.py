"""Pure Python unit tests for VOXBOT AI engine and communication queue (runs with stdlib unittest or pytest)."""

import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from ai_engine import CommandMapper, CommandValidator, IntentClassifier, SafetyRules
from communication import CommandQueue, ESP32ProtocolAdapter, SimulatedHardwareInterface


class TestAIEngineAndSafety(unittest.TestCase):
    def setUp(self) -> None:
        self.safety = SafetyRules(max_duration_ms=5000, default_duration_ms=1000, confidence_threshold=0.65)
        self.classifier = IntentClassifier(confidence_threshold=0.65)
        self.mapper = CommandMapper(slow_speed=90, normal_speed=150, high_speed=220, speed_step=30)
        self.validator = CommandValidator(self.safety)

    def _run(self, text: str, speed: int = 150):
        c = self.classifier.classify(text)
        m = self.mapper.resolve(c.intent, current_speed=speed, is_emergency=c.is_emergency)
        v = self.validator.validate(c, m)
        return c, m, v

    def test_move_forward_variants(self):
        for phrase in ["Move forward", "Go forward", "Hey robot, please move forward.", "Drive straight", "Move ahead"]:
            c, _, v = self._run(phrase)
            self.assertEqual(c.intent, "MOVE_FORWARD", phrase)
            self.assertTrue(v.accepted, phrase)
            self.assertGreaterEqual(c.confidence, 0.75)

    def test_move_backward_variants(self):
        for phrase in ["Move backward", "Go backward", "Reverse", "Move back"]:
            c, _, v = self._run(phrase)
            self.assertEqual(c.intent, "MOVE_BACKWARD", phrase)
            self.assertTrue(v.accepted, phrase)

    def test_turn_left_variants(self):
        for phrase in ["Turn left", "Take a left", "Move towards left", "Go left"]:
            c, _, v = self._run(phrase)
            self.assertEqual(c.intent, "TURN_LEFT", phrase)
            self.assertTrue(v.accepted, phrase)

    def test_turn_right_variants(self):
        for phrase in ["Turn right", "Take a right", "Move towards right", "Go right"]:
            c, _, v = self._run(phrase)
            self.assertEqual(c.intent, "TURN_RIGHT", phrase)
            self.assertTrue(v.accepted, phrase)

    def test_stop_and_emergency_override(self):
        for phrase in ["Stop", "Stop the car", "Stop moving", "Halt", "Emergency stop", "Stop immediately"]:
            c, _, v = self._run(phrase)
            self.assertEqual(c.intent, "STOP", phrase)
            self.assertTrue(v.accepted, phrase)
            self.assertEqual(v.speed, 0)
            self.assertEqual(v.duration_ms, 0)

    def test_negated_commands_rejected(self):
        for phrase in ["Don't move forward", "Do not turn left", "Never reverse", "Cannot go fast"]:
            c, _, v = self._run(phrase)
            self.assertTrue(c.is_negated, phrase)
            self.assertFalse(v.accepted, phrase)
            self.assertEqual(v.command, "UNKNOWN")

    def test_speed_commands(self):
        _, _, v_slow = self._run("Move slowly")
        self.assertEqual(v_slow.command, "SLOW_SPEED")
        self.assertEqual(v_slow.speed, 90)

        _, _, v_norm = self._run("Maintain normal speed")
        self.assertEqual(v_norm.command, "NORMAL_SPEED")
        self.assertEqual(v_norm.speed, 150)

        _, _, v_fast = self._run("Move fast")
        self.assertEqual(v_fast.command, "HIGH_SPEED")
        self.assertEqual(v_fast.speed, 220)

        _, _, v_inc = self._run("Increase speed", speed=150)
        self.assertEqual(v_inc.command, "INCREASE_SPEED")
        self.assertEqual(v_inc.speed, 180)

        _, _, v_dec = self._run("Decrease speed", speed=150)
        self.assertEqual(v_dec.command, "DECREASE_SPEED")
        self.assertEqual(v_dec.speed, 120)

    def test_unsupported_and_ambiguous_rejected(self):
        c_unsup, _, v_unsup = self._run("Order pizza and play jazz music")
        self.assertFalse(v_unsup.accepted)
        self.assertEqual(c_unsup.intent, "UNKNOWN")

        c_conf, _, v_conf = self._run("Move forward and backward")
        self.assertTrue(c_conf.is_ambiguous)
        self.assertFalse(v_conf.accepted)

        c_lr, _, v_lr = self._run("Turn left and right")
        self.assertTrue(c_lr.is_ambiguous)
        self.assertFalse(v_lr.accepted)

    def test_invalid_speed_and_duration_blocked(self):
        ok, err = self.safety.validate_speed(300)
        self.assertFalse(ok)
        self.assertIsNotNone(err)

        ok_neg, _ = self.safety.validate_speed(-5)
        self.assertFalse(ok_neg)

        ok_dur, capped, _ = self.safety.validate_duration("MOVE_FORWARD", 15000)
        self.assertFalse(ok_dur)
        self.assertEqual(capped, 5000)

    def test_queue_dedup_expiry_and_stop_override(self):
        q = CommandQueue(expiry_ms=2000)
        first = q.enqueue("MOVE_FORWARD", 150, 1000, command_id="cmd_dup_1")
        self.assertIsNotNone(first)
        dup = q.enqueue("MOVE_FORWARD", 150, 1000, command_id="cmd_dup_1")
        self.assertIsNone(dup)

        # Enqueue another movement, then emergency stop must clear queue
        q.enqueue("TURN_LEFT", 150, 800, command_id="cmd_turn_1")
        stop_item = q.enqueue("STOP", 0, 0, is_emergency=True, command_id="cmd_estop_1")
        self.assertIsNotNone(stop_item)
        self.assertEqual(q.pending_count(), 1)
        popped = q.pop_next_for_hardware()
        self.assertEqual(popped.command, "STOP")

        # Duplicate acknowledgment prevented
        self.assertIsNotNone(q.acknowledge("cmd_estop_1", "EXECUTED"))
        self.assertIsNone(q.acknowledge("cmd_estop_1", "EXECUTED"))

        # Expired command purged
        exp_item = q.enqueue("MOVE_BACKWARD", 120, 800, command_id="cmd_old_1", expiry_ms=100)
        exp_item.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        self.assertIsNone(q.pop_next_for_hardware())

    def test_esp32_disconnect_auto_stop_and_simulation_honesty(self):
        sim = SimulatedHardwareInterface()
        self.assertFalse(sim.is_connected())

        q = CommandQueue(expiry_ms=5000)
        adapter = ESP32ProtocolAdapter(q, heartbeat_timeout_seconds=3)
        adapter.record_heartbeat("192.168.1.45")
        self.assertTrue(adapter.is_connected())

        # Simulate elapsed timeout past 3s
        adapter.last_heartbeat = datetime.now(timezone.utc) - timedelta(seconds=10)
        self.assertTrue(adapter.check_connection_loss())
        stop_cmd = q.pop_next_for_hardware()
        self.assertIsNotNone(stop_cmd)
        self.assertEqual(stop_cmd.command, "STOP")
        self.assertTrue(stop_cmd.is_emergency)


if __name__ == "__main__":
    unittest.main()
