# KHOFASH FREEFALL

A small Flutter desktop launcher for the official FreeFall Windows preview.

- Detects the official Windows installation.
- Downloads the official MSI and verifies it against the upstream SHA256SUMS manifest before opening Windows Installer.
- Starts the official FreeFall console and sends task text through standard input.
- Does not bypass upstream onboarding, consent, or safety behavior.

## Windows preview limitations

The upstream Windows client is marked preview. Its default mode is **dry-run**: it previews planned actions but does not click or type. FreeFall may send screen frames and voice to the model provider selected during onboarding. Review its disclosure and consent screen before using it. Do not submit passwords or sensitive data.

## Build

```powershell
flutter create --platforms=windows .
flutter pub get
flutter analyze
flutter build windows --release
```
