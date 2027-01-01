# Installiert die Tasten "Wetter" und "Tanken". Die Stream-Deck-Software muss dafür beendet sein.
# Alles wird kopiert, der entpackte Ordner darf danach gelöscht werden.
$ErrorActionPreference = 'Stop'
$name = 'local.alltag.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
if (-not (Test-Path -LiteralPath "$PSScriptRoot\$name\manifest.json")) { Halt "Der Ordner $name fehlt neben diesem Skript. Bitte das ZIP ganz entpacken." }
if (-not (Test-Path -LiteralPath $elgato)) { Halt 'Die Stream-Deck-Software fehlt oder wurde noch nie gestartet. Bitte installieren, einmal starten, wieder beenden und dann dieses Skript noch einmal ausführen.' }
if (Get-Process StreamDeck -ErrorAction SilentlyContinue) { Halt 'Bitte zuerst die Stream-Deck-Software beenden, auch unten rechts im Infobereich.' }

$ziel = Join-Path $elgato "Plugins\$name"
New-Item -ItemType Directory -Force -Path $ziel | Out-Null
Get-ChildItem -LiteralPath "$PSScriptRoot\$name" -Force | Copy-Item -Destination $ziel -Recurse -Force
Write-Host 'Fertig. Stream-Deck-Software starten und die Tasten aus "Alltag" aufs Deck ziehen.'
