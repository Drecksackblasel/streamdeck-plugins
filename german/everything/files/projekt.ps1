# Fragt nach einem Projekt (oder legt eins an) und startet dort Claude Code.
# Liegen deine Projekte woanders, ändere nur die nächste Zeile:
$basis = Join-Path $env:USERPROFILE 'Claude'

Add-Type -AssemblyName System.Windows.Forms, System.Drawing, Microsoft.VisualBasic
[System.Windows.Forms.Application]::EnableVisualStyles()
$titel = 'Claude Code'
$neu = '+  Neues Projekt ...'

# Steht claude nicht im Pfad, lief die Stream-Deck-Software meist schon vor der Installation. Dann hilft der übliche Ort.
$claude = 'claude'
if (-not (Get-Command claude -CommandType Application -ErrorAction SilentlyContinue)) {
    $claude = Join-Path $env:USERPROFILE '.local\bin\claude.exe'
    if (-not (Test-Path -LiteralPath $claude)) {
        $vorne = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
        [void][System.Windows.Forms.MessageBox]::Show($vorne, "Claude Code fehlt. Bitte installieren und anmelden:`nhttps://claude.com/claude-code", $titel)
        exit
    }
    $claude = "`"`"$claude`"`""
}

# Zuletzt mit Claude Code benutzte Projekte zuerst, sonst zählt das Änderungsdatum.
$projekte = @(Get-ChildItem -LiteralPath $basis -Directory -ErrorAction SilentlyContinue | ForEach-Object {
    $verlauf = Join-Path $env:USERPROFILE ('.claude\projects\' + ($_.FullName -replace '[^A-Za-z0-9]', '-'))
    $letzte = Get-ChildItem -LiteralPath $verlauf -Filter *.jsonl -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    [pscustomobject]@{ Name = $_.Name; Zeit = $(if ($letzte) { $letzte.LastWriteTime } else { $_.LastWriteTime }) }
} | Sort-Object Zeit -Descending | ForEach-Object { $_.Name })

$form = New-Object System.Windows.Forms.Form -Property @{
    Text = $titel; ClientSize = '420,560'; StartPosition = 'CenterScreen'; TopMost = $true
    Font = New-Object System.Drawing.Font('Segoe UI', 11)
}
$liste = New-Object System.Windows.Forms.ListBox -Property @{ Dock = 'Fill'; IntegralHeight = $false }
[void]$liste.Items.Add($neu)
foreach ($p in $projekte) { [void]$liste.Items.Add($p) }
$liste.SelectedIndex = [Math]::Min(1, $liste.Items.Count - 1)
$ok = New-Object System.Windows.Forms.Button -Property @{ Text = 'Öffnen'; Dock = 'Bottom'; Height = 44; DialogResult = 'OK' }
$abbruch = New-Object System.Windows.Forms.Button -Property @{ Text = 'Abbrechen'; Dock = 'Bottom'; Height = 36; DialogResult = 'Cancel' }
$form.Controls.AddRange(@($liste, $ok, $abbruch))
$form.AcceptButton = $ok; $form.CancelButton = $abbruch
$liste.Add_DoubleClick({ $form.DialogResult = 'OK' })
# Die Verknüpfung startet minimiert, das Fenster soll trotzdem sofort vorne erscheinen.
Add-Type -Namespace StreamDeck -Name Fenster -MemberDefinition @"
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
"@
$form.Add_Shown({
    $form.WindowState = 'Normal'
    [void][StreamDeck.Fenster]::ShowWindow($form.Handle, 9)
    # Ein kurzer Druck auf Alt, sonst lässt Windows das Fenster nur in der Taskleiste blinken.
    [StreamDeck.Fenster]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
    [void][StreamDeck.Fenster]::SetForegroundWindow($form.Handle)
    [StreamDeck.Fenster]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    $form.Activate(); [void]$liste.Focus()
})
if ($form.ShowDialog() -ne 'OK' -or $liste.SelectedIndex -lt 0) { exit }

$name = [string]$liste.SelectedItem
if ($liste.SelectedIndex -eq 0) {
    $name = ''
    while ($true) {
        $name = [Microsoft.VisualBasic.Interaction]::InputBox('Wie soll das neue Projekt heißen?', $titel, $name).Trim()
        if (-not $name) { exit }
        $ordner = Join-Path $basis $name
        if ($name.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0 -or $name -match '^[.-]|\.$') {
            $fehler = 'Dieser Name geht nicht als Ordnername.'
        } elseif (Test-Path -LiteralPath $ordner) {
            $fehler = "'$name' gibt es schon."
        } else {
            try { New-Item -ItemType Directory -Path $ordner -ErrorAction Stop | Out-Null; break } catch { $fehler = "$_" }
        }
        [void][System.Windows.Forms.MessageBox]::Show($fehler, $titel)
    }
}

Start-Process -FilePath 'cmd.exe' -WorkingDirectory (Join-Path $basis $name) -ArgumentList '/k', $claude
