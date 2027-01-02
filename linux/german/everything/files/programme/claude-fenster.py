#!/usr/bin/env python3
"""Schalter: claude-fenster.py anruf|chat öffnet einen Sprachanruf oder einen neuen Chat mit Claude im kleinen Fenster, nochmal schließt es.
Jedes hat ein eigenes Browserprofil, damit Anruf und Chat unabhängig voneinander laufen."""
import fcntl, os, shutil, subprocess, sys
from pathlib import Path


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("anruf", "chat"):
        sys.exit("claude-fenster.py anruf|chat")
    name = f"claude-{sys.argv[1]}"
    browser = shutil.which("chromium") or shutil.which("chromium-browser")
    if not browser:
        sys.exit("Chromium fehlt")
    with open(Path(os.environ.get("XDG_RUNTIME_DIR") or "/tmp") / f"{name}.lock", "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return
        if subprocess.run(["systemctl", "--user", "--quiet", "is-active", f"{name}.service"]).returncode == 0:
            subprocess.run(["systemctl", "--user", "stop", f"{name}.service"])
            return
        data = Path.home() / ".local/share" / name
        data.mkdir(parents=True, exist_ok=True)
        data.chmod(0o700)
        extra = []
        if name == "claude-anruf":
            extra = ["--autoplay-policy=no-user-gesture-required", f"--load-extension={Path(__file__).resolve().parent / 'erweiterung'}"]
        subprocess.run(["systemd-run", "--user", "--quiet", "--collect", f"--unit={name}", "-p", "KillMode=mixed", "-p", "TimeoutStopSec=5",
                        browser, f"--user-data-dir={data}", f"--class={name}", "--no-first-run", "--no-default-browser-check",
                        "--disable-background-mode", *extra, "--window-size=480,760", "--app=https://claude.ai/new"])


if __name__ == "__main__":
    main()
