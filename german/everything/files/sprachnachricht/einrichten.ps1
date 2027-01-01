# Installiert die Discord-Tasten: ein Plugin für Legcord, eins für die Stream-Deck-Software.
# Beide Programme müssen dafür ganz beendet sein (auch unten rechts im Infobereich).
# Alles wird kopiert, der entpackte Ordner darf danach gelöscht werden.
$ErrorActionPreference = 'Stop'
$legcord = Join-Path $env:APPDATA 'legcord'
$elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
$id = 'streamdeck-sprachnachricht'
$sdPlugin = 'local.sprachnachricht.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

foreach ($d in "$PSScriptRoot\legcord\main.mjs", "$PSScriptRoot\$sdPlugin\manifest.json") {
    if (-not (Test-Path -LiteralPath $d)) { Halt "Diese Datei fehlt: $d. Bitte das ZIP ganz entpacken." }
}
if (-not (Test-Path -LiteralPath $elgato)) { Halt 'Die Stream-Deck-Software fehlt oder wurde noch nie gestartet. Bitte installieren, einmal starten, wieder beenden und dann dieses Skript noch einmal ausführen.' }
$datei = Join-Path $legcord 'storage\settings.json'
if (-not (Test-Path -LiteralPath $datei)) { Halt 'Legcord fehlt oder wurde noch nie gestartet. Die Tasten gehen nur mit Legcord, nicht mit dem normalen Discord. Bitte Legcord installieren, einmal starten, dabei Equicord auswählen, anmelden, wieder ganz beenden und dann dieses Skript noch einmal ausführen.' }

$laeuft = Get-Process Legcord, StreamDeck -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name -Unique
if ($laeuft) { Halt "Bitte zuerst ganz beenden, auch unten rechts im Infobereich: $($laeuft -join ', ')" }

$e = $null
try { $e = [IO.File]::ReadAllText($datei) | ConvertFrom-Json } catch { }
if ($e -isnot [Management.Automation.PSCustomObject]) { Halt "Die Einstellungen von Legcord sind nicht lesbar: $datei. Bitte Legcord einmal starten und wieder beenden." }

foreach ($paar in @(@("$PSScriptRoot\legcord", "$legcord\plugins\$id"), @("$PSScriptRoot\$sdPlugin", "$elgato\Plugins\$sdPlugin"))) {
    New-Item -ItemType Directory -Force -Path $paar[1] | Out-Null
    Get-ChildItem -LiteralPath $paar[0] -Force | Copy-Item -Destination $paar[1] -Recurse -Force
}

# Legcord lädt nur Plugins, die in den Einstellungen eingeschaltet sind.
Copy-Item -LiteralPath $datei -Destination "$datei.sicherung-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
if (-not $e.pluginStates) { $e | Add-Member -Force pluginStates ([pscustomobject]@{}) }
$e.pluginStates | Add-Member -Force $id $true
[IO.File]::WriteAllText($datei, ($e | ConvertTo-Json -Depth 30), (New-Object Text.UTF8Encoding $false))

if (@($e.mods) -notcontains 'equicord') { Write-Warning 'In Legcord ist Equicord nicht eingeschaltet. Ohne Equicord gehen die Tasten nicht. Bitte in den Einstellungen von Legcord als Mod auswählen.' }
Write-Host 'Fertig. Legcord und die Stream-Deck-Software wieder starten.'
