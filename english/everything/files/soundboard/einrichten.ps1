# Compiles Soundboard.exe and installs the "Soundboard" plugin. The Stream Deck app has to be closed for this.
# The page itself is added to the profile by seite-anlegen.js.
# Use -Sounds <folder> to choose where the sounds are stored. Everything else is copied, so you can delete the unzipped folder afterwards.
param([string]$Sounds)
$ErrorActionPreference = 'Stop'
$name = 'local.soundboard.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
$dateien = Split-Path -Parent $PSScriptRoot
foreach ($d in "$PSScriptRoot\$name\manifest.json", "$PSScriptRoot\uebersetzen.ps1", "$PSScriptRoot\Soundboard.cs", "$PSScriptRoot\SoundFenster.cs", "$dateien\frag-claude\Gemeinsam.cs") {
    if (-not (Test-Path -LiteralPath $d)) { Halt "This file is missing: $d. Please unzip the whole ZIP, including the frag-claude folder." }
}
if (-not (Test-Path -LiteralPath (Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'))) { Halt 'The Windows C# compiler is missing. You need 64-bit Windows and .NET Framework 4.8.' }
if (-not (Test-Path -LiteralPath $elgato)) { Halt 'The Stream Deck app is missing or has never been started. Please install it, start it once, close it again and then run this script again.' }
if (Get-Process StreamDeck -ErrorAction SilentlyContinue) { Halt 'Please quit the Stream Deck app first, also in the system tray at the bottom right.' }
$ziel = Join-Path $elgato "Plugins\$name"

# Where are the sounds? The plugin only knows this from ordner.txt. In this order: -Sounds, the "Soundboard" folder in the project
# (so run this script again after moving the project), the folder used so far, the music folder.
$bisher = ''
if (Test-Path -LiteralPath "$ziel\ordner.txt") { $bisher = [IO.File]::ReadAllText("$ziel\ordner.txt").Trim() }
if ($Sounds) {
    if (-not [IO.Path]::IsPathRooted($Sounds)) { $Sounds = Join-Path (Get-Location -PSProvider FileSystem).ProviderPath $Sounds }
} else {
    $projekt = Join-Path ([IO.Path]::GetFullPath("$PSScriptRoot\..\..\..")) 'Soundboard'
    # If the unzipped folder itself is called "Soundboard", that is not the one: it contains "dateien" or "files" and may get deleted.
    if ((Test-Path -LiteralPath $projekt -PathType Container) -and -not (Test-Path -LiteralPath "$projekt\dateien") -and -not (Test-Path -LiteralPath "$projekt\files") -and -not "$PSScriptRoot\".StartsWith("$projekt\", [StringComparison]::OrdinalIgnoreCase)) { $Sounds = $projekt }
    elseif ($bisher -and (Test-Path -LiteralPath $bisher -PathType Container)) { $Sounds = $bisher }
    else {
        $musik = [Environment]::GetFolderPath('MyMusic')
        if (-not $musik) { $musik = Join-Path $env:USERPROFILE 'Music' }
        $Sounds = Join-Path $musik 'Soundboard'
    }
}
try { $Sounds = [IO.Directory]::CreateDirectory($Sounds).FullName } catch { Halt "Could not create the folder for the sounds: $Sounds. Use -Sounds <folder> to pick a different one." }

New-Item -ItemType Directory -Force -Path $ziel | Out-Null
try { & "$PSScriptRoot\uebersetzen.ps1" -Ziel $ziel } catch { Halt "Compiling failed: $($_.Exception.Message)" }
if (-not (Test-Path -LiteralPath "$ziel\Soundboard.exe")) { Halt 'Compiling failed.' }
Get-ChildItem -LiteralPath "$PSScriptRoot\$name" -Force | Copy-Item -Destination $ziel -Recurse -Force
[IO.File]::WriteAllText("$ziel\ordner.txt", $Sounds)
Write-Host "Sounds: $Sounds"
if ($bisher -and $bisher.TrimEnd('\') -ne $Sounds.TrimEnd('\') -and (Test-Path -LiteralPath $bisher)) { Write-Warning "Your sounds used to be in $bisher. They are not moved automatically." }

# Soundboard.exe also looks where winget puts its programs. They often show up in PATH only after signing in again.
$winget = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet'
$fehlt = @('yt-dlp', 'ffmpeg', 'ffprobe' | Where-Object {
    -not (Get-Command "$_.exe" -CommandType Application -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath "$winget\Links\$_.exe") -and
    -not (Get-ChildItem -LiteralPath "$winget\Packages" -Filter "$_.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1)
})
if ($fehlt) { Write-Warning "Still missing for adding sounds: $($fehlt -join ', '). Type this in a terminal: winget install yt-dlp.yt-dlp (includes ffmpeg)" }
Write-Host 'Done. Start the Stream Deck app again.'
