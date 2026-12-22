#!/usr/bin/env python3
"""Apply the KHOFASH consent bridge to the pinned FreeFall Windows client.

Drive input remains disabled unless the KHOFASH desktop UI explicitly sets
KHOFASH_DRIVE_CONSENT=1 after showing its consent dialog. Sensitive commands
still use the upstream ConfirmPolicy::Deny policy in this headless client.
"""
from pathlib import Path
import sys

root = Path(sys.argv[1])
path = root / "clients" / "core" / "src" / "runner.rs"
source = path.read_text(encoding="utf-8")

old = """    if a.mode == Mode::Drive {
        return Err("drive mode needs the app's consent flow, which this headless client does not have".into());
    }"""
new = """    if a.mode == Mode::Drive
        && std::env::var("KHOFASH_DRIVE_CONSENT").as_deref() != Ok("1")
    {
        return Err("drive mode requires explicit approval in the KHOFASH desktop consent dialog".into());
    }"""
if old not in source:
    raise SystemExit("Expected upstream Drive refusal was not found; pinned source may have changed.")
source = source.replace(old, new, 1)

old = """    cfg.mode = a.mode;
    if let Some(name) = &a.private {"""
new = """    cfg.mode = a.mode;
    // This is set only by the KHOFASH launcher after its explicit consent dialog.
    // Keep ConfirmPolicy::Deny: upstream safety confirmations are never auto-approved.
    cfg.drive_consent = a.mode == Mode::Drive
        && std::env::var("KHOFASH_DRIVE_CONSENT").as_deref() == Ok("1");
    if let Some(name) = &a.private {"""
if old not in source:
    raise SystemExit("Could not find ClientConfig mode assignment.")
source = source.replace(old, new, 1)
path.write_text(source, encoding="utf-8", newline="\n")
print("Patched FreeFall: Drive requires KHOFASH_DRIVE_CONSENT=1; safety confirmations remain denied.")
