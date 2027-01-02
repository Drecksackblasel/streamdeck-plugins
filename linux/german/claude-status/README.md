# Claude Status für Linux

Zeigt, was [Claude Code](https://claude.com/claude-code) gerade tut: arbeitet, wartet, fertig. Kurz drücken holt das Fenster, Halten ist Diktat. Dazu gibt es Tasten für Erlauben, Ablehnen, Diktat und Verbrauch.

![Claude Status in allen Zuständen](../../../images/german/claude-status.png)

**Download:** [linux-german-claude-status.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-claude-status.zip). Ganz entpacken, im entpackten Ordner ein Terminal öffnen und das hier eingeben:

`python3 installieren.py`

Die Tasten stehen danach in OpenDeck in der Gruppe „Claude“.

**Braucht zusätzlich:** Claude Code, PyGObject und python-evdev. Das Fenster holen und diktieren geht nur mit KDE Plasma (Wayland), am besten in Konsole.

- **Erlauben und Ablehnen** gehen nur, wenn du Claude Code so startest: `~/.local/share/streamdeck-claude/programme/claude-huelle.py`. Das macht auch die Taste „Claude Code“ aus [claude-programs](../claude-programs).
- **Diktat** in anderen Sitzungen braucht Schreibrecht auf `/dev/uinput`. Viele haben es schon, zum Beispiel durch das Paket `steam-devices`.
- Die Einrichtung schaltet in Claude Code das Diktat ein, das beim Loslassen abschickt. Die alte Einstellungsdatei wird vorher gesichert.
