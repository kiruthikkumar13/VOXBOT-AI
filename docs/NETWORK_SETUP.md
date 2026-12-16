# Local Network Setup (Windows + ESP32)

## 1. Find Your Laptop's IPv4 Address on Windows

Open Command Prompt or PowerShell and run:

```cmd
ipconfig
```

Look under **Wireless LAN adapter Wi-Fi** for `IPv4 Address`, for example:

```text
IPv4 Address. . . . . . . . . . . : 192.168.1.42
```

Use `http://192.168.1.42:8000` in `esp32/esp32_config.h`. **Do not** use `localhost` or `127.0.0.1`, because on the ESP32 `localhost` points to the ESP32 itself.

## 2. Start Backend Bound to All Interfaces (`0.0.0.0`)

```cmd
cd backend
venv\Scripts\activate
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Or simply run:

```cmd
python scripts/start_backend.py
```

## 3. Allow Port 8000 Through Windows Firewall

If the ESP32 times out connecting to the laptop, allow inbound TCP traffic on port `8000` for your **Private** Wi-Fi profile:

```powershell
New-NetFirewallRule -DisplayName "VOXBOT AI Backend 8000" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Private
```

## 4. Quick Verification From Another Device

Open `http://<LAPTOP_IPV4>:8000/health` in a phone browser connected to the same Wi-Fi network. You should see JSON with `"status": "ok"`.
