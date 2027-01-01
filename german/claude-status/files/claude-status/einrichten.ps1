# Installiert die Tasten "Claude Status" und "Verbrauch". Die Stream-Deck-Software muss dafür beendet sein.
# Alles wird kopiert, der entpackte Ordner darf danach gelöscht werden.
$ErrorActionPreference = 'Stop'
$name = 'local.claude-status.sdPlugin'
function Halt([string]$text) { Write-Host $text -ForegroundColor Yellow; exit 1 }

$elgato = Join-Path $env:APPDATA 'Elgato\StreamDeck'
if (-not (Test-Path -LiteralPath "$PSScriptRoot\$name\manifest.json")) { Halt "Der Ordner $name fehlt neben diesem Skript. Bitte das ZIP ganz entpacken." }
if (-not (Test-Path -LiteralPath $elgato)) { Halt 'Die Stream-Deck-Software fehlt oder wurde noch nie gestartet. Bitte installieren, einmal starten, wieder beenden und dann dieses Skript noch einmal ausführen.' }
if (Get-Process StreamDeck -ErrorAction SilentlyContinue) { Halt 'Bitte zuerst die Stream-Deck-Software beenden, auch unten rechts im Infobereich.' }

$ziel = Join-Path $elgato "Plugins\$name"
New-Item -ItemType Directory -Force -Path $ziel | Out-Null
Get-ChildItem -LiteralPath "$PSScriptRoot\$name" -Force | Copy-Item -Destination $ziel -Recurse -Force

# ---- Claude Code: Diktiertes beim Loslassen von selbst abschicken ----
# Normalerweise macht das diktat-abschicken.js. Node bringt die Stream-Deck-Software aber erst mit dem ersten Plugin mit, das es braucht.
# Fehlt es noch, geschieht hier dasselbe: nur die drei Werte in "voice", alles andere in der Datei bleibt Zeichen für Zeichen gleich.

function Lies-Json([string]$text) {
    Add-Type -AssemblyName System.Web.Extensions
    $leser = New-Object Web.Script.Serialization.JavaScriptSerializer
    $leser.MaxJsonLength = [int]::MaxValue
    $werte = $leser.DeserializeObject($text)
    if ($werte -isnot [Collections.IDictionary]) { throw 'kein Objekt' }
    return , $werte
}

function Ist-Eingestellt($werte) {
    $v = $werte['voice']
    return $v -is [Collections.IDictionary] -and $v['enabled'] -is [bool] -and $v['enabled'] -and $v['mode'] -ceq 'hold' -and $v['autoSubmit'] -is [bool] -and $v['autoSubmit']
}

# Stelle des Werts von $feld in einem Objekt, das als Text vorliegt: Anfang, Ende. Nichts, wenn es das Feld nicht gibt.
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
    if (-not (Ist-Eingestellt (Lies-Json $neu))) { throw 'Ergebnis stimmt nicht' }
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
        Write-Host 'Claude Code schickt Diktiertes schon beim Loslassen ab.'
    } elseif ($node -and (Test-Path -LiteralPath $skript)) {
        & $node $skript
        if ($LASTEXITCODE) { throw 'diktat-abschicken.js' }
    } else {
        if (-not $da) {
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $einstellungen) | Out-Null
            [IO.File]::WriteAllText($einstellungen, "{`n  `"voice`": { `"enabled`": true, `"mode`": `"hold`", `"autoSubmit`": true }`n}`n", (New-Object Text.UTF8Encoding $false))
        } else { Schalte-Abschicken $einstellungen }
        Write-Host 'Abschicken beim Loslassen eingeschaltet.'
    }
    $geschafft = $true
} catch { }
if (-not $geschafft) { Write-Warning "Die Einstellungen von Claude Code ließen sich nicht ändern, vielleicht ist die Datei beschädigt: $einstellungen. Die Tasten gehen trotzdem, nur Diktiertes wird beim Loslassen nicht von selbst abgeschickt." }

if (-not (Get-Command claude.exe -CommandType Application -ErrorAction SilentlyContinue) -and -not (Test-Path -LiteralPath "$env:USERPROFILE\.local\bin\claude.exe")) {
    Write-Warning 'Claude Code (claude.exe) fehlt. Ohne das zeigen die Tasten nichts an. Bitte installieren und anmelden: https://claude.com/claude-code'
}
Write-Host 'Fertig. Stream-Deck-Software starten und "Claude Status" auf eine Taste ziehen.'
