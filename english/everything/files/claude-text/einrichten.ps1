# Compiles ClaudeText.cs with the C# compiler included in Windows and creates one shortcut per button.
# Everything goes to C:\ProgramData\StreamDeck-Claude, you can delete the unzipped folder afterwards.
$ErrorActionPreference = 'Stop'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$ziel = Join-Path $env:ProgramData 'StreamDeck-Claude'
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$quellen = (Join-Path $PSScriptRoot 'ClaudeText.cs'), (Join-Path (Split-Path -Parent $PSScriptRoot) 'frag-claude\Gemeinsam.cs')
foreach ($q in $quellen) { if (-not (Test-Path -LiteralPath $q)) { Halt "This file is missing: $q. Please unzip the whole ZIP, including the frag-claude folder." } }
if (-not (Test-Path -LiteralPath $csc)) { Halt 'The Windows C# compiler is missing. You need 64-bit Windows and .NET Framework 4.8.' }

# Compile into a separate folder first: if something goes wrong, the old program is kept.
$neu = Join-Path $ziel "neu-$PID"
New-Item -ItemType Directory -Force -Path $neu | Out-Null
& $csc /nologo /target:winexe /optimize /codepage:65001 "/out:$neu\ClaudeText.exe" `
    /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll $quellen
if ($LASTEXITCODE) { Remove-Item -LiteralPath $neu -Recurse -Force; Halt 'Compiling failed, see the reason above.' }

# An open window keeps the file from being overwritten, but not from being renamed.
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
    Write-Warning 'Claude Code (claude.exe) is missing. Nothing will answer without it. Please install it and sign in: https://claude.com/claude-code'
}
Write-Host "Done. In the Stream Deck app, use the `"Open`" action to put each shortcut from $ziel on a button."
