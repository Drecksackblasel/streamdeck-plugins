# Richtet alles ein, was in diesem Paket liegt: Tasten aus "files" und Figuren aus "tiere". Gestartet von Installieren.cmd.
# Mit -Auswahl erscheint zuerst ein Fenster zum Ankreuzen, das Gewählte wird dann von GitHub geladen (Auswahl.cmd).
# Nur zum Testen: -Ziel <Ordner> legt die Figuren woanders ab, -Pakete <Ordner> nimmt fertige ZIPs statt GitHub, -OhneNeustart lässt die Software in Ruhe.
param([switch]$Auswahl, [string]$Ziel, [string]$Pakete, [switch]$OhneNeustart, [string[]]$Waehle)
$ErrorActionPreference = 'Stop'
$repo = 'Drecksackblasel/streamdeck-plugins'
$sprache = 'german' # Anfang aller Paketnamen unter Releases
$stamm = $PSScriptRoot
if (-not $Ziel) { $Ziel = Join-Path $env:LOCALAPPDATA 'StreamDeck-Claude\tiere' }

$tasten = [ordered]@{
    'pets'            = 'Haustier (gepixelte Tiere sind schon dabei)'
    'media'           = 'Medientasten mit Cover (Spotify, YouTube und andere)'
    'soundboard'      = 'Soundboard'
    'system-load'     = 'Auslastung (Grafikkarte und Prozessor)'
    'weather'         = 'Wetter'
    'claude-status'   = 'Claude Status (braucht Claude Code)'
    'claude-programs' = 'Frag Claude, Text-Tasten, Anruf, Chat (braucht Claude Code)'
    'discord'         = 'Discord-Tasten (braucht Legcord mit Equicord)'
}
$figuren = [ordered]@{
    'pinguin' = 'Pinguin'; 'mimigma' = 'Mimigma'; 'panflam' = 'Panflam'; 'evoli' = 'Evoli'; 'pikachu' = 'Pikachu'; 'mampfaxo' = 'Mampfaxo'
    'miu' = 'Miu'; 'yoru' = 'Yoru'; 'ai' = 'Ai'; 'suisei' = 'Suisei'; 'lucia' = 'Lucia'; 'nagi' = 'Nagi'
}
# Nur wo das Paket anders heißt als der Ordner der Figur
$paketname = @{ 'pinguin' = 'penguin'; 'mimigma' = 'mimikyu'; 'panflam' = 'chimchar'; 'evoli' = 'eevee'; 'mampfaxo' = 'munchlax'; 'lucia' = 'dawn' }

# Was beim Einrichten angezeigt wird, die Ordner heißen anders als die Tasten.
$titel = @{
    'files' = 'Claude Code, Claude Call und Neuer Chat'; 'frag-claude' = 'Frag Claude'; 'claude-text' = 'Text-Tasten'; 'auslastung' = 'Auslastung'; 'alltag' = 'Wetter'; 'haustier' = 'Haustier'
    'claude-status' = 'Claude Status'; 'sprachnachricht' = 'Discord-Tasten'; 'soundboard' = 'Soundboard'; 'medien' = 'Medientasten'
}

function Show-Auswahl {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $f = New-Object System.Windows.Forms.Form -Property @{ Text = 'Was möchtest du haben?'; ClientSize = '520,640'; StartPosition = 'CenterScreen'; Font = (New-Object System.Drawing.Font('Segoe UI', 10)) }
    $oben = New-Object System.Windows.Forms.Label -Property @{ Text = 'Tasten'; Location = '12,10'; AutoSize = $true }
    $a = New-Object System.Windows.Forms.CheckedListBox -Property @{ Location = '12,34'; Size = '496,220'; CheckOnClick = $true; IntegralHeight = $false }
    $mitte = New-Object System.Windows.Forms.Label -Property @{ Text = 'Gemalte Figuren für das Haustier, je rund 50 MB (Yoru 115 MB)'; Location = '12,266'; AutoSize = $true }
    $b = New-Object System.Windows.Forms.CheckedListBox -Property @{ Location = '12,290'; Size = '496,290'; CheckOnClick = $true; IntegralHeight = $false }
    foreach ($t in $tasten.Values) { [void]$a.Items.Add($t) }
    foreach ($t in $figuren.Values) { [void]$b.Items.Add($t) }
    $ok = New-Object System.Windows.Forms.Button -Property @{ Text = 'Installieren'; Location = '388,592'; Size = '120,36'; DialogResult = 'OK' }
    $f.Controls.AddRange(@($oben, $a, $mitte, $b, $ok)); $f.AcceptButton = $ok
    if ($f.ShowDialog() -ne 'OK') { return }
    foreach ($i in $a.CheckedIndices) { @($tasten.Keys)[$i] }
    foreach ($i in $b.CheckedIndices) { $k = @($figuren.Keys)[$i]; 'pet-' + $(if ($paketname[$k]) { $paketname[$k] } else { $k }) }
}

function Get-Paket([string]$name, [string]$nach) {
    $name = "$sprache-$name"
    $zip = Join-Path $nach "$name.zip"
    if ($Pakete) { Copy-Item -LiteralPath (Join-Path $Pakete "$name.zip") -Destination $zip }
    else {
        Write-Host "Lade $name ..."
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        (New-Object Net.WebClient).DownloadFile("https://github.com/$repo/releases/latest/download/$name.zip", $zip)
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $ordner = Join-Path $nach $name
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $ordner)
    Remove-Item -LiteralPath $zip
    $ordner
}

function Stop-Software {
    $p = Get-Process StreamDeck -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $p -or $OhneNeustart) { return }
    Write-Host ''
    if ((Read-Host 'Die Stream-Deck-Software muss dafür kurz beendet werden. Jetzt beenden? (j/n)') -notmatch '^(j|y)') { throw 'Abgebrochen, es wurde nichts eingerichtet.' }
    $exe = $p.Path
    & $exe --quit
    foreach ($i in 1..40) { if (-not (Get-Process StreamDeck -ErrorAction SilentlyContinue)) { return $exe }; Start-Sleep -Milliseconds 500 }
    throw 'Die Stream-Deck-Software ließ sich nicht beenden. Bitte unten rechts im Infobereich selbst beenden und noch einmal starten.'
}

$temp = $null
$fehler = @()
$abbruch = $false
$exe = $null
try {
    $ordner = @($stamm)
    if ($Auswahl) {
        $namen = @(if ($Waehle) { $Waehle } else { Show-Auswahl })
        if (-not $namen) { Write-Host 'Nichts ausgewählt.'; return }
        # Eine Figur ohne die Haustier-Taste wäre nirgends zu sehen.
        $plugin = Join-Path $env:APPDATA 'Elgato\StreamDeck\Plugins\local.haustier.sdPlugin'
        if (($namen -match '^pet-') -and $namen -notcontains 'pets' -and -not (Test-Path -LiteralPath $plugin)) { $namen = @('pets') + $namen }
        $temp = Join-Path ([IO.Path]::GetTempPath()) "streamdeck-pakete-$PID"
        New-Item -ItemType Directory -Path $temp | Out-Null
        $ordner = @(foreach ($n in $namen) { Get-Paket $n $temp })
    }

    $exe = Stop-Software
    foreach ($o in $ordner) {
        $bilder = Join-Path $o 'tiere'
        if (Test-Path -LiteralPath $bilder) {
            foreach ($t in Get-ChildItem -LiteralPath $bilder -Directory) {
                New-Item -ItemType Directory -Force -Path (Join-Path $Ziel $t.Name) | Out-Null
                Copy-Item -Path (Join-Path $t.FullName '*') -Destination (Join-Path $Ziel $t.Name) -Recurse -Force
                Write-Host "Figur eingerichtet: $($figuren[$t.Name])"
            }
        }
        # Medien zuletzt, das mitgelieferte Profil benutzt die anderen Tasten.
        $skripte = @(Join-Path $o 'files\einrichten.ps1') + @('frag-claude', 'claude-text', 'auslastung', 'alltag', 'haustier', 'claude-status', 'sprachnachricht', 'soundboard', 'medien' | ForEach-Object { Join-Path $o "files\$_\einrichten.ps1" })
        foreach ($s in $skripte | Where-Object { Test-Path -LiteralPath $_ }) {
            Write-Host ''
            $was = $titel[(Split-Path -Leaf (Split-Path -Parent $s))]
            Write-Host "== $was"
            & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $s
            if ($LASTEXITCODE) { $fehler += $was }
        }
    }
} catch {
    Write-Host "$_" -ForegroundColor Yellow
    $abbruch = $true
} finally {
    if ($temp -and (Test-Path -LiteralPath $temp)) { Remove-Item -LiteralPath $temp -Recurse -Force }
    if ($exe) { Start-Process -FilePath $exe }
}
Write-Host ''
if ($fehler) { Write-Host "Nicht geklappt: $($fehler -join ', '). Der Grund steht oben." -ForegroundColor Yellow }
if ($fehler -or $abbruch) { exit 1 }
Write-Host 'Fertig. Die neuen Tasten stehen in der Stream-Deck-Software rechts in der Liste.' -ForegroundColor Green
