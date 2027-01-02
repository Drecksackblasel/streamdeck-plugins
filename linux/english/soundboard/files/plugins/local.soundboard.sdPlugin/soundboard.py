#!/usr/bin/env python3
"""Soundboard: collection of sounds, loading and converting, player for the Stream Deck plugin. The window is in soundfenster.py.

Without arguments: player (commands through stdin). --fenster <ID> [<column,row>]: window.
--uebernehmen <ID> <source> <start> <end> <name>: without a window.
--tauschen <ID> <ID>: moves the first sound to the second button. If there already is one, they swap. Modeled on Soundboard.cs, same file format.
"""
import contextlib, fcntl, hashlib, json, math, os, re, shutil, signal, subprocess, sys, tempfile, threading, time, unicodedata, uuid, wave
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np

RATE, RAHMEN = 48000, 4      # 48 kHz, stereo, 16 bit: 4 bytes per frame
FELD = 96                    # frames per peak value of the waveform (2 ms)
HOECHST_SEKUNDEN = 300
STANDARD_LAUT, HOECHST_LAUT, STANDARD_MITHOEREN = 100, 150, 30
CODE_VERSCHIEBEN = 10        # the window exits with this code after “Move”, the plugin then asks for the target on the deck
HOECHST_LINK, HOECHST_DATEI, HOECHST_BYTES = 3600, 3 * 3600, 500 * 1024 * 1024


class Meldung(Exception):
    """An error whose text is shown to the user as it is."""


class Abgebrochen(Exception):
    pass


def fehlertext(f):
    if isinstance(f, Meldung):
        return str(f)
    if isinstance(f, Abgebrochen):
        return "Canceled."
    if isinstance(f, PermissionError):
        return "No access to the file or folder."
    return re.sub(r"\s+", " ", str(f)).strip() or type(f).__name__


def begrenzt(w, von, bis):
    return max(von, min(bis, w))


# ---- Collection: folder with sounds.json, WAV files and pictures ----

def ordner():
    if o := os.environ.get("STREAMDECK_SOUNDBOARD", "").strip():
        p = Path(o).resolve()
        p.mkdir(parents=True, exist_ok=True)
        return p
    # Called without the plugin: ordner.txt next to the program, written by install.py. Never create this folder here.
    try:
        o = (Path(__file__).resolve().parent / "ordner.txt").read_text("utf-8-sig").strip()
    except OSError:
        o = ""
    if not o or not Path(o).is_dir():
        raise Meldung("The folder with the sounds is missing. Please run install.py.")
    return Path(o).resolve()


def platz_gueltig(platz):
    return re.fullmatch(r"[0-9]{1,2},[0-9]{1,2}", platz) is not None


def merker(name):
    """Path for locks and connections. Separate folders (tests) should not lock each other."""
    kennung = hashlib.md5(str(ordner()).encode()).hexdigest()[:12]
    return Path(os.environ["XDG_RUNTIME_DIR"]) / f"streamdeck-soundboard-{kennung}.{name}"


def lesen():
    liste = ordner() / "sounds.json"
    try:
        d = json.loads(liste.read_text("utf-8-sig"))
        if isinstance(d, dict) and all(isinstance(w, dict) for w in d.values()):
            return d
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        pass
    raise Meldung(f"The list of sounds is damaged or cannot be read. To avoid losing anything, it is left unchanged: {liste}")


def text(e, feld):
    w = (e or {}).get(feld)
    return w if isinstance(w, str) else ""


def laut_von(e):
    w = (e or {}).get("laut")
    return STANDARD_LAUT if isinstance(w, bool) or not isinstance(w, (int, float)) or not math.isfinite(w) else int(begrenzt(w, 0, HOECHST_LAUT))


# How loud the user hears the sounds, in percent, one number for all.
def mithoeren():
    try:
        return begrenzt(int((ordner() / "mithoeren.txt").read_text("utf-8-sig")), 0, HOECHST_LAUT)
    except (OSError, ValueError):
        return STANDARD_MITHOEREN


def mithoeren_setzen(prozent):
    (ordner() / "mithoeren.txt").write_text(str(prozent))


def pfad(datei):
    """Path of a file in the collection, or None. Only names directly in this folder count."""
    if not datei or "/" in datei or "\0" in datei or datei in (".", ".."):
        return None
    p = ordner() / datei
    return p if p.is_file() else None


@contextlib.contextmanager
def _gesperrt():
    with open(merker("liste"), "w") as sperre:
        ende = time.monotonic() + 5
        while True:
            try:
                fcntl.flock(sperre, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() > ende:
                    raise Meldung("The list of sounds is locked right now. Please try again.") from None
                time.sleep(0.05)
        yield


def aendern(platz, wie, aufheben=False):
    """Changes exactly one slot. wie(old or None) returns the new entry, None = delete.
    Whatever is no longer used afterwards goes to the trash, or to “Deleted” if aufheben is set."""
    with _gesperrt():
        alle = lesen()
        alt = alle.get(platz)
        vorher = [text(alt, "datei"), text(alt, "bild")]
        neu = wie(dict(alt) if alt else None)
        if neu is None:
            alle.pop(platz, None)
        else:
            alle[platz] = neu
        _schreiben(alle)
        benutzt = {text(e, f) for e in alle.values() for f in ("datei", "bild")}
    uebrig = [d for d in vorher if d and d not in benutzt]
    if aufheben and vorher[0] in uebrig:
        _aufheben(alt, uebrig)
    for d in uebrig:
        _papierkorb(pfad(d))
    return neu


def loeschen(platz):
    aendern(platz, lambda alt: None, aufheben=True)


def tauschen(von, nach):
    """Only swaps the two entries, the files are not touched. If the target is empty, the sound simply moves there."""
    with _gesperrt():
        alle = lesen()
        if von not in alle:
            raise Meldung("There is no longer a sound on this button.")
        if von == nach:
            return
        a, b = alle.pop(von), alle.pop(nach, None)
        alle[nach] = a
        if b is not None:
            alle[von] = b
        _schreiben(alle)


# ---- Deleted sounds: audio, picture and details as three files with the same name, so you recognize them in “Choose file” ----

def _archiv():
    return ordner() / "Deleted"


def geloeschte():
    """The folder with the deleted sounds, or None if there are none in it."""
    o = _archiv()
    try:
        return o if any(p.suffix.lower() == ".wav" for p in o.iterdir()) else None
    except OSError:
        return None


def _dateiname(name):
    """Also without anything Windows does not allow: the folders should stay interchangeable. ffmpeg takes a % in the name of a picture for a number."""
    n = re.sub(r"\s+", " ", re.sub(r'[<>:"/\\|?*%\x00-\x1f]', "", name)).strip(" .")
    return f"Sound {n}".strip() if not n or re.match(r"(con|prn|aux|nul|com\d|lpt\d)(\.|$)", n, re.I) else n


def _aufheben(e, uebrig):
    ton, bild = pfad(text(e, "datei")), pfad(text(e, "bild")) if text(e, "bild") in uebrig else None
    if not ton:
        return
    try:
        o = _archiv()
        o.mkdir(exist_ok=True)
        name = ziel = _dateiname(text(e, "name"))
        i = 2
        while any((o / f"{ziel}{x}").exists() for x in (".wav", ".jpg", ".json")):
            ziel, i = f"{name} ({i})", i + 1
        ton.rename(o / f"{ziel}.wav")
        (o / f"{ziel}.json").write_text(json.dumps(e, ensure_ascii=False, separators=(",", ":")), "utf-8")
        if bild:
            bild.rename(o / f"{ziel}.jpg")
    except OSError:
        pass                              # whatever is still in the old place goes to the trash


def _zuordnen(a):
    """Does the chosen file come from the collection or from “Deleted”? Then picture, name, volume and source belong to it."""
    p, e = a.medium.resolve(), None
    if p.parent == ordner().resolve():
        e = next((x for x in lesen().values() if text(x, "datei") == p.name), None)
        if e is None:
            return
        a.vorschau = pfad(text(e, "bild"))
    elif p.parent == _archiv().resolve() and p.suffix.lower() == ".wav":  # an MP3 that someone put there does not count
        a.geloescht = True
        a.vorschau = b if (b := p.with_suffix(".jpg")).is_file() else None
        try:                              # without readable details, the file name and normal volume apply
            e = json.loads(p.with_suffix(".json").read_text("utf-8-sig"))
        except (OSError, ValueError):
            pass
        e = e if isinstance(e, dict) else None
    else:
        return
    a.gespeichert, a.laut = True, laut_von(e)
    a.titel, a.quelle = text(e, "name") or a.titel, text(e, "quelle") or a.quelle


def _zurueckgeholt(ton):
    """A sound that was restored completely is no longer deleted."""
    for x in ton.suffix, ".jpg", ".json":
        _papierkorb(p if (p := ton.with_suffix(x)).is_file() else None)


def _schreiben(alle):
    zeilen = ",".join(f"\n  {json.dumps(k)}: {json.dumps(alle[k], ensure_ascii=False, separators=(',', ':'))}" for k in sorted(alle))
    neu = ordner() / f"sounds.{uuid.uuid4().hex}.tmp"
    try:
        with open(neu, "x", encoding="utf-8") as f:
            f.write("{" + zeilen + "\n}\n")
            f.flush()
            os.fsync(f.fileno())
        os.replace(neu, ordner() / "sounds.json")
    finally:
        neu.unlink(missing_ok=True)


def _papierkorb(p):
    if not p:
        return
    try:
        if subprocess.run(["gio", "trash", "--", str(p)], capture_output=True, timeout=10).returncode == 0:
            return
        weg = ordner() / "Replaced"       # there is no trash here
        weg.mkdir(exist_ok=True)
        p.rename(weg / p.name)
    except (OSError, subprocess.SubprocessError):
        pass                              # stays there, does no harm


# ---- Own working folder for each run ----
# Not under /tmp: that is in memory, and the whole audio of a long file needs up to 2 GB.

def _wurzel():
    return Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "streamdeck-soundboard"


def temp_neu():
    """Also cleans up after crashed windows. The folder name starts with the process ID."""
    _wurzel().mkdir(parents=True, exist_ok=True)
    for d in _wurzel().iterdir():
        nr = d.name.split("-")[0]
        if nr.isdigit() and not _laeuft(nr):
            shutil.rmtree(d, ignore_errors=True)
    return Path(tempfile.mkdtemp(prefix=f"{os.getpid()}-", dir=_wurzel()))


def _laeuft(pid):
    try:
        return b"soundboard.py" in Path(f"/proc/{pid}/cmdline").read_bytes()
    except OSError:
        return False


# ---- External programs (yt-dlp, ffmpeg, ffprobe) ----

def werkzeug(name):
    p = shutil.which(name, path=os.pathsep.join([os.environ.get("PATH", ""), str(Path.home() / ".local/bin")]))
    if not p:
        raise Meldung(f"The helper program “{name}” is missing. Please install it with the package manager of your system: {'yt-dlp deno' if name == 'yt-dlp' else 'ffmpeg'}")
    return p


class Auftrag:
    """Progress and canceling of a background job. melden(text, share): 0 to 1, -1 = unknown."""

    def __init__(self, melden=lambda text, anteil: None):
        self._melden, self.aus = melden, False
        self._kinder, self._schloss = set(), threading.Lock()

    def pruefen(self):
        if self.aus:
            raise Abgebrochen

    def melden(self, text, anteil):
        if not self.aus:
            self._melden(text, anteil)

    def abbrechen(self):
        self.aus = True
        self.kinder_beenden()

    def kinder_beenden(self):
        with self._schloss:
            for p in self._kinder:
                try:
                    os.killpg(p.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass

    def ausfuehren(self, befehl, wo, nimm):
        """Starts, passes the output to nimm(stdout) and waits. Returns exit code and error text. Ends together with this program."""
        self.pruefen()
        with tempfile.TemporaryFile() as fehler:
            with self._schloss:
                p = subprocess.Popen(["setpriv", "--pdeathsig", "KILL", "--", *map(str, befehl)], cwd=wo, stdin=subprocess.DEVNULL,
                                     stdout=subprocess.PIPE, stderr=fehler, start_new_session=True)
                self._kinder.add(p)
            try:
                if self.aus:
                    self.kinder_beenden()
                nimm(p.stdout)
            except BaseException:
                self.kinder_beenden()
                raise
            finally:
                p.stdout.close()
                p.wait()
                with self._schloss:
                    self._kinder.discard(p)
            self.pruefen()
            fehler.seek(0)
            return p.returncode, fehler.read(100000).decode("utf8", "replace")


# ---- Loaded source ----

class Aufnahme:
    """The whole audio is on disk as raw PCM, memory only holds peak values for the waveform."""
    titel = quelle = ""       # quelle: link or file path, the way it is in sounds.json
    medium = vorschau = None  # file a video frame can be taken from; thumbnail of the link or picture of the saved sound
    videospur = cover = -1
    vorhanden = False         # is the sound already saved on this button
    gespeichert = geloescht = False  # sound that was saved before, and whether it is from the “Deleted” folder
    laut = STANDARD_LAUT      # only if gespeichert
    anzahl = 0                # total number of frames
    tief = hoch = np.zeros(0, np.int16)
    roh = None

    @property
    def dauer(self):
        return self.anzahl / RATE

    def werte(self, von, bis):
        """Selection as an array (frames, 2)."""
        with open(self.roh, "rb") as f:
            f.seek(von * RAHMEN)
            b = f.read((bis - von) * RAHMEN)
        return np.frombuffer(b[:len(b) - len(b) % RAHMEN], "<i2").reshape(-1, 2)

    def weg(self):
        if self.roh:
            shutil.rmtree(self.roh.parent, ignore_errors=True)


NUR_DATEIEN = ["-protocol_whitelist", "file,crypto,data"]  # a crafted file must not load anything from the internet


def ist_link(s):
    return re.fullmatch(r"https?://[^\s/]\S*", s, re.I) is not None


def holen(quelle, temp, auftrag):
    quelle = quelle.strip().strip('"')
    wo = Path(tempfile.mkdtemp(dir=temp))
    a = Aufnahme()
    try:
        if link := ist_link(quelle):
            _herunterladen(quelle, wo, auftrag, a)
        else:
            if re.match(r"[a-z][a-z0-9+.-]+:", quelle, re.I):
                raise Meldung("This is not a link starting with http:// or https://.")
            if not quelle or "\0" in quelle:
                raise Meldung("This is neither a link nor a file.")
            p = Path(quelle).expanduser().absolute()
            if p.is_dir():
                raise Meldung("This is a folder. Please choose a single file.")
            if not p.is_file():
                raise Meldung(f"This file does not exist: {p}")
            a.medium, a.quelle, a.titel = p, str(p), p.stem
        _entpacken(a, wo, auftrag, HOECHST_LINK if link else HOECHST_DATEI)
        if not link:
            _zuordnen(a)
        return a
    except BaseException:
        shutil.rmtree(wo, ignore_errors=True)
        auftrag.pruefen()  # don't show follow-up errors after canceling as errors of their own
        raise


def _zahl(w):
    try:
        z = float(w)
        return z if math.isfinite(z) else 0
    except (TypeError, ValueError):
        return 0


def ist_tiktok(link):
    try:
        return re.search(r"(^|\.)tiktok\.com$", urlsplit(link).hostname or "", re.I) is not None
    except ValueError:
        return False


def _herunterladen(link, wo, auftrag, a):
    # TikTok sometimes refuses the video file with a 403, and it works the next time. yt-dlp itself does not retry in that case.
    # There is no second way past the VPN here (Windows), because on Linux yt-dlp is not excluded from the VPN.
    nochmal = 3 if ist_tiktok(link) else 0
    for versuch in range(nochmal + 1):
        # Own folder for each attempt, so that no half-loaded leftovers get into the next one.
        hier = wo / f"weg{versuch}"
        hier.mkdir()
        fehler = _versuchen(link, hier, auftrag, a)
        if fehler is None:
            return
        if "http error 403" not in _fehlerzeile(fehler).lower():
            break
    raise Meldung(uebersetzt(fehler))


def _versuchen(link, wo, auftrag, a):
    """Returns None if it worked, otherwise the error output of yt-dlp."""
    ytdlp, ffmpeg = werkzeug("yt-dlp"), werkzeug("ffmpeg")
    # On TikTok the separate audio track is only the song underneath the video, not the audio of the video. So load the video itself there.
    # H.264 first, it is small enough and can be read everywhere. Only photo posts have no video, they still get the song.
    spuren = "b[vcodec^=h264]/b/ba" if ist_tiktok(link) else "ba/b[height<=720]/b"
    auftrag.melden("Looking for the video …", -1)
    info, datei, zu_gross = {}, None, False

    def nimm(aus):
        nonlocal info, datei, zu_gross
        for z in aus:
            z = z.decode("utf8", "replace").rstrip("\r\n")
            if z.startswith("INFO "):
                try:
                    info = json.loads(z[5:])
                except ValueError:
                    pass
                auftrag.melden("Downloading …", -1)
            elif z.startswith("DATEI "):
                datei = z[6:]
            elif z.startswith("LADE "):
                da, gesamt, geschaetzt = [_zahl(t) for t in (z.split() + ["0"] * 3)[1:4]]
                if da > HOECHST_BYTES:
                    zu_gross = True
                    auftrag.kinder_beenden()
                alles = max(gesamt, geschaetzt)
                anteil = min(1, da / alles) if alles else -1
                auftrag.melden("Downloading …" + (f" {int(anteil * 100)} %" if alles else ""), anteil)

    code, fehler = auftrag.ausfuehren([
        ytdlp, "--ignore-config", "--no-playlist", "--playlist-items", "1", "--no-cookies", "--no-cookies-from-browser", "--no-mtime",
        "--encoding", "utf-8", "--color", "never", "--socket-timeout", "20", "--retries", "3", "--ffmpeg-location", Path(ffmpeg).parent,
        "-f", spuren, "--max-filesize", "500M",
        "--match-filters", f"!is_live & live_status!=?is_upcoming & duration<=?{HOECHST_LINK}",
        "--write-thumbnail", "-o", "quelle.%(ext)s", "-o", "thumbnail:bild.%(ext)s",
        "--no-simulate", "--print", "pre_process:INFO %(.{title,duration,is_live,live_status})j", "--print", "after_move:DATEI %(filename)s",
        "--progress", "--newline", "--progress-template",
        "download:LADE %(progress.downloaded_bytes|0)s %(progress.total_bytes|0)s %(progress.total_bytes_estimate|0)s", "--", link], wo, nimm)

    if zu_gross:
        raise Meldung("The video is too large (more than 500 MB).")
    if info.get("is_live") is True or info.get("live_status") == "is_live":
        raise Meldung("This is a livestream. Livestreams don't work.")
    if info.get("live_status") == "is_upcoming":
        raise Meldung("This video has not been released yet.")
    if _zahl(info.get("duration")) > HOECHST_LINK:
        raise Meldung("The video is longer than one hour.")
    p = wo / Path(datei).name if datei else None
    if not p or not p.is_file():
        if code == 0 and "ERROR" not in fehler:
            raise Meldung("The video is too large (more than 500 MB) or has no audio.")
        return fehler
    a.medium, a.quelle = p, link
    a.titel = info.get("title") if isinstance(info.get("title"), str) else ""
    a.vorschau = next(iter(sorted(wo.glob("bild.*"))), None)
    return None


# Messages from yt-dlp in simple sentences. The order matters, many messages contain several of the keywords.
SAETZE = (
    (r"getaddrinfo|failed to resolve|name resolution|network is unreachable|unable to connect|connection refused|failed to establish|no route to host|timed out|timeout",
     "No connection. Please check your internet and the link."),
    (r"ip address is blocked",
     "The site does not make this video available to your IP address. If you use a VPN, another server might help. Otherwise it is blocked or deleted."),
    (r"not a bot|too many requests|http error 429",
     "The site does not allow downloads right now. If you use a VPN, that is usually why: exclude yt-dlp there or switch servers. Otherwise try again later."),
    (r"confirm your age|age.restricted|inappropriate for some", "The video is age restricted and only works when signed in. This is not supported."),
    (r"private|friends.only", "This video is private."),
    (r"members.only|join this channel|premium|subscriber|purchase|payment", "This video is only available to paying members."),
    (r"your country|geo.?restrict|not available in your|not available from your", "This video is blocked in your country."),
    (r"log ?in|sign in|logged.in|cookies|authentication|http error 401", "This video only works when signed in. This is not supported."),
    (r"drm", "This video is copy protected and cannot be loaded."),
    (r"unsupported url|no video formats|no media|there is no video|no video could be found", "No video or audio was found at this link."),
    (r"incomplete youtube id|truncated|not a valid url", "The link is incomplete. Please copy the whole link again."),
    (r"unavailable|not available|removed|deleted|does not exist|no longer|terminated|http error 404|http error 410|not found",
     "This video is not available. It may have been deleted, or the link is wrong."),
    (r"please report this|unable to extract|http error 403|nsig|signature|requested format is not available|confirm you are on the latest version|yt-dlp -u",
     "Download failed. The helper program yt-dlp is probably outdated. Please update it."),
)


def _fehlerzeile(fehler):
    return next((z.strip() for z in fehler.splitlines() if z.strip().startswith("ERROR")), fehler.strip())


def uebersetzt(fehler):
    zeile = _fehlerzeile(fehler)
    f = zeile.lower().replace("’", "'")
    for muster, satz in SAETZE:
        if re.search(muster, f):
            return satz
    kurz = re.sub(r"^ERROR:\s*", "", zeile)
    kurz = kurz[:160] + " …" if len(kurz) > 160 else kurz
    return f"Download failed: {kurz}" if kurz else "Download failed."


def _entpacken(a, wo, auftrag, hoechst):
    kaputt = "This file cannot be opened. It is damaged or contains neither audio nor video."
    ffprobe, ffmpeg = werkzeug("ffprobe"), werkzeug("ffmpeg")
    auftrag.melden("Reading the audio …", -1)
    teile = []
    auftrag.ausfuehren([ffprobe, "-v", "error", *NUR_DATEIEN, "-print_format", "json", "-show_format", "-show_streams", "-i", a.medium], wo,
                       lambda aus: teile.append(aus.read()))
    try:
        info = json.loads(teile[0])
        spuren = info["streams"]
    except (ValueError, KeyError, TypeError):
        spuren = []
    if not spuren:
        raise Meldung(kaputt)
    ton = -1
    for s in spuren:
        if s.get("codec_type") == "audio" and ton < 0:
            ton = s["index"]
        elif s.get("codec_type") == "video":
            if (s.get("disposition") or {}).get("attached_pic") == 1:
                a.cover = s["index"] if a.cover < 0 else a.cover
            elif a.videospur < 0:
                a.videospur = s["index"]
    if ton < 0:
        raise Meldung("This video has no audio." if a.videospur >= 0 else "There is no audio in this file.")
    dauer = _zahl((info.get("format") or {}).get("duration"))
    zu_lang = "The video is longer than one hour." if hoechst == HOECHST_LINK else "The file is longer than three hours."
    if dauer > hoechst + 1:
        raise Meldung(zu_lang)
    if dauer * RATE * RAHMEN + 200e6 > shutil.disk_usage(wo).free:
        raise Meldung("There is not enough disk space to open this file.")

    a.roh = wo / "ton.pcm"
    tief, hoch, menge = [], [], 0

    def nimm(aus):
        nonlocal menge
        letzte = None
        with open(a.roh, "xb") as f:
            while b := aus.read(FELD * RAHMEN * 1000):
                b = b[:len(b) - len(b) % RAHMEN]
                if not b:
                    break
                f.write(b)
                menge += len(b)
                w = np.frombuffer(b, "<i2")
                stellen = np.arange(0, len(w), FELD * 2)
                tief.append(np.minimum.reduceat(w, stellen))
                hoch.append(np.maximum.reduceat(w, stellen))
                auftrag.pruefen()
                if menge > (hoechst + 1) * RATE * RAHMEN:
                    raise Meldung(zu_lang)
                prozent = int(min(100, menge / (dauer * RATE * RAHMEN) * 100)) if dauer > 0 else -1
                if prozent != letzte:
                    letzte = prozent
                    auftrag.melden("Reading the audio …" + (f" {prozent} %" if prozent >= 0 else ""), prozent / 100 if prozent >= 0 else -1)

    auftrag.ausfuehren([ffmpeg, "-nostdin", "-v", "error", *NUR_DATEIEN, "-i", a.medium, "-map", f"0:{ton}", "-ac", "2", "-ar", RATE,
                        "-c:a", "pcm_s16le", "-f", "s16le", "pipe:1"], wo, nimm)
    a.anzahl = menge // RAHMEN
    if a.anzahl < RATE // 100:
        raise Meldung("This sound is too short." if menge else kaputt)
    a.tief, a.hoch = np.concatenate(tief), np.concatenate(hoch)


def kurzer_name(titel):
    """Video titles are often long and full of hashtags. The button only has room for a few words."""
    t = "".join(" " if unicodedata.category(z) in ("Cc", "Zl", "Zp") else z for z in titel)
    ohne = re.sub(r"(^|\s)#\w+", " ", t)
    t = re.sub(r"\s+", " ", ohne if ohne.strip() else t).strip()
    if len(t) <= 24:
        return t
    luecke = t[:25].rfind(" ")
    return t[:luecke if luecke >= 10 else 24].rstrip(" ,.-–|:([&/")


# ---- Save the selection ----

def _db(z):
    return 10 ** (z / 20)


def pegel(w):
    """Gain at which the parts that are not silent have about -18 dBFS and the peak at most -1 dBFS. None = almost silent."""
    f = RATE // 20  # 50 ms
    leistung = np.array([np.mean(np.square(w[i:i + f], dtype=np.float64)) for i in range(0, len(w), f)]) / 32768 ** 2
    if not len(leistung):
        return None
    laut = leistung[leistung >= max(1e-6, leistung.max() * 10 ** -3.5)]  # -60 dBFS, or 35 dB below the loudest part
    if not len(laut):
        return None
    return min(_db(-18) / math.sqrt(laut.mean()), 100, _db(-1) * 32768 / np.abs(w.astype(np.int32)).max())


def skaliert(w, faktor):
    return np.clip(np.rint(w * faktor), -32768, 32767).astype("<i2")


def ausschnitt(a, von, bis):
    """Fully amplified and faded 5 ms at the edges. Returns (values, almost silent)."""
    w = a.werte(von, bis)
    v = pegel(w)
    i = np.arange(len(w))
    blende = np.minimum(1, np.minimum(i, len(w) - 1 - i) / (RATE // 200))[:, None]
    return skaliert(w, blende * (1 if v is None else v)), v is None


def grenzen(a, anfang, ende):
    return round(anfang * RATE), min(a.anzahl, round(ende * RATE))


def speichern(platz, a, anfang, ende, name, laut, auftrag):
    """Returns (entry, almost silent)."""
    von, bis = grenzen(a, anfang, ende)
    if von < 0 or von >= a.anzahl:
        raise Meldung("The start is outside the sound.")
    if bis - von < RATE // 100:
        raise Meldung("The end must be after the start.")
    if bis - von > HOECHST_SEKUNDEN * RATE:
        raise Meldung("A sound can be at most 5 minutes long.")
    o, wav, jpg = ordner(), f"{uuid.uuid4()}.wav", ""
    fertig = False
    try:
        w, still = ausschnitt(a, von, bis)
        with open(o / wav, "xb") as f, wave.open(f, "wb") as z:
            z.setnchannels(2)
            z.setsampwidth(2)
            z.setframerate(RATE)
            z.writeframes(w.tobytes())
        if not a.vorhanden and (bild := _bild(a, von / RATE, auftrag)):
            jpg = f"{uuid.uuid4()}.jpg"
            _verkleinern(bild).save(o / jpg, "JPEG", quality=90)
        auftrag.pruefen()

        def neu(alt):
            e = alt or {}
            e.update(name=name, datei=wav, laut=laut, dauer=round((bis - von) / RATE, 3), quelle=a.quelle)
            if not a.vorhanden or "bild" not in e:
                e["bild"] = jpg
            return e
        eintrag = aendern(platz, neu)
        fertig = True
        # Only part of it was used: the whole sound stays in “Deleted”.
        if a.geloescht and von == 0 and bis == a.anzahl:
            _zurueckgeholt(a.medium)
        return eintrag, still
    finally:
        if not fertig:  # only the files we just created ourselves
            for d in filter(None, (wav, jpg)):
                (o / d).unlink(missing_ok=True)


def nur_angaben(platz, name, laut):
    """Only name and volume: audio and picture stay as they are."""
    def neu(alt):
        if alt is None:
            raise Meldung("This button has been cleared in the meantime.")
        return {**alt, "name": name, "laut": laut}
    aendern(platz, neu)


def _einzelbild(datei, spur, zeit, auftrag):
    from PIL import Image
    with tempfile.TemporaryDirectory(dir=_wurzel()) as d:
        ziel = Path(d) / "bild.png"
        auftrag.ausfuehren([werkzeug("ffmpeg"), "-nostdin", "-v", "error", *NUR_DATEIEN, *(["-ss", f"{zeit:.3f}"] if zeit > 0 else []), "-i", datei,
                            "-map", "0:v:0" if spur < 0 else f"0:{spur}", "-frames:v", "1", "-vf", "scale='trunc(max(1,iw*sar))':ih,setsar=1",
                            "-update", "1", ziel], d, lambda aus: aus.read())
        try:
            with Image.open(ziel) as b:
                return b.convert("RGB")
        except (OSError, ValueError):
            return None


def _bild(a, anfang, auftrag):
    b = _einzelbild(a.vorschau, -1, 0, auftrag) if a.vorschau else None
    if not b and a.videospur >= 0:
        b = _einzelbild(a.medium, a.videospur, anfang, auftrag) or _einzelbild(a.medium, a.videospur, 0, auftrag)
    if not b and a.cover >= 0:
        b = _einzelbild(a.medium, a.cover, 0, auftrag)
    return b


def _verkleinern(b):
    from PIL import Image
    breite, h = b.size
    schwarz = lambda y: all(max(b.getpixel((breite * i // 40, y))) <= 16 for i in range(40))
    # Old YouTube thumbnails are 4:3 with black bars at the top and bottom.
    if abs(breite / h - 4 / 3) < 0.02 and schwarz(h // 16) and schwarz(h - 1 - h // 16):
        h = int(breite * 9 / 16 * 0.97)
    k = min(breite, h)
    x, y = (breite - k) / 2, (b.height - k) / 2
    return b.resize((144, 144), Image.Resampling.LANCZOS, box=(x, y, x + k, y + k))


# ---- Playback through pacat ----

def _pactl(*args):
    try:
        return subprocess.run(["pactl", *args], capture_output=True, text=True, timeout=3).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def _senken():
    try:
        return {s["name"]: str(s.get("description")) for s in json.loads(_pactl("-f", "json", "list", "sinks"))}
    except (ValueError, KeyError, TypeError):
        return {}


def _ist_sample(beschreibung):
    if (gesucht := os.environ.get("STREAMDECK_SOUNDGERAET")) and beschreibung.lower().startswith(gesucht.lower()):
        return True
    return re.search(r"goxlr.*\bsample\b", beschreibung, re.I) is not None


def geraete():
    """(Sample channel of the GoXLR or None, default output or None, is previewing on the default output allowed)"""
    s = _senken()
    gesucht = os.environ.get("STREAMDECK_SOUNDGERAET", "").lower()
    passend = [n for n, b in s.items() if _ist_sample(b)]
    sample = next((n for n in passend if gesucht and s[n].lower().startswith(gesucht)), passend[0] if passend else None)
    standard = _pactl("get-default-sink").strip()
    standard = standard if standard in s else None
    return sample, standard, standard is not None and standard not in passend


def probegeraet():
    """Device for the preview. Never the Sample channel, that one is routed to the microphone."""
    _, standard, darf = geraete()
    if not standard:
        raise Meldung("No speakers or headphones were found.")
    if not darf:
        raise Meldung("Previewing is not possible right now: the default output is the “Sample” channel, everyone would hear it.")
    return standard


class Wiedergabe:
    """lies(n) returns at most n bytes, empty = finished. ende(ok) comes exactly once, also after stoppen()."""
    VORRAT_MS = 200  # bridges dropouts when a game keeps the PC busy

    def __init__(self, lies, rate, kanaele, faktor, geraet, ende):
        self.lies, self.ende, self.faktor, self.halt = lies, ende, faktor, False
        self.block = rate // 20 * kanaele * 2
        self.p = subprocess.Popen(["pacat", "--playback", "--raw", "--format=s16le", f"--rate={rate}", f"--channels={kanaele}", f"--device={geraet}",
                                   f"--latency-msec={self.VORRAT_MS}", "--volume=65536", "--client-name=Soundboard", "--stream-name=Sound"],
                                  stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, bufsize=0)
        # Small pipe, so that the “For me” slider takes effect right away while previewing
        fcntl.fcntl(self.p.stdin, fcntl.F_SETPIPE_SZ, 16384)
        self.seit = time.monotonic()
        self.faden = threading.Thread(target=self._laufen, daemon=True)

    def starten(self):
        self.faden.start()
        return self

    def _laufen(self):
        try:
            while not self.halt and (b := self.lies(self.block)):
                blick = memoryview(skaliert(np.frombuffer(b, "<i2"), self.faktor).tobytes())
                while blick:
                    blick = blick[self.p.stdin.write(blick):]
        except (OSError, ValueError):
            pass
        try:
            self.p.stdin.close()
        except OSError:
            pass
        code = self.p.wait()
        self.ende(self.halt or code == 0)

    def anhalten(self):
        self.halt = True
        self.p.kill()

    def stoppen(self):
        """Stops right away. Only returns once ende() has run. Do not call it from within ende()."""
        self.anhalten()
        self.faden.join()

    def sekunden(self):
        return max(0, time.monotonic() - self.seit - 0.04)  # the first sound comes after about 40 ms (measured)


class WavDatei:
    def __init__(self, p):
        falsch = Meldung("The file is not a suitable WAV file.")
        try:
            self.f = open(p, "rb")
        except (FileNotFoundError, NotADirectoryError):
            raise Meldung("The sound file is missing.") from None
        except ValueError:
            raise Meldung("The file path is invalid.") from None
        try:
            self.w = wave.open(self.f, "rb")
            self.rate, self.kanaele, n = self.w.getframerate(), self.w.getnchannels(), self.w.getnframes()
            if self.w.getsampwidth() != 2 or self.kanaele not in (1, 2) or not 8000 <= self.rate <= 192000:
                raise falsch
            if not n:
                raise Meldung("The sound is empty.")
        except (wave.Error, EOFError):
            self.f.close()
            raise falsch from None
        except BaseException:
            self.f.close()
            raise
        self.millisekunden = n * 1000 // self.rate

    def lies(self, menge):
        return self.w.readframes(menge // (self.kanaele * 2))

    def zu(self):
        self.f.close()


# ---- Long-running process for the plugin ----

class Player:
    """Any number of sounds play on top of each other, including the same one several times, PipeWire mixes them. If there are too many, the oldest gives way."""
    HOECHSTENS = 16

    def __init__(self):
        self.laeufe = []  # one list for each sound: playback for the others, plus possibly one for the user
        self.gemeldet = False
        self.schloss = threading.Lock()

    def sagen(self, zeile):
        with self.schloss:
            try:
                sys.stdout.write(zeile + "\n")
                sys.stdout.flush()
            except OSError:
                self.beenden()  # the plugin is gone

    def beenden(self):
        for w in sum(self.laeufe, []):
            w.p.kill()
        os._exit(0)

    def laufen(self):
        signal.signal(signal.SIGTERM, lambda *_: self.beenden())
        for z in sys.stdin:
            z = z.strip("\ufeff \r\n")
            if z == "stopp":
                self.stoppen()
            elif z.startswith("spiel "):
                t = z.split(" ", 3)
                nr = t[1] or "0"
                if len(t) < 4 or not re.fullmatch(r"-?\d+", t[2]):
                    self.sagen(f"fehler {nr} The command is incomplete.")
                    continue
                try:
                    self.spielen(nr, begrenzt(int(t[2]), 0, HOECHST_LAUT), t[3])
                except Exception as f:
                    self.sagen(f"fehler {nr} {fehlertext(f)}")
        self.beenden()

    def stoppen(self, anzahl=None):
        """Ends the oldest ones, without a number all. First tell them all, then wait: that way they go silent together."""
        weg, self.laeufe = self.laeufe[:anzahl], [] if anzahl is None else self.laeufe[anzahl:]
        for w in sum(weg, []):
            w.anhalten()
        for w in sum(weg, []):
            w.stoppen()

    def spielen(self, nr, laut, p):
        wav = WavDatei(p)
        try:
            sample, standard, darf = geraete()
            if not (sample or standard):
                raise Meldung("No audio device was found.")
            if not sample and not self.gemeldet:
                self.gemeldet = True
                self.sagen("geraet standard")
            self.laeufe = [l for l in self.laeufe if any(w.faden.is_alive() for w in l)]
            if len(self.laeufe) >= self.HOECHSTENS:
                self.stoppen(1)

            def ende(ok):
                wav.zu()
                self.sagen(f"ende {nr}" if ok else f"fehler {nr} The audio device is not available.")
            w = Wiedergabe(wav.lies, wav.rate, wav.kanaele, laut / 100, sample or standard, ende)
        except BaseException:
            wav.zu()
            raise
        # “ende” must not come before “start”, not even for very short sounds.
        self.sagen(f"start {nr} {wav.millisekunden}")
        lauf = [w.starten()]
        self.laeufe.append(lauf)
        if sample and darf:
            self._mithoeren(p, standard, lauf)

    def _mithoeren(self, p, geraet, lauf):
        """The same sound again, only for the user and with its own volume. If that fails, at least the others hear it."""
        try:
            if laut := mithoeren():
                wav = WavDatei(p)
                lauf.append(Wiedergabe(wav.lies, wav.rate, wav.kanaele, laut / 100, geraet, lambda ok: wav.zu()).starten())
        except (Meldung, OSError):
            pass


# ---- Calls ----

def uebernehmen(platz, quelle, anfang, ende, name):
    temp = None
    try:
        def zahl(s):
            try:
                z = float(s.replace(",", "."))
            except ValueError:
                z = math.nan
            if not math.isfinite(z):
                raise Meldung(f"“{s}” is not a number.")
            return z
        if not platz_gueltig(platz):
            raise Meldung(f"The button ID “{platz}” is invalid.")
        von, bis = zahl(anfang), zahl(ende)
        alt = lesen().get(platz)
        temp, auftrag = temp_neu(), Auftrag()
        a = holen(quelle, temp, auftrag)
        bis = a.dauer if bis <= 0 or bis > a.dauer else bis
        neu, still = speichern(platz, a, von, bis, name, a.laut if a.gespeichert or alt is None else laut_von(alt), auftrag)
        if still:
            print("hinweis There is almost nothing to hear in this selection.")
        print("ok " + json.dumps(neu, ensure_ascii=False))
        return 0
    except Exception as f:
        print("fehler " + fehlertext(f))
        return 1
    finally:
        if temp:
            shutil.rmtree(temp, ignore_errors=True)


def umziehen(von, nach):
    try:
        for p in von, nach:
            if not platz_gueltig(p):
                raise Meldung(f"The button ID “{p}” is invalid.")
        # An open window would not know about the swap and would replace the wrong sound when saving.
        with open(merker("fenster"), "w") as sperre:
            try:
                fcntl.flock(sperre, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise Meldung("A window is still open. Please close it first.") from None
            tauschen(von, nach)
        print("ok")
        return 0
    except Exception as f:
        print("fehler " + fehlertext(f))
        return 1


def main(args):
    for strom in (sys.stdin, sys.stdout):
        strom.reconfigure(encoding="utf-8", errors="surrogateescape", newline="\n")
    if not args:
        return Player().laufen()
    if args[0] == "--fenster" and len(args) in (2, 3):
        import soundfenster
        return soundfenster.zeigen(args[1], args[-1])
    if args[0] == "--uebernehmen" and len(args) == 6:
        return uebernehmen(*args[1:])
    if args[0] == "--tauschen" and len(args) == 3:
        return umziehen(*args[1:])
    print("fehler Unknown call.")
    return 1


if __name__ == "__main__":
    sys.modules["soundboard"] = sys.modules["__main__"]  # soundfenster.py uses exactly this module, not a second copy
    sys.exit(main(sys.argv[1:]))
