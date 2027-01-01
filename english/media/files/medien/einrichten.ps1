# Compiles the helper Medien.exe with the C# compiler included in Windows and installs the "Media" plugin.
# The Stream Deck app must be closed for this. With -Ziel <folder> everything goes somewhere else for testing.
# Everything is copied, the unzipped folder can be deleted afterwards.
param([string]$Ziel)
$ErrorActionPreference = 'Stop'
$name = 'local.medien.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$net = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319'
$winmd = Join-Path $env:SystemRoot 'System32\WinMetadata'
if (-not (Test-Path -LiteralPath "$PSScriptRoot\Medien.cs")) { Halt 'The file Medien.cs is missing next to this script. Please unzip the whole ZIP.' }
if (-not $Ziel) {
    $elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
    if (-not (Test-Path -LiteralPath "$PSScriptRoot\$name\manifest.json")) { Halt "The folder $name is missing next to this script. Please unzip the whole ZIP." }
    if (-not (Test-Path -LiteralPath $elgato)) { Halt 'The Stream Deck app is missing or has never been started. Please install it, start it once, quit it and then run this script again.' }
    if (Get-Process StreamDeck -ErrorAction SilentlyContinue) { Halt 'Please quit the Stream Deck app first, also in the system tray at the bottom right.' }
    $Ziel = Join-Path $elgato "Plugins\$name"
}
foreach ($d in "$net\csc.exe", "$net\System.Runtime.dll", "$net\System.Runtime.InteropServices.WindowsRuntime.dll") {
    if (-not (Test-Path -LiteralPath $d)) { Halt "The C# compiler of Windows is missing or incomplete ($d). You need 64-bit Windows and .NET Framework 4.8." }
}
foreach ($d in 'Windows.Foundation.winmd', 'Windows.Media.winmd', 'Windows.Storage.winmd') {
    if (-not (Test-Path -LiteralPath "$winmd\$d")) { Halt "A part of Windows is missing: $winmd\$d. You need Windows 10 version 1809 or later, or Windows 11." }
}

New-Item -ItemType Directory -Force -Path $Ziel | Out-Null
& "$net\csc.exe" /nologo /target:exe /optimize /codepage:65001 "/out:$Ziel\Medien.exe" `
    /r:System.Core.dll /r:System.Drawing.dll "/r:$net\System.Runtime.dll" "/r:$net\System.Runtime.InteropServices.WindowsRuntime.dll" `
    "/r:$winmd\Windows.Foundation.winmd" "/r:$winmd\Windows.Media.winmd" "/r:$winmd\Windows.Storage.winmd" `
    (Join-Path $PSScriptRoot 'Medien.cs')
if ($LASTEXITCODE) { Halt 'Compiling failed, see the reason above. You need Windows 10 version 1809 or later, or Windows 11.' }
if (Test-Path -LiteralPath "$PSScriptRoot\$name") { Get-ChildItem -LiteralPath "$PSScriptRoot\$name" -Force | Copy-Item -Destination $Ziel -Recurse -Force }
Write-Host 'Done. Start the Stream Deck app and drag "Back", "Play/Pause" and "Next" from the "Media" group onto buttons.'
