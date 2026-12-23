# KHOFASH FREEFALL

A branded Flutter desktop launcher for the official FreeFall Windows preview.

## What it does

- Detects the official Windows client at `%ProgramFiles%\\Freefall\\bin\\freefall-windows.exe`.
- Downloads the official Windows MSI and verifies its SHA-256 against the upstream `SHA256SUMS` manifest before opening Windows Installer.
- Runs each submitted task through the official Windows client using `--mode dry-run --text`.
- Captures the client's standard output and error in the KHOFASH console.
- Stops the active client process tree when the user presses Stop.
- Does not bypass FreeFall onboarding, provider setup, consent, or upstream safety checks.

## Windows preview notes

Windows support is marked preview by the upstream project. Dry Run is explicitly selected for every request; this launcher does not enable live input. FreeFall may send screen frames and, when voice features are enabled, audio to the model provider selected during its setup. Read the upstream disclosure and consent prompt before using it. Do not submit passwords or sensitive information.

The upstream Windows client starts its own brain when launched from its installed `bin` directory. The launcher therefore invokes `freefall-windows.exe` directly rather than starting `freefall-brain.cmd` or trying to send task text over standard input.

## Local AI with Ollama (no API key or hosted credits)

The launcher can use a model served by Ollama on the same Windows PC:

1. Install Ollama for Windows from https://ollama.com/download/windows and start it.
2. Pull a vision-capable model in PowerShell, for example `ollama pull qwen2.5vl:3b`. Model size and speed depend on the PC; larger models need more memory.
3. Open KHOFASH FREEFALL, choose **محلي — Ollama**, refresh the model list, and select the installed model.
4. Submit a task. The launcher sets FreeFall's supported `FREEFALL_PROVIDER=ollama:<model>`, `FREEFALL_DECIDER=local`, and local Ollama endpoint for that process only. No OpenRouter key or credits are used in this mode.

Use a model that supports image input because FreeFall's screen agent sends screenshots to its selected planner. Ollama must remain running at `http://127.0.0.1:11434`. The OpenRouter option remains available and continues to use the key configured on the PC.

Local inference avoids sending screen frames to a hosted model provider, but the screen is still captured and processed by the local model. Review FreeFall's consent and privacy prompts before use.

## Build

Run from this folder on Windows with Flutter installed:

```powershell
flutter create --platforms=windows .
flutter pub get
dart format --output=none --set-exit-if-changed lib
flutter analyze --no-fatal-infos lib
flutter build windows --release
```

GitHub Actions builds and packages the Windows x64 release artifact automatically on pushes to the `khofash-freefall-launcher` branch.


## KHOFASH Brain Bridge (local foundation)

The launcher starts an authenticated HTTP bridge on `127.0.0.1:8765` on Windows. It binds to the loopback interface only; it is not exposed to the LAN or public internet. A fresh 256-bit random bearer token is generated for each app run and shown in the launcher UI. Treat it as a password.

Endpoints:

- `GET /status` — returns installation/session/provider/mode status, task state, and a UTC check timestamp.
- `GET /logs` — returns the latest 50 console lines and the current task state; output may contain screen/task context, so keep the bearer token private.
- `GET /result` — returns the latest bridge task ID, lifecycle state (`awaiting_user_consent`, `running`, `completed`, `failed`, or `cancelled`), status message, and latest 100 console lines. Poll this endpoint to collect a task result after the user approves or rejects it.
- `POST /task` — JSON body `{"task":"..."}`; accepts a task of 1–4000 characters only while the app is installed and idle. The launcher immediately displays its normal consent dialog; the task is not executed unless the user approves it.
- `POST /stop` — requests termination of the active FreeFall process tree; returns `409` with `no_active_session` when no session is running. This does not bypass the launcher's local Stop control or user consent for starting tasks.
- Every request must include `Authorization: Bearer <temporary-token>`.

Example PowerShell request (run locally on the same PC):

```powershell
$token = 'PASTE_THE_TEMPORARY_TOKEN_FROM_THE_APP'
Invoke-RestMethod -Uri 'http://127.0.0.1:8765/status' -Headers @{ Authorization = "Bearer $token" }
Invoke-RestMethod -Uri 'http://127.0.0.1:8765/logs' -Headers @{ Authorization = "Bearer $token" }
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8765/stop' -Headers @{ Authorization = "Bearer $token" }
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8765/task' -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body (@{ task = 'Open the project website and inspect the home page in preview mode' } | ConvertTo-Json)
```

This is a local integration interface, **not yet a direct connection to the current ChatGPT conversation**. ChatGPT cannot call a service bound only to the user's loopback address. A future remote relay or a separately configured API integration is required for that, and must be designed with explicit authentication, user consent, and safe result forwarding. Do not expose this local port directly to the internet or disable the loopback restriction.
