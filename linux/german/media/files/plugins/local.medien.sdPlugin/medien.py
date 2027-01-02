#!/usr/bin/env python3
"""Helfer des Plugins local.medien unter Linux: liest über MPRIS (D-Bus), was gerade läuft, und steuert es.

Spricht JSON, je Zeile ein Objekt, Ende sobald stdin schließt. Titel und Interpreten gehen nur an das Plugin.
  heraus: {"typ":"stand",...}, {"typ":"bild","id","daten","farbe","kacheln":[15]}, {"typ":"antwort","nr","ok","grund"}
  herein: {"nr":1,"cmd":"play|vor|zurueck|spulen","id":3,"ms":10000}   (id = Quelle aus "stand", 0 = keine)
Testschalter: --nur "Titel A|Titel B" beachtet ausschließlich diese Titel und meldet Medientasten nur.
"""
import base64, colorsys, hashlib, io, json, os, re, sys, threading, time, urllib.parse, urllib.request

from gi.repository import Gio, GLib
from PIL import Image

WECHSEL_MS = 1500        # Songwechsel meldet kurz "Pause": erst danach zu einer anderen Quelle wechseln
SPUL_PRUEFUNG_MS = 2500  # so lange darf ein Programm brauchen, um die neue Position zu melden
BILD_WARTEN_S = 0.4      # so lange auf das Cover warten, bevor der neue Titel ohne Bild gemeldet wird
BILD_GRENZE = 20 * 1024 * 1024
KANTE, SPALTEN, ZEILEN, STEG = 144, 5, 3, 40
VORSILBE = "org.mpris.MediaPlayer2."
PFAD = "/org/mpris/MediaPlayer2"
SPIELER = "org.mpris.MediaPlayer2.Player"
AUSGEBLENDET = ("plasma-browser-integration", "playerctld")  # beide melden nur doppelt, was ein anderer schon meldet

nur = sys.argv[2].split("|") if len(sys.argv) == 3 and sys.argv[1] == "--nur" else None
ausgabe = threading.Lock()
schloss = threading.RLock()
wecker = threading.Event()


def jetzt():
    return time.time() * 1000


def schreiben(**o):
    with ausgabe:
        try:
            sys.stdout.write(json.dumps(o) + "\n")
            sys.stdout.flush()
        except OSError:
            os._exit(0)  # Das Plugin ist weg.


def app_name(bus_name):
    """Kennung, wie BROWSER in plugin.js sie erwartet: google-chrome -> chrome, microsoft-edge -> msedge."""
    app = bus_name[len(VORSILBE):]
    return re.sub(r"^microsoft-edge", "msedge", re.sub(r"^(google|ungoogled)-", "", app))


# ---- Bilder ----

def jpeg(bild):
    b = io.BytesIO()
    bild.save(b, "JPEG", quality=80)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


def hauptfarbe(bild):
    """Der Farbton, der das Bild prägt. Kräftige Punkte zählen mehr, ohne Farbe im Bild der Durchschnitt."""
    toene = 24
    faecher = [[0.0] * 4 for _ in range(toene)]
    summe, n, bunt = [0, 0, 0], 0, 0.0
    punkte = bild.load()
    for y in range(1, bild.height, 3):
        for x in range(1, bild.width, 3):
            p = punkte[x, y]
            n += 1
            for i in range(3):
                summe[i] += p[i]
            kraft = (max(p) - min(p)) / 255
            if kraft < 0.12:
                continue
            bunt += kraft
            f = faecher[int(colorsys.rgb_to_hsv(*p)[0] * toene) % toene]
            for i in range(3):
                f[i] += p[i] * kraft
            f[3] += kraft
    if bunt / n >= 0.02:
        # Nachbartöne mitzählen, damit ein Ton auf der Grenze nicht halbiert wird.
        def mit(t, k):
            return sum(faecher[(t + d) % toene][k] for d in (-1, 0, 1))
        bester = max(range(toene), key=lambda t: mit(t, 3))
        summe, n = [mit(bester, i) for i in range(3)], mit(bester, 3)
    return "#%02x%02x%02x" % tuple(min(255, int(s / n)) for s in summe)


def kacheln(bild):
    """Ein Bild über alle 5 x 3 Tasten. Was hinter den Stegen läge, fällt weg, damit Linien gerade durchlaufen."""
    breit, hoch = SPALTEN * KANTE + (SPALTEN - 1) * STEG, ZEILEN * KANTE + (ZEILEN - 1) * STEG
    b, h = bild.size
    if abs(b / h - 4 / 3) < 0.02:  # YouTube-Vorschaubilder in 4:3 haben oben und unten schwarze Balken
        h = b * 9 / 16 * 0.97
    f = min(b / breit, h / hoch)
    links, oben = (bild.width - breit * f) / 2, (bild.height - hoch * f) / 2
    gross = bild.resize((breit, hoch), Image.BICUBIC, box=(links, oben, links + breit * f, oben + hoch * f))
    return [jpeg(gross.crop((x, y, x + KANTE, y + KANTE)))
            for y in range(0, hoch, KANTE + STEG) for x in range(0, breit, KANTE + STEG)]


def bild_bauen(url):
    """Lädt ein Cover und baut die fertige Meldung für das Plugin."""
    teile = urllib.parse.urlsplit(url)
    if teile.scheme == "file":
        with open(urllib.request.url2pathname(teile.path), "rb") as f:
            roh = f.read(BILD_GRENZE + 1)
    elif teile.scheme == "https":
        url = url.replace("https://open.spotify.com/image/", "https://i.scdn.co/image/")
        with urllib.request.urlopen(url, timeout=5) as f:
            roh = f.read(BILD_GRENZE + 1)
    else:
        raise ValueError("Bildadresse")
    if len(roh) > BILD_GRENZE:
        raise ValueError("Bild zu groß")
    bild = Image.open(io.BytesIO(roh))
    if bild.mode != "RGB":
        rgba = bild.convert("RGBA")
        bild = Image.new("RGB", bild.size, "black")
        bild.paste(rgba, mask=rgba.getchannel("A"))
    k = min(bild.size)
    x, y = (bild.width - k) // 2, (bild.height - k) // 2
    klein = bild.resize((KANTE, KANTE), Image.BICUBIC, box=(x, y, x + k, y + k))
    return {"typ": "bild", "id": hashlib.md5(roh).hexdigest()[:16], "daten": jpeg(klein), "farbe": hauptfarbe(klein), "kacheln": kacheln(bild)}


# ---- Quellen ----

class Quelle:
    def __init__(self, nr, name):
        self.id, self.name, self.app = nr, name, app_name(name)
        self.da = True
        self.spielt = self.kann_vor = self.kann_zurueck = self.kann_spulen = False
        self.erlaubt = nur is None
        self.spielt_seit = 0    # Reihenfolge des Startens
        self.spielte_bis = 0    # Zeitpunkt des Anhaltens
        self.rate = 1.0
        self.titel = self.interpret = self.track = ""
        self.dauer = 0
        self.roh = None         # zuletzt gemeldete Position, unverändert
        self.pos, self.zeit = 0, 0
        self.url, self.paket, self.versuche, self.laedt = "", None, 0, None
        self.naechster_versuch = 0
        self.spul_ziel = self.spul_zeit = self.spul_nr = 0

    def position(self):
        p = self.pos + (max(0, jetzt() - self.zeit) * self.rate if self.spielt else 0)
        return min(p, self.dauer) if self.dauer else p

    def lesen(self):
        werte = bus.call_sync(self.name, PFAD, "org.freedesktop.DBus.Properties", "GetAll", GLib.Variant("(s)", (SPIELER,)),
                              None, 0, 1000, None).unpack()[0]
        with schloss:
            self._uebernehmen(werte)

    def _uebernehmen(self, w):
        global letzter_start
        m = w.get("Metadata") or {}
        erste = lambda x: ", ".join(map(str, x)) if isinstance(x, (list, tuple)) else str(x or "")
        titel, track = str(m.get("xesam:title") or ""), str(m.get("mpris:trackid") or "")
        neuer = (titel, track) != (self.titel, self.track)
        self.titel, self.track = titel, track
        self.interpret = erste(m.get("xesam:artist")).strip() or erste(m.get("xesam:albumArtist"))
        dauer = float(m.get("mpris:length") or 0) / 1000
        self.dauer = 0 if dauer > 7 * 24 * 3600 * 1000 or dauer < 0 else dauer  # Livestreams melden zum Teil eine unendliche Länge
        vorher = self.position()
        spielt = w.get("PlaybackStatus") == "Playing"
        if spielt and not self.spielt and jetzt() - self.spielte_bis > WECHSEL_MS:
            letzter_start += 1
            self.spielt_seit = letzter_start
        if not spielt and self.spielt:
            self.spielte_bis = jetzt()
        lief = self.spielt
        self.spielt = spielt
        self.rate = float(w.get("Rate") or 1)
        steuern = w.get("CanControl", True)
        self.kann_vor = bool(steuern and w.get("CanGoNext"))
        self.kann_zurueck = bool(steuern and w.get("CanGoPrevious"))
        self.kann_spulen = bool(steuern and w.get("CanSeek"))
        roh = max(0, float(w.get("Position") or 0) / 1000)
        # Manche Programme (früher Spotify) melden stur dieselbe Position, dann selbst weiterzählen.
        steht = roh == self.roh and lief and not neuer
        self.roh = roh
        neu = vorher if steht else roh
        # Kleine Abweichungen nicht melden, das Plugin rechnet selbst weiter.
        if neuer or lief != spielt or abs(neu - self.position()) > 700:
            self.pos, self.zeit = neu, jetzt()
        url = str(m.get("mpris:artUrl") or "")
        if url != self.url or neuer:
            if url != self.url:
                self.paket = None
            self.url, self.versuche, self.naechster_versuch = url, 0, 0
        self.erlaubt = nur is None or titel in nur

    def gesprungen(self, ms):
        with schloss:
            self.roh = self.pos = max(0, ms)
            self.zeit = jetzt()

    def cover_laden(self):
        """Lädt im Hintergrund, damit ein langsamer Server nie Titel oder Tasten aufhält. Bis zu 4 Versuche."""
        if self.paket or not self.url or self.versuche >= 4 or jetzt() < self.naechster_versuch:
            return
        if self.laedt and self.laedt[0] == self.url and self.laedt[1].is_alive():
            return
        self.versuche += 1
        url = self.url

        def lauf():
            try:
                paket = bild_bauen(url)
            except Exception:
                paket = None
            with schloss:
                if self.url == url:
                    self.paket = paket
                    self.naechster_versuch = jetzt() + 700
            wecker.set()
        faden = threading.Thread(target=lauf, daemon=True)
        self.laedt = (url, faden)
        faden.start()
        faden.join(BILD_WARTEN_S)


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
quellen = {}      # Busname -> Quelle, auch beendete, damit die Nummer gleich bleibt
gewaehlt = None
letzter_start = 0
letzter_stand = None
letztes_bild = ""


def liste_lesen():
    namen = [n for n in bus.call_sync("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "ListNames", None, None, 0, 3000, None).unpack()[0]
             if n.startswith(VORSILBE) and not n[len(VORSILBE):].startswith(AUSGEBLENDET)]
    with schloss:
        for n in namen:
            if n not in quellen:
                quellen[n] = Quelle(len(quellen) + 1, n)
        for n, q in quellen.items():
            q.da = n in namen
            if not q.da:
                q.spielt = False


def aktualisieren():
    global gewaehlt, letztes_bild
    liste_lesen()
    pause = 5.0
    for q in [q for q in quellen.values() if q.da]:
        try:
            q.lesen()
        except GLib.Error:
            q.spielt = False  # reagiert gerade nicht
            pause = 1.0
    erlaubt = [q for q in quellen.values() if q.da and q.erlaubt]
    laufend = max((q for q in erlaubt if q.spielt), key=lambda q: q.spielt_seit, default=None)
    bisher = gewaehlt if gewaehlt in erlaubt else None
    if not laufend:
        wahl = bisher or (erlaubt[0] if erlaubt else None)
    elif bisher and not bisher.spielt and laufend.spielt_seit < bisher.spielt_seit and jetzt() - bisher.spielte_bis < WECHSEL_MS:
        wahl = bisher
        pause = (WECHSEL_MS - (jetzt() - bisher.spielte_bis)) / 1000 + 0.02
    else:
        wahl = laufend
    gewaehlt = wahl
    if not wahl:
        melden({"typ": "stand", "id": 0})
        return pause
    wahl.cover_laden()
    with schloss:
        if wahl.url and not wahl.paket and wahl.versuche < 4:
            pause = min(pause, 0.75)
        if wahl.spielt:
            pause = min(pause, 2.0)  # nicht jedes Programm meldet Sprünge
        paket = wahl.paket
        if paket and paket["id"] != letztes_bild:
            letztes_bild = paket["id"]
            schreiben(**paket)
        melden({"typ": "stand", "id": wahl.id, "app": wahl.app, "titel": wahl.titel, "interpret": wahl.interpret, "spielt": wahl.spielt,
                "pos": round(wahl.pos), "dauer": round(wahl.dauer), "zeit": round(wahl.zeit), "rate": wahl.rate,
                "kannSpulen": wahl.kann_spulen and wahl.dauer > 0, "kannVor": wahl.kann_vor, "kannZurueck": wahl.kann_zurueck,
                "bild": paket["id"] if paket else ""})
    return max(0.02, pause)


def melden(stand):
    global letzter_stand
    if stand != letzter_stand:
        letzter_stand = stand
        schreiben(**stand)


def schleife():
    while True:
        pause = 5.0
        try:
            pause = aktualisieren()
        except Exception as e:
            schreiben(typ="fehler", grund=type(e).__name__)
        wecker.wait(pause)
        time.sleep(0.03)  # Meldungen kommen im Schwall, einmal lesen genügt
        wecker.clear()


# ---- Steuern ----

def rufe(q, methode, werte=None):
    bus.call_sync(q.name, PFAD, SPIELER, methode, werte, None, 0, 3000, None)


def medientaste(cmd):
    if nur is not None:
        return schreiben(typ="taste", cmd=cmd)
    name = {"play": "playpausemedia", "vor": "nextmedia", "zurueck": "previousmedia"}[cmd]
    bus.call_sync("org.kde.kglobalaccel", "/component/mediacontrol", "org.kde.kglobalaccel.Component", "invokeShortcut",
                  GLib.Variant("(s)", (name,)), None, 0, 3000, None)


def ausfuehren(cmd, nr, ms):
    """Liefert None bei Erfolg, sonst den Grund."""
    if nr == 0:
        if cmd not in ("play", "vor", "zurueck"):
            return "keine Quelle"
        return medientaste(cmd)
    q = next((q for q in list(quellen.values()) if q.id == nr and q.da and q.erlaubt), None)
    if not q:
        return "Quelle ist weg"
    if cmd == "play":
        rufe(q, "PlayPause")
    elif cmd == "vor":
        if not q.kann_vor:
            return "kein Weiter"
        rufe(q, "Next")
    elif cmd == "zurueck":
        if not q.kann_zurueck:
            return "kein Zurück"
        rufe(q, "Previous")
    elif cmd == "spulen":
        return spulen(q, ms)
    else:
        return "unbekannter Befehl"
    wecker.set()


def spulen(q, ms):
    with schloss:
        pos = q.position()
        if not q.kann_spulen or q.dauer <= 0:
            return "kann nicht spulen"
        # Schnelle Folgedrücke bauen auf dem letzten Ziel auf, auch wenn das Programm es noch nicht gemeldet hat.
        if q.spul_zeit and jetzt() - q.spul_zeit < SPUL_PRUEFUNG_MS:
            pos = q.spul_ziel + ((jetzt() - q.spul_zeit) * q.rate if q.spielt else 0)
        ziel = max(0, min(pos + ms, max(0, q.dauer - 1000)))
        if ms > 0 and ziel <= pos:
            return "schon am Ende"
        q.spul_ziel, q.spul_zeit = ziel, jetzt()
        q.spul_nr += 1
        meine, titel, track, start = q.spul_nr, q.titel, q.track, jetzt()
    ok = True
    try:
        if GLib.Variant.is_object_path(track) and not track.endswith("/NoTrack"):
            rufe(q, "SetPosition", GLib.Variant("(ox)", (track, int(ziel * 1000))))
        else:
            rufe(q, "Seek", GLib.Variant("(x)", (int((ziel - pos) * 1000),)))
    except GLib.Error:
        ok = False
    # Angenommen heißt noch nicht gesprungen. Deshalb die gemeldete Position prüfen.
    while ok and jetzt() - start < SPUL_PRUEFUNG_MS:
        if meine != q.spul_nr or titel != q.titel:
            return None  # von einem neueren Sprung oder Titel überholt
        try:
            q.lesen()
        except GLib.Error:
            pass
        soll = ziel + ((jetzt() - start) * q.rate if q.spielt else 0)
        if abs(q.position() - soll) < 3000:
            with schloss:
                if meine == q.spul_nr:
                    q.spul_zeit = 0
            wecker.set()
            return None
        time.sleep(0.06)
    with schloss:
        if meine == q.spul_nr:
            q.spul_zeit = 0
    return "Position unverändert" if ok else "abgelehnt"


def befehl(zeile):
    nr = 0
    try:
        b = json.loads(zeile)
        nr = b.get("nr", 0)
        grund = ausfuehren(b.get("cmd"), int(b.get("id") or 0), float(b.get("ms") or 0))
    except Exception as e:
        grund = type(e).__name__
    schreiben(typ="antwort", nr=nr, ok=grund is None, grund=grund)


# ---- Start ----

def signal_spieler(_bus, absender, _pfad, _art, name, werte):
    if name == "Seeked":
        # Der Absender ist die Verbindungsnummer (":1.42"), nicht der Busname.
        for q in [q for q in list(quellen.values()) if q.da]:
            try:
                if bus.call_sync("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "GetNameOwner",
                                 GLib.Variant("(s)", (q.name,)), None, 0, 500, None).unpack()[0] == absender:
                    q.gesprungen(werte.unpack()[0] / 1000)
            except GLib.Error:
                pass
    wecker.set()


def main():
    bus.signal_subscribe(None, "org.freedesktop.DBus.Properties", "PropertiesChanged", PFAD, None, 0, signal_spieler)
    bus.signal_subscribe(None, SPIELER, "Seeked", PFAD, None, 0, signal_spieler)
    bus.signal_subscribe("org.freedesktop.DBus", "org.freedesktop.DBus", "NameOwnerChanged", "/org/freedesktop/DBus",
                         "org.mpris.MediaPlayer2", Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE, lambda *_: wecker.set())
    threading.Thread(target=GLib.MainLoop().run, daemon=True).start()
    threading.Thread(target=schleife, daemon=True).start()
    for zeile in sys.stdin:
        threading.Thread(target=befehl, args=(zeile,), daemon=True).start()
    os._exit(0)


main()
