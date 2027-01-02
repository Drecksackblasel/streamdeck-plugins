# Wetter für Linux

Temperatur, Höchst- und Tiefstwert. Kurz drücken zeigt den Regen der nächsten 12 Stunden.

![Die Wetter-Taste bei Sonne, Wolken, Regen und Schnee](../../../images/german/weather.png)

## Einrichten

1. [linux-german-weather.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-weather.zip) laden und ganz entpacken.
2. Im entpackten Ordner ein Terminal öffnen und `python3 installieren.py` eingeben.
3. In OpenDeck rechts die Gruppe **„Alltag“** öffnen und die Taste aufs Deck ziehen.

Klappt etwas nicht? Siehe [Hilfe](../README.md#hilfe).

## Bedienung

Den Ort wählst du in OpenDeck, wenn du die Taste anklickst, voreingestellt ist Berlin. Es braucht kein Konto und keinen Schlüssel, nur Internet.

**Tanken:** Die Taste steckt mit in diesem Paket. Sie braucht einen eigenen, kostenlosen Schlüssel von Tankerkönig und zeigt zurzeit nur Preise in Berlin-Mitte, zu ändern bei `ORT` in der `plugin.js`.

Daten: Wetter von [Open-Meteo](https://open-meteo.com) (CC BY 4.0), Ortssuche mit Daten von [GeoNames](https://www.geonames.org) (CC BY 4.0), Spritpreise von [Tankerkönig](https://www.tankerkoenig.de) (CC BY 4.0).
