# Stream Deck plugins

Custom buttons for the Elgato Stream Deck on Windows and Linux: pets that react to your PC, a soundboard, media buttons with cover art, Discord, weather and more. Take everything, a single button or just one pet.

![A Stream Deck with pet, weather, Discord and media buttons, next to the big pet across all 15 keys](images/english/title.png)

**Pick your system and language:**

| | English | Deutsch |
|---|---|---|
| **Windows** (Stream Deck app) | [Windows, English](english) | [Windows, Deutsch](german) |
| **Linux** (OpenDeck) | [Linux, English](linux/english) | [Linux, Deutsch](linux/german) |

```
streamdeck-plugins
├── english            Windows, English
├── german             Windows, Deutsch
├── linux
│   ├── english        Linux, English
│   └── german         Linux, Deutsch
└── images             preview pictures

In each language:
├── everything         all buttons together
├── pets
├── media
├── soundboard
├── discord
├── weather
├── system-load
├── claude-status
└── claude-programs
```

## Windows

| | English | Deutsch |
|---|---|---|
| Everything together, with the ready-made profile | [everything](english/everything) | [everything](german/everything) |
| Pets, small on one key or big across all 15 | [pets](english/pets) | [pets](german/pets) |
| Media buttons with title, cover art and time | [media](english/media) | [media](german/media) |
| Soundboard | [soundboard](english/soundboard) | [soundboard](german/soundboard) |
| Discord buttons | [discord](english/discord) | [discord](german/discord) |
| Weather | [weather](english/weather) | [weather](german/weather) |
| Graphics card, processor and memory | [system-load](english/system-load) | [system-load](german/system-load) |
| What Claude Code is doing | [claude-status](english/claude-status) | [claude-status](german/claude-status) |
| Ask about your screen, improve text, call, chat | [claude-programs](english/claude-programs) | [claude-programs](german/claude-programs) |

## Linux

| | English | Deutsch |
|---|---|---|
| Everything together, with nine ready-made pages | [everything](linux/english/everything) | [everything](linux/german/everything) |
| Pets, small on one key or big across all 15 | [pets](linux/english/pets) | [pets](linux/german/pets) |
| Media buttons with title, cover art and time | [media](linux/english/media) | [media](linux/german/media) |
| Soundboard | [soundboard](linux/english/soundboard) | [soundboard](linux/german/soundboard) |
| Discord buttons | [discord](linux/english/discord) | [discord](linux/german/discord) |
| Weather | [weather](linux/english/weather) | [weather](linux/german/weather) |
| Graphics card, processor and memory | [system-load](linux/english/system-load) | [system-load](linux/german/system-load) |
| What Claude Code is doing | [claude-status](linux/english/claude-status) | [claude-status](linux/german/claude-status) |
| Ask about your screen, improve text, call, chat | [claude-programs](linux/english/claude-programs) | [claude-programs](linux/german/claude-programs) |

Needs [OpenDeck](https://github.com/nekename/OpenDeck) and Node.js 22 or newer. Tested on Arch with KDE Plasma 6.

Every folder has its own short guide and a download link. All downloads are also listed under [Releases](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest).

## License and rights

The code is under the MIT license, see [LICENSE](LICENSE). **The characters are not included**, see [CHARACTERS.md](english/pets/CHARACTERS.md).

This is a private, non-profit fan project. It is not affiliated with or endorsed by Elgato, OpenDeck, Anthropic, Discord, Spotify, Nintendo, The Pokémon Company, COVER or Kizuna AI.
