# Schalter: öffnet ein kleines Claude-Fenster (anruf oder chat) oder schließt es wieder.
param([Parameter(Mandatory)][ValidateSet('anruf', 'chat')][string]$Name)
$ErrorActionPreference = 'Stop'

# Drückt im Anruf-Fenster den Knopf für den Sprachmodus, über die Windows-Bedienungshilfen.
function Starte-Sprachmodus($prozess) {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $istKnopf = New-Object Windows.Automation.PropertyCondition(
        [Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Button)
    $ende = (Get-Date).AddSeconds(60)
    $versuche = 0
    while ((Get-Date) -lt $ende -and $versuche -lt 3) {
        Start-Sleep -Milliseconds 500
        $prozess.Refresh()
        if ($prozess.HasExited) { return }
        if ($prozess.MainWindowHandle -eq 0) { continue }
        try {
            $wurzel = [Windows.Automation.AutomationElement]::FromHandle($prozess.MainWindowHandle)
            $knopf = $wurzel.FindAll('Descendants', $istKnopf) | Where-Object {
                $_.Current.IsEnabled -and
                $_.Current.Name -match 'voice mode|voice chat|start voice|sprachmodus|sprachchat' -and
                $_.Current.Name -notmatch 'setting|einstellung|stop|end voice|exit|beenden|verlassen'
            } | Select-Object -First 1
            if (-not $knopf) { if ($versuche) { return }; continue }
            # Die Seite braucht nach dem Laden einen Moment, bis Knöpfe reagieren.
            Start-Sleep -Seconds 1
            $versuche++
            $knopf.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
            Start-Sleep -Seconds 8
        } catch { }   # Die Seite baut sich gerade um: gleich noch einmal versuchen.
    }
}

$sperre = New-Object System.Threading.Mutex($false, "Local\StreamDeckClaude-$Name")
if (-not $sperre.WaitOne(0)) { exit }
$fenster = $null
try {
    $daten = Join-Path $env:LOCALAPPDATA "StreamDeck-Claude\$Name"
    $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
              "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
        Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $edge) { throw 'Microsoft Edge wurde nicht gefunden.' }

    # Nur Edge-Prozesse mit diesem eigenen Profil, nie dein normales Edge.
    function Hole-Prozesse {
        $ids = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" |
            Where-Object { $_.CommandLine -and $_.CommandLine.Contains($daten) } |
            ForEach-Object { $_.ProcessId })
        if ($ids.Count) { @(Get-Process -Id $ids -ErrorAction SilentlyContinue) } else { @() }
    }

    $laufend = @(Hole-Prozesse)
    $offen = @($laufend | Where-Object { $_.MainWindowHandle -ne 0 })
    if ($laufend.Count) {
        $offen | ForEach-Object { [void]$_.CloseMainWindow() }
        for ($i = 0; $i -lt 10 -and @(Hole-Prozesse).Count; $i++) { Start-Sleep -Milliseconds 200 }
        Hole-Prozesse | Stop-Process -Force -ErrorAction SilentlyContinue
    }
    if (-not $offen.Count) {
        New-Item -ItemType Directory -Force -Path $daten | Out-Null
        $fenster = Start-Process -FilePath $edge -PassThru -ArgumentList @(
            "--user-data-dir=`"$daten`"", '--no-first-run', '--no-default-browser-check',
            '--disable-background-mode', '--autoplay-policy=no-user-gesture-required',
            '--window-size=480,760', '--app=https://claude.ai/new')
    }
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show("$_", 'Claude')
} finally {
    $sperre.ReleaseMutex()
}

# Erst nach Freigabe der Sperre, damit ein zweiter Druck das Fenster sofort schließen kann.
if ($fenster -and $Name -eq 'anruf') { Starte-Sprachmodus $fenster }
