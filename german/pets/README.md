# Haustiere

Ein Tier, das auf deinen PC reagiert, klein auf einer Taste oder groß über alle 15.

![Alle zwölf gemalten Figuren](../../images/pets/all.jpg)

**Braucht zusätzlich:** nichts.

## Einrichten

1. [german-pets.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pets.zip) laden und ganz entpacken.
2. `Installieren.cmd` doppelklicken. Kommt die Frage, ob die Stream-Deck-Software kurz beendet werden darf, `j` eingeben.
3. In der Stream-Deck-Software rechts die Gruppe **„Haustier“** öffnen und die Tasten aufs Deck ziehen.

Sechs gepixelte Tiere sind schon dabei.

Klappt etwas nicht? Siehe [Hilfe](../README.md#hilfe).

## Bedienung

Es gibt zwei Tasten: **„Haustier“** ist ein kleines Tier auf einer Taste. **„Großes Haustier“** ziehst du auf alle 15 Plätze einer leeren Seite, zusammen ergeben sie ein großes Bild. Plätze für andere Tasten, zum Beispiel einen Pfeil zum Blättern, kannst du frei lassen, dort fehlt dann ein Stück vom Bild. Auf kleineren Decks ist nur die Mitte zu sehen.

Kurz drücken streichelt, lange halten wechselt zum nächsten.

## Gemalte Figuren

**Von gepixelt zu gemalt wechseln:** Eine Figur laden, ganz entpacken und `Installieren.cmd` doppelklicken, mehr ist nicht nötig. Danach erscheint sie von selbst und die gepixelten Tiere sind weg. Die Haustier-Taste oben muss schon eingerichtet sein.

Je rund 50 MB (Yoru 115 MB). Alle zwölf auf einmal stecken in [everything](../everything).

| | |
|---|---|
| **Pinguin** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-penguin.zip)<br>![Pinguin](../../images/pets/penguin.jpg) | **Mimigma** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-mimikyu.zip)<br>![Mimigma](../../images/pets/mimikyu.jpg) |
| **Panflam** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-chimchar.zip)<br>![Panflam](../../images/pets/chimchar.jpg) | **Evoli** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-eevee.zip)<br>![Evoli](../../images/pets/eevee.jpg) |
| **Pikachu** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-pikachu.zip)<br>![Pikachu](../../images/pets/pikachu.jpg) | **Mampfaxo** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-munchlax.zip)<br>![Mampfaxo](../../images/pets/munchlax.jpg) |
| **Miu** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-miu.zip)<br>![Miu](../../images/pets/miu.jpg) | **Yoru** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-yoru.zip)<br>![Yoru](../../images/pets/yoru.jpg) |
| **Ai** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-ai.zip)<br>![Ai](../../images/pets/ai.jpg) | **Suisei** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-suisei.zip)<br>![Suisei](../../images/pets/suisei.jpg) |
| **Lucia** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-dawn.zip)<br>![Lucia](../../images/pets/dawn.jpg) | **Nagi** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-pet-nagi.zip)<br>![Nagi](../../images/pets/nagi.jpg) |

![Die sechs gepixelten Tiere](../../images/pets/pixel.png)

- **Ohne Download** siehst du die sechs gepixelten Tiere: Pinguin, Mimigma, Panflam, Evoli, Pikachu und Mampfaxo.
- **Hast du Figuren geladen**, siehst du nur diese. Bei einer einzigen gibt es nichts zu wechseln, sie bleibt einfach da.
- Sie landen in `%LOCALAPPDATA%\StreamDeck-Claude\tiere`. Willst du eine nicht mehr, lösche dort ihren Ordner und starte die Software neu.
- **Selbst mischen:** Lege in diesen Ordner eine Datei `auswahl.json`, zum Beispiel mit `["miu", "pinguin"]`. Damit gehen auch gepixelte Tiere neben gemalten Figuren.

Die Figuren gehören nicht zur MIT-Lizenz, siehe [FIGUREN.md](FIGUREN.md).

## Worauf es reagiert

Für Tageszeit und Jahreszeit braucht das Haustier nichts weiter. Den Rest erfährt es von anderen Tasten:

![Der Pinguin in verschiedenen Lagen](../../images/german/reactions.jpg)

| Das Tier soll ... | Dafür brauchst du |
|---|---|
| zur Musik tanzen, bei Videos Popcorn essen | [media](../media) |
| bei Regen einen Schirm haben | [weather](../weather) |
| bei viel Arbeit der Grafikkarte schwitzen | [system-load](../system-load) |
| am Laptop tippen, wenn Claude arbeitet | [claude-status](../claude-status) |
| auf Discord reagieren | [discord](../discord) |

Es genügt, dass das Paket installiert ist. Die Taste selbst muss nicht auf deinem Deck liegen. Fehlt ein Paket, fällt nur diese eine Sache weg.

**Im Wechsel mit dem Albumcover:** Das macht Seite 4 des fertigen Profils, siehe [everything](../everything).

## Ein eigenes Tier

Eine Datei in `files\haustier\local.haustier.sdPlugin\tiere` anlegen, am besten `mampfaxo.js` als Vorlage nehmen, und den Namen ans Ende der Liste `TIERE` in `zeichnung.js` setzen. Was die Felder bedeuten, steht oben in `zeichnung.js`.
