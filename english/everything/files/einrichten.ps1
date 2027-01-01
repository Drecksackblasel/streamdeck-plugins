# Copies the scripts to a fixed location and creates the shortcuts that the buttons open.
# Everything goes to C:\ProgramData\StreamDeck-Claude, you can delete the unzipped folder afterwards.
$ErrorActionPreference = 'Stop'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }
$ziel = Join-Path $env:ProgramData 'StreamDeck-Claude'

foreach ($d in 'fenster.ps1', 'projekt.ps1') {
    if (-not (Test-Path -LiteralPath "$PSScriptRoot\$d")) { Halt "The file $d is missing next to this script. Please unzip the whole ZIP." }
}
New-Item -ItemType Directory -Force -Path $ziel | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot\fenster.ps1", "$PSScriptRoot\projekt.ps1" -Destination $ziel -Force
# No longer needed and may be missing from the ZIP.
if (Test-Path -LiteralPath "$PSScriptRoot\erweiterung") { Copy-Item -LiteralPath "$PSScriptRoot\erweiterung" -Destination $ziel -Recurse -Force }

$shell = New-Object -ComObject WScript.Shell
$aufrufe = @{ 'anruf' = 'fenster.ps1" -Name anruf'; 'chat' = 'fenster.ps1" -Name chat'; 'projekt' = 'projekt.ps1"' }
foreach ($name in $aufrufe.Keys) {
    $v = $shell.CreateShortcut((Join-Path $ziel "$name.lnk"))
    $v.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $v.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ziel\$($aufrufe[$name])"
    $v.WindowStyle = 7
    $v.Save()
}
if (-not (Get-Command claude -CommandType Application -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath "$env:USERPROFILE\.local\bin\claude.exe")) {
    Write-Warning 'Claude Code is missing, the "Claude Code" button needs it. Please install it and sign in: https://claude.com/claude-code'
}
if (-not (@("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path -LiteralPath $_ })) {
    Write-Warning 'Microsoft Edge is missing, the "Claude Call" and "New Chat" buttons need it.'
}
Write-Host "Done. The scripts are in $ziel"
Write-Host 'In the Stream Deck app, use the "Open" action to put each of these files on a button:'
Write-Host '  projekt.lnk = Claude Code, anruf.lnk = Claude Call, chat.lnk = New Chat'
