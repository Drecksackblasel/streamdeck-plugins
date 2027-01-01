# Compiles Soundboard.exe to <Ziel>\Soundboard.exe with the C# compiler that comes with Windows.
param([Parameter(Mandatory = $true)][string]$Ziel)
$ErrorActionPreference = 'Stop'
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
New-Item -ItemType Directory -Force -Path $Ziel | Out-Null
$Ziel = (Resolve-Path -LiteralPath $Ziel).ProviderPath.TrimEnd('\')

# Compile next to it first: if something goes wrong, the old program is still there.
$neu = Join-Path $Ziel "Soundboard.neu$PID.exe"
& $csc /nologo /target:winexe /platform:x64 /optimize /codepage:65001 "/out:$neu" `
    /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll /r:Microsoft.VisualBasic.dll `
    (Join-Path $PSScriptRoot 'Soundboard.cs') (Join-Path $PSScriptRoot 'SoundFenster.cs') (Join-Path $PSScriptRoot '..\frag-claude\Gemeinsam.cs')
if ($LASTEXITCODE) { throw 'Compiling failed.' }

# A running program locks its file against overwriting, but not against renaming.
$exe = Join-Path $Ziel 'Soundboard.exe'
Get-ChildItem -LiteralPath $Ziel -Filter 'Soundboard.alt*.exe' | ForEach-Object { try { Remove-Item -LiteralPath $_.FullName -Force } catch { } }
if (Test-Path -LiteralPath $exe) { Rename-Item -LiteralPath $exe -NewName "Soundboard.alt$(Get-Date -Format 'yyyyMMddHHmmss').exe" }
Move-Item -LiteralPath $neu -Destination $exe
Get-ChildItem -LiteralPath $Ziel -Filter 'Soundboard.alt*.exe' | ForEach-Object { try { Remove-Item -LiteralPath $_.FullName -Force } catch { } }
Write-Host "Compiled: $exe"