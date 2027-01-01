# Übersetzt ClaudeText.cs mit dem in Windows enthaltenen C#-Compiler und legt je Taste eine Verknüpfung an.
# Alles landet in C:\ProgramData\StreamDeck-Claude, der entpackte Ordner darf danach gelöscht werden.
$ErrorActionPreference = 'Stop'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$ziel = Join-Path $env:ProgramData 'StreamDeck-Claude'
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$quellen = (Join-Path $PSScriptRoot 'ClaudeText.cs'), (Join-Path (Split-Path -Parent $PSScriptRoot) 'frag-claude\Gemeinsam.cs')
foreach ($q in $quellen) { if (-not (Test-Path -LiteralPath $q)) { Halt "Diese Datei fehlt: $q. Bitte das ZIP ganz entpacken, der Ordner frag-claude gehört dazu." } }
if (-not (Test-Path -LiteralPath $csc)) { Halt 'Der C#-Compiler von Windows fehlt. Nötig sind ein 64-Bit-Windows und das .NET Framework 4.8.' }

# Zuerst daneben übersetzen: Bei einem Fehler bleibt das alte Programm erhalten.
$neu = Join-Path $ziel "neu-$PID"
New-Item -ItemType Directory -Force -Path $neu | Out-Null
& $csc /nologo /target:winexe /optimize /codepage:65001 "/out:$neu\ClaudeText.exe" `
    /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll $quellen
if ($LASTEXITCODE) { Remove-Item -LiteralPath $neu -Recurse -Force; Halt 'Übersetzen fehlgeschlagen, der Grund steht darüber.' }

# Ein offenes Fenster sperrt die Datei gegen Überschreiben, aber nicht gegen Umbenennen.
Remove-Item "$ziel\ClaudeText.alt*.exe" -Force -ErrorAction SilentlyContinue
if (Test-Path "$ziel\ClaudeText.exe") { Rename-Item "$ziel\ClaudeText.exe" "ClaudeText.alt$(Get-Date -Format 'HHmmss').exe" }
Move-Item -LiteralPath "$neu\ClaudeText.exe" -Destination "$ziel\ClaudeText.exe"
Remove-Item -LiteralPath $neu -Recurse -Force

$shell = New-Object -ComObject WScript.Shell
$tasten = @{ 'text-verbessern' = 'verbessern'; 'text-uebersetzen' = 'uebersetzen'; 'text-antworten' = 'antworten'; 'text-erklaeren' = 'erklaeren'; 'tagesbericht' = 'tagesbericht' }
foreach ($name in $tasten.Keys) {
    $v = $shell.CreateShortcut("$ziel\$name.lnk")
    $v.TargetPath = "$ziel\ClaudeText.exe"
    $v.Arguments = $tasten[$name]
    $v.WorkingDirectory = $ziel
    $v.Save()
}
if (-not (Get-Command claude.exe -CommandType Application -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath "$env:USERPROFILE\.local\bin\claude.exe")) {
    Write-Warning 'Claude Code (claude.exe) fehlt. Ohne das antwortet nichts. Bitte installieren und anmelden: https://claude.com/claude-code'
}
Write-Host "Fertig. In der Stream-Deck-Software mit der Aktion `"Öffnen`" je eine Verknüpfung aus $ziel auf eine Taste legen."
