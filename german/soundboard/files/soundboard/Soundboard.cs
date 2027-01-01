// Soundboard: Bibliothek der Sounds, Laden und Umwandeln, Player für das Stream-Deck-Plugin. Das Fenster steht in SoundFenster.cs.
// Ohne Argumente: Player (Befehle über stdin). --fenster <Kennung> [<Spalte,Zeile>]: Fenster. --uebernehmen <Kennung> <Quelle> <Anfang> <Ende> <Name>: ohne Fenster.
// --tauschen <Kennung> <Kennung>: verschiebt den ersten Sound zur zweiten Taste. Liegt dort schon einer, tauschen sie.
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

// Fehler, deren Text der Nutzer so zu sehen bekommt.
class Meldung : Exception { public Meldung(string text) : base(text) { } }
class Abgebrochen : Exception { }

static class Programm
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);

    // Das Fenster endet damit, wenn „Verschieben“ gedrückt wurde. Das Plugin fragt dann am Deck nach dem Ziel.
    public const int CodeVerschieben = 10;

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length == 0) return Player.Laufen();
        if (args[0] == "--fenster" && (args.Length == 2 || args.Length == 3)) return FensterZeigen(args[1], args[args.Length - 1]);
        if (args[0] == "--uebernehmen" && args.Length == 6) return Uebernehmen(args);
        if (args[0] == "--tauschen" && args.Length == 3) return Tauschen(args[1], args[2]);
        Ausgabe().WriteLine("fehler Unbekannter Aufruf.");
        return 1;
    }

    public static StreamWriter Ausgabe()
    {
        return new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true, NewLine = "\n" };
    }

    // platz ist die Kennung des Sounds, ort die Stelle, an der die Taste gerade liegt. Nach dem Verschieben sind sie verschieden.
    static int FensterZeigen(string platz, string ort)
    {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (!Bibliothek.PlatzGueltig(platz) || !Bibliothek.PlatzGueltig(ort)) { MessageBox.Show("Der Platz „" + platz + "“ ist ungültig.", "Soundboard"); return 1; }
        string name = FensterName;
        // Es gibt immer nur ein Fenster. „rufen“ trägt den Platz im Namen: Gibt es das Ereignis schon, ist genau diese Taste offen.
        bool neu;
        using (EventWaitHandle rufen = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-rufen-" + platz, out neu))
        using (EventWaitHandle wechseln = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-wechseln"))
        using (Mutex einzig = new Mutex(false, name))
        {
            if (!Belegen(einzig, 0))
            {
                AllowSetForegroundWindow(-1);
                if (!neu) { rufen.Set(); return 0; }
                // Eine andere Taste ist offen. Ohne ungespeicherte Arbeit schließt sich ihr Fenster, dann geht es hier weiter.
                wechseln.Set();
                if (!Belegen(einzig, 5000)) return 0;
            }
            try
            {
                wechseln.Reset();                            // ein liegen gebliebener Ruf würde sonst dieses Fenster schließen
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
            foreach (string p in new[] { von, nach }) if (!Bibliothek.PlatzGueltig(p)) throw new Meldung("Der Platz „" + p + "“ ist ungültig.");
            // Ein offenes Fenster wüsste nichts vom Tausch und würde beim Speichern den falschen Sound ersetzen.
            using (Mutex einzig = new Mutex(false, FensterName))
            {
                if (!Belegen(einzig, 0)) throw new Meldung("Es ist noch ein Fenster offen. Bitte zuerst schließen.");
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
            if (!Bibliothek.PlatzGueltig(a[1])) throw new Meldung("Der Platz „" + a[1] + "“ ist ungültig.");
            double anfang = Zahl(a[3]), ende = Zahl(a[4]);
            IDictionary<string, object> alt = Bibliothek.Eintrag(a[1]);
            temp = Temp.Neu();
            Auftrag auftrag = new Auftrag(delegate { });
            aufnahme = Laden.Holen(a[2], temp, auftrag);
            if (ende <= 0 || ende > aufnahme.Dauer) ende = aufnahme.Dauer;
            int laut = alt == null || aufnahme.Gespeichert ? aufnahme.Laut : Bibliothek.Laut(alt);
            bool still;
            IDictionary<string, object> neu = Speichern.Neu(a[1], aufnahme, anfang, ende, a[5], laut, auftrag, out still);
            if (still) aus.WriteLine("hinweis In diesem Ausschnitt ist fast nichts zu hören.");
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
            throw new Meldung("„" + s + "“ ist keine Zahl.");
        return z;
    }
}

static class Fehlertext
{
    public static string Von(Exception f)
    {
        if (f is Meldung) return f.Message;
        if (f is Abgebrochen) return "Abgebrochen.";
        if (f is UnauthorizedAccessException) return "Kein Zugriff auf die Datei oder den Ordner. " + f.Message;
        return Regex.Replace(f.Message, @"\s+", " ").Trim();
    }
}

// ---- Bibliothek: Ordner mit sounds.json, WAV-Dateien und Bildern ----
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
            // Ohne das Plugin aufgerufen: ordner.txt neben dem Programm, geschrieben von einrichten.ps1. Diesen Ordner nie selbst anlegen.
            string datei = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ordner.txt");
            o = File.Exists(datei) ? File.ReadAllText(datei).Trim() : "";
            if (o == "" || !Directory.Exists(o)) throw new Meldung("Der Ordner mit den Sounds fehlt. Bitte soundboard\\einrichten.ps1 ausführen.");
            return Path.GetFullPath(o);
        }
    }

    static string Liste { get { return Path.Combine(Ordner, "sounds.json"); } }

    public static bool PlatzGueltig(string platz) { return Regex.IsMatch(platz, @"\A[0-9]{1,2},[0-9]{1,2}\z"); }

    // Getrennte Ordner (Tests) sollen sich nicht gegenseitig sperren.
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
        return new Meldung("Die Liste der Sounds ist beschädigt oder nicht lesbar. Damit nichts verloren geht, wird sie nicht verändert: " + Liste);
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

    // Wie laut der Nutzer selbst die Sounds hört, in Prozent, eine Zahl für alle. Steht neben sounds.json, weil dort jeder Eintrag ein Platz ist.
    static string MithoerDatei { get { return Path.Combine(Ordner, "mithoeren.txt"); } }

    public static int Mithoeren()
    {
        int w;
        try { return int.TryParse(File.ReadAllText(MithoerDatei).Trim(), out w) ? Math.Max(0, Math.Min(HoechstLaut, w)) : StandardMithoeren; }
        catch (IOException) { return StandardMithoeren; }
        catch (UnauthorizedAccessException) { return StandardMithoeren; }
    }

    public static void MithoerenSetzen(int prozent) { File.WriteAllText(MithoerDatei, prozent.ToString(CultureInfo.InvariantCulture)); }

    // Pfad einer Datei der Bibliothek, oder null. Nur Namen direkt in diesem Ordner zählen.
    public static string Pfad(string datei)
    {
        if (string.IsNullOrEmpty(datei) || datei.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || datei == "." || datei == "..") return null;
        string p = Path.Combine(Ordner, datei);
        return File.Exists(p) ? p : null;
    }

    // Ändert genau einen Platz. aendern bekommt den bisherigen Eintrag (oder null) und gibt den neuen zurück, null = löschen.
    // Was danach niemand mehr benutzt, kommt in den Papierkorb, mit aufheben nach „Gelöscht“.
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

    // ---- Gelöschte Sounds: Ton, Bild und Angaben als drei Dateien mit gleichem Namen, damit man sie in „Datei wählen“ wiedererkennt ----
    static string Archiv { get { return Path.Combine(Ordner, "Gelöscht"); } }

    public static void Loeschen(string platz) { Aendern(platz, delegate { return null; }, true); }

    // Der Ordner mit den gelöschten Sounds, oder null, wenn keiner darin liegt.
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
        catch (IOException) { }                    // was noch am alten Platz liegt, kommt in den Papierkorb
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
        // Ein % im Namen eines Bildes hält ffmpeg für eine Nummer.
        string n = Regex.Replace(string.Concat(name.Split(Path.GetInvalidFileNameChars())).Replace("%", ""), @"\s+", " ").Trim(' ', '.');
        // CON, NUL und Ähnliches sind unter Windows keine Dateinamen, auch nicht mit Endung.
        return n == "" || Regex.IsMatch(n, @"\A(con|prn|aux|nul|com\d|lpt\d)(\.|\z)", RegexOptions.IgnoreCase) ? ("Sound " + n).Trim() : n;
    }

    // Kommt die gewählte Datei aus der Bibliothek oder aus „Gelöscht“? Dann gehören Bild, Name, Lautstärke und Herkunft dazu.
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
        else if (Gleich(wo, Archiv) && Gleich(Path.GetExtension(pfad), ".wav"))      // eine selbst dazugelegte MP3 gehört nicht dazu
        {
            a.Geloescht = true;
            string bild = Path.ChangeExtension(pfad, ".jpg"), angaben = Path.ChangeExtension(pfad, ".json");
            if (File.Exists(bild)) a.Vorschau = bild;
            // Ohne lesbare Angaben gelten Dateiname und normale Lautstärke.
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

    // Ein ganz zurückgeholter Sound ist nicht mehr gelöscht.
    public static void Zurueckgeholt(string ton)
    {
        foreach (string x in new[] { ".wav", ".jpg", ".json" })
        {
            string p = Path.ChangeExtension(ton, x);
            Papierkorb(File.Exists(p) ? p : null);
        }
    }

    // Vertauscht nur die beiden Einträge, die Dateien bleiben unberührt. Ist das Ziel leer, zieht der Sound einfach um.
    public static void Tauschen(string von, string nach)
    {
        Gesperrt(delegate
        {
            Dictionary<string, object> alle = Lesen();
            object a, b;
            if (!alle.TryGetValue(von, out a)) throw new Meldung("Auf der Taste liegt kein Sound mehr.");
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
            try { if (!sperre.WaitOne(5000)) throw new Meldung("Die Liste der Sounds ist gerade gesperrt. Bitte noch einmal versuchen."); }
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

    // Den Papierkorb gibt es nur auf eingebauten Platten. Anderswo würde Windows endgültig löschen, dort kommt die Datei in einen Unterordner.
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
        catch (IOException) { }                    // bleibt liegen, stört nicht
        catch (UnauthorizedAccessException) { }
        // Meldet Windows auch als „abgebrochen“. Käme das durch, würde Speichern.Neu die eben gespeicherte Datei wieder löschen.
        catch (OperationCanceledException) { }
    }
}

static class Temp
{
    static readonly string Wurzel = Path.Combine(Path.GetTempPath(), "StreamDeck-Soundboard");

    // Räumt dabei Reste abgestürzter Fenster weg. Der Ordnername beginnt mit der Prozessnummer.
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

// ---- Fremde Programme (yt-dlp, ffmpeg, ffprobe) ----

// Fortschritt und Abbrechen einer Arbeit im Hintergrund. Alle Kindprozesse stecken in einem Windows-Job und enden mit ihm.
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

    // melden: Text und Anteil von 0 bis 1, -1 = unbekannt
    public Auftrag(Action<string, double> melden)
    {
        this.melden = melden;
        job = CreateJobObject(IntPtr.Zero, null);
        Grenzen g = new Grenzen { Schalter = 0x2000 };       // alles beenden, sobald dieses Programm endet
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

    // Startet, liest alle Ausgabezeilen und wartet. Gibt den Endcode zurück.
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

    // Regeln von CommandLineToArgvW: umgekehrte Schrägstriche zählen nur vor einem Anführungszeichen.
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
        throw new Meldung("Das Hilfsprogramm „" + name + "“ fehlt. Im Startmenü „Terminal“ öffnen und eingeben: winget install " + paket);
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

// Mit VPN sperrt YouTube oft, dann muss yt-dlp.exe im VPN ausgenommen sein (Split-Tunneling). Ausgenommen findet yt-dlp aber keine Adresse mehr,
// sobald es sich als Browser tarnt, das braucht vor allem TikTok. Die Ausnahme gilt nur für den einen Dateipfad: Eine Kopie woanders geht durch das VPN.
static class ZweiterWeg
{
    // Diese Kopie nie im VPN ausnehmen, sonst gibt es keinen zweiten Weg mehr.
    static readonly string Datei = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"StreamDeck-Claude\yt-dlp-vpn\yt-dlp.exe");

    public static bool IstTikTok(string link)
    {
        return Regex.IsMatch(new Uri(link).Host, @"(\A|\.)tiktok\.com\z", RegexOptions.IgnoreCase);
    }

    // Pfad der Kopie, nach einem Update von yt-dlp frisch angelegt. null = es gibt keine, dann bleibt es beim ersten Weg.
    public static string Kopie(string original)
    {
        string neu = Datei + "." + Process.GetCurrentProcess().Id + ".tmp";
        try
        {
            FileInfo von = new FileInfo(original), da = new FileInfo(Datei);
            if (da.Exists && da.Length == von.Length && da.LastWriteTimeUtc == von.LastWriteTimeUtc) return Datei;
            Directory.CreateDirectory(Path.GetDirectoryName(Datei));
            File.Copy(original, neu, true);                  // behält die Änderungszeit
            File.Delete(Datei);
            File.Move(neu, Datei);
        }
        catch (IOException) { }                              // läuft gerade noch: dann eben die alte Kopie
        catch (UnauthorizedAccessException) { }
        finally { try { File.Delete(neu); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
        return File.Exists(Datei) ? Datei : null;
    }
}

// ---- Geladene Quelle ----

// Der ganze Ton liegt als rohes PCM auf der Platte, im Speicher sind nur Spitzenwerte für die Wellenform.
class Aufnahme : IDisposable
{
    public const int Rate = 48000, Rahmen = 4;               // 48 kHz, stereo, 16 bit: 4 Byte je Zeitpunkt
    public const int Feld = 96;                              // Zeitpunkte je Spitzenwert (2 ms)

    public string Titel = "", Quelle = "";                   // Quelle: Link oder Dateipfad, so wie sie in sounds.json steht
    public string Medium;                                    // Datei, aus der ein Videobild geholt werden kann
    public string Vorschau;                                  // Vorschaubild des Links, Bild des gespeicherten Sounds oder null
    public int Videospur = -1, Cover = -1;
    public bool Vorhanden;                                   // ist der bereits gespeicherte Sound dieser Taste
    public bool Gespeichert, Geloescht;                      // schon einmal gespeicherter Sound, davon aus dem Ordner „Gelöscht“
    public int Laut = Bibliothek.StandardLaut;               // nur bei Gespeichert
    public long Anzahl;                                      // Zeitpunkte insgesamt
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
    // Lokale Listen (m3u8 und Ähnliches) dürfen nichts aus dem Netz nachladen.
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
                if (Regex.IsMatch(quelle, @"\A[a-z][a-z0-9+.-]+:", RegexOptions.IgnoreCase)) throw new Meldung("Das ist kein Link, der mit http:// oder https:// beginnt.");
                string pfad;
                try { pfad = Path.GetFullPath(quelle); }
                catch (ArgumentException) { throw new Meldung("Das ist weder ein Link noch eine Datei."); }
                catch (NotSupportedException) { throw new Meldung("Das ist weder ein Link noch eine Datei."); }
                if (Directory.Exists(pfad)) throw new Meldung("Das ist ein Ordner. Bitte eine einzelne Datei wählen.");
                // Pfade über 260 Zeichen findet .NET nur mit diesem Vorsatz, ffmpeg kommt auch ohne zurecht.
                if (!File.Exists(pfad) && !File.Exists(@"\\?\" + pfad)) throw new Meldung("Diese Datei gibt es nicht: " + pfad);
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
            auftrag.Pruefen();          // Folgefehler nach dem Abbrechen nicht als eigenen Fehler zeigen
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
        // TikTok geht nur auf dem zweiten Weg, dort also nicht erst 20 s auf den ersten warten.
        string[] wege = kopie == null ? new[] { ytdlp } : ZweiterWeg.IstTikTok(link) ? new[] { kopie, ytdlp } : new[] { ytdlp, kopie };
        // TikTok lehnt die Videodatei ab und zu mit 403 ab, beim nächsten Mal klappt es. yt-dlp selbst versucht es dann nicht noch einmal.
        int nochmal = ZweiterWeg.IstTikTok(link) ? 3 : 0;
        for (int i = 0, versuch = 0; ; versuch++)
        {
            // Eigener Ordner je Versuch, damit kein halb geladener Rest des ersten in den zweiten gerät.
            string hier = Directory.CreateDirectory(Path.Combine(ordner, "weg" + versuch)).FullName;
            string fehler = Versuchen(wege[i], ffmpeg, link, hier, auftrag, a);
            if (fehler == null) return;
            string zeile = Fehlerzeile(fehler);
            if (nochmal > 0 && zeile.IndexOf("HTTP Error 403", StringComparison.OrdinalIgnoreCase) >= 0) { nochmal--; continue; }
            if (i == wege.Length - 1 || !KeineVerbindung(zeile)) throw new Meldung(Uebersetzt(fehler));
            i++;
        }
    }

    // Gibt null zurück, wenn es geklappt hat, sonst die Fehlerausgabe von yt-dlp.
    static string Versuchen(string ytdlp, string ffmpeg, string link, string ordner, Auftrag auftrag, Aufnahme a)
    {
        auftrag.Melden("Sucht das Video …", -1);
        // Die einzelne Tonspur ist bei TikTok nur der Song, der unter dem Video liegt, nicht der Ton des Videos. Deshalb dort das Video selbst laden.
        // H.264 zuerst, das ist klein genug und überall lesbar. Nur Foto-Beiträge haben kein Video, bei ihnen bleibt der Song.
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
            if (z.StartsWith("INFO ")) { try { info = json.DeserializeObject(z.Substring(5)); } catch (ArgumentException) { } auftrag.Melden("Lädt herunter …", -1); }
            else if (z.StartsWith("DATEI ")) datei = z.Substring(6);
            else if (z.StartsWith("LADE "))
            {
                string[] t = z.Split(' ');
                double da = Kommazahl(t[1]), alles = t.Length > 3 ? Math.Max(Kommazahl(t[2]), Kommazahl(t[3])) : 0;
                if (da > HoechstBytes) { zuGross = true; auftrag.KinderBeenden(); }
                double anteil = alles > 0 ? Math.Min(1, da / alles) : -1;
                auftrag.Melden("Lädt herunter …" + (anteil >= 0 ? " " + (int)(anteil * 100) + " %" : ""), anteil);
            }
        }, fehler);

        if (zuGross) throw new Meldung("Das Video ist zu groß (mehr als 500 MB).");
        object live = Wert(info, "live_status");
        if (Equals(Wert(info, "is_live"), true) || Equals(live, "is_live")) throw new Meldung("Das ist ein Livestream. Livestreams gehen nicht.");
        if (Equals(live, "is_upcoming")) throw new Meldung("Dieses Video ist noch nicht erschienen.");
        if (Kommazahl(Wert(info, "duration")) > HoechstLink) throw new Meldung("Das Video ist länger als eine Stunde.");
        string pfad = datei == null ? null : Path.Combine(ordner, Path.GetFileName(datei));
        if (pfad == null || !File.Exists(pfad))
        {
            string f = fehler.ToString();
            if (code == 0 && f.IndexOf("ERROR", StringComparison.Ordinal) < 0) throw new Meldung("Das Video ist zu groß (mehr als 500 MB) oder hat keinen Ton.");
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

    // Meldungen von yt-dlp in einfache Sätze. Die Reihenfolge zählt, viele Meldungen enthalten mehrere der Stichwörter.
    public static string Uebersetzt(string fehler)
    {
        string zeile = Fehlerzeile(fehler);
        string f = zeile.ToLowerInvariant().Replace('’', '\'');
        Func<string, bool> hat = delegate(string muster) { return Regex.IsMatch(f, muster); };
        if (KeineVerbindung(zeile)) return "Keine Verbindung. Bitte das Internet und den Link prüfen.";
        if (hat("not a bot|too many requests|http error 429")) return "Die Seite lässt das Laden gerade nicht zu. Läuft ein VPN, liegt es meist daran: yt-dlp dort ausnehmen oder den Server wechseln. Sonst später noch einmal versuchen.";
        if (hat("ip address is blocked")) return "Die Seite gibt dieses Video für deine Internetadresse nicht frei. Läuft ein VPN, hilft vielleicht ein anderer Server. Sonst ist es gesperrt oder gelöscht.";
        if (hat("confirm your age|age.restricted|inappropriate for some")) return "Das Video hat eine Altersbeschränkung und geht nur mit Anmeldung. Das wird nicht unterstützt.";
        if (hat("private|friends.only")) return "Dieses Video ist privat.";
        if (hat("members.only|join this channel|premium|subscriber|purchase|payment")) return "Dieses Video gibt es nur für zahlende Mitglieder.";
        if (hat("your country|geo.?restrict|not available in your|not available from your")) return "Dieses Video ist in deinem Land gesperrt.";
        if (hat("log ?in|sign in|logged.in|cookies|authentication|http error 401")) return "Dieses Video geht nur mit Anmeldung. Das wird nicht unterstützt.";
        if (hat("drm")) return "Dieses Video ist kopiergeschützt und lässt sich nicht laden.";
        if (hat("unsupported url|no video formats|no media|there is no video|no video could be found")) return "Unter diesem Link wurde kein Video und kein Ton gefunden.";
        if (hat("incomplete youtube id|truncated|not a valid url")) return "Der Link ist unvollständig. Bitte noch einmal ganz kopieren.";
        if (hat("unavailable|not available|removed|deleted|does not exist|no longer|terminated|http error 404|http error 410|not found")) return "Dieses Video ist nicht verfügbar. Vielleicht wurde es gelöscht oder der Link stimmt nicht.";
        if (hat("please report this|unable to extract|http error 403|nsig|signature|requested format is not available|confirm you are on the latest version|yt-dlp -u"))
            return "Das Laden hat nicht geklappt. Wahrscheinlich ist das Hilfsprogramm yt-dlp veraltet. Im Startmenü „Terminal“ öffnen und eingeben: winget upgrade yt-dlp.yt-dlp";
        string kurz = Regex.Replace(zeile, @"^ERROR:\s*", "");
        if (kurz.Length > 160) kurz = kurz.Substring(0, 160) + " …";
        return kurz.Length == 0 ? "Das Laden hat nicht geklappt." : "Das Laden hat nicht geklappt: " + kurz;
    }

    static void Entpacken(Aufnahme a, string ordner, Auftrag auftrag, int hoechst)
    {
        const string Kaputt = "Diese Datei lässt sich nicht öffnen. Sie ist beschädigt oder enthält weder Ton noch Video.";
        string ffprobe = Werkzeug.Noetig("ffprobe"), ffmpeg = Werkzeug.Noetig("ffmpeg");
        auftrag.Melden("Liest den Ton …", -1);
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
        if (ton < 0) throw new Meldung(a.Videospur >= 0 ? "Dieses Video hat keinen Ton." : "In dieser Datei ist kein Ton.");
        double dauer = Kommazahl(Wert(Wert(info, "format"), "duration"));
        string zuLang = hoechst == HoechstLink ? "Das Video ist länger als eine Stunde." : "Die Datei ist länger als drei Stunden.";
        if (dauer > hoechst + 1) throw new Meldung(zuLang);
        const string Voll = "Auf der Festplatte ist zu wenig Platz, um diese Datei zu öffnen.";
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
                if (prozent != letzte) { letzte = prozent; auftrag.Melden("Liest den Ton …" + (prozent >= 0 ? " " + prozent + " %" : ""), prozent < 0 ? -1 : prozent / 100.0); }
            }
            p.WaitForExit();
        }
        auftrag.Pruefen();
        long anzahl = bytes / Aufnahme.Rahmen;
        if (anzahl < Aufnahme.Rate / 100) throw new Meldung(bytes == 0 ? Kaputt : "Dieser Sound ist zu kurz.");
        a.Setzen(roh, anzahl, tief, hoch);
    }

    static int Voll_Lesen(Stream s, byte[] b)
    {
        int da = 0, n;
        while (da < b.Length && (n = s.Read(b, da, b.Length - da)) > 0) da += n;
        return da;
    }

    // Titel von Videos sind oft lang und voller Hashtags. Auf der Taste ist nur Platz für ein paar Wörter.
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

    // Holt ein einzelnes Bild mit ffmpeg heraus. Gibt null zurück, wenn es keines gibt.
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

// ---- Ausschnitt speichern ----
static class Speichern
{
    public const int HoechstSekunden = 300;

    public static IDictionary<string, object> Neu(string platz, Aufnahme a, double anfang, double ende, string name, int laut, Auftrag auftrag, out bool still)
    {
        long von = (long)Math.Round(anfang * Aufnahme.Rate), bis = Math.Min(a.Anzahl, (long)Math.Round(ende * Aufnahme.Rate));
        if (von < 0 || von >= a.Anzahl) throw new Meldung("Der Anfang liegt außerhalb des Sounds.");
        if (bis - von < Aufnahme.Rate / 100) throw new Meldung("Das Ende muss nach dem Anfang liegen.");
        if (bis - von > (long)HoechstSekunden * Aufnahme.Rate) throw new Meldung("Ein Sound darf höchstens 5 Minuten lang sein.");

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
            // Nur ein Teil davon genommen: Der ganze Sound bleibt in „Gelöscht“.
            if (a.Geloescht && von == 0 && bis == a.Anzahl) Bibliothek.Zurueckgeholt(a.Medium);
            return eintrag;
        }
        finally
        {
            if (!fertig)                            // nur die eben selbst angelegten Dateien
            {
                File.Delete(Path.Combine(ordner, wav));
                if (jpg != "") File.Delete(Path.Combine(ordner, jpg));
            }
        }
    }

    // Nur Name und Lautstärke: Ton und Bild bleiben, wie sie sind.
    public static void NurAngaben(string platz, string name, int laut)
    {
        Bibliothek.Aendern(platz, delegate(IDictionary<string, object> alt)
        {
            if (alt == null) throw new Meldung("Diese Taste wurde inzwischen geleert.");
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
        // Alte Vorschaubilder von YouTube sind 4:3 mit schwarzen Balken oben und unten.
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
    // Verstärkung, mit der die nicht stillen Teile etwa -18 dBFS haben und die Spitze höchstens -1 dBFS.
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
        double grenze = Math.Max(1e-6, leistung.DefaultIfEmpty(0).Max() * Math.Pow(10, -3.5));   // -60 dBFS, oder 35 dB unter der lautesten Stelle
        List<double> laut = leistung.Where(l => l >= grenze).ToList();
        still = laut.Count == 0;
        if (still) return 1;
        double ziel = Math.Pow(10, -18 / 20.0) / Math.Sqrt(laut.Average());
        return Math.Min(Math.Min(ziel, 100), Math.Pow(10, -1 / 20.0) * 32768 / spitze);
    }
}

// Liest einen Ausschnitt mit Verstärkung und 5 ms Ein- und Ausblenden.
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

// ---- Wiedergabe über winmm ----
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

    // Nummer des Sample-Kanals oder -1
    public static int Sample()
    {
        string gesucht = SampleName;
        for (int i = 0, n = waveOutGetNumDevs(); i < n; i++) if (IstSample(Name(i), gesucht)) return i;
        return -1;
    }

    // Nummer des Windows-Standardgeräts oder -1. Mit der festen Nummer springt ein laufender Ton nicht auf ein anderes Gerät über.
    public static int Standard()
    {
        int nr, schalter;
        return waveOutMessage((IntPtr)(-1), 0x2015, out nr, out schalter) == 0 ? nr : -1;
    }

    // Gerät fürs Probehören. Nie der Sample-Kanal, der liegt auf dem Mikrofon.
    public static int Probe()
    {
        int nr = Standard();
        if (nr < 0) throw new Meldung("Es wurde kein Lautsprecher oder Kopfhörer gefunden.");
        string name = Name(nr);
        if (name == "" || IstSample(name, "Sample (") || IstSample(name, SampleName))
            throw new Meldung("Probehören geht gerade nicht: Der Standardausgang von Windows ist der Kanal „Sample“, das würden alle hören.");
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

    // Der Vorrat von einer halben Sekunde überbrückt Aussetzer, wenn ein Spiel den Rechner auslastet.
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

    // lesen füllt den Puffer und gibt die Zahl der Bytes zurück, 0 = zu Ende. ende kommt genau einmal, wenn Starten geklappt hat.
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
        if (f != 0) throw new Meldung(f == 4 ? "Das Audiogerät ist gerade belegt." : f == 2 || f == 6 ? "Das Audiogerät ist nicht verfügbar." : "Das Audiogerät lässt sich nicht öffnen (" + f + ").");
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
        if (belegt == 0) { Schliessen(); throw new Meldung("Der Sound ist leer."); }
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
            // Ein abgezogenes Gerät meldet sich nie wieder, deshalb die Grenze von 3 s.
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

    // Kommt erst zurück, wenn ende gelaufen ist. Nicht aus ende heraus aufrufen.
    public void Stoppen()
    {
        Anhalten();
        if (faden != null) faden.Join();
    }

    // Bereits gespielte Zeitpunkte, -1 = vorbei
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
        const string Falsch = "Die Datei ist keine passende WAV-Datei.";
        try { f = new FileStream(pfad, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 65536); }
        catch (FileNotFoundException) { throw new Meldung("Die Sounddatei fehlt."); }
        catch (DirectoryNotFoundException) { throw new Meldung("Die Sounddatei fehlt."); }
        catch (ArgumentException) { throw new Meldung("Der Dateipfad ist ungültig."); }
        catch (NotSupportedException) { throw new Meldung("Der Dateipfad ist ungültig."); }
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
                    if (rest == 0) throw new Meldung("Der Sound ist leer.");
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

// ---- Dauerprozess für das Plugin ----
static class Player
{
    static StreamWriter aus;
    class Lauf { public Wiedergabe Laut, Mit; }              // für die anderen, für den Nutzer (oder null)

    // Beliebig viele Sounds laufen übereinander, auch derselbe mehrmals, Windows mischt sie. Wird es zu viel, weicht der älteste.
    const int Hoechstens = 16;
    static readonly List<Lauf> laeufe = new List<Lauf>();    // nur vom Hauptfaden benutzt
    static bool gemeldet;

    static void Sagen(string zeile)
    {
        lock (aus)
        {
            try { aus.WriteLine(zeile); }
            catch (IOException) { Environment.Exit(0); }     // das Plugin gibt es nicht mehr
        }
    }

    public static int Laufen()
    {
        aus = Programm.Ausgabe();
        StreamReader ein = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        Ton.Sample();                                        // lädt winmm vorab, sonst dauert der erste Druck länger
        string z;
        while ((z = ein.ReadLine()) != null)
        {
            z = z.Trim('\uFEFF', ' ', '\r');
            if (z == "stopp") Stoppen();
            else if (z.StartsWith("spiel "))
            {
                string[] t = z.Split(new[] { ' ' }, 4);
                int laut;
                if (t.Length < 4 || !int.TryParse(t[2], out laut)) { Sagen("fehler " + (t.Length > 1 && t[1] != "" ? t[1] : "0") + " Der Befehl ist unvollständig."); continue; }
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

    // Erst allen Bescheid geben, dann warten: So verstummen sie zusammen.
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
            if (geraet < 0) throw new Meldung("Es wurde kein Audiogerät gefunden.");
            if (standard && !gemeldet) { gemeldet = true; Sagen("geraet standard"); }
            laeufe.RemoveAll(l => Vorbei(l.Laut) && Vorbei(l.Mit));
            if (laeufe.Count >= Hoechstens) { Beenden(laeufe.GetRange(0, 1)); laeufe.RemoveAt(0); }
            // „ende“ darf nicht vor „start“ kommen, auch nicht bei ganz kurzen Sounds.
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

    // Derselbe Sound noch einmal, nur für den Nutzer und mit eigener Lautstärke. Klappt das nicht, hören ihn wenigstens die anderen.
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
