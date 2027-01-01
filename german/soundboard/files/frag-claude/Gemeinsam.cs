// Gemeinsame Teile von FragClaude.cs und claude-text\ClaudeText.cs: Verbindung zu Claude Code und Grundlagen der Fenster.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Ohne diese Angabe verhält sich Windows Forms wie unter .NET 4.0 (keine richtige Skalierung und Bedienungshilfe).
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8", FrameworkDisplayName = ".NET Framework 4.8")]

// Eine offene Claude-Sitzung: Zeilen mit JSON hinein und heraus.
class Claude
{
    const string Modell = "sonnet";
    public static readonly string Ordner = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StreamDeck-Claude", "bildschirm");

    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 200 };
    readonly StringBuilder fehler = new StringBuilder();
    readonly string auftrag, werkzeuge;
    Process prozess;

    public string Sitzung;
    public volatile string Grund;                         // gesetzt, sobald Claude Code beendet ist
    public event Action<string> Text = delegate { };
    public event Action<string> Fertig = delegate { };    // null oder Fehlertext
    public event Action<string> Beendet = delegate { };

    // werkzeuge: durch Komma getrennt, leer = keine
    public Claude(string auftrag, string werkzeuge)
    {
        this.auftrag = auftrag;
        this.werkzeuge = werkzeuge;
        Beendet += delegate(string grund) { Grund = grund; };
    }

    static string Pfad()
    {
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        IEnumerable<string> ordner = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')
            .Concat(new[] { Path.Combine(home, @".local\bin") });
        foreach (string o in ordner)
        {
            try { string p = Path.Combine(o.Trim().Trim('"'), "claude.exe"); if (File.Exists(p)) return p; } catch (ArgumentException) { }
        }
        return null;
    }

    public void Starten()
    {
        string exe = Pfad();
        if (exe == null) { Beendet("Claude Code (claude.exe) wurde nicht gefunden."); return; }
        Directory.CreateDirectory(Ordner);
        ProcessStartInfo s = new ProcessStartInfo(exe,
            "-p --input-format stream-json --output-format stream-json --verbose --include-partial-messages" +
            " --model " + Modell + " --tools \"" + werkzeuge + "\"" + (werkzeuge.Length > 0 ? " --allowedTools \"" + werkzeuge + "\"" : "") +
            " --strict-mcp-config --setting-sources \"\"" +
            " --system-prompt \"" + auftrag + "\"");
        s.WorkingDirectory = Ordner;
        s.UseShellExecute = false;
        s.CreateNoWindow = true;
        s.RedirectStandardInput = s.RedirectStandardOutput = s.RedirectStandardError = true;
        s.StandardOutputEncoding = s.StandardErrorEncoding = Encoding.UTF8;
        prozess = new Process { StartInfo = s, EnableRaisingEvents = true };
        prozess.OutputDataReceived += delegate(object o, DataReceivedEventArgs e) { if (e.Data != null) Zeile(e.Data); };
        prozess.ErrorDataReceived += delegate(object o, DataReceivedEventArgs e) { if (e.Data != null) lock (fehler) fehler.AppendLine(e.Data); };
        prozess.Exited += delegate { string f; lock (fehler) f = fehler.ToString().Trim(); Beendet(f.Length > 0 ? f : "Claude Code wurde beendet."); };
        prozess.Start();
        prozess.BeginOutputReadLine();
        prozess.BeginErrorReadLine();
    }

    static object Feld(object o, params string[] namen)
    {
        foreach (string n in namen)
        {
            IDictionary<string, object> d = o as IDictionary<string, object>;
            if (d == null || !d.TryGetValue(n, out o)) return null;
        }
        return o;
    }

    void Zeile(string zeile)
    {
        object j;
        try { j = json.DeserializeObject(zeile); } catch (ArgumentException) { return; }
        string typ = Feld(j, "type") as string;
        string id = Feld(j, "session_id") as string;
        if (id != null && id != Sitzung) { Sitzung = id; Merken(id); }
        if (typ == "stream_event")
        {
            string t = Feld(j, "event", "delta", "text") as string;
            if (t != null) Text(t);
        }
        else if (typ == "result")
        {
            bool schief = Equals(Feld(j, "is_error"), true) || !Equals(Feld(j, "subtype"), "success");
            Fertig(schief ? (Feld(j, "result") as string ?? "Unbekannter Fehler") : null);
        }
    }

    public void Fragen(string text, Bitmap bild)
    {
        ArrayList inhalt = new ArrayList();
        if (bild != null)
        {
            string art;
            string daten = Convert.ToBase64String(Kodieren(bild, out art));
            inhalt.Add(new { type = "image", source = new { type = "base64", media_type = art, data = daten } });
        }
        inhalt.Add(new { type = "text", text = text });
        byte[] b = Encoding.UTF8.GetBytes(json.Serialize(new { type = "user", message = new { role = "user", content = inhalt } }) + "\n");
        prozess.StandardInput.BaseStream.Write(b, 0, b.Length);
        prozess.StandardInput.BaseStream.Flush();
    }

    // PNG hält Schrift scharf. Wird es zu groß (Spiele, Videos), dann JPEG.
    static byte[] Kodieren(Bitmap bild, out string art)
    {
        using (MemoryStream m = new MemoryStream())
        {
            bild.Save(m, ImageFormat.Png);
            art = "image/png";
            if (m.Length <= 3 * 1024 * 1024) return m.ToArray();
        }
        using (MemoryStream m = new MemoryStream())
        using (EncoderParameters p = new EncoderParameters(1))
        {
            p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L);
            bild.Save(m, ImageCodecInfo.GetImageEncoders().First(c => c.MimeType == "image/jpeg"), p);
            art = "image/jpeg";
            return m.ToArray();
        }
    }

    // ---- Aufräumen: Gespräche werden beim Schließen gelöscht ----
    // Je offenem Gespräch liegt hier eine Datei mit seiner Kennung, darin die Prozessnummer. Nur was hier steht, wird gelöscht,
    // auch nachträglich beim nächsten Start, falls das Fenster abgestürzt ist.
    static readonly string Merkordner = Path.Combine(Path.GetDirectoryName(Ordner), "frag-offen");

    static void Merken(string id)
    {
        Guid g;
        if (!Guid.TryParse(id, out g)) return;
        try { Directory.CreateDirectory(Merkordner); File.WriteAllText(Path.Combine(Merkordner, id), Process.GetCurrentProcess().Id.ToString()); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    public void Behalten()
    {
        if (Sitzung != null) File.Delete(Path.Combine(Merkordner, Sitzung));
    }

    public static void ResteLoeschen()
    {
        if (!Directory.Exists(Merkordner)) return;
        foreach (string m in Directory.GetFiles(Merkordner)) if (!GehoertAnderem(m)) Loeschen(Path.GetFileName(m));
    }

    // "Frag Claude" und die Text-Tasten können gleichzeitig offen sein und dürfen sich nichts wegräumen.
    static bool GehoertAnderem(string merker)
    {
        try
        {
            int pid;
            if (!int.TryParse(File.ReadAllText(merker), out pid) || pid == Process.GetCurrentProcess().Id) return false;
            using (Process p = Process.GetProcessById(pid)) return p.ProcessName.StartsWith("FragClaude") || p.ProcessName.StartsWith("ClaudeText");
        }
        catch (ArgumentException) { return false; }          // Prozess gibt es nicht mehr
        catch (InvalidOperationException) { return false; }
        catch (IOException) { return true; }
    }

    static void Loeschen(string id)
    {
        Guid g;
        if (!Guid.TryParse(id, out g)) return;
        try
        {
            string verlauf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude", "projects",
                System.Text.RegularExpressions.Regex.Replace(Ordner, "[^A-Za-z0-9]", "-"));
            if (Directory.Exists(verlauf))
            {
                File.Delete(Path.Combine(verlauf, id + ".jsonl"));
                if (Directory.Exists(Path.Combine(verlauf, id))) Directory.Delete(Path.Combine(verlauf, id), true);
            }
            // Claude Code legt mitgeschickte Bilder zusätzlich hier ab.
            string temp = Path.Combine(Path.GetTempPath(), "claude");
            if (Directory.Exists(temp))
                foreach (string d in Directory.GetDirectories(temp))
                    if (Directory.Exists(Path.Combine(d, id))) Directory.Delete(Path.Combine(d, id), true);
            File.Delete(Path.Combine(Merkordner, id));
        }
        catch (IOException) { }                    // Datei noch in Benutzung: nächster Start versucht es wieder
        catch (UnauthorizedAccessException) { }
    }

    public void Beenden()
    {
        if (prozess == null) return;
        try
        {
            if (prozess.HasExited) return;
            prozess.StandardInput.Close();
            if (!prozess.WaitForExit(700)) prozess.Kill();
        }
        catch (InvalidOperationException) { }
        catch (IOException) { }
        catch (System.ComponentModel.Win32Exception) { }
    }
}

class Grundfenster : Form
{
    [DllImport("user32.dll")] protected static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] protected static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] protected static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int art, ref int wert, int groesse);

    protected static readonly Color Grund = Color.FromArgb(38, 38, 36), Flaeche = Color.FromArgb(48, 48, 46), Hell = Color.FromArgb(245, 244, 238),
        Matt = Color.FromArgb(170, 168, 160), Akzent = Color.FromArgb(201, 100, 66);

    readonly float faktor;

    protected Grundfenster()
    {
        using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) faktor = g.DpiX / 96f;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Grund; ForeColor = Hell; Font = new Font("Segoe UI", 11f);
        StartPosition = FormStartPosition.Manual;
    }

    protected int px(int n) { return (int)(n * faktor); }

    protected void Mittig(Screen schirm, int breite, int hoehe)
    {
        Rectangle platz = schirm.WorkingArea;
        Size = new Size(Math.Min(px(breite), platz.Width), Math.Min(px(hoehe), platz.Height));
        Location = new Point(platz.X + (platz.Width - Width) / 2, platz.Y + (platz.Height - Height) / 2);
    }
    protected Button Knopf(string text, Color farbe, int breite)
    {
        Button b = new Button { Text = text, Width = breite, BackColor = farbe, ForeColor = Hell, FlatStyle = FlatStyle.Flat, UseVisualStyleBackColor = false };
        b.FlatAppearance.BorderSize = 0;
        return b;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int an = 1;
        DwmSetWindowAttribute(Handle, 20, ref an, 4); // dunkle Titelleiste
    }

    protected void Rufen(Action a)
    {
        try { if (IsHandleCreated && !IsDisposed) BeginInvoke(a); } catch (InvalidOperationException) { }
    }

    protected void NachVorne()
    {
        SetForegroundWindow(Handle);
        if (GetForegroundWindow() == Handle) return;
        // Ein kurzer Druck auf Alt, sonst lässt Windows das Fenster nur in der Taskleiste blinken.
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        SetForegroundWindow(Handle);
        keybd_event(0x12, 0, 2, UIntPtr.Zero);
        Activate();
    }

    // Windows lehnt den ersten Versuch manchmal ab. Höchstens eine Sekunde lang wiederholen, dann Ruhe geben.
    protected void Nachfassen(Control fokus)
    {
        int versuche = 0;
        Timer uhr = new Timer { Interval = 100 };
        uhr.Tick += delegate
        {
            if (GetForegroundWindow() == Handle || ++versuche > 10) { uhr.Dispose(); return; }
            NachVorne();
            fokus.Focus();
        };
        uhr.Start();
    }
}
