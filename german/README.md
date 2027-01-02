# Stream-Deck-Plugins auf Deutsch

Eigene Tasten für das Elgato Stream Deck unter Windows. *In English: [english](../english).*

![Ein Stream Deck mit Haustier, Wetter, Discord- und Medientasten, daneben das große Haustier](../images/german/title.png)

## Das brauchst du

- Windows 10 oder 11 mit 64 Bit
- die [Stream-Deck-Software](https://www.elgato.com/downloads) ab Version 7.1, einmal gestartet
- ein Stream Deck. Gebaut ist alles für das MK.2 mit 15 Tasten, das fertige Profil und die Cover-Seite brauchen diese 15. Einzelne Tasten sollten auch auf anderen Modellen gehen, das ist aber nicht geprüft.

## Einrichten

**Am einfachsten, mit Auswahl zum Ankreuzen:**

1. [german-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-choose.zip) laden und entpacken.
2. `Auswahl.cmd` doppelklicken und ankreuzen, was du haben möchtest. Der Rest wird von selbst geladen und eingerichtet.
3. Die neuen Tasten stehen in der Stream-Deck-Software rechts in der Liste. Zieh sie aufs Deck.

**Oder einzeln:** Paket aus der Tabelle laden, ganz entpacken und `Installieren.cmd` doppelklicken.

| Ordner | Was es kann | Braucht zusätzlich | Download |
|---|---|---|---|
| [everything](everything) | Alles zusammen: alle Tasten, alle zwölf gemalten Figuren und das fertige Profil mit neun Seiten (rund 640 MB) | je nach Taste | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-everything.zip) |
| [pets](pets) | Haustiere: ein Tier, das auf deinen PC reagiert, klein auf einer Taste oder groß über alle 15. Klein und gepixelt, zwölf gemalte Figuren lädst du einzeln dazu | nichts | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pets.zip) |
| [media](media) | Medientasten: Zurück, Play/Pause und Weiter mit Titel, Cover und Zeit, für Spotify, YouTube und andere | nichts | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-media.zip) |
| [soundboard](soundboard) | Sounds per Link oder Datei aufs Deck legen, zuschneiden, mehrere gleichzeitig abspielen | `yt-dlp` und `ffmpeg` | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-soundboard.zip) |
| [discord](discord) | Mikro, stumm, Sprachnachricht, Stammkanal, Status, Freunde online | Legcord mit Equicord | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-discord.zip) |
| [weather](weather) | Wetter: Temperatur und Regen der nächsten Stunden | Internet | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-weather.zip) |
| [system-load](system-load) | Auslastung: Grafikkarte, Prozessor, Speicher, Temperatur, Strom | NVIDIA-Karte für die GPU-Werte | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-system-load.zip) |
| [claude-status](claude-status) | Zeigt, was Claude Code gerade tut, holt das Fenster, Diktat per Halten | Claude Code | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-claude-status.zip) |
| [claude-programs](claude-programs) | Frage zum Bildschirm, Texte verbessern, Antworten vorschlagen, Anruf, Chat | Claude Code, Edge | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-claude-programs.zip) |

## Hilfe

- **Windows warnt vor der Datei:** Das ist bei heruntergeladenen Skripten normal. Auf „Weitere Informationen“ und „Trotzdem ausführen“ klicken, oder auf „Ausführen“. Du kannst vorher in alles hineinschauen: In jedem Ordner hier liegen dieselben lesbaren Dateien wie im Download.
- **„Nicht geklappt“:** Der Grund steht darüber. Meist fehlt ein Programm aus der Spalte „Braucht zusätzlich“. Installieren und `Installieren.cmd` noch einmal starten.
- **Eine Datei fehlt:** Das ZIP zuerst ganz entpacken, nicht direkt darin doppelklicken.
- **Aktualisieren:** Neues Paket laden und genauso einrichten. Deine Tasten bleiben, wie sie sind.
- **Entfernen:** In der Stream-Deck-Software unter den Einstellungen bei „Plugins“. Figuren liegen in `%LOCALAPPDATA%\StreamDeck-Claude\tiere`, die Claude-Programme in `C:\ProgramData\StreamDeck-Claude`.
- **Deutsch und Englisch:** Beide Fassungen haben dieselben Kennungen. Die eine ersetzt beim Einrichten die andere, deine Einstellungen bleiben.
- **Immer noch ein Problem?** Schreib ein [Issue](https://github.com/Drecksackblasel/streamdeck-plugins/issues).

## Selbst etwas ändern

Der Code jeder Taste liegt in ihrem Ordner unter `files`. Er ist reines JavaScript ohne zusätzliche Pakete, die Windows-Helfer sind C# und PowerShell. Tests mit nachgebauter Stream-Deck-Software liegen unter [everything/tests](everything/tests). Wie man sie aufruft, steht oben in jeder Datei, mit „Ordner dateien“ ist dort `everything\files` gemeint. Tests für gemalte Figuren brauchen deren Bildpakete in `files\haustier\local.haustier.sdPlugin\tiere`.
