# Übersetzt Soundboard.exe und installiert das Plugin "Soundboard". Die Stream-Deck-Software muss dafür beendet sein.
# Die Seite selbst fügt seite-anlegen.js ins Profil ein.
# Mit -Sounds <Ordner> bestimmst du, wo die Sounds liegen. Alles andere wird kopiert, der entpackte Ordner darf danach gelöscht werden.
param([string]$Sounds)
$ErrorActionPreference = 'Stop'
$name = 'local.soundboard.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
$dateien = Split-Path -Parent $PSScriptRoot
foreach ($d in "$PSScriptRoot\$name\manifest.json", "$PSScriptRoot\uebersetzen.ps1", "$PSScriptRoot\Soundboard.cs", "$PSScriptRoot\SoundFenster.cs", "$dateien\frag-claude\Gemeinsam.cs") {
    if (-not (Test-Path -LiteralPath $d)) { Halt "Diese Datei fehlt: $d. Bitte das ZIP ganz entpacken, der Ordner frag-claude gehört dazu." }
}
if (-not (Test-Path -LiteralPath (Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'))) { Halt 'Der C#-Compiler von Windows fehlt. Nötig sind ein 64-Bit-Windows und das .NET Framework 4.8.' }
if (-not (Test-Path -LiteralPath $elgato)) { Halt 'Die Stream-Deck-Software fehlt oder wurde noch nie gestartet. Bitte installieren, einmal starten, wieder beenden und dann dieses Skript noch einmal ausführen.' }
if (Get-Process StreamDeck -ErrorAction SilentlyContinue) { Halt 'Bitte zuerst die Stream-Deck-Software beenden, auch unten rechts im Infobereich.' }
$ziel = Join-Path $elgato "Plugins\$name"

# Wo liegen die Sounds? Das Plugin erfährt es nur aus ordner.txt. Der Reihe nach: -Sounds, der Ordner "Soundboard" im Projekt
# (nach einem Umzug des Projekts also dieses Skript noch einmal ausführen), der bisher benutzte Ordner, der Musikordner.
$bisher = ''
if (Test-Path -LiteralPath "$ziel\ordner.txt") { $bisher = [IO.File]::ReadAllText("$ziel\ordner.txt").Trim() }
if ($Sounds) {
    if (-not [IO.Path]::IsPathRooted($Sounds)) { $Sounds = Join-Path (Get-Location -PSProvider FileSystem).ProviderPath $Sounds }
} else {
    $projekt = Join-Path ([IO.Path]::GetFullPath("$PSScriptRoot\..\..\..")) 'Soundboard'
    # Heißt der entpackte Ordner selbst "Soundboard", ist er nicht gemeint: Er enthält "dateien" oder "files" und wird vielleicht gelöscht.
    if ((Test-Path -LiteralPath $projekt -PathType Container) -and -not (Test-Path -LiteralPath "$projekt\dateien") -and -not (Test-Path -LiteralPath "$projekt\files") -and -not "$PSScriptRoot\".StartsWith("$projekt\", [StringComparison]::OrdinalIgnoreCase)) { $Sounds = $projekt }
    elseif ($bisher -and (Test-Path -LiteralPath $bisher -PathType Container)) { $Sounds = $bisher }
    else {
        $musik = [Environment]::GetFolderPath('MyMusic')
        if (-not $musik) { $musik = Join-Path $env:USERPROFILE 'Music' }
        $Sounds = Join-Path $musik 'Soundboard'
    }
}
try { $Sounds = [IO.Directory]::CreateDirectory($Sounds).FullName } catch { Halt "Der Ordner für die Sounds ließ sich nicht anlegen: $Sounds. Mit -Sounds <Ordner> kannst du einen anderen nehmen." }

New-Item -ItemType Directory -Force -Path $ziel | Out-Null
try { & "$PSScriptRoot\uebersetzen.ps1" -Ziel $ziel } catch { Halt "Übersetzen fehlgeschlagen: $($_.Exception.Message)" }
if (-not (Test-Path -LiteralPath "$ziel\Soundboard.exe")) { Halt 'Übersetzen fehlgeschlagen.' }
Get-ChildItem -LiteralPath "$PSScriptRoot\$name" -Force | Copy-Item -Destination $ziel -Recurse -Force
[IO.File]::WriteAllText("$ziel\ordner.txt", $Sounds)
Write-Host "Sounds: $Sounds"
if ($bisher -and $bisher.TrimEnd('\') -ne $Sounds.TrimEnd('\') -and (Test-Path -LiteralPath $bisher)) { Write-Warning "Bisher lagen die Sounds in $bisher. Sie ziehen nicht von selbst um." }

# Soundboard.exe sucht auch dort, wo winget die Programme ablegt. Im Pfad stehen sie oft erst nach einer neuen Anmeldung.
$winget = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet'
$fehlt = @('yt-dlp', 'ffmpeg', 'ffprobe' | Where-Object {
    -not (Get-Command "$_.exe" -CommandType Application -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath "$winget\Links\$_.exe") -and
    -not (Get-ChildItem -LiteralPath "$winget\Packages" -Filter "$_.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1)
})
if ($fehlt) { Write-Warning "Zum Hinzufügen von Sounds fehlt noch: $($fehlt -join ', '). Im Terminal eingeben: winget install yt-dlp.yt-dlp (bringt ffmpeg mit)" }
Write-Host 'Fertig. Stream-Deck-Software wieder starten.'
