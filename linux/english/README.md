# Stream Deck buttons for Linux

Every button has its own folder and can be set up on its own.

| | |
|---|---|
| Everything together, with nine ready-made pages | [everything](everything) |
| Pets, small on one key or big across all 15 | [pets](pets) |
| Media buttons with title, cover art and time | [media](media) |
| Soundboard | [soundboard](soundboard) |
| Discord buttons | [discord](discord) |
| Weather | [weather](weather) |
| Graphics card, processor and memory | [system-load](system-load) |
| What Claude Code is doing | [claude-status](claude-status) |
| Ask about your screen, improve text, call, chat | [claude-programs](claude-programs) |

**Pick instead of searching:** unzip [linux-english-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-choose.zip), enter `python3 install.py` and choose the numbers.

## What you need

- [OpenDeck](https://github.com/nekename/OpenDeck), installed and opened once
- Node.js 22 or newer and Python 3.11 or newer

The setup quits OpenDeck briefly and starts it again. It does not need `sudo`. If programs are still missing, it tells you which at the end.

**Tested** on Arch Linux with KDE Plasma 6 and Wayland. Pets, media, weather and system load do not depend on KDE, but are not tested on other systems. OpenDeck as a Flatpak is not tested either.
