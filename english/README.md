# Stream Deck plugins in English

Custom buttons for the Elgato Stream Deck on Windows. *Auf Deutsch: [german](../german).*

![A Stream Deck with pet, weather, Discord and media buttons, next to the big pet](../images/english/title.png)

## Download

**The easy way:** download [english-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-choose.zip), unzip it, double-click `Choose.cmd` and check what you want. The rest runs on its own.

**One by one:** download a package, **unzip all of it** and double-click `Install.cmd`. The new buttons then show up in the list on the right side of the Stream Deck app, ready to be dragged onto your deck.

| Folder | What it does | Also needs | Download |
|---|---|---|---|
| [everything](everything) | All buttons, all twelve painted characters and the ready-made profile with nine pages (about 640 MB) | depends on the button | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-everything.zip) |
| [pets](pets) | A pet that reacts to your PC, small on one key or big across all 15. Comes with small pixel pets, twelve painted characters can be added one by one | nothing | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pets.zip) |
| [media](media) | Back, play/pause and next with title, cover art and time, for Spotify, YouTube and others | nothing | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-media.zip) |
| [soundboard](soundboard) | Put sounds on your deck from a link or a file, trim them, play several at once | `yt-dlp` and `ffmpeg` | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-soundboard.zip) |
| [discord](discord) | Mic, deafen, voice message, home channel, status, friends online | Legcord with Equicord | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-discord.zip) |
| [weather](weather) | Temperature (°C) and rain for the next hours | internet | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-weather.zip) |
| [system-load](system-load) | Graphics card, processor, memory, temperature, power | NVIDIA card for the GPU values | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-system-load.zip) |
| [claude-status](claude-status) | Shows what Claude Code is doing, brings up its window, hold to dictate | Claude Code | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-claude-status.zip) |
| [claude-programs](claude-programs) | Ask about your screen, improve text, suggest replies, translate, call, chat | Claude Code, Edge | [zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-claude-programs.zip) |

Windows warns about downloaded scripts. You can look inside everything first: each folder here holds the same readable files as its download. The small helper programs are built on your PC from the included source code.

## Good to know

- **Requirements:** Windows 10 or 11, 64-bit, Stream Deck app 7.1 or later, started at least once.
- **Your deck:** made for a Stream Deck MK.2 with 15 keys. Single buttons should work on other models too, but that is untested. The ready-made profile and the cover page need 15 keys.
- **Removing:** in the settings of the Stream Deck app under “Plugins”.
- **German and English:** both versions use the same plugin IDs. Installing one replaces the other, and your button settings are kept. The ready-made profile is called “Pixeldeck” in German and “Pixel Deck” in English, so after switching you may see both and can delete the old one.

## Changing things yourself

The code of each button is in its folder under `files`. It is plain JavaScript without extra packages, the Windows helpers are C# and PowerShell. Texts and comments are in English, but names of files, functions and variables are still German. The tests are in the German version under [everything/tests](../german/everything/tests).
