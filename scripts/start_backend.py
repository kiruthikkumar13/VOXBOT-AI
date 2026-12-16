"""Launch the VOXBOT AI FastAPI backend accessible across the local Wi-Fi network."""

import os
import socket
import subprocess
import sys
from pathlib import Path


def detect_lan_ipv4() -> str:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    backend_dir = root / "backend"
    host = os.getenv("BACKEND_HOST", "0.0.0.0")
    port = os.getenv("BACKEND_PORT", "8000")
    lan_ip = detect_lan_ipv4()

    print("Starting VOXBOT AI FastAPI Backend...")
    print(f"  Local URL : http://127.0.0.1:{port}")
    print(f"  LAN / ESP32: http://{lan_ip}:{port}")
    print(f"  API Docs  : http://127.0.0.1:{port}/docs")

    cmd = [
        sys.executable,
        "-m",
        "uvicorn",
        "app.main:app",
        "--host",
        host,
        "--port",
        port,
        "--reload",
    ]
    raise SystemExit(subprocess.call(cmd, cwd=str(backend_dir)))


if __name__ == "__main__":
    main()
