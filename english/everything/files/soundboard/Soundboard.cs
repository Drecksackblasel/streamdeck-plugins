// Soundboard: sound library, loading and converting, player for the Stream Deck plugin. The window is in SoundFenster.cs.
// No arguments: player (commands via stdin). --fenster <ID> [<column,row>]: window. --uebernehmen <ID> <source> <start> <end> <name>: without a window.
// --tauschen <ID> <ID>: moves the first sound to the second button. If there is already one, they swap places.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Errors whose text is shown to the user as is.
class Meldung : Exception { public Meldung(string text) : base(text) { } }
class Abgebrochen : Exception { }

static class Programm
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);

    // The window exits with this code if “Move” was clicked. The plugin then asks for the target on the deck.
    public const int CodeVerschieben = 10;

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length == 0) return Player.Laufen();
        if (args[0] == "--fenster" && (args.Length == 2 || args.Length == 3)) return FensterZeigen(args[1], args[args.Length - 1]);
        if (args[0] == "--uebernehmen" && args.Length == 6) return Uebernehmen(args);
        if (args[0] == "--tauschen" && args.Length == 3) return Tauschen(args[1], args[2]);
        Ausgabe().WriteLine("fehler Unknown call.");
        return 1;
    }

    public static StreamWriter Ausgabe()
    {
        return new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true, NewLine = "\n" };
    }

    // platz is the ID of the sound, ort is where the button currently sits. After moving a button they differ.
    static int FensterZeigen(string platz, string ort)
    {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (!Bibliothek.PlatzGueltig(platz) || !Bibliothek.PlatzGueltig(ort)) { MessageBox.Show("The button ID “" + platz + "” is invalid.", "Soundboard"); return 1; }
        string name = FensterName;
        // There is only ever one window. “rufen” has the button ID in its name: if the event already exists, exactly this button is open.
        bool neu;
        using (EventWaitHandle rufen = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-rufen-" + platz, out neu))
        using (EventWaitHandle wechseln = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-wechseln"))
        using (Mutex einzig = new Mutex(false, name))
        {
            if (!Belegen(einzig, 0))
            {
                AllowSetForegroundWindow(-1);
                if (!neu) { rufen.Set(); return 0; }
                // Another button is open. If nothing is unsaved, its window closes and we continue here.
                wechseln.Set();
                if (!Belegen(einzig, 5000)) return 0;
            }
            try
            {
                wechseln.Reset();                            // otherwise a leftover signal would close this window
                SoundFenster fenster = new SoundFenster(platz, ort, rufen, wechseln);
                Application.Run(fenster);
                if (fenster.Verschieben) return CodeVerschieben;
            }
            finally { einzig.ReleaseMutex(); }
        }
        return 0;
    }

    static string FensterName { get { return @"Local\StreamDeck-Soundboard-Fenster-" + Bibliothek.Kennung(); } }

    static bool Belegen(Mutex m, int ms)
    {
        try { return m.WaitOne(ms); } catch (AbandonedMutexException) { return true; }
    }

    static int Tauschen(string von, string nach)
    {
        try
        {
            foreach (string p in new[] { von, nach }) if (!Bibliothek.PlatzGueltig(p)) throw new Meldung("The button ID “" + p + "” is invalid.");
            // An open window would not know about the swap and would replace the wrong sound when saving.
            using (Mutex einzig = new Mutex(false, FensterName))
            {
                if (!Belegen(einzig, 0)) throw new Meldung("A window is still open. Please close it first.");
                try { Bibliothek.Tauschen(von, nach); }
                finally { einzig.ReleaseMutex(); }
            }
            Ausgabe().WriteLine("ok");
            return 0;
        }
        catch (Exception f)
        {
            Ausgabe().WriteLine("fehler " + Fehlertext.Von(f));
            return 1;
        }
    }

    static int Uebernehmen(string[] a)
    {
        StreamWriter aus = Ausgabe();
        string temp = null;
        Aufnahme aufnahme = null;
        try
        {
            if (!Bibliothek.PlatzGueltig(a[1])) throw new Meldung("The button ID “" + a[1] + "” is invalid.");
            double anfang = Zahl(a[3]), ende = Zahl(a[4]);
            IDictionary<string, object> alt = Bibliothek.Eintrag(a[1]);
            temp = Temp.Neu();
            Auftrag auftrag = new Auftrag(delegate { });
            aufnahme = Laden.Holen(a[2], temp, auftrag);
            if (ende <= 0 || ende > aufnahme.Dauer) ende = aufnahme.Dauer;
            int laut = alt == null || aufnahme.Gespeichert ? aufnahme.Laut : Bibliothek.Laut(alt);
            bool still;
            IDictionary<string, object> neu = Speichern.Neu(a[1], aufnahme, anfang, ende, a[5], laut, auftrag, out still);
            if (still) aus.WriteLine("hinweis There is almost nothing to hear in this selection.");
            aus.WriteLine("ok " + new JavaScriptSerializer().Serialize(neu));
            return 0;
        }
        catch (Exception f)
        {
            aus.WriteLine("fehler " + Fehlertext.Von(f));
            return 1;
        }
        finally
        {
            if (aufnahme != null) aufnahme.Dispose();
            Temp.Weg(temp);
        }
    }

    static double Zahl(string s)
    {
        double z;
        if (!double.TryParse(s.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out z) || double.IsNaN(z) || double.IsInfinity(z))
            throw new Meldung("“" + s + "” is not a number.");
        return z;
    }
}

static class Fehlertext
{
    public static string Von(Exception f)
    {
        if (f is Meldung) return f.Message;
        if (f is Abgebrochen) return "Canceled.";
        if (f is UnauthorizedAccessException) return "No access to the file or folder. " + f.Message;
        return Regex.Replace(f.Message, @"\s+", " ").Trim();
    }
}

// ---- Library: folder with sounds.json, WAV files and pictures ----
static class Bibliothek
{
    public const int StandardLaut = 100, HoechstLaut = 150, StandardMithoeren = 30;
    static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 50 * 1024 * 1024 };

    public static string Ordner
    {
        get
        {
            string o = Environment.GetEnvironmentVariable("STREAMDECK_SOUNDBOARD");
            if (!string.IsNullOrWhiteSpace(o)) return Directory.CreateDirectory(Path.GetFullPath(o)).FullName;
            // Started without the plugin: ordner.txt next to the program, written by einrichten.ps1. Never create this folder ourselves.
            string datei = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ordner.txt");
            o = File.Exists(datei) ? File.ReadAllText(datei).Trim() : "";
            if (o == "" || !Directory.Exists(o)) throw new Meldung("The folder with the sounds is missing. Please run soundboard\\einrichten.ps1.");
            return Path.GetFullPath(o);
        }
    }

    static string Liste { get { return Path.Combine(Ordner, "sounds.json"); } }

    public static bool PlatzGueltig(string platz) { return Regex.IsMatch(platz, @"\A[0-9]{1,2},[0-9]{1,2}\z"); }

    // Separate folders (tests) should not lock each other.
    public static string Kennung()
    {
        using (var md5 = System.Security.Cryptography.MD5.Create())
            return BitConverter.ToString(md5.ComputeHash(Encoding.UTF8.GetBytes(Ordner.ToLowerInvariant().TrimEnd('\\')))).Replace("-", "").Substring(0, 12);
    }

    public static Dictionary<string, object> Lesen()
    {
        string text = null;
        for (int versuch = 0; ; versuch++)
        {
            try
            {
                using (FileStream f = new FileStream(Liste, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (StreamReader r = new StreamReader(f, new UTF8Encoding(false, true))) text = r.ReadToEnd();
                break;
            }
            catch (FileNotFoundException) { return new Dictionary<string, object>(); }
            catch (DecoderFallbackException) { throw Unlesbar(); }
            catch (IOException) { if (versuch >= 10) throw Unlesbar(); Thread.Sleep(50); }
            catch (UnauthorizedAccessException) { if (versuch >= 10) throw Unlesbar(); Thread.Sleep(50); }
        }
        Dictionary<string, object> d = null;
        try { d = json.DeserializeObject(text) as Dictionary<string, object>; }
        catch (ArgumentException) { }
        catch (InvalidOperationException) { }
        if (d == null || d.Values.Any(w => !(w is IDictionary<string, object>))) throw Unlesbar();
        return d;
    }

    static Meldung Unlesbar()
    {
        return new Meldung("The list of sounds is damaged or cannot be read. To avoid losing anything, it is left unchanged: " + Liste);
    }

    public static IDictionary<string, object> Eintrag(string platz)
    {
        object e;
        return Lesen().TryGetValue(platz, out e) ? (IDictionary<string, object>)e : null;
    }

    public static string Text(IDictionary<string, object> e, string feld)
    {
        object w;
        return e != null && e.TryGetValue(feld, out w) ? w as string ?? "" : "";
    }

    public static int Laut(IDictionary<string, object> e)
    {
        object w;
        if (e == null || !e.TryGetValue("laut", out w) || !(w is int || w is decimal || w is double)) return StandardLaut;
        return (int)Math.Max(0, Math.Min(HoechstLaut, Convert.ToDouble(w)));
    }

    // How loud the user hears the sounds, in percent, one number for all of them. Stored next to sounds.json because every entry in there is a button.
    static string MithoerDatei { get { return Path.Combine(Ordner, "mithoeren.txt"); } }

    public static int Mithoeren()
    {
        int w;
        try { return int.TryParse(File.ReadAllText(MithoerDatei).Trim(), out w) ? Math.Max(0, Math.Min(HoechstLaut, w)) : StandardMithoeren; }
        catch (IOException) { return StandardMithoeren; }
        catch (UnauthorizedAccessException) { return StandardMithoeren; }
    }

    public static void MithoerenSetzen(int prozent) { File.WriteAllText(MithoerDatei, prozent.ToString(CultureInfo.InvariantCulture)); }

    // Path of a file in the library, or null. Only names directly in this folder count.
    public static string Pfad(string datei)
    {
        if (string.IsNullOrEmpty(datei) || datei.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || datei == "." || datei == "..") return null;
        string p = Path.Combine(Ordner, datei);
        return File.Exists(p) ? p : null;
    }

    // Changes exactly one button. aendern gets the current entry (or null) and returns the new one, null = delete.
    // Whatever is no longer used afterwards goes to the Recycle Bin, or to “Deleted” if aufheben is set.
    public static void Aendern(string platz, Func<IDictionary<string, object>, IDictionary<string, object>> aendern, bool aufheben = false)
    {
        List<string> uebrig = new List<string>();
        IDictionary<string, object> alt = null;
        Gesperrt(delegate
        {
            Dictionary<string, object> alle = Lesen();
            object bisher;
            alle.TryGetValue(platz, out bisher);
            alt = bisher as IDictionary<string, object>;
            string[] vorher = { Text(alt, "datei"), Text(alt, "bild") };
            IDictionary<string, object> neu = aendern(alt);
            if (neu == null) alle.Remove(platz); else alle[platz] = neu;
            Schreiben(alle);
            foreach (string d in vorher)
                if (d != "" && !alle.Values.Any(e => Gleich(Text((IDictionary<string, object>)e, "datei"), d) || Gleich(Text((IDictionary<string, object>)e, "bild"), d)))
                    uebrig.Add(d);
        });
        if (aufheben && uebrig.Contains(Text(alt, "datei"))) Aufheben(alt, uebrig);
        foreach (string d in uebrig) Papierkorb(Pfad(d));
    }

    // ---- Deleted sounds: audio, picture and details as three files with the same name, so you recognize them in “Choose file” ----
    static string Archiv { get { return Path.Combine(Ordner, "Deleted"); } }

    public static void Loeschen(string platz) { Aendern(platz, delegate { return null; }, true); }

    // The folder with the deleted sounds, or null if there are none in it.
    public static string Geloeschte()
    {
        string o = Archiv;
        return Directory.Exists(o) && Directory.EnumerateFiles(o, "*.wav").Any() ? o : null;
    }

    static void Aufheben(IDictionary<string, object> e, List<string> uebrig)
    {
        string ton = Pfad(Text(e, "datei")), bild = uebrig.Contains(Text(e, "bild")) ? Pfad(Text(e, "bild")) : null;
        if (ton == null) return;
        try
        {
            string name = Path.Combine(Directory.CreateDirectory(Archiv).FullName, Dateiname(Text(e, "name"))), ziel = name;
            for (int i = 2; new[] { ".wav", ".jpg", ".json" }.Any(x => File.Exists(ziel + x)); i++) ziel = name + " (" + i + ")";
            Umlegen(ton, ziel + ".wav");
            File.WriteAllText(ziel + ".json", json.Serialize(e), new UTF8Encoding(false));
            if (bild != null) Umlegen(bild, ziel + ".jpg");
        }
        catch (IOException) { }                    // whatever is still in the old place goes to the Recycle Bin
        catch (UnauthorizedAccessException) { }
    }

    static void Umlegen(string von, string nach)
    {
        for (int versuch = 0; ; versuch++)
        {
            try { File.Move(von, nach); return; }
            catch (IOException) { if (versuch >= 10) throw; }
            catch (UnauthorizedAccessException) { if (versuch >= 10) throw; }
            Thread.Sleep(50);
        }
    }

    static string Dateiname(string name)
    {
        // ffmpeg takes a % in the name of a picture for a number.
        string n = Regex.Replace(string.Concat(name.Split(Path.GetInvalidFileNameChars())).Replace("%", ""), @"\s+", " ").Trim(' ', '.');
        // CON, NUL and the like are not valid file names on Windows, not even with an extension.
        return n == "" || Regex.IsMatch(n, @"\A(con|prn|aux|nul|com\d|lpt\d)(\.|\z)", RegexOptions.IgnoreCase) ? ("Sound " + n).Trim() : n;
    }

    // Does the chosen file come from the library or from “Deleted”? Then its picture, name, volume and source belong to it.
    public static void Zuordnen(Aufnahme a)
    {
        string pfad = a.Medium, wo = pfad.Substring(0, Math.Max(0, pfad.LastIndexOf('\\')));
        IDictionary<string, object> e = null;
        if (Gleich(wo, Ordner.TrimEnd('\\')))
        {
            string datei = pfad.Substring(wo.Length + 1);
            e = Lesen().Values.Cast<IDictionary<string, object>>().FirstOrDefault(x => Gleich(Text(x, "datei"), datei));
            if (e == null) return;
            a.Vorschau = Pfad(Text(e, "bild"));
        }
        else if (Gleich(wo, Archiv) && Gleich(Path.GetExtension(pfad), ".wav"))      // an MP3 that someone put there does not count
        {
            a.Geloescht = true;
            string bild = Path.ChangeExtension(pfad, ".jpg"), angaben = Path.ChangeExtension(pfad, ".json");
            if (File.Exists(bild)) a.Vorschau = bild;
            // Without readable details, the file name and normal volume apply.
            try { if (File.Exists(angaben)) e = json.DeserializeObject(File.ReadAllText(angaben)) as IDictionary<string, object>; }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (ArgumentException) { }
            catch (InvalidOperationException) { }
        }
        else return;
        a.Gespeichert = true;
        a.Laut = Laut(e);
        if (Text(e, "name") != "") a.Titel = Text(e, "name");
        if (Text(e, "quelle") != "") a.Quelle = Text(e, "quelle");
    }

    // A sound that was restored completely is no longer deleted.
    public static void Zurueckgeholt(string ton)
    {
        foreach (string x in new[] { ".wav", ".jpg", ".json" })
        {
            string p = Path.ChangeExtension(ton, x);
            Papierkorb(File.Exists(p) ? p : null);
        }
    }

    // Only swaps the two entries, the files are not touched. If the target is empty, the sound simply moves there.
    public static void Tauschen(string von, string nach)
    {
        Gesperrt(delegate
        {
            Dictionary<string, object> alle = Lesen();
            object a, b;
            if (!alle.TryGetValue(von, out a)) throw new Meldung("There is no longer a sound on this button.");
            if (von == nach) return;
            if (alle.TryGetValue(nach, out b)) alle[von] = b; else alle.Remove(von);
            alle[nach] = a;
            Schreiben(alle);
        });
    }

    static void Gesperrt(Action tun)
    {
        using (Mutex sperre = new Mutex(false, @"Local\StreamDeck-Soundboard-Liste-" + Kennung()))
        {
            try { if (!sperre.WaitOne(5000)) throw new Meldung("The list of sounds is locked right now. Please try again."); }
            catch (AbandonedMutexException) { }
            try { tun(); }
            finally { sperre.ReleaseMutex(); }
        }
    }

    static bool Gleich(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

    static void Schreiben(Dictionary<string, object> alle)
    {
        string text = "{" + string.Join(",", alle.OrderBy(e => e.Key, StringComparer.Ordinal)
            .Select(e => "\n  " + json.Serialize(e.Key) + ": " + json.Serialize(e.Value))) + "\n}\n";
        string neu = Path.Combine(Ordner, "sounds." + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            using (FileStream f = new FileStream(neu, FileMode.CreateNew))
            {
                byte[] b = new UTF8Encoding(false).GetBytes(text);
                f.Write(b, 0, b.Length);
                f.Flush(true);
            }
            for (int versuch = 0; ; versuch++)
            {
                try
                {
                    if (File.Exists(Liste)) File.Replace(neu, Liste, null); else File.Move(neu, Liste);
                    return;
                }
                catch (IOException) { if (versuch >= 20) throw; }
                catch (UnauthorizedAccessException) { if (versuch >= 20) throw; }
                Thread.Sleep(50);
            }
        }
        finally { if (File.Exists(neu)) File.Delete(neu); }
    }

    // Only built-in drives have a Recycle Bin. Elsewhere Windows would delete for good, so the file goes to a subfolder there.
    static void Papierkorb(string p)
    {
        if (p == null) return;
        try
        {
            string wurzel = Path.GetPathRoot(p);
            if (!wurzel.StartsWith(@"\\") && new DriveInfo(wurzel).DriveType == DriveType.Fixed)
                Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(p, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs,
                    Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin, Microsoft.VisualBasic.FileIO.UICancelOption.DoNothing);
            else
            {
                string alt = Directory.CreateDirectory(Path.Combine(Ordner, "Ersetzt")).FullName;
                File.Move(p, Path.Combine(alt, Path.GetFileName(p)));
            }
        }
        catch (IOException) { }                    // stays there, does no harm
        catch (UnauthorizedAccessException) { }
        // Windows also reports this as “canceled”. If it got through, Speichern.Neu would delete the file it just saved.
        catch (OperationCanceledException) { }
    }
}

static class Temp
{
    static readonly string Wurzel = Path.Combine(Path.GetTempPath(), "StreamDeck-Soundboard");

    // Also cleans up after crashed windows. The folder name starts with the process ID.
    public static string Neu()
    {
        Directory.CreateDirectory(Wurzel);
        foreach (string d in Directory.GetDirectories(Wurzel))
        {
            int pid;
            if (int.TryParse(Path.GetFileName(d).Split('-')[0], out pid) && !Laeuft(pid)) Weg(d);
        }
        return Directory.CreateDirectory(Path.Combine(Wurzel, Process.GetCurrentProcess().Id + "-" + Guid.NewGuid().ToString("N"))).FullName;
    }

    static bool Laeuft(int pid)
    {
        try { using (Process p = Process.GetProcessById(pid)) return p.ProcessName == Process.GetCurrentProcess().ProcessName; }
        catch (ArgumentException) { return false; }
        catch (InvalidOperationException) { return false; }
    }

    public static void Weg(string ordner)
    {
        if (ordner == null) return;
        for (int i = 0; i < 20; i++)
        {
            try { if (Directory.Exists(ordner)) Directory.Delete(ordner, true); return; }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            Thread.Sleep(50);
        }
    }
}

// ---- External programs (yt-dlp, ffmpeg, ffprobe) ----

// Progress and canceling of a background task. All child processes live in a Windows job and end with it.
class Auftrag
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr sicherheit, string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int art, ref Grenzen g, int groesse);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr prozess);
    [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job, uint code);

    [StructLayout(LayoutKind.Sequential)]
    struct Grenzen
    {
        public long ZeitProzess, ZeitJob;
        public uint Schalter;
        public UIntPtr Min, Max;
        public uint Anzahl;
        public UIntPtr Kerne;
        public uint Klasse, Planung;
        public ulong E1, E2, E3, E4, E5, E6;
        public UIntPtr SpeicherProzess, SpeicherJob, SpitzeProzess, SpitzeJob;
    }

    readonly IntPtr job;
    readonly Action<string, double> melden;
    volatile bool aus;

    // melden: text and progress from 0 to 1, -1 = unknown
    public Auftrag(Action<string, double> melden)
    {
        this.melden = melden;
        job = CreateJobObject(IntPtr.Zero, null);
        Grenzen g = new Grenzen { Schalter = 0x2000 };       // end everything as soon as this program ends
        SetInformationJobObject(job, 9, ref g, Marshal.SizeOf(typeof(Grenzen)));
    }

    public bool Aus { get { return aus; } }
    public void Pruefen() { if (aus) throw new Abgebrochen(); }
    public void Melden(string text, double anteil) { if (!aus) melden(text, anteil); }
    public void Abbrechen() { aus = true; KinderBeenden(); }
    public void KinderBeenden() { TerminateJobObject(job, 1); }

    public Process Starten(string exe, IEnumerable<string> argumente, string ordner, Action<string> fehlerzeile)
    {
        Pruefen();
        ProcessStartInfo s = new ProcessStartInfo(exe, string.Join(" ", argumente.Select(Quoten)));
        s.WorkingDirectory = ordner;
        s.UseShellExecute = false;
        s.CreateNoWindow = true;
        s.RedirectStandardInput = s.RedirectStandardOutput = s.RedirectStandardError = true;
        s.StandardOutputEncoding = s.StandardErrorEncoding = Encoding.UTF8;
        string deno = Werkzeug.Suchen("deno");
        if (deno != null) s.EnvironmentVariables["PATH"] = Path.GetDirectoryName(deno) + ";" + s.EnvironmentVariables["PATH"];
        Process p = new Process { StartInfo = s };
        p.ErrorDataReceived += delegate(object o, DataReceivedEventArgs e) { if (e.Data != null) fehlerzeile(e.Data); };
        p.Start();
        AssignProcessToJobObject(job, p.Handle);
        p.BeginErrorReadLine();
        try { p.StandardInput.Close(); } catch (IOException) { }
        if (aus) { KinderBeenden(); p.Dispose(); throw new Abgebrochen(); }
        return p;
    }

    // Starts it, reads all output lines and waits. Returns the exit code.
    public int Ausfuehren(string exe, IEnumerable<string> argumente, string ordner, Action<string> zeile, StringBuilder fehler)
    {
        using (Process p = Starten(exe, argumente, ordner, delegate(string z) { lock (fehler) if (fehler.Length < 100000) fehler.AppendLine(z); }))
        {
            string z;
            while ((z = p.StandardOutput.ReadLine()) != null) zeile(z);
            p.WaitForExit();
            Pruefen();
            return p.ExitCode;
        }
    }

    // Rules of CommandLineToArgvW: backslashes only count in front of a quotation mark.
    public static string Quoten(string a)
    {
        if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '\n', '\v', '"' }) < 0) return a;
        StringBuilder b = new StringBuilder("\"");
        int striche = 0;
        foreach (char c in a)
        {
            if (c == '\\') { striche++; continue; }
            b.Append('\\', c == '"' ? striche * 2 + 1 : striche).Append(c);
            striche = 0;
        }
        return b.Append('\\', striche * 2).Append('"').ToString();
    }
}

static class Werkzeug
{
    static readonly Dictionary<string, string> gefunden = new Dictionary<string, string>();

    public static string Suchen(string name)
    {
        lock (gefunden)
        {
            string p;
            if (gefunden.TryGetValue(name, out p) && File.Exists(p)) return p;
            p = Finden(name + ".exe");
            if (p != null) gefunden[name] = p;
            return p;
        }
    }

    public static string Noetig(string name)
    {
        string p = Suchen(name);
        if (p != null) return p;
        string paket = name == "yt-dlp" ? "yt-dlp.yt-dlp" : "yt-dlp.FFmpeg";
        throw new Meldung("The helper program “" + name + "” is missing. Open “Terminal” from the Start menu and type: winget install " + paket);
    }

    static string Finden(string datei)
    {
        string winget = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\WinGet");
        foreach (string o in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';').Concat(new[] { Path.Combine(winget, "Links") }))
        {
            try
            {
                string ordner = Environment.ExpandEnvironmentVariables(o.Trim().Trim('"'));
                if (ordner.Length < 3 || !Path.IsPathRooted(ordner)) continue;
                string p = Path.Combine(ordner, datei);
                if (File.Exists(p)) return p;
            }
            catch (ArgumentException) { }
        }
        try
        {
            string pakete = Path.Combine(winget, "Packages");
            if (Directory.Exists(pakete))
                return Directory.GetFiles(pakete, datei, SearchOption.AllDirectories).OrderByDescending(p => File.GetLastWriteTimeUtc(p)).FirstOrDefault();
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return null;
    }
}

// YouTube often blocks VPNs, so yt-dlp.exe has to be excluded from the VPN (split tunneling). But once excluded, yt-dlp can no longer resolve addresses
// when it poses as a browser, which TikTok in particular needs. The exclusion only covers that one file path: a copy somewhere else goes through the VPN.
static class ZweiterWeg
{
    // Never exclude this copy from the VPN, otherwise there is no second route anymore.
    static readonly string Datei = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"StreamDeck-Claude\yt-dlp-vpn\yt-dlp.exe");

    public static bool IstTikTok(string link)
    {
        return Regex.IsMatch(new Uri(link).Host, @"(\A|\.)tiktok\.com\z", RegexOptions.IgnoreCase);
    }

    // Path of the copy, recreated after a yt-dlp update. null = there is none, then only the first route is used.
    public static string Kopie(string original)
    {
        string neu = Datei + "." + Process.GetCurrentProcess().Id + ".tmp";
        try
        {
            FileInfo von = new FileInfo(original), da = new FileInfo(Datei);
            if (da.Exists && da.Length == von.Length && da.LastWriteTimeUtc == von.LastWriteTimeUtc) return Datei;
            Directory.CreateDirectory(Path.GetDirectoryName(Datei));
            File.Copy(original, neu, true);                  // keeps the modification time
            File.Delete(Datei);
            File.Move(neu, Datei);
        }
        catch (IOException) { }                              // still running: then use the old copy
        catch (UnauthorizedAccessException) { }
        finally { try { File.Delete(neu); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
        return File.Exists(Datei) ? Datei : null;
    }
}

// ---- Loaded source ----

// The whole audio is on disk as raw PCM, memory only holds peak values for the waveform.
class Aufnahme : IDisposable
{
    public const int Rate = 48000, Rahmen = 4;               // 48 kHz, stereo, 16 bit: 4 bytes per frame
    public const int Feld = 96;                              // frames per peak value (2 ms)

    public string Titel = "", Quelle = "";                   // Quelle: link or file path, as stored in sounds.json
    public string Medium;                                    // file that a video frame can be taken from
    public string Vorschau;                                  // thumbnail of the link, picture of the saved sound, or null
    public int Videospur = -1, Cover = -1;
    public bool Vorhanden;                                   // is the sound already saved on this button
    public bool Gespeichert, Geloescht;                      // sound that was saved before, and whether it is from the “Deleted” folder
    public int Laut = Bibliothek.StandardLaut;               // only if Gespeichert
    public long Anzahl;                                      // total number of frames
    public short[] Tief = new short[0], Hoch = new short[0];
    string roh;

    public double Dauer { get { return Anzahl / (double)Rate; } }

    public void Setzen(string roh, long anzahl, List<short> tief, List<short> hoch)
    {
        this.roh = roh; Anzahl = anzahl; Tief = tief.ToArray(); Hoch = hoch.ToArray();
    }

    public FileStream Oeffnen(long abRahmen)
    {
        FileStream f = new FileStream(roh, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 65536);
        f.Position = abRahmen * Rahmen;
        return f;
    }

    public void Dispose()
    {
        try { if (roh != null) File.Delete(roh); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }
}

static class Laden
{
    const int HoechstLink = 3600, HoechstDatei = 3 * 3600;
    const long HoechstBytes = 500L * 1024 * 1024;
    // Local playlists (m3u8 and the like) must not load anything from the internet.
    static readonly string[] NurDateien = { "-protocol_whitelist", "file,crypto,data" };
    static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 50 * 1024 * 1024 };

    public static bool IstLink(string s)
    {
        Uri u;
        return Regex.IsMatch(s, @"\Ahttps?://\S+\z", RegexOptions.IgnoreCase) && Uri.TryCreate(s, UriKind.Absolute, out u) && u.Host.Length > 0;
    }

    public static Aufnahme Holen(string quelle, string temp, Auftrag auftrag)
    {
        quelle = quelle.Trim().Trim('"');
        string ordner = Directory.CreateDirectory(Path.Combine(temp, Guid.NewGuid().ToString("N"))).FullName;
        Aufnahme a = new Aufnahme();
        try
        {
            if (IstLink(quelle)) Herunterladen(quelle, ordner, auftrag, a);
            else
            {
                if (Regex.IsMatch(quelle, @"\A[a-z][a-z0-9+.-]+:", RegexOptions.IgnoreCase)) throw new Meldung("This is not a link starting with http:// or https://.");
                string pfad;
                try { pfad = Path.GetFullPath(quelle); }
                catch (ArgumentException) { throw new Meldung("This is neither a link nor a file."); }
                catch (NotSupportedException) { throw new Meldung("This is neither a link nor a file."); }
                if (Directory.Exists(pfad)) throw new Meldung("This is a folder. Please choose a single file.");
                // .NET only finds paths longer than 260 characters with this prefix, ffmpeg gets by without it.
                if (!File.Exists(pfad) && !File.Exists(@"\\?\" + pfad)) throw new Meldung("This file does not exist: " + pfad);
                a.Medium = a.Quelle = pfad;
                a.Titel = Path.GetFileNameWithoutExtension(pfad);
            }
            bool lokal = a.Medium == a.Quelle;
            Entpacken(a, ordner, auftrag, lokal ? HoechstDatei : HoechstLink);
            if (lokal) Bibliothek.Zuordnen(a);
            return a;
        }
        catch
        {
            Temp.Weg(ordner);
            auftrag.Pruefen();          // don't show follow-up errors after canceling as errors of their own
            throw;
        }
    }

    static object Wert(object o, string name)
    {
        IDictionary<string, object> d = o as IDictionary<string, object>;
        object w;
        return d != null && d.TryGetValue(name, out w) ? w : null;
    }

    static double Kommazahl(object o)
    {
        double z;
        return o != null && double.TryParse(Convert.ToString(o, CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture, out z) ? z : 0;
    }

    static void Herunterladen(string link, string ordner, Auftrag auftrag, Aufnahme a)
    {
        string ytdlp = Werkzeug.Noetig("yt-dlp"), ffmpeg = Werkzeug.Noetig("ffmpeg"), kopie = ZweiterWeg.Kopie(ytdlp);
        // TikTok only works via the second route, so don't wait 20 s for the first one there.
        string[] wege = kopie == null ? new[] { ytdlp } : ZweiterWeg.IstTikTok(link) ? new[] { kopie, ytdlp } : new[] { ytdlp, kopie };
        // TikTok sometimes refuses the video file with a 403, and it works the next time. yt-dlp itself does not retry in that case.
        int nochmal = ZweiterWeg.IstTikTok(link) ? 3 : 0;
        for (int i = 0, versuch = 0; ; versuch++)
        {
            // A separate folder for each attempt, so that no half-loaded leftovers of the first end up in the second.
            string hier = Directory.CreateDirectory(Path.Combine(ordner, "weg" + versuch)).FullName;
            string fehler = Versuchen(wege[i], ffmpeg, link, hier, auftrag, a);
            if (fehler == null) return;
            string zeile = Fehlerzeile(fehler);
            if (nochmal > 0 && zeile.IndexOf("HTTP Error 403", StringComparison.OrdinalIgnoreCase) >= 0) { nochmal--; continue; }
            if (i == wege.Length - 1 || !KeineVerbindung(zeile)) throw new Meldung(Uebersetzt(fehler));
            i++;
        }
    }

    // Returns null if it worked, otherwise the error output of yt-dlp.
    static string Versuchen(string ytdlp, string ffmpeg, string link, string ordner, Auftrag auftrag, Aufnahme a)
    {
        auftrag.Melden("Looking for the video …", -1);
        // On TikTok the separate audio track is only the song underneath the video, not the audio of the video. So load the video itself there.
        // H.264 first, it is small enough and can be read everywhere. Only photo posts have no video, they still get the song.
        string format = ZweiterWeg.IstTikTok(link) ? "b[vcodec^=h264]/b/ba" : "ba/b[height<=720]/b";
        string[] argumente = {
            "--ignore-config", "--no-playlist", "--playlist-items", "1", "--no-cookies", "--no-cookies-from-browser", "--no-mtime",
            "--encoding", "utf-8", "--color", "never", "--socket-timeout", "20", "--retries", "3",
            "--ffmpeg-location", Path.GetDirectoryName(ffmpeg),
            "-f", format, "--max-filesize", "500M",
            "--match-filters", "!is_live & live_status!=?is_upcoming & duration<=?" + HoechstLink,
            "--write-thumbnail", "-o", "quelle.%(ext)s", "-o", "thumbnail:bild.%(ext)s",
            "--no-simulate", "--print", "pre_process:INFO %(.{title,duration,is_live,live_status})j", "--print", "after_move:DATEI %(filename)s",
            "--progress", "--newline", "--progress-template",
            "download:LADE %(progress.downloaded_bytes|0)s %(progress.total_bytes|0)s %(progress.total_bytes_estimate|0)s",
            "--", link };
        object info = null;
        string datei = null;
        bool zuGross = false;
        StringBuilder fehler = new StringBuilder();
        int code = auftrag.Ausfuehren(ytdlp, argumente, ordner, delegate(string z)
        {
            if (z.StartsWith("INFO ")) { try { info = json.DeserializeObject(z.Substring(5)); } catch (ArgumentException) { } auftrag.Melden("Downloading …", -1); }
            else if (z.StartsWith("DATEI ")) datei = z.Substring(6);
            else if (z.StartsWith("LADE "))
            {
                string[] t = z.Split(' ');
                double da = Kommazahl(t[1]), alles = t.Length > 3 ? Math.Max(Kommazahl(t[2]), Kommazahl(t[3])) : 0;
                if (da > HoechstBytes) { zuGross = true; auftrag.KinderBeenden(); }
                double anteil = alles > 0 ? Math.Min(1, da / alles) : -1;
                auftrag.Melden("Downloading …" + (anteil >= 0 ? " " + (int)(anteil * 100) + "%" : ""), anteil);
            }
        }, fehler);

        if (zuGross) throw new Meldung("The video is too large (more than 500 MB).");
        object live = Wert(info, "live_status");
        if (Equals(Wert(info, "is_live"), true) || Equals(live, "is_live")) throw new Meldung("This is a livestream. Livestreams don't work.");
        if (Equals(live, "is_upcoming")) throw new Meldung("This video has not been released yet.");
        if (Kommazahl(Wert(info, "duration")) > HoechstLink) throw new Meldung("The video is longer than one hour.");
        string pfad = datei == null ? null : Path.Combine(ordner, Path.GetFileName(datei));
        if (pfad == null || !File.Exists(pfad))
        {
            string f = fehler.ToString();
            if (code == 0 && f.IndexOf("ERROR", StringComparison.Ordinal) < 0) throw new Meldung("The video is too large (more than 500 MB) or has no audio.");
            return f;
        }
        a.Medium = pfad;
        a.Quelle = link;
        a.Titel = Wert(info, "title") as string ?? "";
        a.Vorschau = Directory.GetFiles(ordner, "bild.*").FirstOrDefault();
        return null;
    }

    static string Fehlerzeile(string fehler)
    {
        return fehler.Split('\n').Select(z => z.Trim()).FirstOrDefault(z => z.StartsWith("ERROR")) ?? fehler.Trim();
    }

    static bool KeineVerbindung(string zeile)
    {
        return Regex.IsMatch(zeile.ToLowerInvariant(), "getaddrinfo|failed to resolve|name resolution|network is unreachable|unable to connect|connection refused|failed to establish|no route to host|winerror 1006[01]|winerror 11001|timed out|timeout");
    }

    // Turns yt-dlp messages into simple sentences. The order matters, many messages contain several of the keywords.
    public static string Uebersetzt(string fehler)
    {
        string zeile = Fehlerzeile(fehler);
        string f = zeile.ToLowerInvariant().Replace('’', '\'');
        Func<string, bool> hat = delegate(string muster) { return Regex.IsMatch(f, muster); };
        if (KeineVerbindung(zeile)) return "No connection. Please check your internet and the link.";
        if (hat("not a bot|too many requests|http error 429")) return "The site does not allow downloads right now. If you use a VPN, that is usually why: exclude yt-dlp there or switch servers. Otherwise try again later.";
        if (hat("ip address is blocked")) return "The site does not make this video available to your IP address. If you use a VPN, another server might help. Otherwise it is blocked or deleted.";
        if (hat("confirm your age|age.restricted|inappropriate for some")) return "The video is age restricted and only works when signed in. This is not supported.";
        if (hat("private|friends.only")) return "This video is private.";
        if (hat("members.only|join this channel|premium|subscriber|purchase|payment")) return "This video is only available to paying members.";
        if (hat("your country|geo.?restrict|not available in your|not available from your")) return "This video is blocked in your country.";
        if (hat("log ?in|sign in|logged.in|cookies|authentication|http error 401")) return "This video only works when signed in. This is not supported.";
        if (hat("drm")) return "This video is copy protected and cannot be loaded.";
        if (hat("unsupported url|no video formats|no media|there is no video|no video could be found")) return "No video or audio was found at this link.";
        if (hat("incomplete youtube id|truncated|not a valid url")) return "The link is incomplete. Please copy the whole link again.";
        if (hat("unavailable|not available|removed|deleted|does not exist|no longer|terminated|http error 404|http error 410|not found")) return "This video is not available. It may have been deleted, or the link is wrong.";
        if (hat("please report this|unable to extract|http error 403|nsig|signature|requested format is not available|confirm you are on the latest version|yt-dlp -u"))
            return "Download failed. The helper program yt-dlp is probably outdated. Open “Terminal” from the Start menu and type: winget upgrade yt-dlp.yt-dlp";
        string kurz = Regex.Replace(zeile, @"^ERROR:\s*", "");
        if (kurz.Length > 160) kurz = kurz.Substring(0, 160) + " …";
        return kurz.Length == 0 ? "Download failed." : "Download failed: " + kurz;
    }

    static void Entpacken(Aufnahme a, string ordner, Auftrag auftrag, int hoechst)
    {
        const string Kaputt = "This file cannot be opened. It is damaged or contains neither audio nor video.";
        string ffprobe = Werkzeug.Noetig("ffprobe"), ffmpeg = Werkzeug.Noetig("ffmpeg");
        auftrag.Melden("Reading the audio …", -1);
        StringBuilder text = new StringBuilder(), fehler = new StringBuilder();
        int code = auftrag.Ausfuehren(ffprobe, new[] { "-v", "error" }.Concat(NurDateien)
            .Concat(new[] { "-print_format", "json", "-show_format", "-show_streams", "-i", a.Medium }), ordner, z => text.AppendLine(z), fehler);
        object info = null;
        try { info = json.DeserializeObject(text.ToString()); } catch (ArgumentException) { }
        object[] spuren = Wert(info, "streams") as object[];
        if (code != 0 || spuren == null || spuren.Length == 0) throw new Meldung(Kaputt);
        int ton = -1;
        foreach (object s in spuren)
        {
            int nr = (int)Kommazahl(Wert(s, "index"));
            string art = Wert(s, "codec_type") as string;
            if (art == "audio" && ton < 0) ton = nr;
            else if (art == "video")
            {
                if (Kommazahl(Wert(Wert(s, "disposition"), "attached_pic")) == 1) { if (a.Cover < 0) a.Cover = nr; }
                else if (a.Videospur < 0) a.Videospur = nr;
            }
        }
        if (ton < 0) throw new Meldung(a.Videospur >= 0 ? "This video has no audio." : "There is no audio in this file.");
        double dauer = Kommazahl(Wert(Wert(info, "format"), "duration"));
        string zuLang = hoechst == HoechstLink ? "The video is longer than one hour." : "The file is longer than three hours.";
        if (dauer > hoechst + 1) throw new Meldung(zuLang);
        const string Voll = "There is not enough disk space to open this file.";
        long frei = new DriveInfo(Path.GetPathRoot(ordner)).AvailableFreeSpace;
        if (dauer * Aufnahme.Rate * Aufnahme.Rahmen + 200e6 > frei) throw new Meldung(Voll);

        string roh = Path.Combine(ordner, "ton.pcm");
        List<short> tief = new List<short>(), hoch = new List<short>();
        long bytes = 0, grenze = (hoechst + 1L) * Aufnahme.Rate * Aufnahme.Rahmen;
        string[] argumente = new[] { "-nostdin", "-v", "error" }.Concat(NurDateien).Concat(new[] { "-i", a.Medium, "-map", "0:" + ton, "-ac", "2", "-ar",
            Aufnahme.Rate.ToString(), "-c:a", "pcm_s16le", "-f", "s16le", "pipe:1" }).ToArray();
        using (Process p = auftrag.Starten(ffmpeg, argumente, ordner, delegate { }))
        using (FileStream aus = new FileStream(roh, FileMode.CreateNew, FileAccess.Write, FileShare.Read, 65536))
        {
            byte[] b = new byte[Aufnahme.Feld * Aufnahme.Rahmen * 200];
            Stream ein = p.StandardOutput.BaseStream;
            int n, letzte = -1;
            while ((n = Voll_Lesen(ein, b)) > 0)
            {
                n -= n % Aufnahme.Rahmen;
                aus.Write(b, 0, n);
                bytes += n;
                for (int i = 0; i < n; i += Aufnahme.Feld * Aufnahme.Rahmen)
                {
                    short min = short.MaxValue, max = short.MinValue;
                    for (int k = i, bis = Math.Min(n, i + Aufnahme.Feld * Aufnahme.Rahmen); k < bis; k += 2)
                    {
                        short w = (short)(b[k] | b[k + 1] << 8);
                        if (w < min) min = w;
                        if (w > max) max = w;
                    }
                    tief.Add(min); hoch.Add(max);
                }
                auftrag.Pruefen();
                if (bytes > grenze) { auftrag.KinderBeenden(); throw new Meldung(zuLang); }
                int prozent = dauer > 0 ? (int)Math.Min(100, bytes / (dauer * Aufnahme.Rate * Aufnahme.Rahmen) * 100) : -1;
                if (prozent != letzte) { letzte = prozent; auftrag.Melden("Reading the audio …" + (prozent >= 0 ? " " + prozent + "%" : ""), prozent < 0 ? -1 : prozent / 100.0); }
            }
            p.WaitForExit();
        }
        auftrag.Pruefen();
        long anzahl = bytes / Aufnahme.Rahmen;
        if (anzahl < Aufnahme.Rate / 100) throw new Meldung(bytes == 0 ? Kaputt : "This sound is too short.");
        a.Setzen(roh, anzahl, tief, hoch);
    }

    static int Voll_Lesen(Stream s, byte[] b)
    {
        int da = 0, n;
        while (da < b.Length && (n = s.Read(b, da, b.Length - da)) > 0) da += n;
        return da;
    }

    // Video titles are often long and full of hashtags. The button only has room for a few words.
    public static string KurzerName(string titel)
    {
        string t = Regex.Replace(titel ?? "", @"[\p{Cc}\p{Zl}\p{Zp}]", " ");
        string ohne = Regex.Replace(t, @"(^|\s)#\w+", " ");
        if (ohne.Trim().Length > 0) t = ohne;
        t = Regex.Replace(t, @"\s+", " ").Trim();
        const int Hoechstens = 24;
        StringInfo zeichen = new StringInfo(t);
        if (zeichen.LengthInTextElements <= Hoechstens) return t;
        t = zeichen.SubstringByTextElements(0, Hoechstens + 1);
        int luecke = t.LastIndexOf(' ');
        t = luecke >= 10 ? t.Substring(0, luecke) : new StringInfo(t).SubstringByTextElements(0, Hoechstens);
        return t.TrimEnd(' ', ',', '.', '-', '–', '|', ':', '(', '[', '&', '/');
    }

    // Extracts a single picture with ffmpeg. Returns null if there is none.
    public static Bitmap Einzelbild(string datei, int spur, double zeit, string ordner, Auftrag auftrag)
    {
        string ziel = Path.Combine(ordner, Guid.NewGuid().ToString("N") + ".png");
        List<string> argumente = new List<string> { "-nostdin", "-v", "error" };
        argumente.AddRange(NurDateien);
        if (zeit > 0) argumente.AddRange(new[] { "-ss", zeit.ToString("0.000", CultureInfo.InvariantCulture) });
        argumente.AddRange(new[] { "-i", datei, "-map", spur < 0 ? "0:v:0" : "0:" + spur, "-frames:v", "1",
            "-vf", "scale='trunc(max(1,iw*sar))':ih,setsar=1", "-update", "1", ziel });
        auftrag.Ausfuehren(Werkzeug.Noetig("ffmpeg"), argumente, ordner, delegate { }, new StringBuilder());
        if (!File.Exists(ziel)) return null;
        try { using (MemoryStream m = new MemoryStream(File.ReadAllBytes(ziel))) using (Image i = Image.FromStream(m)) return new Bitmap(i); }
        catch (ArgumentException) { return null; }
        finally { File.Delete(ziel); }
    }
}

// ---- Save the selection ----
static class Speichern
{
    public const int HoechstSekunden = 300;

    public static IDictionary<string, object> Neu(string platz, Aufnahme a, double anfang, double ende, string name, int laut, Auftrag auftrag, out bool still)
    {
        long von = (long)Math.Round(anfang * Aufnahme.Rate), bis = Math.Min(a.Anzahl, (long)Math.Round(ende * Aufnahme.Rate));
        if (von < 0 || von >= a.Anzahl) throw new Meldung("The start is outside the sound.");
        if (bis - von < Aufnahme.Rate / 100) throw new Meldung("The end must be after the start.");
        if (bis - von > (long)HoechstSekunden * Aufnahme.Rate) throw new Meldung("A sound can be at most 5 minutes long.");

        string ordner = Bibliothek.Ordner;
        string wav = Guid.NewGuid().ToString() + ".wav", jpg = "";
        bool fertig = false;
        try
        {
            double verstaerkung = Pegel.Messen(a, von, bis, out still);
            WavSchreiben(a, von, bis, verstaerkung, Path.Combine(ordner, wav), auftrag);
            if (!a.Vorhanden)
                using (Bitmap bild = Bild(a, von / (double)Aufnahme.Rate, auftrag))
                    if (bild != null) { jpg = Guid.NewGuid().ToString() + ".jpg"; Verkleinern(bild, Path.Combine(ordner, jpg)); }
            auftrag.Pruefen();
            IDictionary<string, object> eintrag = null;
            Bibliothek.Aendern(platz, delegate(IDictionary<string, object> alt)
            {
                eintrag = alt ?? new Dictionary<string, object>();
                eintrag["name"] = name; eintrag["datei"] = wav;
                if (!a.Vorhanden || !eintrag.ContainsKey("bild")) eintrag["bild"] = jpg;
                eintrag["laut"] = laut;
                eintrag["dauer"] = Math.Round((bis - von) / (double)Aufnahme.Rate, 3);
                eintrag["quelle"] = a.Quelle;
                return eintrag;
            });
            fertig = true;
            // Only part of it was used: the whole sound stays in “Deleted”.
            if (a.Geloescht && von == 0 && bis == a.Anzahl) Bibliothek.Zurueckgeholt(a.Medium);
            return eintrag;
        }
        finally
        {
            if (!fertig)                            // only the files we just created ourselves
            {
                File.Delete(Path.Combine(ordner, wav));
                if (jpg != "") File.Delete(Path.Combine(ordner, jpg));
            }
        }
    }

    // Only name and volume: audio and picture stay as they are.
    public static void NurAngaben(string platz, string name, int laut)
    {
        Bibliothek.Aendern(platz, delegate(IDictionary<string, object> alt)
        {
            if (alt == null) throw new Meldung("This button has been cleared in the meantime.");
            alt["name"] = name; alt["laut"] = laut;
            return alt;
        });
    }

    static void WavSchreiben(Aufnahme a, long von, long bis, double verstaerkung, string ziel, Auftrag auftrag)
    {
        long rahmen = bis - von;
        int bytes = (int)(rahmen * Aufnahme.Rahmen);
        using (FileStream aus = new FileStream(ziel, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536))
        using (BinaryWriter w = new BinaryWriter(aus))
        using (AusschnittLeser ein = new AusschnittLeser(a, von, bis, verstaerkung))
        {
            w.Write(Encoding.ASCII.GetBytes("RIFF")); w.Write(36 + bytes); w.Write(Encoding.ASCII.GetBytes("WAVEfmt ")); w.Write(16);
            w.Write((short)1); w.Write((short)2); w.Write(Aufnahme.Rate); w.Write(Aufnahme.Rate * Aufnahme.Rahmen); w.Write((short)Aufnahme.Rahmen); w.Write((short)16);
            w.Write(Encoding.ASCII.GetBytes("data")); w.Write(bytes);
            byte[] b = new byte[65536];
            int n;
            while ((n = ein.Lesen(b)) > 0) { w.Write(b, 0, n); auftrag.Pruefen(); }
        }
    }

    static Bitmap Bild(Aufnahme a, double anfang, Auftrag auftrag)
    {
        string ordner = Temp.Neu();
        try
        {
            Bitmap b = null;
            if (a.Vorschau != null) b = Laden.Einzelbild(a.Vorschau, -1, 0, ordner, auftrag);
            if (b == null && a.Videospur >= 0)
                b = Laden.Einzelbild(a.Medium, a.Videospur, anfang, ordner, auftrag) ?? Laden.Einzelbild(a.Medium, a.Videospur, 0, ordner, auftrag);
            if (b == null && a.Cover >= 0) b = Laden.Einzelbild(a.Medium, a.Cover, 0, ordner, auftrag);
            return b;
        }
        finally { Temp.Weg(ordner); }
    }

    static void Verkleinern(Bitmap bild, string ziel)
    {
        const int Seite = 144;
        int h = bild.Height;
        // Old YouTube thumbnails are 4:3 with black bars at the top and bottom.
        if (Math.Abs(bild.Width / (double)h - 4 / 3.0) < 0.02 && Schwarz(bild, h / 16) && Schwarz(bild, h - 1 - h / 16)) h = (int)(bild.Width * 9 / 16.0 * 0.97);
        int kante = Math.Min(bild.Width, h);
        Rectangle aus = new Rectangle((bild.Width - kante) / 2, (bild.Height - kante) / 2, kante, kante);
        using (Bitmap klein = new Bitmap(Seite, Seite, PixelFormat.Format24bppRgb))
        using (EncoderParameters p = new EncoderParameters(1))
        {
            using (Graphics g = Graphics.FromImage(klein))
            using (ImageAttributes rand = new ImageAttributes())
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                rand.SetWrapMode(WrapMode.TileFlipXY);
                g.DrawImage(bild, new Rectangle(0, 0, Seite, Seite), aus.X, aus.Y, aus.Width, aus.Height, GraphicsUnit.Pixel, rand);
            }
            p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 90L);
            klein.Save(ziel, ImageCodecInfo.GetImageEncoders().First(c => c.MimeType == "image/jpeg"), p);
        }
    }

    static bool Schwarz(Bitmap b, int y)
    {
        for (int i = 0; i < 40; i++)
        {
            Color c = b.GetPixel(b.Width * i / 40, y);
            if (c.R > 16 || c.G > 16 || c.B > 16) return false;
        }
        return true;
    }
}

static class Pegel
{
    // Gain that brings the non-silent parts to about -18 dBFS and the peak to at most -1 dBFS.
    public static double Messen(Aufnahme a, long von, long bis, out bool still)
    {
        const int Fenster = Aufnahme.Rate / 20;              // 50 ms
        List<double> leistung = new List<double>();
        int spitze = 0;
        using (FileStream f = a.Oeffnen(von))
        {
            byte[] b = new byte[Fenster * Aufnahme.Rahmen];
            for (long rest = bis - von; rest > 0; )
            {
                int will = (int)Math.Min(rest, Fenster) * Aufnahme.Rahmen, da = 0, n;
                while (da < will && (n = f.Read(b, da, will - da)) > 0) da += n;
                if (da < Aufnahme.Rahmen) break;
                double summe = 0;
                for (int i = 0; i + 1 < da; i += 2)
                {
                    int w = (short)(b[i] | b[i + 1] << 8);
                    summe += (double)w * w;
                    if (Math.Abs(w) > spitze) spitze = Math.Abs(w);
                }
                leistung.Add(summe / (da / 2) / (32768.0 * 32768.0));
                rest -= da / Aufnahme.Rahmen;
            }
        }
        double grenze = Math.Max(1e-6, leistung.DefaultIfEmpty(0).Max() * Math.Pow(10, -3.5));   // -60 dBFS, or 35 dB below the loudest part
        List<double> laut = leistung.Where(l => l >= grenze).ToList();
        still = laut.Count == 0;
        if (still) return 1;
        double ziel = Math.Pow(10, -18 / 20.0) / Math.Sqrt(laut.Average());
        return Math.Min(Math.Min(ziel, 100), Math.Pow(10, -1 / 20.0) * 32768 / spitze);
    }
}

// Reads a selection with gain and 5 ms fade-in and fade-out.
class AusschnittLeser : IDisposable
{
    const int Blende = Aufnahme.Rate / 200;
    readonly FileStream f;
    readonly long laenge;
    readonly double verstaerkung;
    long stelle;

    public AusschnittLeser(Aufnahme a, long von, long bis, double verstaerkung)
    {
        f = a.Oeffnen(von); laenge = bis - von; this.verstaerkung = verstaerkung;
    }

    public int Lesen(byte[] b)
    {
        int will = (int)Math.Min(laenge - stelle, b.Length / Aufnahme.Rahmen) * Aufnahme.Rahmen, da = 0, n;
        while (da < will && (n = f.Read(b, da, will - da)) > 0) da += n;
        da -= da % Aufnahme.Rahmen;
        for (int i = 0; i < da; i += Aufnahme.Rahmen, stelle++)
        {
            double v = verstaerkung * Math.Min(1, Math.Min(stelle, laenge - 1 - stelle) / (double)Blende);
            for (int k = i; k < i + Aufnahme.Rahmen; k += 2)
            {
                int w = Ton.Begrenzt((short)(b[k] | b[k + 1] << 8) * v);
                b[k] = (byte)w; b[k + 1] = (byte)(w >> 8);
            }
        }
        return da;
    }

    public void Dispose() { f.Dispose(); }
}

// ---- Playback via winmm ----
static class Ton
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Faehigkeiten
    {
        public ushort Hersteller, Produkt; public uint Fassung;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name;
        public uint Formate; public ushort Kanaele, Frei; public uint Kann;
    }

    [DllImport("winmm.dll")] static extern int waveOutGetNumDevs();
    [DllImport("winmm.dll", CharSet = CharSet.Unicode, EntryPoint = "waveOutGetDevCapsW")] static extern int waveOutGetDevCaps(IntPtr nr, out Faehigkeiten f, int groesse);
    [DllImport("winmm.dll")] static extern int waveOutMessage(IntPtr geraet, uint nachricht, out int a, out int b);

    public static int Begrenzt(double w) { return (int)Math.Round(w > 32767 ? 32767 : w < -32768 ? -32768 : w); }

    static string Name(int nr)
    {
        Faehigkeiten f;
        return waveOutGetDevCaps((IntPtr)nr, out f, Marshal.SizeOf(typeof(Faehigkeiten))) == 0 ? f.Name : "";
    }

    static string SampleName
    {
        get { string n = Environment.GetEnvironmentVariable("STREAMDECK_SOUNDGERAET"); return string.IsNullOrEmpty(n) ? "Sample (" : n; }
    }

    static bool IstSample(string name, string gesucht) { return name.StartsWith(gesucht, StringComparison.OrdinalIgnoreCase); }

    // Number of the Sample channel or -1
    public static int Sample()
    {
        string gesucht = SampleName;
        for (int i = 0, n = waveOutGetNumDevs(); i < n; i++) if (IstSample(Name(i), gesucht)) return i;
        return -1;
    }

    // Number of the Windows default device or -1. With the fixed number, audio that is playing does not jump to another device.
    public static int Standard()
    {
        int nr, schalter;
        return waveOutMessage((IntPtr)(-1), 0x2015, out nr, out schalter) == 0 ? nr : -1;
    }

    // Device for the preview. Never the Sample channel, that one is routed to the microphone.
    public static int Probe()
    {
        int nr = Standard();
        if (nr < 0) throw new Meldung("No speakers or headphones were found.");
        string name = Name(nr);
        if (name == "" || IstSample(name, "Sample (") || IstSample(name, SampleName))
            throw new Meldung("Preview is not possible right now: the Windows default output is the “Sample” channel, so everyone would hear it.");
        return nr;
    }
}

class Wiedergabe
{
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    struct Format { public short Art, Kanaele; public int Rate, BytesJeSekunde; public short Rahmen, Bits, Mehr; }

    [StructLayout(LayoutKind.Sequential)]
    struct Kopf { public IntPtr Daten; public int Laenge, Aufgenommen; public IntPtr Eigen; public int Schalter, Schleifen; public IntPtr Naechster, Frei; }

    [StructLayout(LayoutKind.Sequential)]
    struct Zeit { public int Art; public uint Wert, Rest; }

    [DllImport("winmm.dll")] static extern int waveOutOpen(out IntPtr h, IntPtr geraet, ref Format f, IntPtr ereignis, IntPtr eigen, int schalter);
    [DllImport("winmm.dll")] static extern int waveOutPrepareHeader(IntPtr h, IntPtr kopf, int groesse);
    [DllImport("winmm.dll")] static extern int waveOutUnprepareHeader(IntPtr h, IntPtr kopf, int groesse);
    [DllImport("winmm.dll")] static extern int waveOutWrite(IntPtr h, IntPtr kopf, int groesse);
    [DllImport("winmm.dll")] static extern int waveOutReset(IntPtr h);
    [DllImport("winmm.dll")] static extern int waveOutClose(IntPtr h);
    [DllImport("winmm.dll")] static extern int waveOutGetPosition(IntPtr h, ref Zeit z, int groesse);

    // The half-second buffer bridges dropouts when a game keeps the computer busy.
    const int Puffer = 10, Fertig = 1;
    static readonly int KopfGroesse = Marshal.SizeOf(typeof(Kopf)), AnSchalter = (int)Marshal.OffsetOf(typeof(Kopf), "Schalter"), AnLaenge = (int)Marshal.OffsetOf(typeof(Kopf), "Laenge");

    readonly Func<byte[], int> lesen;
    readonly Action ende;
    readonly AutoResetEvent ereignis = new AutoResetEvent(false);
    readonly IntPtr[] koepfe = new IntPtr[Puffer], daten = new IntPtr[Puffer];
    readonly byte[] zwischen;
    readonly int rahmen;
    readonly object schloss = new object();
    IntPtr h;
    Thread faden;
    volatile bool halt;
    volatile float faktor;

    // lesen fills the buffer and returns the number of bytes, 0 = finished. ende is called exactly once if Starten succeeded.
    public Wiedergabe(Func<byte[], int> lesen, int rate, int kanaele, Action ende)
    {
        this.lesen = lesen; this.ende = ende;
        rahmen = kanaele * 2;
        zwischen = new byte[rate / 20 * rahmen];
        format = new Format { Art = 1, Kanaele = (short)kanaele, Rate = rate, BytesJeSekunde = rate * rahmen, Rahmen = (short)rahmen, Bits = 16 };
    }
    Format format;

    public float Faktor { get { return faktor; } set { faktor = value; } }

    public void Starten(int geraet)
    {
        int f = waveOutOpen(out h, (IntPtr)geraet, ref format, ereignis.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, 0x50000);
        if (f != 0) throw new Meldung(f == 4 ? "The audio device is in use right now." : f == 2 || f == 6 ? "The audio device is not available." : "The audio device cannot be opened (" + f + ").");
        int belegt = 0;
        try
        {
            for (int i = 0; i < Puffer; i++)
            {
                daten[i] = Marshal.AllocHGlobal(zwischen.Length);
                koepfe[i] = Marshal.AllocHGlobal(KopfGroesse);
                Marshal.StructureToPtr(new Kopf { Daten = daten[i], Laenge = zwischen.Length }, koepfe[i], false);
                waveOutPrepareHeader(h, koepfe[i], KopfGroesse);
            }
            while (belegt < Puffer && Nachlegen(belegt)) belegt++;
        }
        catch { Schliessen(); throw; }
        if (belegt == 0) { Schliessen(); throw new Meldung("The sound is empty."); }
        faden = new Thread(delegate() { Laufen(belegt); }) { IsBackground = true, Priority = ThreadPriority.Highest };
        faden.Start();
    }

    bool Nachlegen(int i)
    {
        int n = lesen(zwischen);
        n -= n % rahmen;
        if (n <= 0) return false;
        float v = faktor;
        for (int k = 0; k + 1 < n; k += 2)
        {
            int w = Ton.Begrenzt((short)(zwischen[k] | zwischen[k + 1] << 8) * (double)v);
            zwischen[k] = (byte)w; zwischen[k + 1] = (byte)(w >> 8);
        }
        Marshal.Copy(zwischen, 0, daten[i], n);
        Marshal.WriteInt32(koepfe[i], AnLaenge, n);
        return waveOutWrite(h, koepfe[i], KopfGroesse) == 0;
    }

    void Laufen(int belegt)
    {
        try
        {
            int vorn = 0;
            bool mehr = belegt == Puffer;
            Stopwatch seit = Stopwatch.StartNew();
            // A device that was unplugged never responds again, hence the 3 s limit.
            while (!halt && belegt > 0 && seit.ElapsedMilliseconds < 3000)
            {
                ereignis.WaitOne(200);
                while (!halt && belegt > 0 && (Marshal.ReadInt32(koepfe[vorn], AnSchalter) & Fertig) != 0)
                {
                    seit.Restart();
                    if (mehr && Nachlegen(vorn)) belegt++; else mehr = false;
                    belegt--;
                    vorn = (vorn + 1) % Puffer;
                }
            }
        }
        catch (IOException) { }
        finally { Schliessen(); ende(); }
    }

    void Schliessen()
    {
        lock (schloss)
        {
            if (h == IntPtr.Zero) return;
            waveOutReset(h);
            for (int i = 0; i < Puffer; i++)
            {
                if (koepfe[i] == IntPtr.Zero) continue;
                waveOutUnprepareHeader(h, koepfe[i], KopfGroesse);
                Marshal.FreeHGlobal(koepfe[i]); Marshal.FreeHGlobal(daten[i]);
            }
            waveOutClose(h);
            h = IntPtr.Zero;
        }
    }

    public void Anhalten() { halt = true; ereignis.Set(); }

    // Only returns once ende has run. Do not call it from within ende.
    public void Stoppen()
    {
        Anhalten();
        if (faden != null) faden.Join();
    }

    // Frames played so far, -1 = finished
    public long Position()
    {
        lock (schloss)
        {
            if (h == IntPtr.Zero) return -1;
            Zeit z = new Zeit { Art = 2 };
            if (waveOutGetPosition(h, ref z, Marshal.SizeOf(typeof(Zeit))) != 0) return 0;
            return z.Art == 4 ? z.Wert / rahmen : z.Art == 2 ? z.Wert : 0;
        }
    }
}

class WavDatei : IDisposable
{
    readonly FileStream f;
    long rest;
    public int Rate, Kanaele;
    public long Millisekunden;

    public WavDatei(string pfad)
    {
        const string Falsch = "The file is not a suitable WAV file.";
        try { f = new FileStream(pfad, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 65536); }
        catch (FileNotFoundException) { throw new Meldung("The sound file is missing."); }
        catch (DirectoryNotFoundException) { throw new Meldung("The sound file is missing."); }
        catch (ArgumentException) { throw new Meldung("The file path is invalid."); }
        catch (NotSupportedException) { throw new Meldung("The file path is invalid."); }
        try
        {
            BinaryReader r = new BinaryReader(f);
            if (f.Length < 44 || r.ReadInt32() != 0x46464952) throw new Meldung(Falsch);
            r.ReadInt32();
            if (r.ReadInt32() != 0x45564157) throw new Meldung(Falsch);
            while (f.Position + 8 <= f.Length)
            {
                int art = r.ReadInt32();
                long laenge = r.ReadUInt32(), hier = f.Position;
                if (art == 0x20746D66 && laenge >= 16)
                {
                    int format = r.ReadUInt16();
                    Kanaele = r.ReadUInt16(); Rate = r.ReadInt32(); r.ReadInt32(); r.ReadUInt16();
                    if (format != 1 || r.ReadUInt16() != 16 || Kanaele < 1 || Kanaele > 2 || Rate < 8000 || Rate > 192000) throw new Meldung(Falsch);
                }
                else if (art == 0x61746164)
                {
                    if (Rate == 0) throw new Meldung(Falsch);
                    rest = Math.Min(laenge, f.Length - hier);
                    rest -= rest % (Kanaele * 2);
                    if (rest == 0) throw new Meldung("The sound is empty.");
                    Millisekunden = rest * 1000 / (Rate * Kanaele * 2);
                    return;
                }
                f.Position = hier + laenge + laenge % 2;
            }
            throw new Meldung(Falsch);
        }
        catch { f.Dispose(); throw; }
    }

    public int Lesen(byte[] b)
    {
        int n = f.Read(b, 0, (int)Math.Min(rest, b.Length));
        rest -= n;
        return n;
    }

    public void Dispose() { f.Dispose(); }
}

// ---- Long-running process for the plugin ----
static class Player
{
    static StreamWriter aus;
    class Lauf { public Wiedergabe Laut, Mit; }              // for the others, for the user (or null)

    // Several sounds can play at the same time, even the same one more than once, Windows mixes them. If there are too many, the oldest one stops.
    const int Hoechstens = 16;
    static readonly List<Lauf> laeufe = new List<Lauf>();    // only used by the main thread
    static bool gemeldet;

    static void Sagen(string zeile)
    {
        lock (aus)
        {
            try { aus.WriteLine(zeile); }
            catch (IOException) { Environment.Exit(0); }     // the plugin is gone
        }
    }

    public static int Laufen()
    {
        aus = Programm.Ausgabe();
        StreamReader ein = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        Ton.Sample();                                        // loads winmm in advance, otherwise the first press takes longer
        string z;
        while ((z = ein.ReadLine()) != null)
        {
            z = z.Trim('\uFEFF', ' ', '\r');
            if (z == "stopp") Stoppen();
            else if (z.StartsWith("spiel "))
            {
                string[] t = z.Split(new[] { ' ' }, 4);
                int laut;
                if (t.Length < 4 || !int.TryParse(t[2], out laut)) { Sagen("fehler " + (t.Length > 1 && t[1] != "" ? t[1] : "0") + " The command is incomplete."); continue; }
                try { Spielen(t[1], Math.Max(0, Math.Min(Bibliothek.HoechstLaut, laut)), t[3]); }
                catch (Exception f) { Sagen("fehler " + t[1] + " " + Fehlertext.Von(f)); }
            }
        }
        Environment.Exit(0);
        return 0;
    }

    static void Stoppen()
    {
        Beenden(laeufe);
        laeufe.Clear();
    }

    // Tell all of them first, then wait: that way they go silent together.
    static void Beenden(List<Lauf> welche)
    {
        List<Wiedergabe> alle = welche.SelectMany(l => new[] { l.Laut, l.Mit }).Where(w => w != null).ToList();
        foreach (Wiedergabe w in alle) w.Anhalten();
        foreach (Wiedergabe w in alle) w.Stoppen();
    }

    static bool Vorbei(Wiedergabe w) { return w == null || w.Position() < 0; }

    static void Spielen(string nr, int laut, string pfad)
    {
        WavDatei wav = new WavDatei(pfad);
        Lauf lauf = new Lauf();
        try
        {
            int geraet = Ton.Sample();
            bool standard = geraet < 0;
            if (standard) geraet = Ton.Standard();
            if (geraet < 0) throw new Meldung("No audio device was found.");
            if (standard && !gemeldet) { gemeldet = true; Sagen("geraet standard"); }
            laeufe.RemoveAll(l => Vorbei(l.Laut) && Vorbei(l.Mit));
            if (laeufe.Count >= Hoechstens) { Beenden(laeufe.GetRange(0, 1)); laeufe.RemoveAt(0); }
            // “ende” must not come before “start”, not even for very short sounds.
            ManualResetEvent gesagt = new ManualResetEvent(false);
            Wiedergabe w = new Wiedergabe(wav.Lesen, wav.Rate, wav.Kanaele, delegate { wav.Dispose(); gesagt.WaitOne(); Sagen("ende " + nr); });
            w.Faktor = laut / 100f;
            w.Starten(geraet);
            lauf.Laut = w;
            laeufe.Add(lauf);
            Sagen("start " + nr + " " + wav.Millisekunden);
            gesagt.Set();
        }
        catch { wav.Dispose(); throw; }
        if (Ton.Sample() >= 0) lauf.Mit = Mithoeren(pfad);
    }

    // The same sound again, only for the user and with its own volume. If that fails, at least the others hear it.
    static Wiedergabe Mithoeren(string pfad)
    {
        int laut = Bibliothek.Mithoeren();
        if (laut == 0) return null;
        WavDatei wav = null;
        try
        {
            int geraet = Ton.Probe();
            wav = new WavDatei(pfad);
            Wiedergabe w = new Wiedergabe(wav.Lesen, wav.Rate, wav.Kanaele, wav.Dispose) { Faktor = laut / 100f };
            w.Starten(geraet);
            return w;
        }
        catch (Exception) { if (wav != null) wav.Dispose(); return null; }
    }}
