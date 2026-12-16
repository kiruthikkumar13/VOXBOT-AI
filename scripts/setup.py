"""Initial setup script for VOXBOT AI local environment (Windows/Linux/macOS)."""

import shutil
import socket
import sys
from pathlib import Path

from generate_api_key import generate_key, write_env_key


def detect_lan_ipv4() -> str:
    """Best-effort detection of the active local Wi-Fi IPv4 address."""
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
    backend_env = root / "backend" / ".env"
    backend_env_example = root / "backend" / ".env.example"
    esp32_cfg = root / "esp32" / "esp32_config.h"
    esp32_cfg_example = root / "esp32" / "esp32_config.example.h"

    print("=== VOXBOT AI Local Setup ===")

    if not backend_env.exists() and backend_env_example.exists():
        shutil.copy(backend_env_example, backend_env)
        key = generate_key()
        write_env_key(backend_env, key)
        print(f"[OK] Created {backend_env} with a new unique VOXBOT_API_KEY.")
        print("     Copy this value securely to your ESP32 config header.")
    else:
        print(f"[SKIP] {backend_env} already exists (preserved existing key).")

    if not esp32_cfg.exists() and esp32_cfg_example.exists():
        shutil.copy(esp32_cfg_example, esp32_cfg)
        print(f"[OK] Created {esp32_cfg} template (remember: gitignored!).")

    lan_ip = detect_lan_ipv4()
    print(f"\nDetected local IPv4 address: {lan_ip}")
    print(f"ESP32 Backend URL: http://{lan_ip}:8000")
    print("\nNext steps:")
    print("  1. cd backend && python -m venv venv && venv\\Scripts\\activate")
    print("  2. pip install -r requirements.txt")
    print("  3. python ../scripts/start_backend.py")
    print("  4. Verify ESP32 config uses the exact same IPv4 and VOXBOT_API_KEY.")
    sys.exit(0)


if __name__ == "__main__":
    main()
