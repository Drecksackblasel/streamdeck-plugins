# Asks for a project (or creates one) and starts Claude Code there.
# If your projects are somewhere else, only change the next line:
$basis = Join-Path $env:USERPROFILE 'Claude'

Add-Type -AssemblyName System.Windows.Forms, System.Drawing, Microsoft.VisualBasic
[System.Windows.Forms.Application]::EnableVisualStyles()
$titel = 'Claude Code'
$neu = '+  New project ...'

# If claude is not in the PATH, the Stream Deck app was usually already running before it was installed. Then try the usual location.
$claude = 'claude'
if (-not (Get-Command claude -CommandType Application -ErrorAction SilentlyContinue)) {
    $claude = Join-Path $env:USERPROFILE '.local\bin\claude.exe'
    if (-not (Test-Path -LiteralPath $claude)) {
        $vorne = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
        [void][System.Windows.Forms.MessageBox]::Show($vorne, "Claude Code is missing. Please install it and sign in:`nhttps://claude.com/claude-code", $titel)
        exit
    }
    $claude = "`"`"$claude`"`""
}

# Projects used most recently with Claude Code come first, otherwise the modified date counts.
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
$ok = New-Object System.Windows.Forms.Button -Property @{ Text = 'Open'; Dock = 'Bottom'; Height = 44; DialogResult = 'OK' }
$abbruch = New-Object System.Windows.Forms.Button -Property @{ Text = 'Cancel'; Dock = 'Bottom'; Height = 36; DialogResult = 'Cancel' }
$form.Controls.AddRange(@($liste, $ok, $abbruch))
$form.AcceptButton = $ok; $form.CancelButton = $abbruch
$liste.Add_DoubleClick({ $form.DialogResult = 'OK' })
# The shortcut starts minimized, but the window should still appear in front right away.
Add-Type -Namespace StreamDeck -Name Fenster -MemberDefinition @"
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
"@
$form.Add_Shown({
    $form.WindowState = 'Normal'
    [void][StreamDeck.Fenster]::ShowWindow($form.Handle, 9)
    # A quick press of Alt, otherwise Windows only makes the window flash in the taskbar.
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
        $name = [Microsoft.VisualBasic.Interaction]::InputBox('What should the new project be called?', $titel, $name).Trim()
        if (-not $name) { exit }
        $ordner = Join-Path $basis $name
        if ($name.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0 -or $name -match '^[.-]|\.$') {
            $fehler = 'This name cannot be used for a folder.'
        } elseif (Test-Path -LiteralPath $ordner) {
            $fehler = "'$name' already exists."
        } else {
            try { New-Item -ItemType Directory -Path $ordner -ErrorAction Stop | Out-Null; break } catch { $fehler = "$_" }
        }
        [void][System.Windows.Forms.MessageBox]::Show($fehler, $titel)
    }
}

Start-Process -FilePath 'cmd.exe' -WorkingDirectory (Join-Path $basis $name) -ArgumentList '/k', $claude
