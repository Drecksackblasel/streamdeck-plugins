# Soundboard für Linux

Sounds per Link oder Datei aufs Deck legen, zuschneiden, mehrere gleichzeitig abspielen.

![Eine Seite voller Sounds](../../../images/german/soundboard.png)

**Braucht zusätzlich:** PyQt6, NumPy, `pacat` (PipeWire oder PulseAudio), `ffmpeg`, `yt-dlp` und für YouTube-Links `deno`. Was fehlt, nennt das Programm am Ende.

## Einrichten

1. [linux-german-soundboard.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-german-soundboard.zip) laden und ganz entpacken.
2. Im entpackten Ordner ein Terminal öffnen und `python3 installieren.py` eingeben.
3. In OpenDeck rechts die Gruppe **„Soundboard“** öffnen und die Tasten aufs Deck ziehen.

Klappt etwas nicht? Siehe [Hilfe](../README.md#hilfe).

## Bedienung

- Leere Taste drücken fügt einen Sound hinzu. Eine Taste mit Sound spielt ihn beim Drücken ab, beim Halten kannst du ihn ändern, verschieben oder löschen.
- „Stopp“ beendet alles auf einmal.
- Damit andere im Gespräch die Sounds hören, braucht es ein GoXLR (Kanal „Sample“), sonst hörst nur du sie.
- Die Sounds liegen in deinem Musikordner unter `Soundboard`.
- Lade nur Dinge, die du benutzen darfst.
