# Sets up everything in this package: buttons from "files" and characters from "tiere". Started by Install.cmd.
# With -Auswahl, a window with checkboxes comes first and the selection is then downloaded from GitHub (Choose.cmd).
# For testing only: -Ziel <folder> puts the characters somewhere else, -Pakete <folder> uses ready-made ZIPs instead of GitHub, -OhneNeustart leaves the Stream Deck app alone.
param([switch]$Auswahl, [string]$Ziel, [string]$Pakete, [switch]$OhneNeustart, [string[]]$Waehle)
$ErrorActionPreference = 'Stop'
$repo = 'Drecksackblasel/streamdeck-plugins'
$sprache = 'english' # start of all package names under Releases
$stamm = $PSScriptRoot
if (-not $Ziel) { $Ziel = Join-Path $env:LOCALAPPDATA 'StreamDeck-Claude\tiere' }

$tasten = [ordered]@{
    'pets'            = 'Pet (pixel pets are already included)'
    'media'           = 'Media buttons with cover art (Spotify, YouTube and others)'
    'soundboard'      = 'Soundboard'
    'system-load'     = 'System load (graphics card and processor)'
    'weather'         = 'Weather'
    'claude-status'   = 'Claude Status (needs Claude Code)'
    'claude-programs' = 'Ask Claude, text buttons, call, chat (needs Claude Code)'
    'discord'         = 'Discord buttons (need Legcord with Equicord)'
}
$figuren = [ordered]@{
    'pinguin' = 'Penguin'; 'mimigma' = 'Mimikyu'; 'panflam' = 'Chimchar'; 'evoli' = 'Eevee'; 'pikachu' = 'Pikachu'; 'mampfaxo' = 'Munchlax'
    'miu' = 'Miu'; 'yoru' = 'Yoru'; 'ai' = 'Ai'; 'suisei' = 'Suisei'; 'lucia' = 'Dawn'; 'nagi' = 'Nagi'
}
# Only where the package has a different name than the folder of the character
$paketname = @{ 'pinguin' = 'penguin'; 'mimigma' = 'mimikyu'; 'panflam' = 'chimchar'; 'evoli' = 'eevee'; 'mampfaxo' = 'munchlax'; 'lucia' = 'dawn' }

# What is shown during setup, the folders have different names than the buttons.
$titel = @{
    'files' = 'Claude Code, Claude Call and New Chat'; 'frag-claude' = 'Ask Claude'; 'claude-text' = 'Text buttons'; 'auslastung' = 'System Load'; 'alltag' = 'Weather'; 'haustier' = 'Pet'
    'claude-status' = 'Claude Status'; 'sprachnachricht' = 'Discord buttons'; 'soundboard' = 'Soundboard'; 'medien' = 'Media buttons'
}

function Show-Auswahl {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $f = New-Object System.Windows.Forms.Form -Property @{ Text = 'What would you like?'; ClientSize = '520,640'; StartPosition = 'CenterScreen'; Font = (New-Object System.Drawing.Font('Segoe UI', 10)) }
    $oben = New-Object System.Windows.Forms.Label -Property @{ Text = 'Buttons'; Location = '12,10'; AutoSize = $true }
    $a = New-Object System.Windows.Forms.CheckedListBox -Property @{ Location = '12,34'; Size = '496,220'; CheckOnClick = $true; IntegralHeight = $false }
    $mitte = New-Object System.Windows.Forms.Label -Property @{ Text = 'Painted characters for the pet button, about 50 MB each (Yoru 115 MB)'; Location = '12,266'; AutoSize = $true }
    $b = New-Object System.Windows.Forms.CheckedListBox -Property @{ Location = '12,290'; Size = '496,290'; CheckOnClick = $true; IntegralHeight = $false }
    foreach ($t in $tasten.Values) { [void]$a.Items.Add($t) }
    foreach ($t in $figuren.Values) { [void]$b.Items.Add($t) }
    $ok = New-Object System.Windows.Forms.Button -Property @{ Text = 'Install'; Location = '388,592'; Size = '120,36'; DialogResult = 'OK' }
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
        Write-Host "Downloading $name ..."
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
    if ((Read-Host 'The Stream Deck app has to be closed for a moment. Close it now? (y/n)') -notmatch '^(j|y)') { throw 'Canceled, nothing was set up.' }
    $exe = $p.Path
    & $exe --quit
    foreach ($i in 1..40) { if (-not (Get-Process StreamDeck -ErrorAction SilentlyContinue)) { return $exe }; Start-Sleep -Milliseconds 500 }
    throw 'The Stream Deck app could not be closed. Please quit it yourself from the tray at the bottom right and run this again.'
}

$temp = $null
$fehler = @()
$abbruch = $false
$exe = $null
try {
    $ordner = @($stamm)
    if ($Auswahl) {
        $namen = @(if ($Waehle) { $Waehle } else { Show-Auswahl })
        if (-not $namen) { Write-Host 'Nothing selected.'; return }
        # Without the pet button, a character would not show up anywhere.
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
                Write-Host "Character set up: $($figuren[$t.Name])"
            }
        }
        # Media last, the included profile uses the other buttons.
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
if ($fehler) { Write-Host "This did not work: $($fehler -join ', '). The reason is shown above." -ForegroundColor Yellow }
if ($fehler -or $abbruch) { exit 1 }
Write-Host 'Done. The new buttons are in the list on the right side of the Stream Deck app.' -ForegroundColor Green
