# Kopiert die Skripte an einen festen Ort und legt die Verknüpfungen an, die die Tasten öffnen.
# Alles landet in C:\ProgramData\StreamDeck-Claude, der entpackte Ordner darf danach gelöscht werden.
$ErrorActionPreference = 'Stop'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }
$ziel = Join-Path $env:ProgramData 'StreamDeck-Claude'

foreach ($d in 'fenster.ps1', 'projekt.ps1') {
    if (-not (Test-Path -LiteralPath "$PSScriptRoot\$d")) { Halt "Die Datei $d fehlt neben diesem Skript. Bitte das ZIP ganz entpacken." }
}
New-Item -ItemType Directory -Force -Path $ziel | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot\fenster.ps1", "$PSScriptRoot\projekt.ps1" -Destination $ziel -Force
# Wird nicht mehr gebraucht und darf im ZIP fehlen.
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
    Write-Warning 'Claude Code fehlt, die Taste "Claude Code" braucht es. Bitte installieren und anmelden: https://claude.com/claude-code'
}
if (-not (@("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path -LiteralPath $_ })) {
    Write-Warning 'Microsoft Edge fehlt, die Tasten "Claude Call" und "Neuer Chat" brauchen es.'
}
Write-Host "Fertig. Die Skripte liegen in $ziel"
Write-Host 'In der Stream-Deck-Software mit der Aktion "Öffnen" je eine Datei von dort auf eine Taste legen:'
Write-Host '  projekt.lnk = Claude Code, anruf.lnk = Claude Call, chat.lnk = Neuer Chat'
