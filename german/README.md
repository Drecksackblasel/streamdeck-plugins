# Stream-Deck-Plugins auf Deutsch

Eigene Tasten für das Elgato Stream Deck unter Windows. *In English: [english](../english).*

![Ein Stream Deck mit Haustier, Wetter, Discord- und Medientasten, daneben das große Haustier](../images/german/title.png)

## Herunterladen

**Am einfachsten:** [german-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-choose.zip) laden, entpacken, `Auswahl.cmd` doppelklicken und ankreuzen, was du haben möchtest. Der Rest läuft von selbst.

**Einzeln:** Paket laden, **ganz entpacken**, `Installieren.cmd` doppelklicken. Danach stehen die neuen Tasten in der Stream-Deck-Software rechts in der Liste und lassen sich aufs Deck ziehen.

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

Windows warnt bei heruntergeladenen Skripten. Du kannst vorher in alles hineinschauen: In jedem Ordner hier liegen dieselben lesbaren Dateien wie im Download. Auch die kleinen Hilfsprogramme entstehen erst bei dir aus dem mitgelieferten Quelltext.

## Gut zu wissen

- **Voraussetzungen:** Windows 10 oder 11 mit 64 Bit, Stream-Deck-Software ab 7.1, einmal gestartet.
- **Dein Deck:** Entstanden ist alles für ein Stream Deck MK.2 mit 15 Tasten. Einzelne Tasten sollten auch auf anderen Modellen gehen, das ist aber nicht geprüft. Das fertige Profil und die Cover-Seite brauchen 15 Tasten.
- **Entfernen:** In der Stream-Deck-Software unter den Einstellungen bei „Plugins“.
- **Deutsch und Englisch:** Beide Fassungen haben dieselben Kennungen. Die eine ersetzt beim Einrichten die andere, deine Einstellungen bleiben.

## Selbst etwas ändern

Der Code jeder Taste liegt in ihrem Ordner unter `files`. Er ist reines JavaScript ohne zusätzliche Pakete, die Windows-Helfer sind C# und PowerShell. Tests mit nachgebauter Stream-Deck-Software liegen unter [everything/tests](everything/tests). Wie man sie aufruft, steht oben in jeder Datei, mit „Ordner dateien“ ist dort `everything\files` gemeint. Tests für gemalte Figuren brauchen deren Bildpakete in `files\haustier\local.haustier.sdPlugin\tiere`.
