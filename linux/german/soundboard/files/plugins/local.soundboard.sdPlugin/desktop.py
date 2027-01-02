"""Gemeinsames für die Stream-Deck-Helfer unter KDE Plasma (Wayland), ohne Zusatzpakete.

- Fenster:   aktives_fenster(), fenster(), aktivieren(id)           über ein kurzes KWin-Skript
- Ablage:    lesen(primaer=False), kopieren({mime: bytes})           über ext_data_control_v1
- Tasten:    tasten("ctrl", "v")                                     über /dev/uinput
- Eingaben:  Ruhe().ms()  Millisekunden seit der letzten Eingabe     über ext_idle_notify_v1
"""
import fcntl, json, os, select, signal, socket, struct, tempfile, threading, time

TEXT = ("text/plain;charset=utf-8", "UTF8_STRING", "text/plain", "STRING", "TEXT")
GRENZE = 64 * 1024 * 1024


# ---- Wayland: nur das Nötigste vom Protokoll ----

def _text(s):
    b = s.encode() + b"\0"
    return struct.pack("=I", len(b)) + b + b"\0" * (-len(b) % 4)


def _lies_text(b, pos=0):
    n = struct.unpack_from("=I", b, pos)[0]
    return b[pos + 4:pos + 4 + n - 1].decode("utf8", "replace"), pos + 4 + n + (-n % 4)


class Wayland:
    def __init__(self):
        name = os.environ.get("WAYLAND_DISPLAY", "wayland-0")
        self.s = socket.socket(socket.AF_UNIX)
        self.s.connect(name if name.startswith("/") else os.path.join(os.environ["XDG_RUNTIME_DIR"], name))
        self.puffer, self.fds, self.naechste, self.empfaenger = b"", [], 2, {1: self._display}
        self.global_ = {}
        reg = self.neu(self._registry)
        self.sende(1, 1, struct.pack("=I", reg))
        self.registry = reg
        self.runde()

    def neu(self, empfaenger=None):
        n = self.naechste
        self.naechste += 1
        self.empfaenger[n] = empfaenger
        return n

    def sende(self, objekt, op, daten=b"", fds=()):
        kopf = struct.pack("=IHH", objekt, op, 8 + len(daten))
        if fds:
            socket.send_fds(self.s, [kopf + daten], list(fds))
        else:
            self.s.sendall(kopf + daten)

    def _display(self, op, b):
        if op == 0:
            raise ConnectionError("Wayland: " + _lies_text(b, 8)[0])

    def _registry(self, op, b):
        if op == 0:
            name = struct.unpack_from("=I", b)[0]
            art, pos = _lies_text(b, 4)
            self.global_.setdefault(art, (name, struct.unpack_from("=I", b, pos)[0]))

    def binde(self, art, version, empfaenger=None):
        name, hoechste = self.global_[art]
        n = self.neu(empfaenger)
        self.sende(self.registry, 0, struct.pack("=I", name) + _text(art) + struct.pack("=II", min(version, hoechste), n))
        return n

    def lies(self, wartezeit=None):
        """Wartet höchstens so viele Sekunden auf Nachrichten und verteilt sie."""
        if not select.select([self.s], [], [], wartezeit)[0]:
            return False
        daten, fds, _, _ = socket.recv_fds(self.s, 65536, 16)
        if not daten:
            raise ConnectionError("Wayland beendet")
        self.fds += fds
        self.puffer += daten
        while len(self.puffer) >= 8:
            objekt, op, laenge = struct.unpack_from("=IHH", self.puffer)
            if len(self.puffer) < laenge:
                break
            b, self.puffer = self.puffer[8:laenge], self.puffer[laenge:]
            if f := self.empfaenger.get(objekt):
                f(op, b)
        return True

    def runde(self):
        fertig = []
        cb = self.neu(lambda op, b: fertig.append(1))
        self.sende(1, 0, struct.pack("=I", cb))
        ende = time.monotonic() + 5
        while not fertig:
            if time.monotonic() > ende:
                raise TimeoutError("Wayland antwortet nicht")
            self.lies(1)

    def zu(self):
        self.s.close()


class _Ablage(Wayland):
    def __init__(self):
        super().__init__()
        self.angebote, self.wahl, self.primaer = {}, None, None
        sitz = self.binde("wl_seat", 1)
        self.manager = self.binde("ext_data_control_manager_v1", 1)
        self.geraet = self.neu(self._geraet)
        self.sende(self.manager, 1, struct.pack("=II", self.geraet, sitz))
        self.runde()

    def _geraet(self, op, b):
        wert = struct.unpack_from("=I", b)[0] if b else 0
        if op == 0:
            mimes = self.angebote[wert] = []
            self.empfaenger[wert] = lambda o, d: mimes.append(_lies_text(d)[0]) if o == 0 else None
        elif op == 1:
            self.wahl = wert
        elif op == 3:
            self.primaer = wert

    def hole(self, angebot, mime, sekunden=3):
        r, w = os.pipe()
        self.sende(angebot, 0, _text(mime), [w])
        os.close(w)
        teile, menge, ende = [], 0, time.monotonic() + sekunden
        try:
            while (rest := ende - time.monotonic()) > 0 and select.select([r], [], [], rest)[0]:
                if not (d := os.read(r, 65536)):
                    return b"".join(teile)
                teile.append(d)
                if (menge := menge + len(d)) > GRENZE:
                    break
        finally:
            os.close(r)
        return None  # abgebrochen: lieber nichts als die Hälfte


def lesen(primaer=False, alles=False):
    """Text der Zwischenablage oder der Markierung. Mit alles=True alle Formate als {mime: bytes}."""
    a = _Ablage()
    try:
        angebot = a.primaer if primaer else a.wahl
        mimes = a.angebote.get(angebot, [])
        if alles:
            return {m: d for m in dict.fromkeys(mimes) if (d := a.hole(angebot, m)) is not None}
        for m in TEXT:
            if m in mimes:
                return (a.hole(angebot, m) or b"").decode("utf8", "replace")
        return ""
    finally:
        a.zu()


def kopieren(inhalt):
    """Setzt die Zwischenablage. Ein Hintergrundprozess liefert sie aus, bis jemand anders etwas kopiert."""
    if isinstance(inhalt, str):
        inhalt = {m: inhalt.encode() for m in TEXT}
    r, w = os.pipe()
    if kind := os.fork():
        os.close(w)
        ok = select.select([r], [], [], 5)[0] and os.read(r, 1) == b"1"
        os.close(r)
        os.waitpid(kind, 0)
        if not ok:
            raise RuntimeError("Zwischenablage ließ sich nicht setzen")
        return
    try:
        os.close(r)
        os.setsid()
        if os.fork():
            os._exit(0)
        signal.signal(signal.SIGPIPE, signal.SIG_IGN)
        null = os.open(os.devnull, os.O_RDWR)
        for fd in (0, 1, 2):
            os.dup2(null, fd)
        a = _Ablage()
        vorbei = []

        def quelle(op, b):
            if op == 1:
                vorbei.append(1)
                return
            mime, fd = _lies_text(b)[0], a.fds.pop(0)
            try:
                with os.fdopen(fd, "wb") as f:
                    f.write(inhalt.get(mime, b""))
            except OSError:
                pass
        q = a.neu(quelle)
        a.sende(a.manager, 0, struct.pack("=I", q))
        for m in inhalt:
            a.sende(q, 0, _text(m))
        a.sende(a.geraet, 0, struct.pack("=I", q))
        a.runde()
        os.write(w, b"1")
        os.close(w)
        while not vorbei:
            a.lies()
    except BaseException:
        pass
    os._exit(0)


class Ruhe(threading.Thread):
    """Merkt sich, wann zuletzt getippt oder die Maus bewegt wurde. Genau auf etwa eine halbe Sekunde."""
    SCHWELLE = 500

    def __init__(self):
        super().__init__(daemon=True)
        self.seit = None      # Beginn der Ruhe, None = es wird gerade etwas eingegeben
        self.bekannt = False
        self.start()

    def _melde(self, op, b):
        self.bekannt = True
        self.seit = time.monotonic() - self.SCHWELLE / 1000 if op == 0 else None

    def run(self):
        try:
            w = Wayland()
            sitz = w.binde("wl_seat", 1)
            m = w.binde("ext_idle_notifier_v1", 2)
            n = w.neu(self._melde)
            # get_input_idle_notification (Version 2) übersieht laufende Videos, die das Einschlafen verhindern
            w.sende(m, 2, struct.pack("=III", n, self.SCHWELLE, sitz))
            while True:
                w.lies()
        except Exception:
            self.bekannt = False

    def ms(self):
        """None = unbekannt."""
        if not self.bekannt:
            return None
        return 0 if self.seit is None else int((time.monotonic() - self.seit) * 1000)


# ---- KWin ----

def kwin(rumpf, sekunden=3):
    """Führt JavaScript in KWin aus. Der Rumpf ruft antwort(wert) genau einmal auf."""
    # KWin vergibt die Nummern geladener Skripte doppelt, wenn mehrere Programme gleichzeitig laden. Deshalb nacheinander.
    with open(os.path.join(os.environ["XDG_RUNTIME_DIR"], "streamdeck-kwin.lock"), "w") as sperre:
        fcntl.flock(sperre, fcntl.LOCK_EX)
        return _kwin(rumpf, sekunden)


def _kwin(rumpf, sekunden):
    from gi.repository import Gio, GLib
    xml = "<node><interface name='local.streamdeck'><method name='antwort'><arg type='s' direction='in'/></method></interface></node>"
    ctx = GLib.MainContext.new()
    ctx.push_thread_default()
    bus = datei = None
    try:
        bus = Gio.DBusConnection.new_for_address_sync(
            Gio.dbus_address_get_for_bus_sync(Gio.BusType.SESSION),
            Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION)
        ergebnis = []

        def ruf(_b, _s, _p, _i, _m, werte, einladung):
            ergebnis.append(json.loads(werte.unpack()[0]))
            einladung.return_value(None)
        bus.register_object("/", Gio.DBusNodeInfo.new_for_xml(xml).interfaces[0], ruf, None, None)
        name = f"streamdeck-{os.getpid()}-{time.monotonic_ns()}"
        skript = ("const antwort = (w) => callDBus(%s, '/', 'local.streamdeck', 'antwort', JSON.stringify(w ?? null));\n"
                  "const beschreibe = (w) => w ? {id: String(w.internalId), pid: w.pid, klasse: String(w.resourceClass), titel: String(w.caption)} : null;\n"
                  "%s\n") % (json.dumps(bus.get_unique_name()), rumpf)
        with tempfile.NamedTemporaryFile("w", suffix=".js", dir=os.environ["XDG_RUNTIME_DIR"], delete=False) as f:
            f.write(skript)
            datei = f.name

        def rufe(pfad, art, methode, *werte):
            return bus.call_sync("org.kde.KWin", pfad, art, methode, *werte, None, 0, 3000, None)
        nr = rufe("/Scripting", "org.kde.kwin.Scripting", "loadScript", GLib.Variant("(ss)", (datei, name))).unpack()[0]
        try:
            rufe(f"/Scripting/Script{nr}", "org.kde.kwin.Script", "run", None)
            ende = time.monotonic() + sekunden
            while not ergebnis and time.monotonic() < ende:
                if not ctx.iteration(False):
                    time.sleep(0.003)
        finally:
            rufe("/Scripting", "org.kde.kwin.Scripting", "unloadScript", GLib.Variant("(s)", (name,)))
        if not ergebnis:
            raise TimeoutError("KWin antwortet nicht")
        return ergebnis[0]
    finally:
        if datei:
            os.unlink(datei)
        if bus:
            bus.close_sync(None)
        ctx.pop_thread_default()


def aktives_fenster():
    """{id, pid, klasse, titel} oder None"""
    return kwin("antwort(beschreibe(workspace.activeWindow));")


def fenster():
    return kwin("antwort(workspace.windowList().filter((w) => w.normalWindow || w.dialog).map(beschreibe));")


def aktivieren(kennung):
    """Holt das Fenster nach vorne, auch von anderen Arbeitsflächen. True, wenn es danach wirklich vorne ist."""
    kwin("const w = workspace.windowList().find((x) => String(x.internalId) === %s);\n"
         "if (w) { w.minimized = false; if (w.desktops.length && !w.desktops.includes(workspace.currentDesktop)) workspace.currentDesktop = w.desktops[0];"
         " workspace.activeWindow = w; }\nantwort(!!w);" % json.dumps(kennung))
    for _ in range(10):
        vorne = aktives_fenster()
        if vorne and vorne["id"] == kennung:
            return True
        time.sleep(0.05)
    return False


# ---- Tasten drücken ----

def tasten(*namen):
    """Drückt eine Kombination, z. B. tasten("ctrl", "shift", "v"). Nie Enter."""
    from evdev import UInput, ecodes as e
    codes = [{"ctrl": e.KEY_LEFTCTRL, "shift": e.KEY_LEFTSHIFT, "v": e.KEY_V, "c": e.KEY_C, "insert": e.KEY_INSERT}[n] for n in namen]
    with UInput({e.EV_KEY: codes}, name="streamdeck-tasten") as u:
        time.sleep(0.25)  # so lange braucht KWin, um die neue Tastatur zu bemerken
        for c in codes:
            u.write(e.EV_KEY, c, 1)
            u.syn()
            time.sleep(0.01)
        for c in reversed(codes):
            u.write(e.EV_KEY, c, 0)
            u.syn()
            time.sleep(0.01)
        time.sleep(0.1)
