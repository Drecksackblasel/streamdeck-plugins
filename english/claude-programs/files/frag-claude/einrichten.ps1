# Compiles FragClaude.cs with the C# compiler included in Windows and puts the program next to the other scripts.
# Everything goes to C:\ProgramData\StreamDeck-Claude, you can delete the unzipped folder afterwards.
$ErrorActionPreference = 'Stop'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$ziel = Join-Path $env:ProgramData 'StreamDeck-Claude'
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$quellen = (Join-Path $PSScriptRoot 'FragClaude.cs'), (Join-Path $PSScriptRoot 'Gemeinsam.cs')
foreach ($q in $quellen) { if (-not (Test-Path -LiteralPath $q)) { Halt "This file is missing: $q. Please unzip the whole ZIP." } }
if (-not (Test-Path -LiteralPath $csc)) { Halt 'The Windows C# compiler is missing. You need 64-bit Windows and .NET Framework 4.8.' }

# Compile into a separate folder first: if something goes wrong, the old program is kept.
$neu = Join-Path $ziel "neu-$PID"
New-Item -ItemType Directory -Force -Path $neu | Out-Null
& $csc /nologo /target:winexe /optimize /codepage:65001 "/out:$neu\FragClaude.exe" `
    /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll $quellen
if ($LASTEXITCODE) { Remove-Item -LiteralPath $neu -Recurse -Force; Halt 'Compiling failed, see the reason above.' }

# An open window keeps the file from being overwritten, but not from being renamed.
Remove-Item "$ziel\FragClaude.alt*.exe" -Force -ErrorAction SilentlyContinue
if (Test-Path "$ziel\FragClaude.exe") { Rename-Item "$ziel\FragClaude.exe" "FragClaude.alt$(Get-Date -Format 'HHmmss').exe" }
Move-Item -LiteralPath "$neu\FragClaude.exe" -Destination "$ziel\FragClaude.exe"
Remove-Item -LiteralPath $neu -Recurse -Force

if (-not (Get-Command claude.exe -CommandType Application -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath "$env:USERPROFILE\.local\bin\claude.exe")) {
    Write-Warning 'Claude Code (claude.exe) is missing. Nothing will answer without it. Please install it and sign in: https://claude.com/claude-code'
}
Write-Host "Done: $ziel\FragClaude.exe. In the Stream Deck app, use the `"Open`" action to put it on a button."
