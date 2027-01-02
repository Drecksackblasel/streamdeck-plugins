# Claude Status for Linux

Shows what [Claude Code](https://claude.com/claude-code) is doing: working, waiting, done. Press to bring up its window, hold to dictate. It comes with buttons for allow, deny, dictation and usage.

![Claude Status in all its states](../../../images/english/claude-status.png)

**Also needs:** Claude Code, PyGObject and python-evdev. Bringing up the window and dictation only work with KDE Plasma (Wayland), ideally in Konsole.

## Install

1. Download [linux-english-claude-status.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-claude-status.zip) and unzip all of it.
2. Open a terminal in the unzipped folder and enter `python3 install.py`.
3. In OpenDeck, open the group **“Claude”** on the right and drag the buttons onto your deck.

Something not working? See [Help](../README.md#help).

## Good to know

- **Allow and deny** only work if you start Claude Code like this: `~/.local/share/streamdeck-claude/programme/claude-huelle.py`. The “Claude Code” button from [claude-programs](../claude-programs) does that too.
- **Dictation** in other sessions needs write access to `/dev/uinput`. Many systems already have it, for example through the package `steam-devices`.
- The setup turns on dictation in Claude Code, which sends when you let go. Your old settings file is backed up first.
