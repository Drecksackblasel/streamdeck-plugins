# Installs the Discord buttons: one plugin for Legcord, one for the Stream Deck app.
# Both programs must be fully closed for this (also in the system tray at the bottom right).
# Everything is copied, you can delete the unzipped folder afterwards.
$ErrorActionPreference = 'Stop'
$legcord = Join-Path $env:APPDATA 'legcord'
$elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
$id = 'streamdeck-sprachnachricht'
$sdPlugin = 'local.sprachnachricht.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

foreach ($d in "$PSScriptRoot\legcord\main.mjs", "$PSScriptRoot\$sdPlugin\manifest.json") {
    if (-not (Test-Path -LiteralPath $d)) { Halt "This file is missing: $d. Please unzip the whole ZIP." }
}
if (-not (Test-Path -LiteralPath $elgato)) { Halt 'The Stream Deck app is missing or has never been started. Please install it, start it once, quit it and then run this script again.' }
$datei = Join-Path $legcord 'storage\settings.json'
if (-not (Test-Path -LiteralPath $datei)) { Halt 'Legcord is missing or has never been started. The buttons only work with Legcord, not with the regular Discord app. Please install Legcord, start it once, choose Equicord, sign in, quit it completely and then run this script again.' }

$laeuft = Get-Process Legcord, StreamDeck -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name -Unique
if ($laeuft) { Halt "Please quit these completely first, also in the system tray at the bottom right: $($laeuft -join ', ')" }

$e = $null
try { $e = [IO.File]::ReadAllText($datei) | ConvertFrom-Json } catch { }
if ($e -isnot [Management.Automation.PSCustomObject]) { Halt "Legcord's settings cannot be read: $datei. Please start Legcord once and quit it again." }

foreach ($paar in @(@("$PSScriptRoot\legcord", "$legcord\plugins\$id"), @("$PSScriptRoot\$sdPlugin", "$elgato\Plugins\$sdPlugin"))) {
    New-Item -ItemType Directory -Force -Path $paar[1] | Out-Null
    Get-ChildItem -LiteralPath $paar[0] -Force | Copy-Item -Destination $paar[1] -Recurse -Force
}

# Legcord only loads plugins that are turned on in its settings.
Copy-Item -LiteralPath $datei -Destination "$datei.sicherung-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
if (-not $e.pluginStates) { $e | Add-Member -Force pluginStates ([pscustomobject]@{}) }
$e.pluginStates | Add-Member -Force $id $true
[IO.File]::WriteAllText($datei, ($e | ConvertTo-Json -Depth 30), (New-Object Text.UTF8Encoding $false))

if (@($e.mods) -notcontains 'equicord') { Write-Warning 'Equicord is not turned on in Legcord. The buttons do not work without Equicord. Please select it as the mod in the Legcord settings.' }
Write-Host 'Done. Start Legcord and the Stream Deck app again.'
