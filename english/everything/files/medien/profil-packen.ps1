# Packs the current profile into the plugin folder as "Claude-Pages.streamDeckProfile" (details in profil-packen.js).
param([Parameter(Mandatory)][string]$Profil)
$ErrorActionPreference = 'Stop'
$node = Get-ChildItem "$env:APPDATA\Elgato\StreamDeck\NodeJS\*\node.exe" | Sort-Object FullName | Select-Object -Last 1 -ExpandProperty FullName
$temp = Join-Path $env:TEMP "claude-pages-$PID"
New-Item -ItemType Directory -Path $temp | Out-Null
try {
    & $node "$PSScriptRoot\profil-packen.js" $Profil $temp
    if ($LASTEXITCODE) { throw 'Packing failed.' }
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $datei = "$PSScriptRoot\local.medien.sdPlugin\Claude-Pages.streamDeckProfile"
    if (Test-Path -LiteralPath $datei) { Remove-Item -LiteralPath $datei }
    $zip = [IO.Compression.ZipFile]::Open($datei, 'Create')
    try {
        foreach ($f in Get-ChildItem $temp -Recurse -File) {
            # The archive needs forward slashes.
            $name = $f.FullName.Substring($temp.Length + 1).Replace('\', '/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $name)
        }
    } finally { $zip.Dispose() }
    Write-Host "Done: $datei"
} finally { Remove-Item -LiteralPath $temp -Recurse -Force }