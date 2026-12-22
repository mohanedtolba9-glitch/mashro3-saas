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
