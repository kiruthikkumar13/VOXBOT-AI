"""Optional fully-offline speech recognition adapter using Vosk.

This module requires NO internet connection and NO paid API keys.
To enable offline microphone recognition on Windows/Linux:
    1. pip install vosk sounddevice
    2. Download a free Vosk English model (e.g., vosk-model-small-en-us-0.15)
       from https://alphacephei.com/vosk/models
    3. Place it under models/vosk-model-small-en-us-0.15
    4. Set VOSK_MODEL_PATH in backend/.env
"""

import json
import os
from pathlib import Path
from typing import Optional


class VoskOfflineRecognizer:
    """Modular local STT provider compatible with VOXBOT's text pipeline."""

    def __init__(self, model_path: Optional[str] = None, sample_rate: int = 16000) -> None:
        self.model_path = model_path or os.getenv("VOSK_MODEL_PATH", "")
        self.sample_rate = sample_rate
        self._model = None

    def is_available(self) -> bool:
        if not self.model_path or not Path(self.model_path).is_dir():
            return False
        try:
            import vosk  # noqa: F401
            return True
        except ImportError:
            return False

    def load(self) -> None:
        if not self.model_path:
            raise RuntimeError("VOSK_MODEL_PATH is not configured.")
        if not Path(self.model_path).is_dir():
            raise FileNotFoundError(f"Vosk model directory not found: {self.model_path}")
        import vosk

        vosk.SetLogLevel(-1)
        self._model = vosk.Model(self.model_path)

    def transcribe_pcm16(self, pcm_bytes: bytes) -> str:
        """Transcribe raw 16-bit mono PCM audio bytes into lowercase text."""
        if self._model is None:
            self.load()
        import vosk

        recognizer = vosk.KaldiRecognizer(self._model, self.sample_rate)
        recognizer.AcceptWaveform(pcm_bytes)
        result = json.loads(recognizer.FinalResult())
        return str(result.get("text", "")).strip()
