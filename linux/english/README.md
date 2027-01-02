# Stream Deck plugins for Linux

Custom buttons for the Elgato Stream Deck with OpenDeck. *Auf Deutsch: [german](../german).*

![A Stream Deck with pet, weather, Discord and media buttons, next to the big pet](../../images/english/title.png)

## What you need

- [OpenDeck](https://github.com/nekename/OpenDeck#installation), installed and opened once
- Node.js 22 or newer (`node --version` shows yours). Some systems come with an older one, then get a new one from [nodejs.org](https://nodejs.org).
- Python 3.11 or newer (`python3 --version`)

**Tested** on Arch Linux with KDE Plasma 6 and Wayland. Pets, media, weather and system load do not depend on KDE, but are not tested on other systems. OpenDeck as a Flatpak is not tested either.

## Install

**The easy way, with a menu:**

1. Download [linux-english-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-choose.zip) and unzip it.
2. Open a terminal in the unzipped folder and enter `python3 install.py`.
3. Enter the numbers of what you want. The rest is downloaded and set up on its own, OpenDeck restarts briefly.
4. The new buttons are in the list on the right side of OpenDeck. Drag them onto your deck.

**Or one by one:** download a package from the table, unzip all of it and enter `python3 install.py` in there as well.

| Folder | What it does | Also needs | Download |
|---|---|---|---|
| [everything](everything) | Everything together, with nine ready-made pages | depends on the button | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-everything.zip) |
| [pets](pets) | Pets, small on one key or big across all 15 | nothing | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-pets.zip) |
| [media](media) | Media buttons with title, cover art and time | PyGObject, Pillow | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-media.zip) |
| [soundboard](soundboard) | Soundboard | PyQt6, NumPy, `ffmpeg`, `yt-dlp` | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-soundboard.zip) |
| [discord](discord) | Discord buttons | Legcord with Equicord | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-discord.zip) |
| [weather](weather) | Weather | internet | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-weather.zip) |
| [system-load](system-load) | Graphics card, processor and memory | NVIDIA card for the GPU values | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-system-load.zip) |
| [claude-status](claude-status) | What Claude Code is doing | Claude Code, PyGObject, python-evdev, KDE Plasma | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-claude-status.zip) |
| [claude-programs](claude-programs) | Ask about your screen, improve text, call, chat | Claude Code, KDE Plasma 6 and more | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-claude-programs.zip) |

## Help

- **A program is missing:** the end of the setup tells you which one, usually with the right command. To check again: `python3 install.py --check`
- **The buttons stay empty:** usually Node.js is too old or missing. Restart OpenDeck afterwards.
- **Don't use `sudo`:** the setup does not need it.
- **Updating:** download the new package and install it the same way. Your buttons stay as they are.
- **Removing:** in the settings of OpenDeck under “Plugins”. Characters and programs are in `~/.local/share/streamdeck-claude`.
- **Still stuck?** Write an [issue](https://github.com/Drecksackblasel/streamdeck-plugins/issues).
