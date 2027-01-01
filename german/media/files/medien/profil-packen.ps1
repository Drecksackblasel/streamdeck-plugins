# Packt das aktuelle Profil als "Claude-Seiten.streamDeckProfile" in den Plugin-Ordner (Einzelheiten in profil-packen.js).
param([Parameter(Mandatory)][string]$Profil)
$ErrorActionPreference = 'Stop'
$node = Get-ChildItem "$env:APPDATA\Elgato\StreamDeck\NodeJS\*\node.exe" | Sort-Object FullName | Select-Object -Last 1 -ExpandProperty FullName
$temp = Join-Path $env:TEMP "claude-seiten-$PID"
New-Item -ItemType Directory -Path $temp | Out-Null
try {
    & $node "$PSScriptRoot\profil-packen.js" $Profil $temp
    if ($LASTEXITCODE) { throw 'Packen fehlgeschlagen.' }
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $datei = "$PSScriptRoot\local.medien.sdPlugin\Claude-Seiten.streamDeckProfile"
    if (Test-Path -LiteralPath $datei) { Remove-Item -LiteralPath $datei }
    $zip = [IO.Compression.ZipFile]::Open($datei, 'Create')
    try {
        foreach ($f in Get-ChildItem $temp -Recurse -File) {
            # Im Archiv müssen Schrägstriche stehen.
            $name = $f.FullName.Substring($temp.Length + 1).Replace('\', '/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $name)
        }
    } finally { $zip.Dispose() }
    Write-Host "Fertig: $datei"
} finally { Remove-Item -LiteralPath $temp -Recurse -Force }