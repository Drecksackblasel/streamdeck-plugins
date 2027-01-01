# Übersetzt FragClaude.cs mit dem in Windows enthaltenen C#-Compiler und legt das Programm neben die anderen Skripte.
# Alles landet in C:\ProgramData\StreamDeck-Claude, der entpackte Ordner darf danach gelöscht werden.
$ErrorActionPreference = 'Stop'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$ziel = Join-Path $env:ProgramData 'StreamDeck-Claude'
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$quellen = (Join-Path $PSScriptRoot 'FragClaude.cs'), (Join-Path $PSScriptRoot 'Gemeinsam.cs')
foreach ($q in $quellen) { if (-not (Test-Path -LiteralPath $q)) { Halt "Diese Datei fehlt: $q. Bitte das ZIP ganz entpacken." } }
if (-not (Test-Path -LiteralPath $csc)) { Halt 'Der C#-Compiler von Windows fehlt. Nötig sind ein 64-Bit-Windows und das .NET Framework 4.8.' }

# Zuerst daneben übersetzen: Bei einem Fehler bleibt das alte Programm erhalten.
$neu = Join-Path $ziel "neu-$PID"
New-Item -ItemType Directory -Force -Path $neu | Out-Null
& $csc /nologo /target:winexe /optimize /codepage:65001 "/out:$neu\FragClaude.exe" `
    /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll $quellen
if ($LASTEXITCODE) { Remove-Item -LiteralPath $neu -Recurse -Force; Halt 'Übersetzen fehlgeschlagen, der Grund steht darüber.' }

# Ein offenes Fenster sperrt die Datei gegen Überschreiben, aber nicht gegen Umbenennen.
Remove-Item "$ziel\FragClaude.alt*.exe" -Force -ErrorAction SilentlyContinue
if (Test-Path "$ziel\FragClaude.exe") { Rename-Item "$ziel\FragClaude.exe" "FragClaude.alt$(Get-Date -Format 'HHmmss').exe" }
Move-Item -LiteralPath "$neu\FragClaude.exe" -Destination "$ziel\FragClaude.exe"
Remove-Item -LiteralPath $neu -Recurse -Force

if (-not (Get-Command claude.exe -CommandType Application -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath "$env:USERPROFILE\.local\bin\claude.exe")) {
    Write-Warning 'Claude Code (claude.exe) fehlt. Ohne das antwortet nichts. Bitte installieren und anmelden: https://claude.com/claude-code'
}
Write-Host "Fertig: $ziel\FragClaude.exe. In der Stream-Deck-Software mit der Aktion `"Öffnen`" auf eine Taste legen."
