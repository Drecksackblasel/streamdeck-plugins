# Installs the "Claude Status" and "Usage" buttons. The Stream Deck app must be closed for this.
# Everything is copied, you can delete the unzipped folder afterwards.
$ErrorActionPreference = 'Stop'
$name = 'local.claude-status.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
if (-not (Test-Path -LiteralPath "$PSScriptRoot\$name\manifest.json")) { Halt "The folder $name is missing next to this script. Please unzip the whole ZIP." }
if (-not (Test-Path -LiteralPath $elgato)) { Halt 'The Stream Deck app is missing or has never been started. Please install it, start it once, quit it and then run this script again.' }
if (Get-Process StreamDeck -ErrorAction SilentlyContinue) { Halt 'Please quit the Stream Deck app first, also in the system tray at the bottom right.' }

$ziel = Join-Path $elgato "Plugins\$name"
New-Item -ItemType Directory -Force -Path $ziel | Out-Null
Get-ChildItem -LiteralPath "$PSScriptRoot\$name" -Force | Copy-Item -Destination $ziel -Recurse -Force

# ---- Claude Code: send dictated text automatically on release ----
# Normally diktat-abschicken.js does this. But the Stream Deck app only brings Node along with the first plugin that needs it.
# If it is still missing, the same thing happens here: only the three values in "voice", everything else in the file stays the same, character for character.

function Lies-Json([string]$text) {
    Add-Type -AssemblyName System.Web.Extensions
    $leser = New-Object Web.Script.Serialization.JavaScriptSerializer
    $leser.MaxJsonLength = [int]::MaxValue
    $werte = $leser.DeserializeObject($text)
    if ($werte -isnot [Collections.IDictionary]) { throw 'not an object' }
    return , $werte
}

function Ist-Eingestellt($werte) {
    $v = $werte['voice']
    return $v -is [Collections.IDictionary] -and $v['enabled'] -is [bool] -and $v['enabled'] -and $v['mode'] -ceq 'hold' -and $v['autoSubmit'] -is [bool] -and $v['autoSubmit']
}

# Position of the value of $feld in an object given as text: start, end. Nothing if the field does not exist.
function Finde-Feld([string]$text, [string]$feld) {
    $teile = [regex]::Matches($text, '"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+')
    $tiefe = 0; $ab = -1
    for ($i = 0; $i -lt $teile.Count; $i++) {
        $t = $teile[$i].Value
        if ($tiefe -eq 1) {
            if ($ab -ge 0 -and ($t -eq ',' -or $t -eq '}')) { return $ab, ($teile[$i - 1].Index + $teile[$i - 1].Length) }
            if ($ab -lt 0 -and $t -ceq "`"$feld`"" -and $teile[$i + 1].Value -eq ':') { $i++; $ab = $teile[$i + 1].Index; continue }
        }
        if ($t -eq '{' -or $t -eq '[') { $tiefe++ } elseif ($t -eq '}' -or $t -eq ']') { $tiefe-- }
    }
}

function Setze-Feld([string]$text, [string]$feld, [string]$wert, [string]$einzug) {
    $stelle = Finde-Feld $text $feld
    if ($stelle) { return $text.Substring(0, $stelle[0]) + $wert + $text.Substring($stelle[1]) }
    $ab = $text.IndexOf('{') + 1
    $rest = $text.Substring($ab)
    $trenner = $(if ($rest.TrimStart().StartsWith('}')) { "`n" } else { ',' })
    return $text.Substring(0, $ab) + "`n$einzug`"$feld`": $wert" + $trenner + $rest
}

function Schalte-Abschicken([string]$datei) {
    $text = [IO.File]::ReadAllText($datei)
    $voice = '{}'
    $stelle = Finde-Feld $text 'voice'
    if ($stelle) {
        $alt = $text.Substring($stelle[0], $stelle[1] - $stelle[0])
        if ($alt.StartsWith('{')) { $voice = $alt }
    }
    $voice = Setze-Feld $voice 'autoSubmit' 'true' '    '
    $voice = Setze-Feld $voice 'mode' '"hold"' '    '
    $voice = Setze-Feld $voice 'enabled' 'true' '    '
    $neu = Setze-Feld $text 'voice' $voice '  '
    if (-not (Ist-Eingestellt (Lies-Json $neu))) { throw 'Result is not correct' }
    Copy-Item -LiteralPath $datei -Destination "$datei.sicherung-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    [IO.File]::WriteAllText($datei, $neu, (New-Object Text.UTF8Encoding $false))
}

$einstellungen = Join-Path $env:USERPROFILE '.claude\settings.json'
$skript = Join-Path $PSScriptRoot 'diktat-abschicken.js'
$node = Get-ChildItem "$elgato\NodeJS\*\node.exe" -ErrorAction SilentlyContinue | Sort-Object FullName | Select-Object -Last 1 -ExpandProperty FullName
$geschafft = $false
try {
    $da = Test-Path -LiteralPath $einstellungen
    if ($da) { $fertig = Ist-Eingestellt (Lies-Json ([IO.File]::ReadAllText($einstellungen))) } else { $fertig = $false }
    if ($fertig) {
        Write-Host 'Claude Code already sends dictated text on release.'
    } elseif ($node -and (Test-Path -LiteralPath $skript)) {
        & $node $skript
        if ($LASTEXITCODE) { throw 'diktat-abschicken.js' }
    } else {
        if (-not $da) {
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $einstellungen) | Out-Null
            [IO.File]::WriteAllText($einstellungen, "{`n  `"voice`": { `"enabled`": true, `"mode`": `"hold`", `"autoSubmit`": true }`n}`n", (New-Object Text.UTF8Encoding $false))
        } else { Schalte-Abschicken $einstellungen }
        Write-Host 'Send on release is now on.'
    }
    $geschafft = $true
} catch { }
if (-not $geschafft) { Write-Warning "The Claude Code settings could not be changed, the file may be damaged: $einstellungen. The buttons still work, but dictated text is not sent automatically on release." }

if (-not (Get-Command claude.exe -CommandType Application -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath "$env:USERPROFILE\.local\bin\claude.exe")) {
    Write-Warning 'Claude Code (claude.exe) is missing. Without it the buttons show nothing. Please install it and sign in: https://claude.com/claude-code'
}
Write-Host 'Done. Start the Stream Deck app and drag "Claude Status" onto a button.'
