"""Custom constant-time API key authentication for ESP32 <-> Backend routes."""

import hmac
import secrets
from typing import Optional

from fastapi import Header, HTTPException, status

from ..config import get_settings


def generate_api_key(prefix: str = "VOXBOT") -> str:
    """Generate a cryptographically random API key in VOXBOT_<32 hex chars> format."""
    return f"{prefix}_{secrets.token_hex(16)}"


def verify_api_key_value(provided_key: Optional[str], expected_key: Optional[str]) -> bool:
    """Constant-time comparison to prevent timing side-channel attacks."""
    if not expected_key or not provided_key:
        return False
    return hmac.compare_digest(provided_key.strip(), expected_key.strip())


def verify_api_key(x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")) -> str:
    """FastAPI dependency protecting all hardware communication endpoints."""
    settings = get_settings()
    if not settings.api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Backend VOXBOT_API_KEY is not configured. Run scripts/generate_api_key.py and update .env.",
        )
    if not x_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-API-Key header.",
        )
    if not verify_api_key_value(x_api_key, settings.api_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key.",
        )
    return "authenticated"
