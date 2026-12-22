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
