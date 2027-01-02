# Claude-Programme für Linux

Kleine Programme für deine Tasten:

![Die Tasten der Claude-Programme](../../../images/german/claude-programs.png)

- eine Frage zum Bildschirm stellen
- markierten Text verbessern oder erklären lassen, Antworten vorschlagen, übersetzen
- ein Anruf oder ein neuer Chat mit Claude
- Claude Code in einem deiner Projekte starten (Ordner in `~/Claude`)

**Download:** [linux-german-claude-programs.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-claude-programs.zip). Ganz entpacken, im entpackten Ordner ein Terminal öffnen und das hier eingeben:

`python3 installieren.py`

Das Programm zeigt danach zu jeder Taste einen Befehl. Lege in OpenDeck die Aktion „Run Command“ auf eine Taste und trage ihn bei „down“ ein. Passende Bilder liegen in `~/.local/share/streamdeck-claude/bilder`.

**Braucht zusätzlich:** KDE Plasma 6 (Wayland), [Claude Code](https://claude.com/claude-code), PyQt6, python-evdev, layer-shell-qt, Konsole, KDialog und Spectacle, für Anruf und Chat auch Chromium. Text einfügen braucht Schreibrecht auf `/dev/uinput`.
