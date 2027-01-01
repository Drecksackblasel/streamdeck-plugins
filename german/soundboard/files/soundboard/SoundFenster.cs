// Fenster des Soundboards: Sound laden, zuschneiden, probehören, speichern. Grundlagen (Farben, Knöpfe) aus frag-claude\Gemeinsam.cs.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Uhr = System.Windows.Forms.Timer;

static class Zeitangabe
{
    // Bis eine Minute „12,5“, darüber „3:07,5“. Hundertstel nur, wenn es welche gibt.
    public static string Text(double s)
    {
        long h = (long)Math.Round(s * 100);
        string rest = h % 10 == 0 ? (h % 100 / 10).ToString() : (h % 100).ToString("00");
        long sek = h / 100;
        if (sek < 60) return sek + "," + rest;
        if (sek < 3600) return sek / 60 + ":" + (sek % 60).ToString("00") + "," + rest;
        return sek / 3600 + ":" + (sek / 60 % 60).ToString("00") + ":" + (sek % 60).ToString("00") + "," + rest;
    }

    public static bool Lesen(string t, out double s)
    {
        s = 0;
        Match m = Regex.Match(t.Trim().Replace('.', ','), @"\A(?:(?:(\d{1,2}):)?(\d{1,3}):)?(\d{1,5})(?:,(\d{1,3}))?\s*s?\z");
        if (!m.Success) return false;
        s = (m.Groups[1].Success ? int.Parse(m.Groups[1].Value) * 3600 : 0) + (m.Groups[2].Success ? int.Parse(m.Groups[2].Value) * 60 : 0) + int.Parse(m.Groups[3].Value);
        if (m.Groups[4].Success) s += double.Parse("0." + m.Groups[4].Value, CultureInfo.InvariantCulture);
        return true;
    }
}

// Wellenform mit zwei Griffen. Zeigt auch den leeren Zustand und den Fortschritt beim Laden.
class Wellenbild : Control
{
    public const double Kuerzestens = 0.05;
    static readonly Color Grund = Color.FromArgb(48, 48, 46), Auswahl = Color.FromArgb(66, 58, 52), Matt = Color.FromArgb(170, 168, 160), Grau = Color.FromArgb(104, 102, 96),
        Hell = Color.FromArgb(245, 244, 238), Akzent = Color.FromArgb(217, 119, 87);

    readonly float faktor;
    Aufnahme a;
    double von, bis;                       // sichtbarer Bereich in Sekunden
    int hoechste = 1;
    enum Zug { Keiner, Anfang, Ende, Ganz, Leiste }
    Zug zug;
    double zugAbstand;

    public double Anfang { get; private set; }
    public double Ende { get; private set; }
    public double Strich = -1;             // laufende Stelle beim Probehören
    public string Hinweis = "";            // Text ohne Sound oder beim Laden
    public bool Laedt;
    public double Anteil = -1;
    public event Action Geaendert = delegate { };

    public Wellenbild(float faktor)
    {
        this.faktor = faktor;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        SetStyle(ControlStyles.Selectable, false);
        BackColor = Grund;
    }

    int px(int n) { return (int)(n * faktor); }

    public Aufnahme Aufnahme
    {
        get { return a; }
        set
        {
            a = value; von = 0; bis = a == null ? 0 : a.Dauer; Strich = -1;
            hoechste = 1;
            if (a != null)
            {
                for (int i = 0; i < a.Hoch.Length; i++) hoechste = Math.Max(hoechste, Math.Max((int)a.Hoch[i], -a.Tief[i]));
                hoechste = Math.Max(hoechste, 300);        // Rauschen einer stillen Datei nicht riesig zeichnen
                Anfang = 0;
                Ende = a.Vorhanden || a.Gespeichert || a.Dauer <= 30 ? Math.Min(a.Dauer, Speichern.HoechstSekunden) : 10;
            }
            Invalidate();
        }
    }

    public void AnfangSetzen(double z)
    {
        double laenge = Ende - Anfang;
        z = Math.Max(0, Math.Min(z, a.Dauer - Kleinst));
        if (z > Ende - Kleinst) Ende = Math.Min(a.Dauer, z + laenge);
        Anfang = z;
        if (Ende - Anfang > Speichern.HoechstSekunden) Ende = Anfang + Speichern.HoechstSekunden;
        Zeigen(Anfang);
    }

    public void EndeSetzen(double z)
    {
        double laenge = Ende - Anfang;
        z = Math.Max(Kleinst, Math.Min(z, a.Dauer));
        if (z < Anfang + Kleinst) Anfang = Math.Max(0, z - laenge);
        Ende = z;
        if (Ende - Anfang > Speichern.HoechstSekunden) Ende = Anfang + Speichern.HoechstSekunden;
        Zeigen(Ende);
    }

    double Kleinst { get { return Math.Min(Kuerzestens, a.Dauer); } }

    void Zeigen(double stelle)
    {
        double breite = bis - von;
        if (stelle < von || stelle > bis) Schieben(stelle - breite / 2);
        Invalidate();
        Geaendert();
    }

    void Schieben(double neu)
    {
        double breite = bis - von;
        von = Math.Max(0, Math.Min(neu, a.Dauer - breite));
        bis = von + breite;
    }

    int Oben { get { return px(6); } }
    int Unten { get { return Height - px(34); } }          // darunter Zeiten und Schiebeleiste
    double X(double s) { return (s - von) / (bis - von) * Width; }
    double S(double x) { return von + x / Width * (bis - von); }
    bool Vergroessert { get { return a != null && bis - von < a.Dauer - 0.001; } }
    Rectangle Schiebeleiste { get { return new Rectangle(0, Height - px(11), Width, px(11)); } }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        if (a == null || Laedt) { Leer(g); return; }
        int oben = Oben, unten = Unten, mitte = (oben + unten) / 2;
        float halb = (unten - oben) / 2f;
        int xa = (int)Math.Round(X(Anfang)), xe = (int)Math.Round(X(Ende));
        using (SolidBrush b = new SolidBrush(Auswahl)) g.FillRectangle(b, xa, 0, Math.Max(1, xe - xa), unten + px(4));
        using (Pen drin = new Pen(Akzent)) using (Pen draussen = new Pen(Grau))
        {
            double jeFeld = Aufnahme.Feld / (double)Aufnahme.Rate;
            for (int x = 0; x < Width; x++)
            {
                int i = Math.Max(0, (int)(S(x) / jeFeld)), n = Math.Min(a.Hoch.Length, Math.Max(i + 1, (int)(S(x + 1) / jeFeld)));
                if (i >= a.Hoch.Length) break;
                int max = short.MinValue, min = short.MaxValue;
                for (int k = i; k < n; k++) { if (a.Hoch[k] > max) max = a.Hoch[k]; if (a.Tief[k] < min) min = a.Tief[k]; }
                float y1 = mitte - halb * max / hoechste, y2 = mitte - halb * min / hoechste;
                g.DrawLine(x >= xa && x < xe ? drin : draussen, x, y1, x, Math.Max(y2, y1 + 1));
            }
        }
        Zeiten(g, unten + px(5));
        Griff(g, xa, unten, true);
        Griff(g, xe, unten, false);
        if (Strich >= 0) using (Pen p = new Pen(Hell, px(2))) { float x = (float)X(Strich); g.DrawLine(p, x, 0, x, unten + px(4)); }
        if (Vergroessert)
        {
            Rectangle l = Schiebeleiste;
            using (SolidBrush b = new SolidBrush(Color.FromArgb(38, 38, 36))) g.FillRectangle(b, l);
            float breite = Math.Max(px(24), (float)((bis - von) / a.Dauer * Width)), x = (float)(von / Math.Max(1e-9, a.Dauer - (bis - von)) * (Width - breite));
            using (SolidBrush b = new SolidBrush(Grau)) g.FillRectangle(b, x, l.Y + px(3), breite, l.Height - px(4));
        }
    }

    void Leer(Graphics g)
    {
        Rectangle r = new Rectangle(px(30), 0, Width - px(60), Laedt ? Height / 2 - px(8) : Height);
        TextRenderer.DrawText(g, Hinweis, Font, r, Laedt ? Hell : Matt,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.WordBreak | (Laedt ? TextFormatFlags.Bottom | TextFormatFlags.SingleLine : TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine));
        if (!Laedt)
        {
            using (Pen p = new Pen(Grau) { DashStyle = DashStyle.Dash }) g.DrawRectangle(p, px(8), px(8), Width - px(16) - 1, Height - px(16) - 1);
            return;
        }
        int breite = px(320);
        Rectangle balken = new Rectangle((Width - breite) / 2, Height / 2 + px(2), breite, px(6));
        using (SolidBrush b = new SolidBrush(Color.FromArgb(70, 69, 66))) g.FillRectangle(b, balken);
        using (SolidBrush b = new SolidBrush(Akzent))
        {
            if (Anteil >= 0) g.FillRectangle(b, balken.X, balken.Y, (int)(breite * Math.Min(1, Anteil)), balken.Height);
            else                                    // unbekannt: ein Stück wandert hin und her
            {
                double t = Environment.TickCount % 2000 / 1000.0;
                g.FillRectangle(b, balken.X + (int)(breite * 0.75 * (t < 1 ? t : 2 - t)), balken.Y, breite / 4, balken.Height);
            }
        }
    }

    void Zeiten(Graphics g, int y)
    {
        double[] schritte = { 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600 };
        double jePunkt = (bis - von) / Width, schritt = schritte.FirstOrDefault(s => s / jePunkt >= px(70));
        if (schritt == 0) schritt = 3600;
        using (Pen p = new Pen(Grau))
            for (long i = (long)Math.Ceiling(von / schritt - 1e-6); i * schritt <= bis; i++)
            {
                int x = (int)X(i * schritt);
                string t = Zeitangabe.Text(i * schritt);
                if (schritt >= 1) t = t.Substring(0, t.LastIndexOf(','));
                if (schritt >= 1 && !t.Contains(":")) t += " s";
                g.DrawLine(p, x, y - px(1), x, y + px(3));
                int breite = TextRenderer.MeasureText(t, Klein).Width;
                if (x + px(2) + breite <= Width) TextRenderer.DrawText(g, t, Klein, new Point(x + px(2), y - px(1)), Matt);
            }
    }

    Font klein;
    Font Klein { get { return klein ?? (klein = new Font(Font.FontFamily, 8f)); } }

    // Die Laschen zeigen nach außen, damit beide auch bei einem winzigen Ausschnitt greifbar bleiben. Am Rand klappen sie nach innen.
    int Lasche { get { return px(13); } }
    bool LinksVom(int x, bool anfang) { return anfang ? x >= Lasche : x > Width - Lasche; }

    void Griff(Graphics g, int x, int unten, bool anfang)
    {
        if (x < -1 || x > Width + 1) return;
        int breit = Lasche, hoch = px(34), oben = (unten - hoch) / 2 + px(3);
        int links = LinksVom(x, anfang) ? x - breit : x;
        using (SolidBrush b = new SolidBrush(Hell)) { g.FillRectangle(b, Math.Min(Width - px(2), Math.Max(0, x - px(1))), 0, px(2), unten + px(4)); g.FillRectangle(b, links, oben, breit, hoch); }
        using (Pen p = new Pen(Color.FromArgb(90, 88, 82), px(1)))
            for (int i = -1; i <= 1; i += 2) g.DrawLine(p, links + breit / 2 + i * px(2), oben + px(10), links + breit / 2 + i * px(2), oben + hoch - px(10));
    }

    Zug Treffer(int x, int y)
    {
        if (Vergroessert && y >= Schiebeleiste.Y - px(2)) return Zug.Leiste;
        int xa = (int)Math.Round(X(Anfang)), xe = (int)Math.Round(X(Ende)), rand = px(4);
        bool la = LinksVom(xa, true), le = LinksVom(xe, false);
        bool beiA = x >= xa - (la ? Lasche : rand) && x <= xa + (la ? rand : Lasche), beiE = x >= xe - (le ? Lasche : rand) && x <= xe + (le ? rand : Lasche);
        if (beiA && beiE) return x < (xa + xe) / 2.0 ? Zug.Anfang : Zug.Ende;
        return beiA ? Zug.Anfang : beiE ? Zug.Ende : Zug.Ganz;
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (a == null || Laedt || e.Button != MouseButtons.Left) return;
        zug = Treffer(e.X, e.Y);
        double s = S(e.X);
        if (zug == Zug.Anfang) zugAbstand = s - Anfang;
        else if (zug == Zug.Ende) zugAbstand = s - Ende;
        else if (zug == Zug.Ganz)
        {
            // Klick neben den Ausschnitt: Er springt dorthin und behält seine Länge.
            if (s < Anfang || s > Ende) Verschieben(s);
            zugAbstand = s - Anfang;
        }
        else LeisteZiehen(e.X);
    }

    void Verschieben(double neu)
    {
        double laenge = Ende - Anfang;
        Anfang = Math.Max(0, Math.Min(Runden(neu), a.Dauer - laenge));
        Ende = Anfang + laenge;
        Invalidate();
        Geaendert();
    }

    void LeisteZiehen(int x) { double breite = bis - von; Schieben((x / (double)Width) * a.Dauer - breite / 2); Invalidate(); }

    // Aus der Ferne reichen Zehntel, vergrößert geht es auf Hundertstel genau.
    double Runden(double s) { int teile = (bis - von) / Width > 0.02 ? 10 : 100; return Math.Round(s * teile) / teile; }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        if (a == null || Laedt) { Cursor = Cursors.Default; return; }
        Zug wo = zug == Zug.Keiner ? Treffer(e.X, e.Y) : zug;
        Cursor = wo == Zug.Anfang || wo == Zug.Ende ? Cursors.SizeWE : wo == Zug.Leiste ? Cursors.Default : Cursors.Hand;
        double s = S(Math.Max(0, Math.Min(Width, e.X))) - zugAbstand;
        if (zug == Zug.Anfang)
        {
            Anfang = Math.Max(Math.Max(0, Ende - Speichern.HoechstSekunden), Math.Min(Runden(s), Ende - Kleinst));
            Invalidate(); Geaendert();
        }
        else if (zug == Zug.Ende)
        {
            double neu = s >= a.Dauer - 0.005 ? a.Dauer : Runden(s);
            Ende = Math.Min(Math.Min(a.Dauer, Anfang + Speichern.HoechstSekunden), Math.Max(neu, Anfang + Kleinst));
            Invalidate(); Geaendert();
        }
        else if (zug == Zug.Ganz) Verschieben(s);
        else if (zug == Zug.Leiste) LeisteZiehen(e.X);
    }

    protected override void OnMouseUp(MouseEventArgs e) { base.OnMouseUp(e); zug = Zug.Keiner; }

    public void Rad(int x, int drehung)
    {
        if (a == null || Laedt || drehung == 0) return;
        double breite = Math.Min(a.Dauer, Math.Max(Math.Min(1, a.Dauer), (bis - von) * Math.Pow(0.75, drehung / 120.0)));
        double s = S(x);
        von = Math.Max(0, Math.Min(s - x / (double)Width * breite, a.Dauer - breite));
        bis = von + breite;
        Invalidate();
    }

    protected override void OnMouseWheel(MouseEventArgs e)
    {
        HandledMouseEventArgs h = e as HandledMouseEventArgs;
        if (h != null) h.Handled = true;
        Rad(e.X, e.Delta);
    }
}

// Schieberegler im dunklen Stil, die Leiste von Windows bleibt sonst hell.
class Regler : Control
{
    readonly float faktor;
    readonly int hoechst;
    int wert;
    public event Action Geaendert = delegate { };

    public Regler(float faktor, int hoechst)
    {
        this.faktor = faktor; this.hoechst = hoechst;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.Selectable, true);
        AccessibleName = "Lautstärke"; AccessibleRole = AccessibleRole.Slider;
        TabStop = true;
    }

    int px(int n) { return (int)(n * faktor); }

    public int Wert
    {
        get { return wert; }
        set { value = Math.Max(0, Math.Min(hoechst, value)); if (value == wert) return; wert = value; Invalidate(); Geaendert(); }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        int r = px(8), breite = Width - 2 * r, y = Height / 2, x = r + (int)(breite * (wert / (double)hoechst));
        using (Pen p = new Pen(Color.FromArgb(84, 83, 79), px(4))) g.DrawLine(p, r, y, r + breite, y);
        using (Pen p = new Pen(Color.FromArgb(Enabled ? 217 : 110, Enabled ? 119 : 108, Enabled ? 87 : 102), px(4))) g.DrawLine(p, r, y, x, y);
        using (SolidBrush b = new SolidBrush(Enabled ? Color.FromArgb(245, 244, 238) : Color.FromArgb(130, 128, 122))) g.FillEllipse(b, x - r, y - r, 2 * r, 2 * r);
        if (Focused) using (Pen p = new Pen(Color.FromArgb(217, 119, 87), px(2))) g.DrawEllipse(p, x - r + 1, y - r + 1, 2 * r - 2, 2 * r - 2);
    }

    void Maus(int x) { int r = px(8); Wert = (int)Math.Round((x - r) / (double)(Width - 2 * r) * hoechst); }
    protected override void OnMouseDown(MouseEventArgs e) { base.OnMouseDown(e); Focus(); if (e.Button == MouseButtons.Left) Maus(e.X); }
    protected override void OnMouseMove(MouseEventArgs e) { base.OnMouseMove(e); if (e.Button == MouseButtons.Left) Maus(e.X); }
    protected override void OnMouseWheel(MouseEventArgs e)
    {
        HandledMouseEventArgs h = e as HandledMouseEventArgs;
        if (h != null) h.Handled = true;
        Wert += Math.Sign(e.Delta) * 5;
    }
    protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
    protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
    protected override void OnEnabledChanged(EventArgs e) { base.OnEnabledChanged(e); Invalidate(); }
    protected override bool IsInputKey(Keys k) { return k == Keys.Left || k == Keys.Right || k == Keys.Up || k == Keys.Down || base.IsInputKey(k); }
    protected override void OnKeyDown(KeyEventArgs e)
    {
        base.OnKeyDown(e);
        if (e.KeyCode == Keys.Left || e.KeyCode == Keys.Down) Wert -= 5;
        else if (e.KeyCode == Keys.Right || e.KeyCode == Keys.Up) Wert += 5;
    }
}

class SoundFenster : Grundfenster
{
    static readonly Color Rand = Color.FromArgb(66, 65, 62), Warnung = Color.FromArgb(240, 170, 110), Rot = Color.FromArgb(150, 52, 44), Blass = Color.FromArgb(122, 120, 114);
    const int Breite = 780, Hoehe = 674;

    // Beides nur für Tests: Zwischenablage ersetzen, Fenster nicht nach vorne holen.
    internal static Func<string> Ablage = delegate { return Clipboard.ContainsText() ? Clipboard.GetText() : ""; };
    internal static bool Leise = false;

    internal readonly TextBox link = new TextBox(), anfang = new TextBox(), ende = new TextBox(), name = new TextBox();
    internal readonly Button laden, datei, geloeschte, ladenAus, probe, speichern, abbrechen, loeschen, verschieben;
    internal readonly Wellenbild welle;
    internal readonly Regler laut, mit;      // für die anderen, bei mir
    internal readonly Label status;
    readonly Label laenge, prozent, mitProzent, rad;
    readonly List<Control> nurMitSound = new List<Control>();
    readonly Uhr uhr = new Uhr { Interval = 30 }, frageUhr = new Uhr { Interval = 4000 };
    readonly ToolTip tipp = new ToolTip();

    readonly string platz;
    readonly string temp = Temp.Neu();
    readonly bool belegt;
    readonly IDictionary<string, object> eintrag;
    readonly RegisteredWaitHandle warten, wartenWechsel;
    readonly string wo;                    // "Spalte 1, Reihe 2"
    readonly string alterName;
    readonly int alteLaut, altesMit;
    readonly bool gesperrt;                // sounds.json ist unlesbar
    Auftrag auftrag;                       // läuft gerade: Laden oder Speichern
    Thread faden;
    internal bool Verschieben;             // geschlossen, um den Sound am Deck auf eine andere Taste zu legen
    internal Aufnahme aufnahme;
    Wiedergabe wiedergabe;
    AusschnittLeser leser;
    double probeAnfang;
    int? lautVorher;                       // Regler, bevor ein zurückgeholter Sound seine eigene Lautstärke mitbrachte
    bool stillBestaetigt, schreibt, waehlt, oeffnetNur, abgelehnt;

    public SoundFenster(string platz, string ort, EventWaitHandle rufen, EventWaitHandle wechseln)
    {
        this.platz = platz;
        string fehler = null;
        try { eintrag = Bibliothek.Eintrag(platz); }
        catch (Exception f) { fehler = Fehlertext.Von(f); gesperrt = true; }
        belegt = eintrag != null;

        string[] t = ort.Split(',');
        wo = "Spalte " + (int.Parse(t[0]) + 1) + ", Reihe " + (int.Parse(t[1]) + 1);
        Text = (belegt ? "Sound bearbeiten" : "Sound hinzufügen") + " (" + wo + ")";
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false; ShowIcon = false; KeyPreview = true; AllowDrop = true;
        ClientSize = new Size(px(Breite), px(Hoehe));
        Rectangle schirm = Screen.FromPoint(Cursor.Position).WorkingArea;
        Location = new Point(schirm.X + (schirm.Width - Width) / 2, Math.Max(schirm.Y, schirm.Y + (schirm.Height - Height) / 2));
        float f1 = px(1000) / 1000f;

        const int L = 20, R = Breite - 20;
        Beschriftung("Link zu einem Video oder Sound (YouTube, TikTok und viele andere Seiten)", L, 14, 740, Hell);
        Eingabefeld(link, L, 40, 470);
        laden = Taste("Laden", Akzent, 500, 40, 100, 34);
        datei = Taste("Datei wählen …", Rand, 610, 40, 150, 34);
        Beschriftung("Oder eine Datei hier ins Fenster ziehen: MP3, MP4, WAV und fast alles andere.", L, 80, 570, Matt, 9.5f);
        geloeschte = Taste("Gelöschte …", Rand, 610, 78, 150, 28);
        geloeschte.Visible = Bibliothek.Geloeschte() != null;
        tipp.SetToolTip(geloeschte, "Einen gelöschten Sound zurückholen, mit Bild, Name und Lautstärke");

        welle = new Wellenbild(f1) { Location = new Point(px(L), px(110)), Size = new Size(px(R - L), px(190)), Font = Font };
        Controls.Add(welle);
        ladenAus = Knopf("Laden abbrechen", Rand, px(160));
        ladenAus.Height = px(32); ladenAus.Location = new Point((welle.Width - ladenAus.Width) / 2, welle.Height / 2 + px(26)); ladenAus.Visible = false;
        welle.Controls.Add(ladenAus);
        rad = Beschriftung("Die weißen Griffe ziehen. Ein Klick verschiebt den Ausschnitt, das Mausrad vergrößert.", L, 304, 740, Matt, 9.5f);

        Zeitfeld("Anfang", anfang, L, true);
        Zeitfeld("Ende", ende, 262, false);
        laenge = Beschriftung("", 492, 341, 268, Matt);

        probe = Taste("▶  Probehören", Rand, L, 386, 160, 36);
        nurMitSound.Add(probe);
        nurMitSound.Add(Beschriftung("Hörst nur du, so laut wie bei „Bei mir“ eingestellt.", 192, 393, 560, Matt));

        nurMitSound.Add(Beschriftung("Für die anderen", L, 441, 130, Hell));
        laut = new Regler(f1, Bibliothek.HoechstLaut) { Location = new Point(px(152), px(437)), Size = new Size(px(520), px(30)), BackColor = Grund, Wert = Bibliothek.Laut(eintrag), AccessibleName = "Lautstärke für die anderen" };
        Controls.Add(laut);
        nurMitSound.Add(laut);
        prozent = Beschriftung(laut.Wert + " %", 684, 441, 76, Hell);
        prozent.TextAlign = ContentAlignment.TopRight;
        nurMitSound.Add(prozent);

        nurMitSound.Add(Beschriftung("Bei mir", L, 481, 130, Hell));
        mit = new Regler(f1, Bibliothek.HoechstLaut) { Location = new Point(px(152), px(477)), Size = new Size(px(520), px(30)), BackColor = Grund, Wert = Bibliothek.Mithoeren(), AccessibleName = "Lautstärke bei mir, gilt für alle Sounds" };
        tipp.SetToolTip(mit, "Gilt für alle Sounds");
        Controls.Add(mit);
        nurMitSound.Add(mit);
        mitProzent = Beschriftung(mit.Wert + " %", 684, 481, 76, Hell);
        mitProzent.TextAlign = ContentAlignment.TopRight;
        nurMitSound.Add(mitProzent);
        nurMitSound.Add(Beschriftung("Name", L, 525, 90, Hell));
        nurMitSound.Add(Eingabefeld(name, 112, 520, 648));
        name.MaxLength = 60;
        name.Text = Bibliothek.Text(eintrag, "name");

        status = Beschriftung("", L, 562, 740, Warnung, 10f);
        status.Height = px(42);

        loeschen = Taste("Löschen", Rand, L, 618, 170, 38);
        tipp.SetToolTip(loeschen, "Leert die Taste. Über „Gelöschte …“ lässt sich der Sound wieder zurückholen.");
        verschieben = Taste("Verschieben …", Rand, 200, 618, 160, 38);
        tipp.SetToolTip(verschieben, "Danach am Stream Deck die Taste drücken, auf die der Sound soll. Auch auf einer anderen Seite.");
        loeschen.Visible = verschieben.Visible = belegt;
        abbrechen = Taste("Abbrechen", Rand, 500, 618, 120, 38);
        speichern = Taste("Speichern", Akzent, 630, 618, 130, 38);
        nurMitSound.Add(speichern);
        CancelButton = abbrechen;

        welle.Hinweis = "Noch kein Sound. Oben einen Link einfügen oder eine Datei hierher ziehen.";
        welle.Geaendert += AusschnittGeaendert;
        laut.Geaendert += delegate { prozent.Text = laut.Wert + " %"; };
        mit.Geaendert += delegate { mitProzent.Text = mit.Wert + " %"; if (wiedergabe != null) wiedergabe.Faktor = mit.Wert / 100f; };
        laden.Click += delegate { LinkLaden(); };
        datei.Click += delegate { DateiWaehlen(null); };
        geloeschte.Click += delegate { DateiWaehlen(Bibliothek.Geloeschte()); };
        ladenAus.Click += delegate { if (auftrag != null) auftrag.Abbrechen(); ladenAus.Enabled = false; };
        link.KeyDown += delegate(object o, KeyEventArgs e) { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; LinkLaden(); } };
        name.KeyDown += delegate(object o, KeyEventArgs e) { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; if (speichern.Enabled) SoundSpeichern(); } };
        probe.Click += delegate { if (wiedergabe != null) ProbeStoppen(); else ProbeStarten(); };
        speichern.Click += delegate { SoundSpeichern(); };
        abbrechen.Click += delegate { Close(); };
        loeschen.Click += delegate { SoundLoeschen(); };
        verschieben.Click += delegate { SoundVerschieben(); };
        frageUhr.Tick += delegate { FrageZurueck(); };
        uhr.Tick += delegate { Tick(); };
        DragEnter += delegate(object o, DragEventArgs e) { if (!gesperrt && auftrag == null && Gezogen(e.Data) != null) e.Effect = (e.AllowedEffect & DragDropEffects.Copy) != 0 ? DragDropEffects.Copy : DragDropEffects.Link; };
        DragDrop += delegate(object o, DragEventArgs e)
        {
            string q = Gezogen(e.Data);
            if (q == null) return;
            if (Laden.IstLink(q)) link.Text = q;
            Activate();
            BeginInvoke(new Action(delegate { QuelleLaden(q, false); }));     // der Explorer wartet sonst auf uns
        };

        alterName = name.Text; alteLaut = laut.Wert; altesMit = mit.Wert;
        Zustand();
        if (gesperrt) Melden(fehler, true);
        warten = ThreadPool.RegisterWaitForSingleObject(rufen, delegate { Rufen(Hervorholen); }, null, Timeout.Infinite, false);
        wartenWechsel = ThreadPool.RegisterWaitForSingleObject(wechseln, delegate { Rufen(Wechseln); }, null, Timeout.Infinite, false);
    }

    // ---- Aufbau ----
    Label Beschriftung(string text, int x, int y, int breite, Color farbe, float groesse = 11f)
    {
        Label l = new Label { Text = text, Location = new Point(px(x) - px(3), px(y)), Size = new Size(px(breite) + px(3), px(24)), ForeColor = farbe, UseMnemonic = false, Font = new Font(Font.FontFamily, groesse) };
        Controls.Add(l);
        return l;
    }

    Button Taste(string text, Color farbe, int x, int y, int breite, int hoehe)
    {
        Button b = Knopf(text, farbe, px(breite));
        b.Location = new Point(px(x), px(y)); b.Height = px(hoehe);
        b.FlatAppearance.MouseOverBackColor = ControlPaint.Light(farbe, 0.15f);
        // Gesperrte Knöpfe zeichnet Windows mit kaum lesbarer Schrift.
        b.Paint += delegate(object o, PaintEventArgs e)
        {
            if (b.Enabled) return;
            using (SolidBrush p = new SolidBrush(Flaeche)) e.Graphics.FillRectangle(p, b.ClientRectangle);
            TextRenderer.DrawText(e.Graphics, b.Text, b.Font, b.ClientRectangle, Blass, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        };
        Controls.Add(b);
        return b;
    }

    Panel Eingabefeld(TextBox t, int x, int y, int breite)
    {
        Panel p = new Panel { Location = new Point(px(x), px(y)), Size = new Size(px(breite), px(34)), BackColor = Flaeche };
        t.BorderStyle = BorderStyle.None; t.BackColor = Flaeche; t.ForeColor = Hell; t.Width = p.Width - px(20);
        p.Controls.Add(t);
        p.Click += delegate { t.Focus(); };
        p.EnabledChanged += delegate { t.ForeColor = p.Enabled ? Hell : Matt; };
        Controls.Add(p);
        t.Location = new Point(px(10), (p.Height - t.Height) / 2);      // die Höhe stimmt erst mit der Schrift des Fensters
        return p;
    }

    void Zeitfeld(string text, TextBox t, int x, bool istAnfang)
    {
        nurMitSound.Add(Beschriftung(text, x, 341, 62, Hell));
        Button weniger = Taste("–", Rand, x + 62, 336, 32, 34), mehr = Taste("+", Rand, x + 184, 336, 32, 34);
        nurMitSound.Add(weniger); nurMitSound.Add(mehr);
        nurMitSound.Add(Eingabefeld(t, x + 97, 336, 84));
        t.TextAlign = HorizontalAlignment.Center;
        weniger.TabStop = mehr.TabStop = false;
        tipp.SetToolTip(weniger, "0,1 Sekunden früher"); tipp.SetToolTip(mehr, "0,1 Sekunden später");
        Action<int> schritt = delegate(int zehntel)
        {
            if (aufnahme == null) return;
            double alt = istAnfang ? welle.Anfang : welle.Ende;
            ZeitSetzen(istAnfang, Math.Round(alt * 10 + zehntel) / 10);
        };
        weniger.Click += delegate { schritt(-1); };
        mehr.Click += delegate { schritt(1); };
        t.MouseWheel += delegate(object o, MouseEventArgs e) { schritt(Math.Sign(e.Delta)); };
        t.KeyDown += delegate(object o, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Up || e.KeyCode == Keys.Down) { e.SuppressKeyPress = true; ZeitUebernehmen(t, istAnfang); schritt(e.KeyCode == Keys.Up ? 1 : -1); }
            else if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; ZeitUebernehmen(t, istAnfang); t.SelectAll(); }
        };
        t.Leave += delegate { ZeitUebernehmen(t, istAnfang); };
    }

    void ZeitSetzen(bool istAnfang, double s)
    {
        if (istAnfang) { welle.AnfangSetzen(s); return; }
        double vorher = welle.Anfang;
        welle.EndeSetzen(s);
        if (s > vorher + Speichern.HoechstSekunden && aufnahme.Dauer > vorher + Speichern.HoechstSekunden)
            Melden("Ein Sound darf höchstens 5 Minuten lang sein. Für eine spätere Stelle zuerst den Anfang einstellen.", true);
    }

    void ZeitUebernehmen(TextBox t, bool istAnfang)
    {
        if (aufnahme == null || !t.Modified) return;
        double s;
        if (Zeitangabe.Lesen(t.Text, out s)) ZeitSetzen(istAnfang, s); else FelderZeigen();
        t.Modified = false;
    }

    void FelderZeigen()
    {
        bool da = aufnahme != null;
        anfang.Text = da ? Zeitangabe.Text(welle.Anfang) : ""; ende.Text = da ? Zeitangabe.Text(welle.Ende) : "";
        anfang.Modified = ende.Modified = false;
        laenge.Text = da ? "Länge: " + Zeitangabe.Text(welle.Ende - welle.Anfang) + (welle.Ende - welle.Anfang < 60 ? " Sekunden" : " Minuten") : "";
    }

    void AusschnittGeaendert()
    {
        ProbeStoppen();
        stillBestaetigt = false;
        Melden("", false);
        FelderZeigen();
    }

    // ---- Fenster ----
    protected override bool ShowWithoutActivation { get { return Leise; } }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        if (!Leise) { NachVorne(); Nachfassen(link); }
        if (gesperrt) return;
        if (belegt)
        {
            string p = Bibliothek.Pfad(Bibliothek.Text(eintrag, "datei"));
            if (p != null) QuelleLaden(p, true);
            else Melden("Die gespeicherte Sounddatei fehlt. Du kannst einen neuen Sound laden oder die Taste mit „Löschen“ leeren.", true);
            return;
        }
        string t = "";
        try { t = Ablage().Trim(); } catch (System.Runtime.InteropServices.ExternalException) { }
        if (t.Length < 2000 && Laden.IstLink(t))
        {
            link.Text = t; link.SelectAll();
            Melden("Der Link kommt aus deiner Zwischenablage. Zum Übernehmen auf „Laden“ klicken.", false);
        }
    }

    void Hervorholen()
    {
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        if (!Leise) { NachVorne(); Nachfassen(this); }
    }

    // Würde beim Schließen etwas verloren gehen? Das Öffnen des schon gespeicherten Sounds zählt nicht.
    bool Ungespeichert()
    {
        if (waehlt || link.Modified || anfang.Modified || ende.Modified) return true;
        if (auftrag != null && !oeffnetNur) return true;
        if (aufnahme == null) return false;
        return !aufnahme.Vorhanden || welle.Anfang > 0 || welle.Ende < Math.Min(aufnahme.Dauer, Speichern.HoechstSekunden) || name.Text != alterName || laut.Wert != alteLaut || mit.Wert != altesMit;
    }

    // Eine andere Taste möchte das Fenster haben.
    internal void Wechseln()
    {
        if (schreibt) return;                                // schließt sich nach dem Speichern von selbst
        if (!Ungespeichert()) { Close(); return; }
        Hervorholen();
        abgelehnt = auftrag != null;                         // nach dem Laden noch einmal zeigen
        GehoertMelden();
    }

    void GehoertMelden()
    {
        Melden("Dieses Fenster gehört zur Taste in " + wo + " und ist noch nicht gespeichert. Erst speichern oder abbrechen, dann die andere Taste noch einmal drücken.", true);
    }

    protected override void OnMouseWheel(MouseEventArgs e)
    {
        base.OnMouseWheel(e);
        Point p = welle.PointToClient(PointToScreen(e.Location));
        if (welle.ClientRectangle.Contains(p)) welle.Rad(p.X, e.Delta);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (schreibt && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; return; }   // dauert höchstens Sekunden
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        warten.Unregister(null); wartenWechsel.Unregister(null);
        uhr.Stop(); frageUhr.Stop();
        ProbeStoppen();
        if (auftrag != null) auftrag.Abbrechen();
        Hide();
        if (faden != null) faden.Join(5000);
        if (aufnahme != null) aufnahme.Dispose();
        Temp.Weg(temp);
        base.OnFormClosed(e);
    }

    void Melden(string text, bool warnung) { status.ForeColor = warnung ? Warnung : Matt; status.Text = text; }

    void Zustand()
    {
        bool frei = !gesperrt && auftrag == null, mit = frei && aufnahme != null;
        foreach (Control c in nurMitSound)
        {
            // Gesperrte Beschriftungen zeichnet Windows mit hässlichem Schatten, deshalb nur blasser.
            if (!(c is Label)) c.Enabled = mit;
            else { if (c.Tag == null) c.Tag = c.ForeColor; c.ForeColor = mit ? (Color)c.Tag : Blass; }
        }
        link.Parent.Enabled = laden.Enabled = datei.Enabled = geloeschte.Enabled = loeschen.Enabled = frei;
        verschieben.Enabled = !gesperrt && !schreibt && (frei || oeffnetNur);     // dafür muss der Sound nicht erst geöffnet sein
        abbrechen.Enabled = !schreibt;
        rad.Visible = aufnahme != null && !welle.Laedt;
        FelderZeigen();
        if (auftrag != null) uhr.Start();
    }

    void Tick()
    {
        if (welle.Laedt) { welle.Invalidate(); return; }
        if (wiedergabe != null)
        {
            long p = wiedergabe.Position();
            if (p < 0) { ProbeStoppen(); return; }
            welle.Strich = Math.Min(welle.Ende, probeAnfang + p / (double)Aufnahme.Rate);
            welle.Invalidate();
            return;
        }
        uhr.Stop();
    }

    // ---- Laden ----
    static string Gezogen(IDataObject d)
    {
        string[] dateien = d.GetDataPresent(DataFormats.FileDrop) ? d.GetData(DataFormats.FileDrop) as string[] : null;
        if (dateien != null && dateien.Length > 0 && !dateien[0].EndsWith(".url", StringComparison.OrdinalIgnoreCase)) return dateien[0];
        string t = d.GetDataPresent(DataFormats.UnicodeText) ? d.GetData(DataFormats.UnicodeText) as string : null;
        return t != null && Laden.IstLink(t.Trim()) ? t.Trim() : null;
    }

    void LinkLaden()
    {
        string t = link.Text.Trim();
        if (t == "") { Melden("Bitte zuerst oben einen Link einfügen.", true); link.Focus(); return; }
        if (!Laden.IstLink(t) && Regex.IsMatch(t, @"\A(www\.|m\.|vm\.)?[a-z0-9-]+\.[a-z]{2,6}/\S+\z", RegexOptions.IgnoreCase)) link.Text = t = "https://" + t;
        if (!Laden.IstLink(t) && !File.Exists(t.Trim('"'))) { Melden("Das ist kein Link. Er muss mit http:// oder https:// beginnen.", true); link.Focus(); return; }
        QuelleLaden(t, false);
    }

    // ordner: der mit den gelöschten Sounds, sonst null
    void DateiWaehlen(string ordner)
    {
        using (OpenFileDialog d = new OpenFileDialog
        {
            Title = ordner == null ? "Sound oder Video wählen" : "Gelöschten Sound zurückholen",
            InitialDirectory = ordner ?? "",
            Filter = ordner != null ? "Gelöschte Sounds|*.wav" : "Sounds und Videos|*.mp3;*.mp4;*.m4a;*.wav;*.ogg;*.opus;*.flac;*.aac;*.wma;*.mkv;*.webm;*.mov;*.avi;*.wmv;*.m4v;*.mpg;*.mpeg;*.3gp;*.aif;*.aiff|Alle Dateien|*.*"
        })
        {
            waehlt = true;
            try { if (d.ShowDialog(this) != DialogResult.OK) return; }
            finally { waehlt = false; }
            QuelleLaden(d.FileName, false);
        }
    }

    internal void QuelleLaden(string quelle, bool vorhanden)
    {
        if (auftrag != null || gesperrt) return;
        ProbeStoppen(); FrageZurueck();
        Melden("", false);
        Auftrag meiner = null;
        oeffnetNur = vorhanden;
        meiner = auftrag = new Auftrag(delegate(string text, double anteil)
        {
            Rufen(delegate { if (auftrag == meiner && !meiner.Aus) { welle.Hinweis = text; welle.Anteil = anteil; } });
        });
        welle.Laedt = true; welle.Hinweis = vorhanden ? "Öffnet den Sound …" : "Einen Moment …"; welle.Anteil = -1;
        ladenAus.Enabled = ladenAus.Visible = true;
        faden = new Thread(delegate()
        {
            Aufnahme neu = null;
            string fehler = null;
            try { neu = Laden.Holen(quelle, temp, meiner); }
            catch (Abgebrochen) { }
            catch (Exception f) { fehler = Fehlertext.Von(f); }
            Rufen(delegate { Geladen(neu, fehler, vorhanden); });
        }) { IsBackground = true };
        faden.Start();
        Zustand();
    }

    void Geladen(Aufnahme neu, string fehler, bool vorhanden)
    {
        bool abgebrochen = auftrag.Aus;
        auftrag = null;
        welle.Laedt = ladenAus.Visible = false;
        if (neu != null && !abgebrochen)
        {
            if (aufnahme != null) aufnahme.Dispose();
            aufnahme = neu;
            neu.Vorhanden = vorhanden;
            if (vorhanden) neu.Quelle = Bibliothek.Text(eintrag, "quelle");
            else if (neu.Gespeichert) { name.Text = neu.Titel; lautVorher = lautVorher ?? laut.Wert; laut.Wert = neu.Laut; }
            else { name.Text = Laden.KurzerName(neu.Titel); laut.Wert = lautVorher ?? laut.Wert; lautVorher = null; }
            welle.Aufnahme = neu;
            stillBestaetigt = false;
            if (neu.Gespeichert && !vorhanden) Melden((neu.Vorschau != null ? "Zurückgeholt, das Bild ist auch dabei." : "Zurückgeholt. Ein Bild gibt es dazu nicht.") + " Zum Übernehmen auf „Speichern“ klicken.", false);
            else if (neu.Dauer > 30 && !vorhanden) Melden("Ausgewählt sind die ersten 10 Sekunden. Klick in das Bild, um eine andere Stelle zu nehmen.", false);
            if (abgelehnt) GehoertMelden();
        }
        else
        {
            if (neu != null) neu.Dispose();
            if (aufnahme == null) welle.Hinweis = "Noch kein Sound. Oben einen Link einfügen oder eine Datei hierher ziehen.";
            Melden(abgebrochen ? "Laden abgebrochen." : fehler, !abgebrochen);
        }
        abgelehnt = false;
        welle.Invalidate();
        Zustand();
        if (aufnahme != null && !Leise) probe.Focus();
    }

    // ---- Probehören, immer auf dem Standardgerät ----
    void ProbeStarten()
    {
        ProbeStoppen();
        if (aufnahme == null) return;
        try
        {
            int geraet = Ton.Probe();
            long von = (long)Math.Round(welle.Anfang * Aufnahme.Rate), bis = Math.Min(aufnahme.Anzahl, (long)Math.Round(welle.Ende * Aufnahme.Rate));
            bool still;
            double v = Pegel.Messen(aufnahme, von, bis, out still);
            Melden(still ? "In diesem Ausschnitt ist fast nichts zu hören." : "", still);
            leser = new AusschnittLeser(aufnahme, von, bis, v);
            Wiedergabe w = new Wiedergabe(leser.Lesen, Aufnahme.Rate, 2, delegate { }) { Faktor = mit.Wert / 100f };
            w.Starten(geraet);
            wiedergabe = w;
            probeAnfang = welle.Anfang;
            probe.Text = "■  Stopp";
            uhr.Start();
        }
        catch (Exception f)
        {
            if (leser != null) { leser.Dispose(); leser = null; }
            Melden(Fehlertext.Von(f), true);
        }
    }

    void ProbeStoppen()
    {
        if (wiedergabe == null) return;
        wiedergabe.Stoppen();
        wiedergabe = null;
        leser.Dispose(); leser = null;
        welle.Strich = -1;
        welle.Invalidate();
        probe.Text = "▶  Probehören";
    }

    // ---- Speichern und Löschen ----
    internal void SoundSpeichern()
    {
        if (aufnahme == null || auftrag != null) return;
        ProbeStoppen();
        ZeitUebernehmen(anfang, true); ZeitUebernehmen(ende, false);
        string titel = Regex.Replace(name.Text, @"[\p{C}-[\p{Cs}\p{Cf}]]|\s+", " ").Trim();
        if (titel == "") titel = "Sound";
        int l = laut.Wert, m = mit.Wert;
        double von = welle.Anfang, bis = welle.Ende;
        Aufnahme a = aufnahme;
        bool nurAngaben = a.Vorhanden && von == 0 && bis >= a.Dauer;
        if (!nurAngaben && !stillBestaetigt)
        {
            bool still;
            try { Pegel.Messen(a, (long)(von * Aufnahme.Rate), (long)(bis * Aufnahme.Rate), out still); }
            catch (IOException f) { Melden(Fehlertext.Von(f), true); return; }
            if (still)
            {
                stillBestaetigt = true;
                Melden("In diesem Ausschnitt ist fast nichts zu hören. Wenn das so sein soll, noch einmal auf „Speichern“ klicken.", true);
                return;
            }
        }
        Melden("Speichert …", false);
        Auftrag meiner = auftrag = new Auftrag(delegate { });
        schreibt = true;
        faden = new Thread(delegate()
        {
            string fehler = null;
            bool still;
            // Der Sound zuletzt: Danach darf nichts mehr scheitern, sein Bild in „Gelöscht“ ist dann weggeräumt.
            try { if (m != altesMit) Bibliothek.MithoerenSetzen(m); if (nurAngaben) Speichern.NurAngaben(platz, titel, l); else Speichern.Neu(platz, a, von, bis, titel, l, meiner, out still); }
            catch (Exception f) { fehler = Fehlertext.Von(f); }
            Rufen(delegate
            {
                auftrag = null; schreibt = false;
                if (fehler == null) { Close(); return; }
                Melden("Speichern hat nicht geklappt. " + fehler, true);
                Zustand();
            });
        }) { IsBackground = true };
        faden.SetApartmentState(ApartmentState.STA);            // der Papierkorb gehört zur Windows-Oberfläche
        faden.Start();
        Zustand();
    }

    void FrageZurueck()
    {
        frageUhr.Stop();
        loeschen.Text = "Löschen"; loeschen.BackColor = Rand; loeschen.FlatAppearance.MouseOverBackColor = ControlPaint.Light(Rand, 0.15f);
    }

    // Das Ziel wählt der Nutzer am Deck, auch auf einer anderen Seite. Das übernimmt das Plugin.
    internal void SoundVerschieben()
    {
        FrageZurueck();
        if (Ungespeichert()) { Melden("Hier ist noch etwas nicht gespeichert. Erst „Speichern“ oder „Abbrechen“, dann noch einmal halten und verschieben.", true); return; }
        Verschieben = true;
        Close();
    }

    internal void SoundLoeschen()
    {
        if (!frageUhr.Enabled)
        {
            loeschen.Text = "Wirklich löschen?"; loeschen.BackColor = Rot; loeschen.FlatAppearance.MouseOverBackColor = ControlPaint.Light(Rot, 0.15f);
            frageUhr.Start();
            return;
        }
        FrageZurueck();
        ProbeStoppen();
        try { Bibliothek.Loeschen(platz); Close(); }
        catch (Exception f) { Melden("Löschen hat nicht geklappt. " + Fehlertext.Von(f), true); }
    }
}
