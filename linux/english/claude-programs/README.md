# Claude programs for Linux

Small programs to put on buttons:

![The buttons of the Claude programs](../../../images/english/claude-programs.png)

- ask about your screen
- improve selected text, have it explained, suggest replies
- translate into English (English text into Spanish)
- a call or a new chat with Claude
- start Claude Code in one of your projects (folders in `~/Claude`)

**Download:** [linux-english-claude-programs.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/linux-english-claude-programs.zip). Unzip all of it, open a terminal in the unzipped folder and enter this:

`python3 install.py`

The program then shows a command for each button. In OpenDeck, put the action “Run Command” on a button and enter it for “down”. Matching pictures are in `~/.local/share/streamdeck-claude/bilder`.

**Also needs:** KDE Plasma 6 (Wayland), [Claude Code](https://claude.com/claude-code), PyQt6, python-evdev, layer-shell-qt, Konsole, KDialog and Spectacle, and Chromium for call and chat. Inserting text needs write access to `/dev/uinput`.
