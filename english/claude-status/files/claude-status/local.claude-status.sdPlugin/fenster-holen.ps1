# Reads lines and answers each one with a single line. Commands and answers are fixed words, plugin.js relies on them:
#   holen <pid> <title in Base64>   Bring the terminal of this Claude session to the front: ok, weg (gone) or blockiert (blocked)
#   taste <pid> <key code>          Send a key straight to the session's console without switching windows: ok or weg (gone)
#   vorne <pid> <title in Base64>   Is this session in the foreground right now? ja (yes) <ms since last input>, nein (no) or weg (gone)
#   ruhe 0 -                        Milliseconds since the last input
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace StreamDeck -Name Fenster -MemberDefinition @"
[DllImport("kernel32.dll")] public static extern bool AttachConsole(uint pid);
[DllImport("kernel32.dll")] public static extern bool FreeConsole();
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint art);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
"@
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class Konsole
{
    [DllImport("kernel32.dll")] static extern bool AttachConsole(uint pid);
    [DllImport("kernel32.dll")] static extern bool FreeConsole();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateFile(string name, uint zugriff, uint teilen, IntPtr s, uint art, uint flags, IntPtr v);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool WriteConsoleInput(IntPtr h, Eingabe[] e, uint n, out uint geschrieben);
    [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)]
    struct Eingabe
    {
        [FieldOffset(0)] public ushort Art; [FieldOffset(4)] public int Unten; [FieldOffset(8)] public ushort Anzahl;
        [FieldOffset(10)] public ushort Taste; [FieldOffset(12)] public ushort Scan; [FieldOffset(14)] public char Zeichen; [FieldOffset(16)] public uint Zusatz;
    }
    [StructLayout(LayoutKind.Sequential)] struct LetzteEingabe { public uint Groesse; public uint Zeit; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LetzteEingabe e);
    // Milliseconds since the last key press or mouse movement, no matter in which window.
    public static uint Ruhe()
    {
        LetzteEingabe e = new LetzteEingabe();
        e.Groesse = 8;
        if (!GetLastInputInfo(ref e)) return uint.MaxValue;
        return unchecked((uint)Environment.TickCount - e.Zeit);
    }
    // For the space bar, digits and Esc, the key code is also the character.
    public static bool Taste(uint pid, ushort code)
    {
        FreeConsole();
        if (!AttachConsole(pid)) return false;
        try
        {
            IntPtr h = CreateFile("CONIN$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
            if (h == new IntPtr(-1)) return false;
            Eingabe[] e = new Eingabe[2];
            for (int i = 0; i < 2; i++) { e[i].Art = 1; e[i].Unten = 1 - i; e[i].Anzahl = 1; e[i].Taste = code; e[i].Zeichen = (char)code; }
            uint n;
            bool ok = WriteConsoleInput(h, e, 2, out n) && n == 2;
            CloseHandle(h);
            return ok;
        }
        finally { FreeConsole(); }
    }
}
"@
$W = [StreamDeck.Fenster]
$A = [Windows.Automation.AutomationElement]

function Find-Fenster([uint32]$id) {
    # Going through the console finds the right terminal window even if there are several.
    [void]$W::FreeConsole()
    if ($W::AttachConsole($id)) {
        $h = $W::GetAncestor($W::GetConsoleWindow(), 3)
        [void]$W::FreeConsole()
        if ($h -ne [IntPtr]::Zero -and ($W::IsWindowVisible($h))) { return $h }
    }
    # Otherwise (e.g. a terminal in VS Code) the first program with a window in the parent chain.
    for ($i = 0; $i -lt 8 -and $id; $i++) {
        $p = Get-Process -Id $id -ErrorAction SilentlyContinue
        if ($p -and $p.Name -ne 'explorer' -and $p.MainWindowHandle -ne 0) { return $p.MainWindowHandle }
        $id = (Get-CimInstance Win32_Process -Filter "ProcessId=$id").ParentProcessId
    }
    return [IntPtr]::Zero
}

function Select-Tab($h, $titel) {
    if (-not $titel) { return }
    $art = New-Object Windows.Automation.PropertyCondition $A::ControlTypeProperty, ([Windows.Automation.ControlType]::TabItem)
    $tabs = @($A::FromHandle($h).FindAll('Descendants', $art))
    if ($tabs.Count -lt 2) { return }
    # A changing character precedes the title, so only compare the end.
    $tab = $tabs | Where-Object { $_.Current.Name.EndsWith($titel) } | Select-Object -First 1
    if ($tab) { $tab.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select() }
}

# With several tabs, the right one must be selected too. If the title is not found, the window counts.
function Test-Tab($h, $titel) {
    $art = New-Object Windows.Automation.PropertyCondition $A::ControlTypeProperty, ([Windows.Automation.ControlType]::TabItem)
    $tabs = @($A::FromHandle($h).FindAll('Descendants', $art))
    if ($tabs.Count -lt 2 -or -not $titel.Trim()) { return $true }
    $meine = @($tabs | Where-Object { $_.Current.Name.EndsWith($titel) })
    if (-not $meine.Count) { return $true }
    foreach ($t in $meine) { if ($t.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected) { return $true } }
    return $false
}

function Show-Fenster($h) {
    if ($W::IsIconic($h)) { [void]$W::ShowWindow($h, 9) }
    [void]$W::SetForegroundWindow($h)
    if ($W::GetForegroundWindow() -ne $h) {
        # A quick tap on Alt, otherwise Windows only flashes the window in the taskbar.
        $W::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
        [void]$W::SetForegroundWindow($h)
        $W::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    }
    for ($i = 0; $i -lt 10; $i++) {
        if ($W::GetForegroundWindow() -eq $h) { return $true }
        Start-Sleep -Milliseconds 30
    }
    return $false
}

$ein = [Console]::In; $aus = [Console]::Out
while ($null -ne ($zeile = $ein.ReadLine())) {
    try {
        $teile = $zeile.Split(' ')
        if ($teile[0] -eq 'taste') {
            $antwort = if ([Konsole]::Taste([uint32]$teile[1], [uint16]$teile[2])) { 'ok' } else { 'weg' }
        } elseif ($teile[0] -eq 'ruhe') {
            $antwort = "$([Konsole]::Ruhe())"
        } elseif ($teile[0] -eq 'vorne') {
            $titel = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($teile[2]))
            $h = Find-Fenster ([uint32]$teile[1])
            $antwort = if ($h -eq [IntPtr]::Zero) { 'weg' } elseif ($h -ne $W::GetForegroundWindow() -or -not (Test-Tab $h $titel)) { 'nein' } else { "ja $([Konsole]::Ruhe())" }
        } else {
            $titel = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($teile[2]))
            $h = Find-Fenster ([uint32]$teile[1])
            if ($h -eq [IntPtr]::Zero) { $antwort = 'weg' }
            else {
                try { Select-Tab $h $titel } catch {}
                $antwort = if (Show-Fenster $h) { 'ok' } else { 'blockiert' }
            }
        }
    } catch { $antwort = 'fehler ' + ($_.Exception.Message -replace '\s+', ' ') }
    $aus.WriteLine($antwort); $aus.Flush()
}
