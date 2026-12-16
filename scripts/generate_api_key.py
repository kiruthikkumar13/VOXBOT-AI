"""Generate a cryptographically secure VOXBOT API key without hardcoding secrets."""

import secrets
import sys
from pathlib import Path


def generate_key() -> str:
    return f"VOXBOT_{secrets.token_hex(16)}"


def write_env_key(env_path: Path, key: str) -> None:
    if not env_path.exists():
        example_path = env_path.with_name(".env.example")
        if example_path.exists():
            content = example_path.read_text(encoding="utf-8")
        else:
            content = "VOXBOT_API_KEY=\n"
    else:
        content = env_path.read_text(encoding="utf-8")

    lines = content.splitlines()
    updated = False
    new_lines = []
    for line in lines:
        if line.startswith("VOXBOT_API_KEY="):
            new_lines.append(f"VOXBOT_API_KEY={key}")
            updated = True
        else:
            new_lines.append(line)
    if not updated:
        new_lines.append(f"VOXBOT_API_KEY={key}")

    env_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")


def main() -> None:
    key = generate_key()
    write_flag = "--write-env" in sys.argv

    if write_flag:
        backend_env = Path(__file__).resolve().parent.parent / "backend" / ".env"
        write_env_key(backend_env, key)
        print(f"Updated {backend_env} with a new randomly generated VOXBOT_API_KEY.")
        print("Share the key privately with the ESP32 hardware developer (never commit .env to Git).")
    else:
        print("Generated VOXBOT API Key (store securely in backend/.env and esp32/esp32_config.h):")
        print(key)
        print("\nTip: Run with --write-env to automatically write it into backend/.env.")


if __name__ == "__main__":
    main()
