// Medien.exe: Helfer des Plugins "local.medien". Liest über die Windows-Mediensteuerung, was gerade läuft, und steuert es.
// Spricht JSON, je Zeile ein Objekt. Ende, sobald stdin schließt. Schreibt Titel und Interpreten nirgendwo anders hin.
//   heraus: {"typ":"stand",...}, {"typ":"bild","id":..,"daten":..,"farbe":"#rrggbb","kacheln":[15 Bilder, zeilenweise]}, {"typ":"antwort","nr":..,"ok":..,"grund":..}
//   herein: {"nr":1,"cmd":"play|vor|zurueck|spulen","id":3,"ms":10000}   (id = Quelle aus "stand", 0 = keine)
// Testschalter: --nur "Titel A|Titel B" beachtet ausschließlich diese Titel und meldet Medientasten nur, statt sie zu drücken.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;
using Sitzung = Windows.Media.Control.GlobalSystemMediaTransportControlsSession;
using Verwalter = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager;
using Eigenschaften = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties;
using Status = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus;

static class Medien
{
    // Wird eine von zwei laufenden Quellen angehalten, erst danach zur anderen wechseln (Songwechsel meldet kurz "Pause").
    const int WechselMs = 1500;
    // So lange darf ein Programm brauchen, um eine neue Position zu melden.
    const int SpulPruefungMs = 2500;
    const int Kante = 144;

    class Quelle
    {
        public int Id;
        public string Schluessel, App;
        public Sitzung Sitzung;
        public bool Spielt, KannVor, KannZurueck, KannSpulen, Umschalten, Erlaubt = nur == null;
        public long SpieltSeit, SpielteBis;     // Reihenfolge des Startens, Zeitpunkt des Anhaltens (ms)
        public double Rate = 1;
        public bool TexteAlt = true;
        public int BildVersuche;
        public string Titel = "", Interpret = "", Bild = "";
        public double SpulZiel;
        public long SpulZeit;                   // 0 = kein offener Sprung
        public int SpulNr;
    }

    static readonly DateTime Beginn = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
    static readonly object Schloss = new object();
    static readonly object Ausgabe = new object();
    static readonly SemaphoreSlim Wecker = new SemaphoreSlim(0);
    static Verwalter verwalter;
    static List<Quelle> quellen = new List<Quelle>();
    static volatile bool neueListe = true;
    static Quelle gewaehlt;
    static int letzteId;
    static long letzterStart;
    static string letzterStand, letztesBild = "";
    static string[] nur;
    static StreamWriter aus;

    static int Main(string[] args)
    {
        if (args.Length == 2 && args[0] == "--nur") nur = args[1].Split('|');
        aus = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true, NewLine = "\n" };
        Task.Run((Func<Task>)Schleife);
        var ein = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8);
        for (string zeile; (zeile = ein.ReadLine()) != null; )
        {
            var z = zeile;
            Task.Run(() => Befehl(z));
        }
        return 0; // Der Hintergrundlauf endet mit dem Prozess.
    }

    static long Jetzt() { return (long)(DateTime.UtcNow - Beginn).TotalMilliseconds; }

    static void Schreiben(string zeile)
    {
        lock (Ausgabe)
        {
            try { aus.WriteLine(zeile); }
            catch (IOException) { Environment.Exit(0); } // Das Plugin ist weg.
        }
    }

    static string J(string s)
    {
        var b = new StringBuilder("\"");
        foreach (char c in s ?? "")
        {
            if (c == '"' || c == '\\') b.Append('\\').Append(c);
            else if (c < 32 || c > 126) b.Append("\\u").Append(((int)c).ToString("x4"));
            else b.Append(c);
        }
        return b.Append('"').ToString();
    }

    static string J(bool b) { return b ? "true" : "false"; }
    static string J(double d) { return d.ToString("0.###", CultureInfo.InvariantCulture); }

    static void Wecken() { Wecker.Release(); }

    // Eigene Fassung von AsTask: Die fertige verlangt beim Übersetzen eine Windows.winmd, die nur mit dem Windows SDK kommt.
    static Task<T> AlsAufgabe<T>(IAsyncOperation<T> vorgang)
    {
        var fertig = new TaskCompletionSource<T>();
        vorgang.Completed = (v, status) =>
        {
            try
            {
                if (status == AsyncStatus.Completed) fertig.TrySetResult(v.GetResults());
                else if (status == AsyncStatus.Error) fertig.TrySetException(v.ErrorCode);
                else fertig.TrySetCanceled();
            }
            catch (Exception e) { fertig.TrySetException(e); }
        };
        return fertig.Task;
    }

    // Programme, die nicht mehr reagieren, dürfen uns nicht festhalten.
    static async Task<T> Warten<T>(IAsyncOperation<T> vorgang, int ms)
    {
        var aufgabe = AlsAufgabe(vorgang);
        if (await Task.WhenAny(aufgabe, Task.Delay(ms)) != aufgabe) throw new TimeoutException();
        return await aufgabe;
    }

    // ---- Beobachten ----

    static async Task Schleife()
    {
        for (; ; )
        {
            int pause = 5000; // Sicherheitsnetz, falls Windows eine Meldung auslässt
            try
            {
                if (verwalter == null)
                {
                    verwalter = await Warten(Verwalter.RequestAsync(), 5000);
                    verwalter.SessionsChanged += (s, e) => { neueListe = true; Wecken(); };
                }
                pause = await Aktualisieren();
            }
            catch (Exception e)
            {
                Schreiben("{\"typ\":\"fehler\",\"grund\":" + J(e.GetType().Name) + "}");
                neueListe = true;
            }
            await Wecker.WaitAsync(pause);
            // Meldungen kommen im Schwall, einmal lesen genügt.
            await Task.Delay(30);
            while (Wecker.Wait(0)) { }
        }
    }

    static void ListeLesen()
    {
        neueListe = false;
        var alt = quellen;
        var neu = new List<Quelle>();
        foreach (var s in verwalter.GetSessions())
        {
            string app;
            try { app = s.SourceAppUserModelId ?? ""; } catch (Exception) { continue; }
            // Mehrere Sitzungen desselben Programms nach ihrer Reihenfolge unterscheiden.
            var schluessel = app + "#" + neu.Count(q => q.App == app);
            var vorher = alt.FirstOrDefault(q => q.Sitzung == s) ?? alt.FirstOrDefault(q => q.Schluessel == schluessel && !verwalterKennt(q));
            if (vorher != null && vorher.Sitzung == s) { vorher.Schluessel = schluessel; neu.Add(vorher); continue; }
            var quelle = new Quelle { Id = ++letzteId, App = app, Schluessel = schluessel, Sitzung = s };
            if (vorher != null) { quelle.Id = vorher.Id; quelle.SpieltSeit = vorher.SpieltSeit; quelle.SpielteBis = vorher.SpielteBis; quelle.Spielt = vorher.Spielt; }
            s.MediaPropertiesChanged += (x, e) => { quelle.TexteAlt = true; quelle.BildVersuche = 0; Wecken(); };
            s.PlaybackInfoChanged += (x, e) => Wecken();
            s.TimelinePropertiesChanged += (x, e) => Wecken();
            neu.Add(quelle);
        }
        lock (Schloss) quellen = neu;
    }

    static bool verwalterKennt(Quelle q)
    {
        return verwalter.GetSessions().Any(s => s == q.Sitzung);
    }

    static async Task<int> Aktualisieren()
    {
        if (neueListe) ListeLesen();
        string aktuell = null;
        try { var a = verwalter.GetCurrentSession(); if (a != null) aktuell = a.SourceAppUserModelId; } catch (Exception) { }
        int pause = 5000;

        // Zuerst die von Windows bevorzugte Quelle zuletzt "starten", damit sie beim ersten Lesen gewinnt.
        foreach (var q in quellen.OrderBy(q => q.App == aktuell ? 1 : 0))
        {
            try
            {
                var info = q.Sitzung.GetPlaybackInfo();
                var k = info.Controls;
                var status = info.PlaybackStatus;
                bool spielt = status == Status.Playing || (q.Spielt && status == Status.Changing);
                if (spielt && !q.Spielt && Jetzt() - q.SpielteBis > WechselMs) q.SpieltSeit = ++letzterStart;
                if (!spielt && q.Spielt) q.SpielteBis = Jetzt();
                q.Spielt = spielt;
                q.KannVor = k.IsNextEnabled;
                q.KannZurueck = k.IsPreviousEnabled;
                q.KannSpulen = k.IsPlaybackPositionEnabled;
                q.Umschalten = k.IsPlayPauseToggleEnabled;
                q.Rate = info.PlaybackRate ?? 1;
                if (nur != null)
                {
                    if (q.TexteAlt) await TexteLesen(q, false);
                    q.Erlaubt = nur.Contains(q.Titel);
                }
            }
            catch (Exception) { neueListe = true; q.Spielt = false; pause = 1000; }
        }

        var erlaubt = quellen.Where(q => q.Erlaubt).ToList();
        var laufend = erlaubt.Where(q => q.Spielt).OrderByDescending(q => q.SpieltSeit).FirstOrDefault();
        var bisher = erlaubt.Contains(gewaehlt) ? gewaehlt : erlaubt.FirstOrDefault(q => gewaehlt != null && q.Id == gewaehlt.Id);
        Quelle wahl;
        if (laufend == null) wahl = bisher ?? erlaubt.FirstOrDefault(q => q.App == aktuell) ?? erlaubt.FirstOrDefault();
        else if (bisher != null && !bisher.Spielt && bisher != laufend && laufend.SpieltSeit < bisher.SpieltSeit && Jetzt() - bisher.SpielteBis < WechselMs)
        {
            wahl = bisher;
            pause = WechselMs;
        }
        else wahl = laufend;
        lock (Schloss) gewaehlt = wahl;

        if (wahl == null) { Melden("{\"typ\":\"stand\",\"id\":0}"); return pause; }
        if (wahl.TexteAlt || (wahl.Bild == "" && wahl.BildVersuche > 0 && wahl.BildVersuche < 4))
        {
            await TexteLesen(wahl, true);
            if (wahl.Bild == "" && wahl.BildVersuche < 4) pause = Math.Min(pause, 700); // Das Cover kommt oft etwas später als der Titel.
        }
        double pos, dauer, zeit;
        ZeitLesen(wahl, out pos, out dauer, out zeit);
        Melden("{\"typ\":\"stand\",\"id\":" + wahl.Id + ",\"app\":" + J(wahl.App) + ",\"titel\":" + J(wahl.Titel) + ",\"interpret\":" + J(wahl.Interpret) +
            ",\"spielt\":" + J(wahl.Spielt) + ",\"pos\":" + J(Math.Round(pos)) + ",\"dauer\":" + J(Math.Round(dauer)) + ",\"zeit\":" + J(Math.Round(zeit)) +
            ",\"rate\":" + J(wahl.Rate) + ",\"kannSpulen\":" + J(wahl.KannSpulen && dauer > 0) + ",\"kannVor\":" + J(wahl.KannVor) +
            ",\"kannZurueck\":" + J(wahl.KannZurueck) + ",\"bild\":" + J(wahl.Bild) + "}");
        return pause;
    }

    static void Melden(string stand)
    {
        if (stand == letzterStand) return;
        letzterStand = stand;
        Schreiben(stand);
    }

    static void ZeitLesen(Quelle q, out double pos, out double dauer, out double zeit)
    {
        var t = q.Sitzung.GetTimelineProperties();
        double anfang = t.StartTime.TotalMilliseconds;
        double ende = Math.Max(t.EndTime.TotalMilliseconds, t.MaxSeekTime.TotalMilliseconds);
        pos = Math.Max(0, t.Position.TotalMilliseconds - anfang);
        dauer = Math.Max(0, ende - anfang);
        // Livestreams melden zum Teil eine unendliche Länge.
        if (dauer > 7 * 24 * 3600 * 1000.0) dauer = 0;
        zeit = (t.LastUpdatedTime.UtcDateTime - Beginn).TotalMilliseconds;
        if (zeit < 1e12) zeit = 0; // nie gesetzt
    }

    // ---- Titel und Cover ----

    static async Task TexteLesen(Quelle q, bool mitBild)
    {
        q.TexteAlt = false;
        Eigenschaften e;
        try { e = await Warten(q.Sitzung.TryGetMediaPropertiesAsync(), 2000); }
        catch (Exception) { q.BildVersuche++; return; }
        q.Titel = e.Title ?? "";
        q.Interpret = string.IsNullOrWhiteSpace(e.Artist) ? e.AlbumArtist ?? "" : e.Artist;
        if (!mitBild) { q.TexteAlt = true; return; }
        q.BildVersuche++;
        string id = "", daten = null, farbe = "", kacheln = "";
        try
        {
            if (e.Thumbnail != null)
            {
                using (var strom = await Warten(e.Thumbnail.OpenReadAsync(), 2000))
                using (var leser = new DataReader(strom.GetInputStreamAt(0)))
                {
                    if (strom.Size > 20 * 1024 * 1024) throw new InvalidDataException();
                    var bytes = new byte[await Warten(leser.LoadAsync((uint)strom.Size), 2000)];
                    leser.ReadBytes(bytes);
                    using (var md5 = MD5.Create()) id = BitConverter.ToString(md5.ComputeHash(bytes)).Replace("-", "").Substring(0, 16);
                    if (id != letztesBild) daten = Verkleinern(new MemoryStream(bytes), out farbe, out kacheln);
                }
            }
        }
        catch (Exception) { id = ""; }
        if (daten != null)
        {
            letztesBild = id;
            Schreiben("{\"typ\":\"bild\",\"id\":" + J(id) + ",\"daten\":" + J(daten) + ",\"farbe\":" + J(farbe) + ",\"kacheln\":" + kacheln + "}");
        }
        q.Bild = id;
    }

    static string Verkleinern(Stream strom, out string farbe, out string kacheln)
    {
        using (var bild = new Bitmap(strom))
        using (var klein = new Bitmap(Kante, Kante, PixelFormat.Format24bppRgb))
        using (var g = Graphics.FromImage(klein))
        {
            var teil = Ausschnitt(bild);
            g.Clear(Color.Black);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.DrawImage(bild, new Rectangle(0, 0, Kante, Kante), teil, GraphicsUnit.Pixel);
            farbe = Hauptfarbe(klein);
            kacheln = Kacheln(bild);
            return Jpeg(klein);
        }
    }

    static string Jpeg(Bitmap b)
    {
        var jpeg = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
        using (var fertig = new MemoryStream())
        using (var p = new EncoderParameters(1))
        {
            p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 80L);
            b.Save(fertig, jpeg, p);
            return "data:image/jpeg;base64," + Convert.ToBase64String(fertig.ToArray());
        }
    }

    // Ein Bild über alle 5 x 3 Tasten. Was hinter den Stegen zwischen den Tasten läge, fällt weg, damit Linien gerade durchlaufen.
    const int Spalten = 5, Zeilen = 3, Steg = 40;

    static string Kacheln(Bitmap bild)
    {
        int breit = Spalten * Kante + (Spalten - 1) * Steg, hoch = Zeilen * Kante + (Zeilen - 1) * Steg;
        double b = bild.Width, h = bild.Height;
        // YouTube-Vorschaubilder im Format 4:3 haben oben und unten schwarze Balken.
        if (Math.Abs(b / h - 4.0 / 3) < 0.02) h = b * 9 / 16 * 0.97;
        double f = Math.Min(b / breit, h / hoch);
        var teil = new Rectangle((int)((bild.Width - breit * f) / 2), (int)((bild.Height - hoch * f) / 2), (int)(breit * f), (int)(hoch * f));
        var liste = new List<string>();
        using (var gross = new Bitmap(breit, hoch, PixelFormat.Format24bppRgb))
        using (var g = Graphics.FromImage(gross))
        {
            g.Clear(Color.Black);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.DrawImage(bild, new Rectangle(0, 0, breit, hoch), teil, GraphicsUnit.Pixel);
            for (int z = 0; z < Zeilen; z++)
                for (int s = 0; s < Spalten; s++)
                    using (var k = gross.Clone(new Rectangle(s * (Kante + Steg), z * (Kante + Steg), Kante, Kante), PixelFormat.Format24bppRgb))
                        liste.Add(J(Jpeg(k)));
        }
        return "[" + string.Join(",", liste) + "]";
    }

    // Der Farbton, der das Bild prägt: Kräftige, helle Punkte zählen mehr als blasse. Ohne Farbe im Bild der Durchschnitt.
    static string Hauptfarbe(Bitmap b)
    {
        const int Toene = 24;
        var summe = new double[Toene, 4]; // Rot, Grün, Blau, Gewicht
        double r = 0, g = 0, bl = 0, n = 0, bunt = 0;
        for (int y = 1; y < b.Height; y += 3)
            for (int x = 1; x < b.Width; x += 3)
            {
                Color c = b.GetPixel(x, y);
                r += c.R; g += c.G; bl += c.B; n++;
                int max = Math.Max(c.R, Math.Max(c.G, c.B)), min = Math.Min(c.R, Math.Min(c.G, c.B));
                double kraft = (max - min) / 255.0;
                if (kraft < 0.12) continue;
                bunt += kraft;
                int t = (int)(c.GetHue() / 360 * Toene) % Toene;
                summe[t, 0] += c.R * kraft; summe[t, 1] += c.G * kraft; summe[t, 2] += c.B * kraft; summe[t, 3] += kraft;
            }
        if (bunt / n >= 0.02)
        {
            // Nachbartöne mitzählen, damit ein Ton auf der Grenze nicht halbiert wird.
            Func<int, int, double> mit = (t, k) => summe[(t + Toene - 1) % Toene, k] + summe[t, k] + summe[(t + 1) % Toene, k];
            int bester = Enumerable.Range(0, Toene).OrderByDescending(t => mit(t, 3)).First();
            n = mit(bester, 3); r = mit(bester, 0); g = mit(bester, 1); bl = mit(bester, 2);
        }
        return string.Format("#{0:x2}{1:x2}{2:x2}", (int)(r / n), (int)(g / n), (int)(bl / n));
    }

    // Quadrat aus der Mitte, YouTube liefert Breitbilder.
    static Rectangle Ausschnitt(Bitmap b)
    {
        int k = Math.Min(b.Width, b.Height);
        return new Rectangle((b.Width - k) / 2, (b.Height - k) / 2, k, k);
    }

    // ---- Steuern ----

    [DllImport("user32.dll")]
    static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);

    static void Medientaste(byte vk)
    {
        if (nur != null) { Schreiben("{\"typ\":\"taste\",\"vk\":" + vk + "}"); return; }
        keybd_event(vk, 0, 1, UIntPtr.Zero);
        keybd_event(vk, 0, 3, UIntPtr.Zero);
    }

    static long Zahl(string zeile, string name)
    {
        var m = Regex.Match(zeile, "\"" + name + "\"\\s*:\\s*(-?\\d+)");
        return m.Success ? long.Parse(m.Groups[1].Value) : 0;
    }

    static async Task Befehl(string zeile)
    {
        long nr = Zahl(zeile, "nr");
        string grund;
        try { grund = await Ausfuehren(Regex.Match(zeile, "\"cmd\"\\s*:\\s*\"(\\w+)\"").Groups[1].Value, (int)Zahl(zeile, "id"), Zahl(zeile, "ms")); }
        catch (Exception e) { grund = e.GetType().Name; }
        Schreiben("{\"typ\":\"antwort\",\"nr\":" + nr + ",\"ok\":" + J(grund == null) + ",\"grund\":" + J(grund) + "}");
    }

    // Liefert null bei Erfolg, sonst den Grund.
    static async Task<string> Ausfuehren(string cmd, int id, long ms)
    {
        if (id == 0)
        {
            // Keine Quelle bekannt: wie die normale Medientaste der Tastatur.
            byte vk = cmd == "play" ? (byte)0xB3 : cmd == "vor" ? (byte)0xB0 : cmd == "zurueck" ? (byte)0xB1 : (byte)0;
            if (vk == 0) return "keine Quelle";
            Medientaste(vk);
            return null;
        }
        Quelle q;
        lock (Schloss) q = quellen.FirstOrDefault(x => x.Id == id && x.Erlaubt);
        if (q == null) return "Quelle ist weg";
        bool ok;
        switch (cmd)
        {
            case "play":
                ok = q.Umschalten ? await Warten(q.Sitzung.TryTogglePlayPauseAsync(), 3000)
                    : q.Spielt ? await Warten(q.Sitzung.TryPauseAsync(), 3000)
                    : await Warten(q.Sitzung.TryPlayAsync(), 3000);
                break;
            case "vor":
                if (!q.KannVor) return "kein Weiter";
                ok = await Warten(q.Sitzung.TrySkipNextAsync(), 3000);
                break;
            case "zurueck":
                if (!q.KannZurueck) return "kein Zurück";
                ok = await Warten(q.Sitzung.TrySkipPreviousAsync(), 3000);
                break;
            case "spulen": return await Spulen(q, ms);
            default: return "unbekannter Befehl";
        }
        return ok ? null : "abgelehnt";
    }

    static double Position(Quelle q, out double dauer)
    {
        double pos, zeit;
        ZeitLesen(q, out pos, out dauer, out zeit);
        if (q.Spielt && zeit > 0) pos += Math.Max(0, Jetzt() - zeit) * q.Rate;
        return Math.Min(pos, dauer);
    }

    static async Task<string> Spulen(Quelle q, long ms)
    {
        double dauer, ziel;
        int meine;
        TimeSpan anfang;
        lock (q)
        {
            double pos = Position(q, out dauer);
            if (!q.KannSpulen || dauer <= 0) return "kann nicht spulen";
            // Schnelle Folgedrücke bauen auf dem letzten Ziel auf, auch wenn das Programm es noch nicht gemeldet hat.
            if (q.SpulZeit > 0 && Jetzt() - q.SpulZeit < SpulPruefungMs) pos = q.SpulZiel + (q.Spielt ? (Jetzt() - q.SpulZeit) * q.Rate : 0);
            ziel = Math.Max(0, Math.Min(pos + ms, Math.Max(0, dauer - 1000)));
            if (ms > 0 && ziel <= pos) return "schon am Ende";
            q.SpulZiel = ziel;
            q.SpulZeit = Jetzt();
            meine = ++q.SpulNr;
            anfang = q.Sitzung.GetTimelineProperties().StartTime;
        }
        long start = Jetzt();
        var titel = q.Titel;
        bool ok;
        try { ok = await Warten(q.Sitzung.TryChangePlaybackPositionAsync((anfang + TimeSpan.FromMilliseconds(ziel)).Ticks), 3000); }
        catch (Exception) { ok = false; }
        // Ein "angenommen" heißt noch nicht, dass wirklich gesprungen wurde. Deshalb die gemeldete Position prüfen.
        while (ok && Jetzt() - start < SpulPruefungMs)
        {
            if (meine != q.SpulNr || titel != q.Titel) return null; // von einem neueren Sprung oder Titel überholt
            double jetzt = Position(q, out dauer);
            double soll = ziel + (q.Spielt ? (Jetzt() - start) * q.Rate : 0);
            if (Math.Abs(jetzt - soll) < 3000) { lock (q) if (meine == q.SpulNr) q.SpulZeit = 0; Wecken(); return null; }
            await Task.Delay(60);
        }
        lock (q) if (meine == q.SpulNr) q.SpulZeit = 0;
        return ok ? "Position unverändert" : "abgelehnt";
    }
}
