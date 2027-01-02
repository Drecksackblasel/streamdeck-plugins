#!/usr/bin/env python3
"""Window helper for Claude Status. Answers every line with exactly one line:

  holen <pid> <title in Base64>   bring the terminal of this session to the front: ok, weg or blockiert
  vorne <pid> <title in Base64>   is the session in front right now? ja <ms since last input>, nein or weg
  taste <pid> <code>              send 27, 32 or 49 to the session: ok or weg (only works with claude-huelle.py)
  aktiv <pid> <title in Base64>   is the session in front right now? ja, nein or weg
  halten <pid> <title in Base64>  hold the space bar like a real keyboard: ok, blockiert (window not in front), weg,
                                  or huelle (nothing done, this session accepts keys through "taste")
  los <pid> -                     release the space bar: always ok
  ruhe 0 -                        milliseconds since the last input, or unbekannt
"""
import base64, os, re, socket, sys, threading, time
from pathlib import Path

HIER = Path(__file__).resolve().parent
sys.path[:0] = [str(HIER), str(HIER.parent.parent / "programme")]
import desktop
from gi.repository import Gio, GLib

SOCKETS = Path(os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}") / "streamdeck-claude"
bus = Gio.bus_get_sync(Gio.BusType.SESSION)
ruhe = None
leitungen = {}


def kette(pid):
    """The process itself and all above it."""
    alle = []
    while pid > 1 and len(alle) < 20:
        alle.append(pid)
        try:
            pid = int(re.search(r"^PPid:\s*(\d+)", Path(f"/proc/{pid}/status").read_text(), re.M)[1])
        except OSError:
            break
    return alle


def ruf(dienst, pfad, art, methode, *werte):
    return bus.call_sync(dienst, pfad, art, methode, *(werte or (None,)), None, 0, 2000, None).unpack()


def konsole(dienst, pfad, methode, *werte):
    antwort = ruf(dienst, pfad, "org.kde.konsole." + pfad.split("/")[1][:-1], methode, *werte)
    return antwort[0] if antwort else None


def kinder(dienst, pfad):
    xml = ruf(dienst, pfad, "org.freedesktop.DBus.Introspectable", "Introspect")[0]
    return re.findall(r'<node name="([^"/]+)"/?>', xml)


def eigenschaft(dienst, pfad, name):
    return ruf(dienst, pfad, "org.freedesktop.DBus.Properties", "Get", GLib.Variant("(ss)", ("org.qtproject.Qt.QWidget", name)))[0]


class Tab:
    """The Konsole tab the session is running in."""

    def __init__(self, terminal, eltern):
        self.dienst = f"org.kde.konsole-{terminal}"
        self.nummer = next(n for n in kinder(self.dienst, "/Sessions")
                           if konsole(self.dienst, f"/Sessions/{n}", "processId") in eltern)
        self.fenster = next(n for n in kinder(self.dienst, "/Windows")
                            if self.nummer in konsole(self.dienst, f"/Windows/{n}", "sessionList"))

    def gewaehlt(self):
        return str(konsole(self.dienst, f"/Windows/{self.fenster}", "currentSession")) == self.nummer

    def waehlen(self):
        konsole(self.dienst, f"/Windows/{self.fenster}", "setCurrentSession", GLib.Variant("(i)", (int(self.nummer),)))

    def hauptfenster(self):
        """Path of the window. The numbers can differ if windows were closed before, then the title decides."""
        alle = [n for n in kinder(self.dienst, "/konsole") if n.startswith("MainWindow_")]
        titel = konsole(self.dienst, f"/Sessions/{self.nummer}", "title", GLib.Variant("(i)", (1,)))
        passend = [n for n in alle if titel and titel in eigenschaft(self.dienst, f"/konsole/{n}", "windowTitle")] or alle
        gleich = f"MainWindow_{self.fenster}"
        return "/konsole/" + (gleich if gleich in passend else passend[0])

    def ist_vorne(self):
        return bool(eigenschaft(self.dienst, self.hauptfenster(), "isActiveWindow"))


def suche(pid):
    """(window of the terminal, tab or None)"""
    eltern = kette(pid)
    alle = desktop.fenster()
    for p in eltern:
        if meine := [f for f in alle if f["pid"] == p]:
            try:
                return meine, Tab(p, eltern)
            except (GLib.Error, StopIteration):
                return meine, None
    return [], None


def passende(meine, titel):
    titel = titel.strip()
    return [f for f in meine if titel and titel in f["titel"]] or meine


def holen(pid, titel):
    meine, tab = suche(pid)
    if not meine:
        return "weg"
    if tab:
        tab.waehlen()
        time.sleep(0.03)
    if len(meine) > 1 and tab:
        name = eigenschaft(tab.dienst, tab.hauptfenster(), "windowTitle")
        meine.sort(key=lambda f: name not in f["titel"])
    elif not tab:
        meine = passende(meine, titel)
    ende = time.monotonic() + 4  # plugin.js considers the helper stuck after 10 s of silence (HELFER_MS)
    for f in meine:
        if time.monotonic() > ende:
            break
        if desktop.aktivieren(f["id"]):
            if not tab or len(meine) == 1:
                return "ok"
            for _ in range(8):  # Qt learns about it a little later
                if tab.ist_vorne():
                    return "ok"
                time.sleep(0.03)
    return "blockiert"


def aktiv(pid, titel):
    meine, tab = suche(pid)
    if not meine:
        return "weg"
    jetzt = desktop.aktives_fenster()
    if not jetzt or jetzt["id"] not in [f["id"] for f in (meine if tab else passende(meine, titel))]:
        return "nein"
    if tab and not (tab.gewaehlt() and (len(meine) == 1 or tab.ist_vorne())):
        return "nein"
    return "ja"


def ruhe_ms():
    global ruhe
    ruhe = ruhe if ruhe and ruhe.is_alive() else desktop.Ruhe()
    return ruhe.ms()


def vorne(pid, titel):
    stand = aktiv(pid, titel)
    ms = ruhe_ms()
    return stand if stand != "ja" else "nein" if ms is None else f"ja {ms}"


class Leertaste:
    """Holds the space bar on its own invisible keyboard. If the helper ends, the kernel releases it."""
    HOECHSTENS_S = 120

    def __init__(self):
        self.tastatur = None
        self.sperre = threading.Lock()
        self.druck = None

    def _setze(self, wert):
        from evdev import UInput, ecodes
        if not self.tastatur:
            self.tastatur = UInput({ecodes.EV_KEY: [ecodes.KEY_SPACE]}, name="streamdeck-leertaste")
            time.sleep(0.25)  # this is how long KWin needs to notice it
        self.tastatur.write(ecodes.EV_KEY, ecodes.KEY_SPACE, wert)
        self.tastatur.syn()

    def halten(self, pid, titel):
        if (SOCKETS / f"{pid}.sock").exists():
            return "huelle"
        self.los()
        if not self.tastatur:
            self._setze(0)
        if (stand := aktiv(pid, titel)) != "ja":
            return "weg" if stand == "weg" else "blockiert"
        fenster = desktop.aktives_fenster()["id"]
        druck = object()
        with self.sperre:
            self._setze(1)
            self.druck = druck
        threading.Thread(target=self._wache, args=(druck, fenster, pid, titel), daemon=True).start()
        return "ok"

    def _wache(self, druck, fenster, pid, titel):
        """If the window or the tab changes, release right away, otherwise the spaces end up somewhere else."""
        ende = time.monotonic() + self.HOECHSTENS_S
        try:
            while self.druck is druck and time.monotonic() < ende:
                jetzt = desktop.aktives_fenster()
                if not jetzt or jetzt["id"] != fenster or aktiv(pid, titel) != "ja":
                    break
                time.sleep(0.05)
        except Exception:
            pass
        self.los(druck)

    def los(self, nur=None):
        with self.sperre:
            if self.druck and nur in (None, self.druck):
                self.druck = None
                self._setze(0)
        return "ok"


leertaste = Leertaste()


def taste(pid, code):
    if code not in ("27", "32", "49"):
        return "fehler unknown key"
    for _ in range(2):  # the second time with a new connection
        s = leitungen.pop(pid, None)
        try:
            if not s:
                s = socket.socket(socket.AF_UNIX)
                s.settimeout(1)
                s.connect(str(SOCKETS / f"{pid}.sock"))
            s.sendall(code.encode() + b"\n")
            if s.recv(16) == b"ok\n":
                leitungen[pid] = s
                return "ok"
        except OSError:
            pass
        s.close()
    return "weg"


def antwort(zeile):
    art, pid, wert = zeile.split(" ", 2)
    if art == "taste":
        return taste(int(pid), wert.strip())
    if art == "los":
        return leertaste.los()
    if art == "ruhe":
        ms = ruhe_ms()
        return "unbekannt" if ms is None else str(ms)
    titel = base64.b64decode(wert).decode("utf8", "replace")
    return {"holen": holen, "vorne": vorne, "aktiv": aktiv, "halten": leertaste.halten}[art](int(pid), titel)


for zeile in sys.stdin:
    try:
        aus = antwort(zeile.rstrip("\n"))
    except Exception as e:
        aus = "fehler " + (" ".join(str(e).split()) or type(e).__name__)
    print(aus, flush=True)
