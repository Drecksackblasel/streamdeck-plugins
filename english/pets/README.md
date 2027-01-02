# Pets

A pet that reacts to your PC. It can sit on one key or fill all 15.

![All twelve painted characters](../../images/pets/all.jpg)

**Also needs:** nothing.

## Install

1. Download [english-pets.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pets.zip) and unzip all of it.
2. Double-click `Install.cmd`. If it asks whether it may close the Stream Deck app for a moment, enter `y`.
3. In the Stream Deck app, open the group **“Pet”** on the right and drag the buttons onto your deck.

Six pixel pets are included.

Something not working? See [Help](../README.md#help).

## How to use

There are two buttons. **“Pet”** is a small pet on one key. Drag **“Big Pet”** onto all 15 spots of an empty page and together they form one large picture. You can leave spots free for other buttons, such as an arrow to change pages. That part of the picture is then missing. On smaller decks, the big pet only shows its middle part.

Press to pet it, hold to switch to the next one.

## Painted characters

**Switching from pixel to painted:** download a character, unzip all of it and double-click `Install.cmd`, that's all. It then shows up on its own and the pixel pets are gone. The pet button from above has to be installed already.

About 50 MB each (Yoru 115 MB). All twelve at once are in [everything](../everything).

| | |
|---|---|
| **Penguin** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-penguin.zip)<br>![Penguin](../../images/pets/penguin.jpg) | **Mimikyu** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-mimikyu.zip)<br>![Mimikyu](../../images/pets/mimikyu.jpg) |
| **Chimchar** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-chimchar.zip)<br>![Chimchar](../../images/pets/chimchar.jpg) | **Eevee** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-eevee.zip)<br>![Eevee](../../images/pets/eevee.jpg) |
| **Pikachu** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-pikachu.zip)<br>![Pikachu](../../images/pets/pikachu.jpg) | **Munchlax** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-munchlax.zip)<br>![Munchlax](../../images/pets/munchlax.jpg) |
| **Miu** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-miu.zip)<br>![Miu](../../images/pets/miu.jpg) | **Yoru** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-yoru.zip)<br>![Yoru](../../images/pets/yoru.jpg) |
| **Ai** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-ai.zip)<br>![Ai](../../images/pets/ai.jpg) | **Suisei** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-suisei.zip)<br>![Suisei](../../images/pets/suisei.jpg) |
| **Dawn** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-dawn.zip)<br>![Dawn](../../images/pets/dawn.jpg) | **Nagi** · [Download](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-pet-nagi.zip)<br>![Nagi](../../images/pets/nagi.jpg) |

![The six pixel pets](../../images/pets/pixel.png)

- **Without a download** you see the six pixel pets: penguin, Mimikyu, Chimchar, Eevee, Pikachu and Munchlax.
- **Once you have downloaded characters**, you only see those. With just one there is nothing to switch, it simply stays.
- They are stored in `%LOCALAPPDATA%\StreamDeck-Claude\tiere`. To remove one, delete its folder there and restart the Stream Deck app. Some folders have German names: `pinguin` is the penguin, `mimigma` Mimikyu, `panflam` Chimchar, `evoli` Eevee, `mampfaxo` Munchlax and `lucia` Dawn.
- **Mix your own:** put a file called `auswahl.json` into that folder, for example with `["miu", "pinguin"]`, using the folder names. This also lets you have pixel pets next to painted characters.

The characters are not covered by the MIT license, see [CHARACTERS.md](CHARACTERS.md).

## What it reacts to

The pet knows the time of day and the season on its own. Everything else it learns from other buttons:

![The penguin in different situations](../../images/english/reactions.jpg)

| You want the pet to ... | Then you need |
|---|---|
| dance to music and eat popcorn during videos | [media](../media) |
| carry an umbrella in the rain | [weather](../weather) |
| sweat when the graphics card is busy | [system-load](../system-load) |
| type on a laptop while Claude is working | [claude-status](../claude-status) |
| react to Discord | [discord](../discord) |

Having the package installed is enough. The button itself does not have to be on your deck. If a package is missing, only that one thing is left out.

**Switching between pet and album cover:** page 4 of the ready-made profile does this, see [everything](../everything).

## Your own pet

Create a file in `files\haustier\local.haustier.sdPlugin\tiere`, `mampfaxo.js` is a good template, and add its name to the end of the list `TIERE` in `zeichnung.js`. The top of `zeichnung.js` explains what the fields mean.
