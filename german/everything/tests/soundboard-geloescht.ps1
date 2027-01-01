# Prüft im echten Fenster des Soundboards: löschen, zurückholen, Bild und Name dabei. Arbeitet nur in <Ausgabeordner>, es ist nichts zu hören.
# Aufruf: powershell -ExecutionPolicy Bypass -File soundboard-geloescht.ps1 -Ausgabe <Temp-Ordner>. Grün ist er, wenn am Ende ALLES OK steht.
param([Parameter(Mandatory = $true)][string]$Ausgabe)
$ErrorActionPreference = 'Stop'
$quelle = (Resolve-Path -LiteralPath "$PSScriptRoot\..\files").ProviderPath
$ordner = Join-Path $Ausgabe "geloescht-$PID"
New-Item -ItemType Directory -Force -Path "$ordner\bib" | Out-Null

$exe = Join-Path $ordner 'pruefung.exe'
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /main:Pruefung /platform:x64 /codepage:65001 "/out:$exe" `
    /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll /r:Microsoft.VisualBasic.dll `
    "$quelle\soundboard\Soundboard.cs" "$quelle\soundboard\SoundFenster.cs" "$quelle\frag-claude\Gemeinsam.cs" "$PSScriptRoot\soundboard-geloescht.cs"
if ($LASTEXITCODE) { throw 'Übersetzen fehlgeschlagen.' }

# Rotes Video mit 35 s Ton und eine Tondatei ohne Bild.
ffmpeg -nostdin -v error -y -f lavfi -i 'color=red:s=320x180:r=5' -f lavfi -i 'sine=440' -t 35 -c:v mpeg4 -q:v 2 -c:a aac "$ordner\video.mp4"
ffmpeg -nostdin -v error -y -f lavfi -i 'sine=330' -t 35 "$ordner\ton.wav"

$env:STREAMDECK_SOUNDBOARD = "$ordner\bib"
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
& $exe "$ordner\video.mp4" "$ordner\ton.wav" "$ordner\fenster.png"
$code = $LASTEXITCODE
Write-Host "Bild des Fensters: $ordner\fenster.png"
exit $code
