# Soundboard for Linux

Put sounds on your deck from a link or a file, trim them, play several at once.

![A page full of sounds](../../../images/english/soundboard.png)

**Download:** [linux-english-soundboard.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-soundboard.zip). Unzip all of it, open a terminal in the unzipped folder and enter this:

`python3 install.py`

The buttons are then in the “Soundboard” group of OpenDeck.

**Also needs:** PyQt6, NumPy, `pacat` (PipeWire or PulseAudio), `ffmpeg`, `yt-dlp` and, for YouTube links, `deno`. The program tells you at the end what is missing.

- Press an empty button to add a sound. Press a button with a sound to play it, hold it to change, move or delete the sound.
- “Stop” ends everything at once.
- For others in a call to hear the sounds you need a GoXLR (the “Sample” channel), otherwise only you hear them.
- The sounds are in your music folder under `Soundboard`.
- Only download things you are allowed to use.
