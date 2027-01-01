# Übersetzt den Helfer Medien.exe mit dem in Windows enthaltenen C#-Compiler und installiert das Plugin "Medien".
# Die Stream-Deck-Software muss dafür beendet sein. Mit -Ziel <Ordner> landet alles zum Testen woanders.
# Alles wird kopiert, der entpackte Ordner darf danach gelöscht werden.
param([string]$Ziel)
$ErrorActionPreference = 'Stop'
$name = 'local.medien.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$net = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319'
$winmd = Join-Path $env:SystemRoot 'System32\WinMetadata'
if (-not (Test-Path -LiteralPath "$PSScriptRoot\Medien.cs")) { Halt 'Die Datei Medien.cs fehlt neben diesem Skript. Bitte das ZIP ganz entpacken.' }
if (-not $Ziel) {
    $elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
    if (-not (Test-Path -LiteralPath "$PSScriptRoot\$name\manifest.json")) { Halt "Der Ordner $name fehlt neben diesem Skript. Bitte das ZIP ganz entpacken." }
    if (-not (Test-Path -LiteralPath $elgato)) { Halt 'Die Stream-Deck-Software fehlt oder wurde noch nie gestartet. Bitte installieren, einmal starten, wieder beenden und dann dieses Skript noch einmal ausführen.' }
    if (Get-Process StreamDeck -ErrorAction SilentlyContinue) { Halt 'Bitte zuerst die Stream-Deck-Software beenden, auch unten rechts im Infobereich.' }
    $Ziel = Join-Path $elgato "Plugins\$name"
}
foreach ($d in "$net\csc.exe", "$net\System.Runtime.dll", "$net\System.Runtime.InteropServices.WindowsRuntime.dll") {
    if (-not (Test-Path -LiteralPath $d)) { Halt "Der C#-Compiler von Windows fehlt oder ist unvollständig ($d). Nötig sind ein 64-Bit-Windows und das .NET Framework 4.8." }
}
foreach ($d in 'Windows.Foundation.winmd', 'Windows.Media.winmd', 'Windows.Storage.winmd') {
    if (-not (Test-Path -LiteralPath "$winmd\$d")) { Halt "Ein Teil von Windows fehlt: $winmd\$d. Nötig ist Windows 10 ab Version 1809 oder Windows 11." }
}

New-Item -ItemType Directory -Force -Path $Ziel | Out-Null
& "$net\csc.exe" /nologo /target:exe /optimize /codepage:65001 "/out:$Ziel\Medien.exe" `
    /r:System.Core.dll /r:System.Drawing.dll "/r:$net\System.Runtime.dll" "/r:$net\System.Runtime.InteropServices.WindowsRuntime.dll" `
    "/r:$winmd\Windows.Foundation.winmd" "/r:$winmd\Windows.Media.winmd" "/r:$winmd\Windows.Storage.winmd" `
    (Join-Path $PSScriptRoot 'Medien.cs')
if ($LASTEXITCODE) { Halt 'Übersetzen fehlgeschlagen, der Grund steht darüber. Nötig ist Windows 10 ab Version 1809 oder Windows 11.' }
if (Test-Path -LiteralPath "$PSScriptRoot\$name") { Get-ChildItem -LiteralPath "$PSScriptRoot\$name" -Force | Copy-Item -Destination $Ziel -Recurse -Force }
Write-Host 'Fertig. Stream-Deck-Software starten und "Zurück", "Play/Pause" und "Weiter" aus der Gruppe "Medien" auf Tasten ziehen.'
