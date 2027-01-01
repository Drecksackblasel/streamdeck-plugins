@echo off
title Stream Deck setup
powershell -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0install.ps1" -Auswahl
echo.
pause
