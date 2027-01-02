# Auslastung

Grafikkarte und Prozessor auf einen Blick. Kurz drücken zeigt Temperaturen, Grafikspeicher, Arbeitsspeicher, freien Platz und Strom. Halten öffnet den Task-Manager.

![Die drei Ansichten der Auslastung-Taste](../../images/german/system-load.png)

## Einrichten

1. [german-system-load.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/german-system-load.zip) laden und ganz entpacken.
2. `Installieren.cmd` doppelklicken. Kommt die Frage, ob die Stream-Deck-Software kurz beendet werden darf, `j` eingeben.
3. In der Stream-Deck-Software rechts die Gruppe **„Auslastung“** öffnen und die Taste aufs Deck ziehen.

Klappt etwas nicht? Siehe [Hilfe](../README.md#hilfe).

## Gut zu wissen

- **Grafikkarte:** Die Werte gibt es nur mit einer NVIDIA-Karte. Der Rest geht auch ohne.
- **CPU-Temperatur:** Nur AMD Ryzen und nur mit AMDs „Ryzen Master Monitoring SDK“. Die Einrichtung dafür ist extra: Im entpackten Ordner unter `files\auslastung\cpu-temperatur` die Datei `einrichten.ps1` mit rechts anklicken und „Mit PowerShell ausführen“ wählen. Sie fragt nach Adminrechten.
