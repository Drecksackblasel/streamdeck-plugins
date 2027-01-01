# Richtet das Hilfsprogramm für die CPU-Temperatur ein. Fragt nach Adminrechten.
# Vorher muss AMDs "Ryzen Master Monitoring SDK" installiert sein.
# -Entfernen nimmt alles wieder zurück (Aufgabe, Programm, Treiberdienst). AMDs Paket selbst bleibt installiert.
param([switch]$Entfernen, [string]$Benutzer, [string]$Ergebnis)
$ErrorActionPreference = 'Stop'
$aufgabe = 'StreamDeck CPU-Temperatur'
$ordner = Join-Path $env:ProgramFiles 'StreamDeck-Claude'  # hier dürfen nur Admins schreiben
$exe = Join-Path $ordner 'CpuTemperatur.exe'
$treiber = 'AMDRyzenMasterDriverV32'                       # Name aus AMDs GlobalDef.h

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
        Add-Zeile 'Entfernt.'
        return
    }

    $sdk = [Environment]::GetEnvironmentVariable('AMDRMMONITORSDKPATH', 'Machine')
    if (-not $sdk) { throw 'AMDs Ryzen Master Monitoring SDK ist nicht installiert.' }
    foreach ($d in 'Platform.dll', 'Device.dll', 'AMDRyzenMasterDriver.sys') {
        $s = Get-AuthenticodeSignature (Join-Path $sdk "bin\$d")
        if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch 'O=Advanced Micro Devices') { throw "$d ist nicht von AMD unterschrieben." }
    }

    New-Item -ItemType Directory -Force -Path $ordner | Out-Null
    $csc = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $meldung = & $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$exe" (Join-Path (Split-Path -Parent $PSCommandPath) 'CpuTemperatur.cs')
    if ($LASTEXITCODE) { throw "Übersetzen fehlgeschlagen: $meldung" }
    Add-Zeile "Programm: $exe"

    # Treiberdienst so anlegen, wie es AMDs Beispielprogramm macht
    if (-not (Get-CimInstance Win32_SystemDriver -Filter "Name='$treiber'")) {
        sc.exe create $treiber type= kernel start= auto binPath= (Join-Path $sdk 'bin\AMDRyzenMasterDriver.sys') | Out-Null
        if ($LASTEXITCODE) { throw "Treiberdienst nicht angelegt (Fehler $LASTEXITCODE)" }
    }
    sc.exe start $treiber | Out-Null
    $code = $LASTEXITCODE
    if ($code -and $code -ne 1056) { throw "Treiber startet nicht (Fehler $code)" }  # 1056 = läuft schon
    Add-Zeile "Treiber: $((Get-CimInstance Win32_SystemDriver -Filter "Name='$treiber'").State)"

    $probe = Join-Path $ordner 'probe.txt'
    $p = Start-Process $exe -ArgumentList '--einmal', "`"$probe`"" -PassThru
    if (-not $p.WaitForExit(20000)) { $p.Kill(); throw 'Probemessung antwortet nicht' }
    if (-not (Test-Path $probe)) { throw "Probemessung abgestürzt (Code $($p.ExitCode))" }
    Add-Zeile "Probemessung: $((Get-Content $probe -Encoding UTF8) -join ' / ')"
    Remove-Item $probe

    if (-not $Benutzer) { $Benutzer = $ich.Name }
    $einstellung = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $aufgabe -Description 'Liest die CPU-Temperatur für das Stream Deck' `
        -Action (New-ScheduledTaskAction -Execute $exe) -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $Benutzer) `
        -Principal (New-ScheduledTaskPrincipal -UserId $Benutzer -LogonType Interactive -RunLevel Highest) -Settings $einstellung | Out-Null
    Start-ScheduledTask -TaskName $aufgabe
    Start-Sleep 1
    Add-Zeile "Aufgabe: $((Get-ScheduledTask -TaskName $aufgabe).State)"
    Add-Zeile 'Fertig.'
} catch {
    Add-Zeile "FEHLER: $($_.Exception.Message)"
} finally {
    if ($Ergebnis) { $zeilen | Out-File $Ergebnis -Encoding utf8 }
}
