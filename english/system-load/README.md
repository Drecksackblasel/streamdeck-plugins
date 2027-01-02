# System load

Graphics card and processor at a glance. Press for temperatures, graphics memory, memory, free disk space and power. Hold for the Task Manager.

![The three views of the system load button](../../images/english/system-load.png)

## Install

1. Download [english-system-load.zip](https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/english-system-load.zip) and unzip all of it.
2. Double-click `Install.cmd`. If it asks whether it may close the Stream Deck app for a moment, enter `y`.
3. In the Stream Deck app, open the group **“System Load”** on the right and drag the button onto your deck.

Something not working? See [Help](../README.md#help).

## Good to know

- **Graphics card:** the values only work with an NVIDIA card. Everything else works without one.
- **CPU temperature:** AMD Ryzen only, and only with AMD's “Ryzen Master Monitoring SDK”. Its setup is separate: in the unzipped folder, right-click `einrichten.ps1` in `files\auslastung\cpu-temperatur` and choose “Run with PowerShell”. It asks for admin rights.
