@echo off
title Stream Deck einrichten
powershell -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0installieren.ps1" -Auswahl
echo.
pause
