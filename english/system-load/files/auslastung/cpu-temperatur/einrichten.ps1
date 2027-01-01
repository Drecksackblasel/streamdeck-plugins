# Sets up the helper program for the CPU temperature. Asks for admin rights.
# AMD's "Ryzen Master Monitoring SDK" must be installed first.
# -Entfernen (remove) undoes everything (task, program, driver service). AMD's package itself stays installed.
param([switch]$Entfernen, [string]$Benutzer, [string]$Ergebnis)
$ErrorActionPreference = 'Stop'
$aufgabe = 'StreamDeck CPU-Temperatur'
$ordner = Join-Path $env:ProgramFiles 'StreamDeck-Claude'  # only admins may write here
$exe = Join-Path $ordner 'CpuTemperatur.exe'
$treiber = 'AMDRyzenMasterDriverV32'                       # name from AMD's GlobalDef.h

$ich = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not (New-Object Security.Principal.WindowsPrincipal $ich).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    $datei = Join-Path $env:TEMP "cpu-temperatur-$PID.txt"
    $argumente = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Benutzer `"$($ich.Name)`" -Ergebnis `"$datei`""
    if ($Entfernen) { $argumente += ' -Entfernen' }
    Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList $argumente
    if (Test-Path $datei) { Get-Content $datei -Encoding UTF8; Remove-Item $datei }
    exit
}

$zeilen = New-Object Collections.Generic.List[string]
function Add-Zeile($text) { $zeilen.Add($text); Write-Host $text }
try {
    if (Get-ScheduledTask -TaskName $aufgabe -ErrorAction SilentlyContinue) {
        Stop-ScheduledTask -TaskName $aufgabe
        Unregister-ScheduledTask -TaskName $aufgabe -Confirm:$false
    }
    Get-Process CpuTemperatur -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe } | Stop-Process -Force
    Start-Sleep -Milliseconds 500

    if ($Entfernen) {
        if (Test-Path $exe) { Remove-Item $exe }
        if ((Test-Path $ordner) -and -not (Get-ChildItem $ordner -Force)) { Remove-Item $ordner }
        if (Get-CimInstance Win32_SystemDriver -Filter "Name='$treiber'") {
            sc.exe stop $treiber | Out-Null
            sc.exe delete $treiber | Out-Null
        }
        Add-Zeile 'Removed.'
        return
    }

    $sdk = [Environment]::GetEnvironmentVariable('AMDRMMONITORSDKPATH', 'Machine')
    if (-not $sdk) { throw "AMD's Ryzen Master Monitoring SDK is not installed." }
    foreach ($d in 'Platform.dll', 'Device.dll', 'AMDRyzenMasterDriver.sys') {
        $s = Get-AuthenticodeSignature (Join-Path $sdk "bin\$d")
        if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch 'O=Advanced Micro Devices') { throw "$d is not signed by AMD." }
    }

    New-Item -ItemType Directory -Force -Path $ordner | Out-Null
    $csc = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $meldung = & $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$exe" (Join-Path (Split-Path -Parent $PSCommandPath) 'CpuTemperatur.cs')
    if ($LASTEXITCODE) { throw "Compiling failed: $meldung" }
    Add-Zeile "Program: $exe"

    # Create the driver service the same way AMD's sample program does
    if (-not (Get-CimInstance Win32_SystemDriver -Filter "Name='$treiber'")) {
        sc.exe create $treiber type= kernel start= auto binPath= (Join-Path $sdk 'bin\AMDRyzenMasterDriver.sys') | Out-Null
        if ($LASTEXITCODE) { throw "Driver service not created (error $LASTEXITCODE)" }
    }
    sc.exe start $treiber | Out-Null
    $code = $LASTEXITCODE
    if ($code -and $code -ne 1056) { throw "Driver does not start (error $code)" }  # 1056 = already running
    Add-Zeile "Driver: $((Get-CimInstance Win32_SystemDriver -Filter "Name='$treiber'").State)"

    $probe = Join-Path $ordner 'probe.txt'
    $p = Start-Process $exe -ArgumentList '--einmal', "`"$probe`"" -PassThru
    if (-not $p.WaitForExit(20000)) { $p.Kill(); throw 'Test reading does not respond' }
    if (-not (Test-Path $probe)) { throw "Test reading crashed (code $($p.ExitCode))" }
    Add-Zeile "Test reading: $((Get-Content $probe -Encoding UTF8) -join ' / ')"
    Remove-Item $probe

    if (-not $Benutzer) { $Benutzer = $ich.Name }
    $einstellung = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $aufgabe -Description 'Reads the CPU temperature for the Stream Deck' `
        -Action (New-ScheduledTaskAction -Execute $exe) -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $Benutzer) `
        -Principal (New-ScheduledTaskPrincipal -UserId $Benutzer -LogonType Interactive -RunLevel Highest) -Settings $einstellung | Out-Null
    Start-ScheduledTask -TaskName $aufgabe
    Start-Sleep 1
    Add-Zeile "Task: $((Get-ScheduledTask -TaskName $aufgabe).State)"
    Add-Zeile 'Done.'
} catch {
    Add-Zeile "ERROR: $($_.Exception.Message)"
} finally {
    if ($Ergebnis) { $zeilen | Out-File $Ergebnis -Encoding utf8 }
}
