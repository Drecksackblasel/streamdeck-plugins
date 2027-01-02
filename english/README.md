# Stream Deck plugins in English

Custom buttons for the Elgato Stream Deck on Windows. *Auf Deutsch: [german](../german).*

![A Stream Deck with pet, weather, Discord and media buttons, next to the big pet](../images/english/title.png)

## What you need

- Windows 10 or 11, 64-bit
- the [Stream Deck app](https://www.elgato.com/downloads) 7.1 or later, started once
- a Stream Deck. Everything is made for the MK.2 with 15 keys, and the ready-made profile and the cover page need those 15. Single buttons should work on other models too, but that is untested.

## Install

**The easy way, with checkboxes:**

1. Download [english-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-choose.zip) and unzip it.
2. Double-click `Choose.cmd` and check what you want. The rest is downloaded and set up on its own.
3. The new buttons are in the list on the right side of the Stream Deck app. Drag them onto your deck.

**Or one by one:** download a package from the table, unzip all of it and double-click `Install.cmd`.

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

## Help

- **Windows warns about the file:** that is normal for downloaded scripts. Click “More info” and “Run anyway”, or “Run”. You can look inside everything first: each folder here holds the same readable files as its download.
- **“This did not work”:** the reason is shown above it. Usually a program from the column “Also needs” is missing. Install it and start `Install.cmd` again.
- **A file is missing:** unzip the whole ZIP first instead of double-clicking inside it.
- **Updating:** download the new package and install it the same way. Your buttons stay as they are.
- **Removing:** in the settings of the Stream Deck app under “Plugins”. Characters are in `%LOCALAPPDATA%\StreamDeck-Claude\tiere`, the Claude programs in `C:\ProgramData\StreamDeck-Claude`.
- **German and English:** both versions use the same plugin IDs. Installing one replaces the other, and your button settings are kept. The ready-made profile is called “Pixeldeck” in German and “Pixel Deck” in English, so after switching you may see both and can delete the old one.
- **Still stuck?** Write an [issue](https://github.com/Drecksackblasel/streamdeck-plugins/issues).

## Changing things yourself

The code of each button is in its folder under `files`. It is plain JavaScript without extra packages, the Windows helpers are C# and PowerShell. Texts and comments are in English, but names of files, functions and variables are still German. The tests are in the German version under [everything/tests](../german/everything/tests).
