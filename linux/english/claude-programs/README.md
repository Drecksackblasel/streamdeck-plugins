# Claude programs for Linux

Small programs to put on buttons:

![The buttons of the Claude programs](../../../images/english/claude-programs.png)

- ask about your screen
- improve selected text, have it explained, suggest replies
- translate into English (English text into Spanish)
- a call or a new chat with Claude
- start Claude Code in one of your projects (folders in `~/Claude`)

**Also needs:** KDE Plasma 6 (Wayland), [Claude Code](https://claude.com/claude-code), PyQt6, python-evdev, layer-shell-qt, Konsole, KDialog and Spectacle, and Chromium for call and chat. Inserting text needs write access to `/dev/uinput`.

## Install

1. Download [linux-english-claude-programs.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-claude-programs.zip) and unzip all of it.
2. Open a terminal in the unzipped folder and enter `python3 install.py`.
3. The program then shows a command for each button. In OpenDeck, drag the action “Run Command” onto a button and enter the command for “down”. Matching pictures are in `~/.local/share/streamdeck-claude/bilder`.

Something not working? See [Help](../README.md#help).
