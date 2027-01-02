# Stream-Deck-Plugins für Linux

Eigene Tasten für das Elgato Stream Deck mit OpenDeck. *In English: [english](../english).*

![Ein Stream Deck mit Haustier, Wetter, Discord- und Medientasten, daneben das große Haustier](../../images/german/title.png)

## Das brauchst du

- [OpenDeck](https://github.com/nekename/OpenDeck#installation), installiert und einmal geöffnet
- Node.js ab Version 22 (`node --version` zeigt deine). Manche Systeme liefern eine ältere mit, dann gibt es eine neue bei [nodejs.org](https://nodejs.org).
- Python ab Version 3.11 (`python3 --version`)

**Ausprobiert** ist alles auf Arch Linux mit KDE Plasma 6 und Wayland. Haustiere, Medien, Wetter und Auslastung sind nicht auf KDE angewiesen, auf anderen Systemen aber nicht getestet. Auch OpenDeck als Flatpak ist nicht getestet.

## Einrichten

**Am einfachsten, mit Auswahl:**

1. [linux-german-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-choose.zip) laden und entpacken.
2. Im entpackten Ordner ein Terminal öffnen und `python3 installieren.py` eingeben.
3. Die Nummern eingeben, die du haben möchtest. Der Rest wird von selbst geladen und eingerichtet, OpenDeck startet dabei kurz neu.
4. Die neuen Tasten stehen in OpenDeck rechts in der Liste. Zieh sie aufs Deck.

**Oder einzeln:** Paket aus der Tabelle laden, ganz entpacken und darin ebenfalls `python3 installieren.py` eingeben.

| Ordner | Was es kann | Braucht zusätzlich | Download |
|---|---|---|---|
| [everything](everything) | Alles zusammen, mit neun fertigen Seiten | je nach Taste | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-everything.zip) |
| [pets](pets) | Haustiere, klein auf einer Taste oder groß über alle 15 | nichts | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-pets.zip) |
| [media](media) | Medientasten mit Titel, Cover und Zeit | PyGObject, Pillow | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-media.zip) |
| [soundboard](soundboard) | Soundboard | PyQt6, NumPy, `ffmpeg`, `yt-dlp` | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-soundboard.zip) |
| [discord](discord) | Discord-Tasten | Legcord mit Equicord | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-discord.zip) |
| [weather](weather) | Wetter | Internet | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-weather.zip) |
| [system-load](system-load) | Grafikkarte, Prozessor und Speicher | NVIDIA-Karte für die GPU-Werte | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-system-load.zip) |
| [claude-status](claude-status) | Was Claude Code gerade tut | Claude Code, PyGObject, python-evdev, KDE Plasma | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-claude-status.zip) |
| [claude-programs](claude-programs) | Fragen zum Bildschirm, Text verbessern, Anruf, Chat | Claude Code, KDE Plasma 6 und mehr | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-claude-programs.zip) |

## Hilfe

- **Es fehlt ein Programm:** Am Ende des Einrichtens steht, welches, meist gleich mit dem passenden Befehl. Noch einmal nachsehen: `python3 installieren.py --check`
- **Die Tasten bleiben leer:** Meist ist Node.js zu alt oder fehlt. Danach OpenDeck neu starten.
- **Kein `sudo` benutzen:** Das Einrichten braucht es nicht.
- **Aktualisieren:** Neues Paket laden und genauso einrichten. Deine Tasten bleiben, wie sie sind.
- **Entfernen:** In OpenDeck in den Einstellungen bei „Plugins“. Figuren und Programme liegen in `~/.local/share/streamdeck-claude`.
- **Immer noch ein Problem?** Schreib ein [Issue](https://github.com/Drecksackblasel/streamdeck-plugins/issues).
