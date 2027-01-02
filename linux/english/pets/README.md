# Pets for Linux

A pet that reacts to your PC. It can sit on one key or fill all 15.

![All twelve painted characters](../../../images/pets/all.jpg)

**Also needs:** nothing.

## Install

1. Download [linux-english-pets.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-pets.zip) and unzip all of it.
2. Open a terminal in the unzipped folder and enter `python3 install.py`.
3. In OpenDeck, open the group **“Pet”** on the right and drag the buttons onto your deck.

Six pixel pets are included.

Something not working? See [Help](../README.md#help).

## How to use

There are two buttons. **“Pet”** is a small pet on one key. Drag **“Big Pet”** onto all 15 spots of an empty profile and together they form one large picture. You can leave spots free for other buttons, that part of the picture is then missing.

Press to pet it, hold to switch to the next one.

## Painted characters

In the same folder, one command downloads the character you want. After the next start of OpenDeck it shows up on its own and the pixel pets are gone. About 50 MB each (Yoru 115 MB). Separate several with spaces, all twelve come with `--pet all`.

| | |
|---|---|
| **Penguin**<br>`python3 install.py --pet penguin`<br>![Penguin](../../../images/pets/penguin.jpg) | **Mimikyu**<br>`python3 install.py --pet mimikyu`<br>![Mimikyu](../../../images/pets/mimikyu.jpg) |
| **Chimchar**<br>`python3 install.py --pet chimchar`<br>![Chimchar](../../../images/pets/chimchar.jpg) | **Eevee**<br>`python3 install.py --pet eevee`<br>![Eevee](../../../images/pets/eevee.jpg) |
| **Pikachu**<br>`python3 install.py --pet pikachu`<br>![Pikachu](../../../images/pets/pikachu.jpg) | **Munchlax**<br>`python3 install.py --pet munchlax`<br>![Munchlax](../../../images/pets/munchlax.jpg) |
| **Miu**<br>`python3 install.py --pet miu`<br>![Miu](../../../images/pets/miu.jpg) | **Yoru**<br>`python3 install.py --pet yoru`<br>![Yoru](../../../images/pets/yoru.jpg) |
| **Ai**<br>`python3 install.py --pet ai`<br>![Ai](../../../images/pets/ai.jpg) | **Suisei**<br>`python3 install.py --pet suisei`<br>![Suisei](../../../images/pets/suisei.jpg) |
| **Dawn**<br>`python3 install.py --pet dawn`<br>![Dawn](../../../images/pets/dawn.jpg) | **Nagi**<br>`python3 install.py --pet nagi`<br>![Nagi](../../../images/pets/nagi.jpg) |

![The six pixel pets](../../../images/pets/pixel.png)

- **Once you have downloaded characters**, you only see those. With just one there is nothing to switch.
- They are stored in `~/.local/share/streamdeck-claude/tiere`. To remove one, delete its folder there and restart OpenDeck. Some folders have German names: `pinguin` is the penguin, `mimigma` Mimikyu, `panflam` Chimchar, `evoli` Eevee, `mampfaxo` Munchlax and `lucia` Dawn.
- **Mix your own:** put a file called `auswahl.json` into that folder, for example with `["miu", "pinguin"]`, using the folder names. This also lets you have pixel pets next to painted characters.

The characters are not covered by the MIT license, see [CHARACTERS.md](CHARACTERS.md).

## What it reacts to

The pet knows the time of day and the season on its own. Everything else it learns from other buttons:

![The penguin in different situations](../../../images/english/reactions.jpg)

| You want the pet to ... | Then you need |
|---|---|
| dance to music and eat popcorn during videos | [media](../media) |
| carry an umbrella in the rain | [weather](../weather) |
| sweat when the graphics card is busy | [system-load](../system-load) |
| type on a laptop while Claude is working | [claude-status](../claude-status) |
| react to Discord | [discord](../discord) |

Having the package installed is enough. If one is missing, only that one thing is left out.
