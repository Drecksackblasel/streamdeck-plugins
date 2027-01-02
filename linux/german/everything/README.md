# Alles zusammen für Linux

Alle Tasten, auf Wunsch alle zwölf gemalten Figuren und neun fertige Seiten. Dafür braucht es ein Stream Deck mit 15 Tasten.

![Die ersten vier Seiten](../../../images/german/deck.png)

## Einrichten

1. Legcord beenden, falls du die Discord-Tasten möchtest.
2. [linux-german-everything.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-everything.zip) laden und ganz entpacken.
3. Im entpackten Ordner ein Terminal öffnen und `python3 installieren.py` eingeben.
4. Das Programm fragt, ob es die Figuren laden soll (zusammen rund 640 MB).
5. Danach startet OpenDeck mit „Seite 1“. Die neun Seiten sind eigene Profile, deine bisherigen bleiben erhalten und werden vorher gesichert.

Klappt etwas nicht? Siehe [Hilfe](../README.md#hilfe).

## Gut zu wissen

Tasten, für die dir ein Programm fehlt, bleiben grau oder zeigen ein Warndreieck. Du kannst sie einfach löschen. Was jede Taste braucht, steht in ihrem eigenen Ordner, siehe [Übersicht](..).

- **Noch einmal einrichten** ändert an deinen Seiten nichts. Ganz neu anlegen: `python3 installieren.py --profile`
- **Figuren später laden:** `python3 installieren.py --pet all`
- **Figuren wechseln:** Die Haustier-Taste lange halten. Auf Seite 4 wechselt die Taste oben links zwischen Albumcover und Figuren.

Du willst nur einen Teil? Mit [linux-german-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-choose.zip) wählst du aus, was du möchtest, und der Rest wird von selbst geladen.
