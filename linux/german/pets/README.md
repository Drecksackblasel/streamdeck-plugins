# Haustiere für Linux

Ein Tier, das auf deinen PC reagiert, klein auf einer Taste oder groß über alle 15.

![Alle zwölf gemalten Figuren](../../../images/pets/all.jpg)

**Braucht zusätzlich:** nichts.

## Einrichten

1. [linux-german-pets.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-pets.zip) laden und ganz entpacken.
2. Im entpackten Ordner ein Terminal öffnen und `python3 installieren.py` eingeben.
3. In OpenDeck rechts die Gruppe **„Haustier“** öffnen und die Tasten aufs Deck ziehen.

Sechs gepixelte Tiere sind schon dabei.

Klappt etwas nicht? Siehe [Hilfe](../README.md#hilfe).

## Bedienung

Es gibt zwei Tasten: **„Haustier“** ist ein kleines Tier auf einer Taste. **„Großes Haustier“** ziehst du auf alle 15 Plätze eines leeren Profils, zusammen ergeben sie ein großes Bild. Plätze für andere Tasten kannst du frei lassen, dort fehlt dann ein Stück vom Bild.

Kurz drücken streichelt, lange halten wechselt zum nächsten.

## Gemalte Figuren

Im selben Ordner lädt ein Befehl die Figur, die du möchtest. Nach dem nächsten Start von OpenDeck erscheint sie von selbst und die gepixelten Tiere sind weg. Je rund 50 MB (Yoru 115 MB). Mehrere gehen mit Leerzeichen, alle zwölf mit `--pet all`.

| | |
|---|---|
| **Pinguin**<br>`python3 installieren.py --pet penguin`<br>![Pinguin](../../../images/pets/penguin.jpg) | **Mimigma**<br>`python3 installieren.py --pet mimikyu`<br>![Mimigma](../../../images/pets/mimikyu.jpg) |
| **Panflam**<br>`python3 installieren.py --pet chimchar`<br>![Panflam](../../../images/pets/chimchar.jpg) | **Evoli**<br>`python3 installieren.py --pet eevee`<br>![Evoli](../../../images/pets/eevee.jpg) |
| **Pikachu**<br>`python3 installieren.py --pet pikachu`<br>![Pikachu](../../../images/pets/pikachu.jpg) | **Mampfaxo**<br>`python3 installieren.py --pet munchlax`<br>![Mampfaxo](../../../images/pets/munchlax.jpg) |
| **Miu**<br>`python3 installieren.py --pet miu`<br>![Miu](../../../images/pets/miu.jpg) | **Yoru**<br>`python3 installieren.py --pet yoru`<br>![Yoru](../../../images/pets/yoru.jpg) |
| **Ai**<br>`python3 installieren.py --pet ai`<br>![Ai](../../../images/pets/ai.jpg) | **Suisei**<br>`python3 installieren.py --pet suisei`<br>![Suisei](../../../images/pets/suisei.jpg) |
| **Lucia**<br>`python3 installieren.py --pet dawn`<br>![Lucia](../../../images/pets/dawn.jpg) | **Nagi**<br>`python3 installieren.py --pet nagi`<br>![Nagi](../../../images/pets/nagi.jpg) |

![Die sechs gepixelten Tiere](../../../images/pets/pixel.png)

- **Hast du Figuren geladen**, siehst du nur diese. Bei einer einzigen gibt es nichts zu wechseln.
- Sie landen in `~/.local/share/streamdeck-claude/tiere`. Willst du eine nicht mehr, lösche dort ihren Ordner und starte OpenDeck neu.
- **Selbst mischen:** Lege in diesen Ordner eine Datei `auswahl.json`, zum Beispiel mit `["miu", "pinguin"]`. Es gelten die Namen der Ordner. Damit gehen auch gepixelte Tiere neben gemalten Figuren.

Die Figuren gehören nicht zur MIT-Lizenz, siehe [FIGUREN.md](FIGUREN.md).

## Worauf es reagiert

Für Tageszeit und Jahreszeit braucht das Haustier nichts weiter. Den Rest erfährt es von anderen Tasten:

![Der Pinguin in verschiedenen Lagen](../../../images/german/reactions.jpg)

| Das Tier soll ... | Dafür brauchst du |
|---|---|
| zur Musik tanzen, bei Videos Popcorn essen | [media](../media) |
| bei Regen einen Schirm haben | [weather](../weather) |
| bei viel Arbeit der Grafikkarte schwitzen | [system-load](../system-load) |
| am Laptop tippen, wenn Claude arbeitet | [claude-status](../claude-status) |
| auf Discord reagieren | [discord](../discord) |

Es genügt, dass das Paket installiert ist. Fehlt eines, fällt nur diese eine Sache weg.
