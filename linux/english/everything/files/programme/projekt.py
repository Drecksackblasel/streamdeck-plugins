#!/usr/bin/env python3
"""Asks for a project in ~/Claude (or creates one) and starts Claude Code there."""
import os, pwd, re, subprocess, sys
from pathlib import Path

BASE = Path.home() / "Claude"
WRAPPER = Path(__file__).resolve().parent / "claude-huelle.py"
TITLE = "Claude Code"


def dialog(*args):
    """Answer of the dialog, exits on cancel."""
    p = subprocess.run(["kdialog", "--title", TITLE, *args], stdout=subprocess.PIPE, text=True)
    if p.returncode:
        sys.exit(0)
    return p.stdout.strip()


def last_used(folder):
    # Projects last used with Claude Code first, otherwise the modification date counts.
    history = Path.home() / ".claude/projects" / re.sub(r"[^A-Za-z0-9]", "-", str(folder))
    return max((f.stat().st_mtime for f in history.glob("*.jsonl")), default=folder.stat().st_mtime)


def new_project():
    name = ""
    while True:
        name = dialog("--inputbox", "What should the new project be called?", name)
        if not name:
            error = "Please enter a name."
        elif name[0] in ".-" or name[-1] == "." or "/" in name or re.search(r"[\x00-\x1f\x7f]", name):
            error = "The name must not start with a dot or hyphen, end with a dot or contain a slash."
        elif (BASE / name).exists():
            error = f"“{name}” already exists."
        else:
            try:
                (BASE / name).mkdir(parents=True)
                return BASE / name
            except OSError:
                error = "The folder could not be created."
        subprocess.run(["kdialog", "--title", TITLE, "--sorry", error])


def main():
    projects = sorted((p for p in BASE.glob("*") if p.is_dir() and not p.name.startswith(".")), key=last_used, reverse=True)
    entries = ["new", "➕  New project …"]
    for i, p in enumerate(projects):
        entries += [str(i), p.name]
    choice = dialog("--geometry", "460x620", "--menu", "Which project would you like to open?",
                    *entries, "--default", projects[0].name if projects else "")
    folder = new_project() if choice == "new" else projects[int(choice)]
    # The wrapper lets the Stream Deck send keys to Claude (allow, deny, dictation). Afterwards a shell stays open.
    shell = pwd.getpwuid(os.getuid()).pw_shell or "/bin/bash"
    os.execvp("kstart", ["kstart", "--", "konsole", "--workdir", str(folder), "-e", "bash", "-c", '"$1"; exec "$2" -i', "claude", str(WRAPPER), shell])


if __name__ == "__main__":
    main()
