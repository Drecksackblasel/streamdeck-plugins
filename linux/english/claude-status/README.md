# Claude Status for Linux

Shows what [Claude Code](https://claude.com/claude-code) is doing: working, waiting, done. Press to bring up its window, hold to dictate. It comes with buttons for allow, deny, dictation and usage.

![Claude Status in all its states](../../../images/english/claude-status.png)

**Download:** [linux-english-claude-status.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-claude-status.zip). Unzip all of it, open a terminal in the unzipped folder and enter this:

`python3 install.py`

The buttons are then in the “Claude” group of OpenDeck.

**Also needs:** Claude Code, PyGObject and python-evdev. Bringing up the window and dictation only work with KDE Plasma (Wayland), ideally in Konsole.

- **Allow and deny** only work if you start Claude Code like this: `~/.local/share/streamdeck-claude/programme/claude-huelle.py`. The “Claude Code” button from [claude-programs](../claude-programs) does that too.
- **Dictation** in other sessions needs write access to `/dev/uinput`. Many systems already have it, for example through the package `steam-devices`.
- The setup turns on dictation in Claude Code, which sends when you let go. Your old settings file is backed up first.
