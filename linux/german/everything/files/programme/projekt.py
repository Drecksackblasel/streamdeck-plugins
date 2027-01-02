#!/usr/bin/env python3
"""Fragt nach einem Projekt in ~/Claude (oder legt eins an) und startet dort Claude Code."""
import os, pwd, re, subprocess, sys
from pathlib import Path

BASE = Path.home() / "Claude"
WRAPPER = Path(__file__).resolve().parent / "claude-huelle.py"
TITLE = "Claude Code"


def dialog(*args):
    """Antwort des Dialogs, Ende bei Abbrechen."""
    p = subprocess.run(["kdialog", "--title", TITLE, *args], stdout=subprocess.PIPE, text=True)
    if p.returncode:
        sys.exit(0)
    return p.stdout.strip()


def last_used(folder):
    # Zuletzt mit Claude Code benutzte Projekte zuerst, sonst zählt das Änderungsdatum.
    history = Path.home() / ".claude/projects" / re.sub(r"[^A-Za-z0-9]", "-", str(folder))
    return max((f.stat().st_mtime for f in history.glob("*.jsonl")), default=folder.stat().st_mtime)


def new_project():
    name = ""
    while True:
        name = dialog("--inputbox", "Wie soll das neue Projekt heißen?", name)
        if not name:
            error = "Bitte gib einen Namen ein."
        elif name[0] in ".-" or name[-1] == "." or "/" in name or re.search(r"[\x00-\x1f\x7f]", name):
            error = "Der Name darf nicht mit Punkt oder Minus beginnen, nicht mit Punkt enden und keinen Schrägstrich enthalten."
        elif (BASE / name).exists():
            error = f"„{name}“ gibt es schon."
        else:
            try:
                (BASE / name).mkdir(parents=True)
                return BASE / name
            except OSError:
                error = "Der Ordner ließ sich nicht anlegen."
        subprocess.run(["kdialog", "--title", TITLE, "--sorry", error])


def main():
    projects = sorted((p for p in BASE.glob("*") if p.is_dir() and not p.name.startswith(".")), key=last_used, reverse=True)
    entries = ["new", "➕  Neues Projekt …"]
    for i, p in enumerate(projects):
        entries += [str(i), p.name]
    choice = dialog("--geometry", "460x620", "--menu", "Welches Projekt möchtest du öffnen?",
                    *entries, "--default", projects[0].name if projects else "")
    folder = new_project() if choice == "new" else projects[int(choice)]
    # Die Hülle lässt das Stream Deck Tasten an Claude schicken (Erlauben, Ablehnen, Diktat). Danach bleibt eine Shell offen.
    shell = pwd.getpwuid(os.getuid()).pw_shell or "/bin/bash"
    os.execvp("kstart", ["kstart", "--", "konsole", "--workdir", str(folder), "-e", "bash", "-c", '"$1"; exec "$2" -i', "claude", str(WRAPPER), shell])


if __name__ == "__main__":
    main()
