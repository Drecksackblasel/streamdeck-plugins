# Everything together for Linux

All buttons, all twelve painted characters if you like, and nine ready-made pages. It needs a Stream Deck with 15 keys.

![The first four pages](../../../images/english/deck.png)

## Install

1. Quit Legcord if you want the Discord buttons.
2. Download [linux-english-everything.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-everything.zip) and unzip all of it.
3. Open a terminal in the unzipped folder and enter `python3 install.py`.
4. The program asks whether to download the characters (about 640 MB in total).
5. OpenDeck then starts with “Page 1”. The nine pages are separate profiles, your existing ones are kept and backed up first.

Something not working? See [Help](../README.md#help).

## Good to know

Buttons that need a program you don't have stay gray or show a warning triangle. You can simply delete them. What each button needs is explained in its own folder, see the [overview](..).

- **Running the setup again** does not change your pages. To create them from scratch: `python3 install.py --profile`
- **Download the characters later:** `python3 install.py --pet all`
- **Switching characters:** hold the pet button. On page 4, the top left key switches between album cover and characters.

Only want some of it? [linux-english-choose.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-choose.zip) lets you pick what you want and downloads the rest by itself.
