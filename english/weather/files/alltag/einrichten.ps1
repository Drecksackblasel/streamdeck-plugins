# Installs the "Weather" button. The Stream Deck app must be closed for this.
# Everything gets copied, so you can delete the unzipped folder afterwards.
$ErrorActionPreference = 'Stop'
$name = 'local.alltag.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
if (-not (Test-Path -LiteralPath "$PSScriptRoot\$name\manifest.json")) { Halt "The folder $name is missing next to this script. Please unzip the whole ZIP." }
if (-not (Test-Path -LiteralPath $elgato)) { Halt 'The Stream Deck app is missing or has never been started. Please install it, start it once, quit it and then run this script again.' }
if (Get-Process StreamDeck -ErrorAction SilentlyContinue) { Halt 'Please quit the Stream Deck app first, also in the system tray at the bottom right.' }

$ziel = Join-Path $elgato "Plugins\$name"
New-Item -ItemType Directory -Force -Path $ziel | Out-Null
Get-ChildItem -LiteralPath "$PSScriptRoot\$name" -Force | Copy-Item -Destination $ziel -Recurse -Force
Write-Host 'Done. Start the Stream Deck app and drag "Weather" from the "Everyday" group onto your deck.'
