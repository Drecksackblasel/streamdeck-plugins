// Gehört zu soundboard-geloescht.ps1: Sounds im echten Fenster löschen und zurückholen. Es ist nie etwas zu hören.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Pruefung
{
    static string bib, weg, bildschirm;
    static int fehler;

    static void Pruefe(string was, bool gut)
    {
        Console.WriteLine((gut ? "ok      " : "FALSCH  ") + was);
        if (!gut) fehler++;
    }

    static void Warten(Func<bool> bis)
    {
        Stopwatch u = Stopwatch.StartNew();
        while (!bis()) { if (u.ElapsedMilliseconds > 20000) throw new Exception("Zeit abgelaufen"); Application.DoEvents(); Thread.Sleep(10); }
    }

    static SoundFenster Oeffnen(string platz)
    {
        SoundFenster f = new SoundFenster(platz, "0,0", new EventWaitHandle(false, EventResetMode.AutoReset), new EventWaitHandle(false, EventResetMode.AutoReset));
        f.Location = new Point(-5000, -5000);
        f.Show();
        if (Bibliothek.Eintrag(platz) != null) Warten(() => f.aufnahme != null);
        return f;
    }

    static void Anlegen(string platz, string quelle, string name, int laut)
    {
        string temp = Temp.Neu();
        Auftrag auftrag = new Auftrag(delegate { });
        bool still;
        using (Aufnahme a = Laden.Holen(quelle, temp, auftrag)) Speichern.Neu(platz, a, 0, a.Dauer, name, laut, auftrag, out still);
        Temp.Weg(temp);
    }

    static void Loeschen(string platz)
    {
        SoundFenster f = Oeffnen(platz);
        f.SoundLoeschen();
        if (Bibliothek.Eintrag(platz) == null) throw new Exception("Der erste Klick darf nur fragen");
        f.SoundLoeschen();
        Warten(() => f.IsDisposed);
    }

    static SoundFenster Holen(string platz, string datei)
    {
        SoundFenster f = Oeffnen(platz);
        Aufnahme vorher = f.aufnahme;
        f.QuelleLaden(datei, false);
        Warten(() => f.aufnahme != vorher && f.speichern.Enabled);
        return f;
    }

    static void Sichern(SoundFenster f) { f.SoundSpeichern(); Warten(() => f.IsDisposed); }

    static string Wert(string platz, string feld) { return Bibliothek.Text(Bibliothek.Eintrag(platz), feld); }

    static bool Rot(string datei)
    {
        if (datei == null) return false;
        using (Bitmap b = new Bitmap(datei)) { Color c = b.GetPixel(72, 72); return b.Width == 144 && c.R > 200 && c.G < 60 && c.B < 60; }
    }

    static string[] Weg() { return Directory.Exists(weg) ? Directory.GetFiles(weg).Select(Path.GetFileName).OrderBy(n => n, StringComparer.Ordinal).ToArray() : new string[0]; }
    static bool Darin(params string[] namen) { return Weg().SequenceEqual(namen.OrderBy(n => n, StringComparer.Ordinal)); }

    [STAThread]
    static int Main(string[] a)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        bib = Bibliothek.Ordner; weg = Path.Combine(bib, "Gelöscht"); bildschirm = a[2];
        string video = a[0], ton = a[1];
        SoundFenster.Leise = true;
        SoundFenster.Ablage = delegate { return ""; };
        Application.EnableVisualStyles();
        try { Alles(video, ton); }
        catch (Exception f) { Pruefe("Abbruch: " + f, false); }
        Console.WriteLine(fehler == 0 ? "ALLES OK" : fehler + " FEHLER");
        return fehler;
    }

    static void Alles(string video, string ton)
    {
        const string Name = "Wie bitte?! 100%", Datei = "Wie bitte! 100";
        string ganz = Path.Combine(weg, Datei + ".wav");

        Anlegen("1,2", video, Name, 70);
        SoundFenster f = Oeffnen("9,9");
        Pruefe("Ohne gelöschte Sounds gibt es den Knopf nicht", !f.geloeschte.Visible);
        f.Close();

        Loeschen("1,2");
        Pruefe("Gelöscht: Taste leer", Bibliothek.Eintrag("1,2") == null);
        Pruefe("Ton, Bild und Angaben liegen lesbar benannt in „Gelöscht“", Darin(Datei + ".wav", Datei + ".jpg", Datei + ".json"));
        Pruefe("Im Ordner selbst bleibt nichts zurück", Directory.GetFiles(bib).Select(Path.GetFileName).SequenceEqual(new[] { "sounds.json" }));

        f = Holen("5,0", ganz);
        Pruefe("Knopf „Gelöschte …“ ist da", f.geloeschte.Visible && f.geloeschte.Enabled);
        Pruefe("Name samt Sonderzeichen ist wieder da", f.name.Text == Name);
        Pruefe("Lautstärke ist wieder da", f.laut.Wert == 70);
        Pruefe("Auch über 30 s ist der ganze Sound gewählt", f.welle.Anfang == 0 && f.welle.Ende == f.aufnahme.Dauer && f.aufnahme.Dauer > 30);
        Pruefe("Das Fenster sagt, dass das Bild dabei ist", f.status.Text.Contains("das Bild ist auch dabei"));
        using (Bitmap b = new Bitmap(f.Width, f.Height)) { f.DrawToBitmap(b, new Rectangle(0, 0, f.Width, f.Height)); b.Save(bildschirm); }
        Sichern(f);
        Pruefe("Gespeichert mit dem richtigen Bild", Rot(Bibliothek.Pfad(Wert("5,0", "bild"))));
        Pruefe("Name, Lautstärke und Herkunft stimmen", Wert("5,0", "name") == Name && Bibliothek.Laut(Bibliothek.Eintrag("5,0")) == 70 && Wert("5,0", "quelle") == video);
        Pruefe("Zurückgeholt liegt er nicht mehr in „Gelöscht“", Darin());

        Anlegen("5,1", video, Name, 100);
        Loeschen("5,0"); Loeschen("5,1");
        Pruefe("Gleicher Name bekommt eine Nummer", Weg().Length == 6 && File.Exists(Path.Combine(weg, Datei + " (2).jpg")));

        f = Holen("6,0", ganz);
        f.welle.AnfangSetzen(1);
        Sichern(f);
        Pruefe("Nur ein Teil geholt: Das Bild stimmt, der ganze bleibt in „Gelöscht“", Rot(Bibliothek.Pfad(Wert("6,0", "bild"))) && File.Exists(ganz));

        f = Holen("7,0", Path.Combine(bib, Wert("6,0", "datei")));
        Pruefe("Datei direkt aus dem Sound-Ordner: Name stimmt", f.name.Text == Name);
        Sichern(f);
        Pruefe("Datei direkt aus dem Sound-Ordner: Bild stimmt, das Original bleibt", Rot(Bibliothek.Pfad(Wert("7,0", "bild"))) && Rot(Bibliothek.Pfad(Wert("6,0", "bild"))));

        int vorher = Weg().Length;
        f = Holen("7,0", ton);
        Pruefe("Fremde Datei: Name aus der Datei, erste 10 Sekunden", f.name.Text == "ton" && f.welle.Ende == 10);
        Sichern(f);
        Pruefe("Ersetzen legt nichts in „Gelöscht“ ab", Weg().Length == vorher && Wert("7,0", "bild") == "");

        foreach (string d in Directory.GetFiles(weg)) File.Delete(d);
        Loeschen("7,0");
        Pruefe("Sound ohne Bild: nur Ton und Angaben", Darin("ton.wav", "ton.json"));
        File.WriteAllText(Path.Combine(weg, "ton.json"), "{kaputt");
        f = Holen("7,0", Path.Combine(weg, "ton.wav"));
        Pruefe("Kaputte Angaben: Dateiname, 100 %, kein Bild", f.name.Text == "ton" && f.laut.Wert == 100 && f.status.Text.Contains("Ein Bild gibt es dazu nicht"));
        Sichern(f);
        Pruefe("Kaputte Angaben: lässt sich trotzdem speichern", Wert("7,0", "datei") != "" && Darin());

        Anlegen("8,0", ton, "CON", 100); Loeschen("8,0");
        Anlegen("8,0", ton, "???", 100); Loeschen("8,0");
        Pruefe("Namen, die keine Dateinamen sind", Darin("Sound CON.wav", "Sound CON.json", "Sound.wav", "Sound.json"));

        Anlegen("8,0", ton, "Läuft", 100);
        using (new WavDatei(Path.Combine(bib, Wert("8,0", "datei")))) Loeschen("8,0");
        Pruefe("Löschen geht auch, während der Sound läuft", File.Exists(Path.Combine(weg, "Läuft.wav")));

        foreach (string d in Directory.GetFiles(weg)) File.Delete(d);
        Anlegen("8,0", video, "Lied", 20); Loeschen("8,0");
        f = Holen("8,0", Path.Combine(weg, "Lied.wav"));
        f.QuelleLaden(ton, false);
        Warten(() => f.name.Text == "ton" && f.speichern.Enabled);
        Pruefe("Danach doch eine fremde Datei: wieder die normale Lautstärke", f.laut.Wert == 100);
        f.Close();

        string mithoeren = Path.Combine(bib, "mithoeren.txt");
        File.WriteAllText(mithoeren, "30"); File.SetAttributes(mithoeren, FileAttributes.ReadOnly);
        f = Holen("8,0", Path.Combine(weg, "Lied.wav"));
        f.mit.Wert = 50;
        f.SoundSpeichern();
        Warten(() => f.speichern.Enabled);
        Pruefe("„Bei mir“ nicht schreibbar: Der Sound bleibt in „Gelöscht“", Bibliothek.Eintrag("8,0") == null && Weg().Length == 3);
        File.SetAttributes(mithoeren, FileAttributes.Normal);
        Sichern(f);
        Pruefe("Zweiter Versuch: gespeichert mit Bild", Rot(Bibliothek.Pfad(Wert("8,0", "bild"))) && Bibliothek.Mithoeren() == 50);

        Loeschen("8,0");
        string fremd = Path.Combine(weg, "Lied.mp4");
        File.Copy(video, fremd);
        f = Holen("8,0", fremd);
        Sichern(f);
        Pruefe("Fremde Datei gleichen Namens räumt den gelöschten Sound nicht weg", Weg().Length == 4 && Bibliothek.Laut(Bibliothek.Eintrag("8,0")) == 100);
    }
}
