# Claude-Programme für Linux

Kleine Programme für deine Tasten:

![Die Tasten der Claude-Programme](../../../images/german/claude-programs.png)

- eine Frage zum Bildschirm stellen
- markierten Text verbessern oder erklären lassen, Antworten vorschlagen, übersetzen
- ein Anruf oder ein neuer Chat mit Claude
- Claude Code in einem deiner Projekte starten (Ordner in `~/Claude`)

**Braucht zusätzlich:** KDE Plasma 6 (Wayland), [Claude Code](https://claude.com/claude-code), PyQt6, python-evdev, layer-shell-qt, Konsole, KDialog und Spectacle, für Anruf und Chat auch Chromium. Text einfügen braucht Schreibrecht auf `/dev/uinput`.

## Einrichten

1. [linux-german-claude-programs.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-claude-programs.zip) laden und ganz entpacken.
2. Im entpackten Ordner ein Terminal öffnen und `python3 installieren.py` eingeben.
3. Das Programm zeigt danach zu jeder Taste einen Befehl. In OpenDeck die Aktion „Run Command“ auf eine Taste ziehen und ihn bei „down“ eintragen. Passende Bilder liegen in `~/.local/share/streamdeck-claude/bilder`.

Klappt etwas nicht? Siehe [Hilfe](../README.md#hilfe).
