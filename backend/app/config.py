"""Environment-driven configuration for VOXBOT AI backend."""

import os
from functools import lru_cache
from typing import List

from dotenv import load_dotenv

load_dotenv()


class Settings:
    """Typed application settings loaded from environment variables."""

    def __init__(self) -> None:
        self.app_name: str = "VOXBOT AI"
        self.version: str = "1.0.0"

        # Secret shared only between backend .env and ESP32 firmware
        self.api_key: str = os.getenv("VOXBOT_API_KEY", "").strip()

        self.backend_host: str = os.getenv("BACKEND_HOST", "0.0.0.0")
        self.backend_port: int = int(os.getenv("BACKEND_PORT", "8000"))

        self.simulation_mode: bool = os.getenv("SIMULATION_MODE", "true").lower() in {
            "1",
            "true",
            "yes",
            "on",
        }
        self.default_speed: int = int(os.getenv("DEFAULT_SPEED", "150"))
        self.slow_speed: int = int(os.getenv("SLOW_SPEED", "90"))
        self.normal_speed: int = int(os.getenv("NORMAL_SPEED", "150"))
        self.high_speed: int = int(os.getenv("HIGH_SPEED", "220"))
        self.speed_step: int = int(os.getenv("SPEED_STEP", "30"))
        self.default_duration_ms: int = int(os.getenv("DEFAULT_DURATION_MS", "1000"))
        self.max_duration_ms: int = int(os.getenv("MAX_DURATION_MS", "5000"))
        self.command_expiry_ms: int = int(os.getenv("COMMAND_EXPIRY_MS", "5000"))
        self.heartbeat_timeout_seconds: int = int(os.getenv("HEARTBEAT_TIMEOUT_SECONDS", "10"))
        self.confidence_threshold: float = float(os.getenv("CONFIDENCE_THRESHOLD", "0.65"))

        raw_origins = os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000",
        )
        self.cors_origins: List[str] = [
            origin.strip() for origin in raw_origins.split(",") if origin.strip()
        ]

        self.database_url: str = os.getenv("DATABASE_URL", "sqlite:///./voxbot.db")
        self.vosk_model_path: str = os.getenv("VOSK_MODEL_PATH", "")


@lru_cache()
def get_settings() -> Settings:
    return Settings()
