"""VOXBOT AI FastAPI application entry point."""

import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Ensure sibling modules (ai_engine, communication) are importable when run from backend/
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from .api.routes import router  # noqa: E402
from .config import get_settings  # noqa: E402
from .database import init_db  # noqa: E402
from .services.robot_service import RobotService  # noqa: E402


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    settings = get_settings()
    app.state.robot_service = RobotService(settings)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="VOXBOT AI Backend",
        description="Local zero-AI voice command engine, safety validator, and ESP32 Wi-Fi communication API.",
        version=settings.version,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-API-Key"],
    )

    app.include_router(router)
    return app


app = create_app()
