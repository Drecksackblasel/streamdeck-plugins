"""Gemeinsame Teile von frag-claude.py und claude-text.py: Verbindung zu Claude Code und Grundlagen der Fenster."""
import base64, json, os, re, shutil, signal, sys, threading, time, uuid
from pathlib import Path

from PyQt6.QtCore import QBuffer, QIODevice, QObject, QProcess, QProcessEnvironment, QTimer, QUrl, Qt, pyqtSignal
from PyQt6.QtGui import QColor, QDesktopServices, QFont, QPalette, QTextCharFormat, QTextCursor
from PyQt6.QtWidgets import QApplication, QPlainTextEdit, QPushButton, QTextBrowser, QWidget

import desktop

HIER = Path(__file__).resolve().parent
BASIS = Path.home() / ".local/share/streamdeck-claude"
ORDNER = BASIS / "bildschirm"
MERKORDNER = BASIS / "frag-offen"
CONFIG = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
PROGRAMME = ("frag-claude.py", "claude-text.py")

GRUND, FLAECHE, HELL, MATT, AKZENT = "#262624", "#30302e", "#f5f4ee", "#aaa8a0", "#c96442"


# ---- Prozesse ----

def _befehlszeile(pid):
    try:
        return Path(f"/proc/{int(pid)}/cmdline").read_bytes().decode("utf8", "replace").split("\0")
    except (OSError, ValueError):
        return []


def _ist_unser(pid, namen=PROGRAMME):
    return any(Path(teil).name in namen for teil in _befehlszeile(pid)[:3])


def _fenstermerker(name):
    return Path(os.environ["XDG_RUNTIME_DIR"]) / f"streamdeck-{name}.pid"


def altes_schliessen(name):
    """Nochmal gedrückt: altes Fenster zu, damit es nicht im Weg ist (und nicht mit aufs Bild kommt)."""
    merker = _fenstermerker(name)
    try:
        alt = int(merker.read_text())
    except (OSError, ValueError):
        alt = 0
    if alt and alt != os.getpid() and _ist_unser(alt, (name,)):
        try:
            os.kill(alt, signal.SIGTERM)
            for _ in range(40):
                if not merker.exists() or not _ist_unser(alt, (name,)):
                    break
                time.sleep(0.05)
            else:
                os.kill(alt, signal.SIGKILL)
        except ProcessLookupError:
            pass
        time.sleep(0.15)
    merker.write_text(str(os.getpid()))


def fenster_weg(name):
    """Sofort nach dem Schließen: Fenster ausblenden und Bescheid geben. Claude Code braucht danach noch gut eine Sekunde."""
    for w in QApplication.topLevelWidgets():
        w.hide()
    QApplication.processEvents()
    merker = _fenstermerker(name)
    try:
        if merker.read_text() == str(os.getpid()):
            merker.unlink()
    except OSError:
        pass


def anwendung():
    app = QApplication(sys.argv[:1])
    app.setQuitOnLastWindowClosed(False)
    app.setDesktopFileName("claude-taste")
    schrift = QFont("Noto Sans")
    schrift.setPointSizeF(11)
    app.setFont(schrift)
    app.setStyle("Fusion")
    p = QPalette()
    for rolle, farbe in ((QPalette.ColorRole.Window, GRUND), (QPalette.ColorRole.Base, FLAECHE), (QPalette.ColorRole.Button, FLAECHE),
                         (QPalette.ColorRole.WindowText, HELL), (QPalette.ColorRole.Text, HELL), (QPalette.ColorRole.ButtonText, HELL),
                         (QPalette.ColorRole.Highlight, AKZENT), (QPalette.ColorRole.HighlightedText, HELL), (QPalette.ColorRole.Link, AKZENT)):
        p.setColor(rolle, QColor(farbe))
    app.setPalette(p)
    signal.signal(signal.SIGTERM, lambda *_: app.quit())
    signal.signal(signal.SIGINT, lambda *_: app.quit())
    app.uhr = QTimer()  # gibt Python Gelegenheit, Signale zu bearbeiten
    app.uhr.timeout.connect(lambda: None)
    app.uhr.start(150)
    return app


# ---- Claude Code im Hintergrund: Zeilen mit JSON hinein und heraus ----

class Claude(QObject):
    text = pyqtSignal(str)
    fertig = pyqtSignal(object)   # None oder Fehlertext
    beendet = pyqtSignal(str)
    MODELL = "sonnet"

    def __init__(self, auftrag, werkzeuge=""):
        super().__init__()
        self.auftrag, self.werkzeuge = auftrag, werkzeuge
        self.sitzung = self.grund = None
        self.puffer, self.fehler = b"", b""
        self.p = QProcess(self)
        self.p.readyReadStandardOutput.connect(self._lesen)
        self.p.readyReadStandardError.connect(self._fehler)
        self.p.finished.connect(lambda *_: self._ende(self.fehler.decode("utf8", "replace").strip() or "Claude Code wurde beendet."))
        self.p.errorOccurred.connect(lambda f: f == QProcess.ProcessError.FailedToStart and self._ende("Claude Code ließ sich nicht starten."))

    def _ende(self, grund):
        self.grund = grund
        self.beendet.emit(grund)

    def starten(self):
        eigen = Path.home() / ".local/bin/claude"
        exe = shutil.which("claude") or (str(eigen) if eigen.exists() else None)
        if not exe:
            return self._ende("Claude Code (claude) wurde nicht gefunden.")
        ORDNER.mkdir(parents=True, exist_ok=True)
        umgebung = QProcessEnvironment.systemEnvironment()
        for k in umgebung.keys():  # sonst hält sich Claude für einen Teil einer anderen Sitzung
            if k == "CLAUDECODE" or k.startswith("CLAUDE_CODE_"):
                umgebung.remove(k)
        self.p.setProcessEnvironment(umgebung)
        self.p.setWorkingDirectory(str(ORDNER))
        args = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
                "--model", self.MODELL, "--tools", self.werkzeuge, "--strict-mcp-config", "--setting-sources", "", "--system-prompt", self.auftrag]
        if self.werkzeuge:
            args += ["--allowedTools", self.werkzeuge]
        self.p.start(exe, args)

    def _fehler(self):
        self.fehler = (self.fehler + bytes(self.p.readAllStandardError()))[-4000:]

    def _lesen(self):
        self.puffer += bytes(self.p.readAllStandardOutput())
        *zeilen, self.puffer = self.puffer.split(b"\n")
        for z in zeilen:
            try:
                j = json.loads(z)
            except ValueError:
                continue
            if isinstance(j, dict):
                self._zeile(j)

    def _zeile(self, j):
        kennung = j.get("session_id")
        if kennung and kennung != self.sitzung:
            self.sitzung = kennung
            _merken(kennung, self.p.processId())
        if j.get("type") == "stream_event":
            t = ((j.get("event") or {}).get("delta") or {}).get("text")
            if isinstance(t, str):
                self.text.emit(t)
        elif j.get("type") == "result":
            schief = j.get("is_error") is True or j.get("subtype") != "success"
            self.fertig.emit((j.get("result") or "Unbekannter Fehler") if schief else None)

    def fragen(self, text, bild=None):
        """Schickt Text und wahlweise ein QImage. False, wenn Claude Code nicht mehr läuft."""
        if self.p.state() == QProcess.ProcessState.NotRunning:
            return False
        inhalt = []
        if bild is not None:
            art, daten = _kodieren(bild)
            inhalt.append({"type": "image", "source": {"type": "base64", "media_type": art, "data": base64.b64encode(daten).decode()}})
        inhalt.append({"type": "text", "text": text})
        zeile = json.dumps({"type": "user", "message": {"role": "user", "content": inhalt}}) + "\n"
        return self.p.write(zeile.encode()) >= 0

    def behalten(self):
        if self.sitzung and _uuid(self.sitzung):
            (MERKORDNER / self.sitzung).unlink(missing_ok=True)

    def beenden(self):
        self.blockSignals(True)
        if self.p.state() == QProcess.ProcessState.NotRunning:
            return
        self.p.closeWriteChannel()
        # Claude Code schreibt beim Beenden noch seinen Verlauf fertig (rund 1,5 s). Vorher löschen brächte nichts.
        if not self.p.waitForFinished(4000):
            self.p.kill()
            self.p.waitForFinished(2000)


def _kodieren(bild):
    """PNG hält Schrift scharf. Wird es zu groß (Spiele, Videos), dann JPEG."""
    for art, name, guete in (("PNG", "image/png", -1), ("JPEG", "image/jpeg", 88)):
        b = QBuffer()
        b.open(QIODevice.OpenModeFlag.WriteOnly)
        bild.save(b, art, guete)
        daten = bytes(b.data())
        if len(daten) <= 3 * 1024 * 1024:
            break
    return name, daten


# ---- Aufräumen: Gespräche werden beim Schließen gelöscht ----
# Je offenem Gespräch liegt in MERKORDNER eine Datei mit seiner Kennung, darin die Prozessnummer. Nur was dort steht, wird
# gelöscht, auch nachträglich beim nächsten Start, falls das Fenster abgestürzt ist.

def _uuid(s):
    try:
        return str(uuid.UUID(s)) == s
    except (ValueError, AttributeError, TypeError):
        return False


def _merken(kennung, claude=0):
    if _uuid(kennung):
        MERKORDNER.mkdir(parents=True, exist_ok=True)
        (MERKORDNER / kennung).write_text(f"{os.getpid()} {claude}")


def _warten(merker):
    """Wurde das Fenster hart beendet, schreibt sein Claude Code vielleicht gerade noch zu Ende."""
    try:
        pid = int(merker.read_text().split()[1])
    except (OSError, ValueError, IndexError):
        return
    lebt = lambda: pid > 0 and "--system-prompt" in _befehlszeile(pid)
    ende = time.monotonic() + 4
    while lebt():
        if time.monotonic() > ende:
            os.kill(pid, signal.SIGKILL)
            ende += 1
        time.sleep(0.05)


def _gehoert_anderem(merker):
    try:
        pid = int(merker.read_text().split()[0])
    except (OSError, ValueError, IndexError):
        return False
    return pid != os.getpid() and _ist_unser(pid)


def reste_loeschen(nebenbei=False):
    if nebenbei:
        return threading.Thread(target=reste_loeschen).start()
    if not MERKORDNER.is_dir():
        return
    for m in list(MERKORDNER.iterdir()):
        if _uuid(m.name) and not _gehoert_anderem(m):
            _warten(m)
            _loeschen(m.name)


def _loeschen(kennung):
    projekt = re.sub(r"[^A-Za-z0-9]", "-", str(ORDNER))
    verlauf = CONFIG / "projects" / projekt
    temp = [Path(os.environ.get(v) or "/tmp") / f"claude-{os.getuid()}" / projekt / kennung for v in ("CLAUDE_CODE_TMPDIR", "TMPDIR")]
    try:
        (verlauf / f"{kennung}.jsonl").unlink(missing_ok=True)
        for d in (verlauf / kennung, CONFIG / "session-env" / kennung, CONFIG / "image-cache" / kennung, *temp):
            if d.is_dir() and not d.is_symlink():
                shutil.rmtree(d)
        (MERKORDNER / kennung).unlink(missing_ok=True)
    except OSError:
        pass  # der nächste Start versucht es wieder


# ---- Fenster ----

LINK = re.compile(r"https?://[^\s<>\"“”]+[^\s<>\"“”.,;:!?)\]}'’]")


class Verlauf(QTextBrowser):
    """Nur-Text-Anzeige mit Farben und anklickbaren Internetadressen."""

    def __init__(self):
        super().__init__()
        self.setOpenLinks(False)
        self.setFrameShape(QTextBrowser.Shape.NoFrame)
        self.setFocusPolicy(Qt.FocusPolicy.ClickFocus)
        self.setAccessibleName("Antwort")
        self.setStyleSheet(f"background:{GRUND}; color:{HELL};")
        self.anchorClicked.connect(lambda u: u.scheme() in ("http", "https") and QDesktopServices.openUrl(u))

    def laenge(self):
        return self.document().characterCount() - 1

    def anhaengen(self, text, farbe=HELL):
        c = QTextCursor(self.document())
        c.movePosition(QTextCursor.MoveOperation.End)
        f = QTextCharFormat()
        f.setForeground(QColor(farbe))
        c.insertText(text, f)
        balken = self.verticalScrollBar()
        balken.setValue(balken.maximum())

    def _ab(self, ab):
        c = QTextCursor(self.document())
        c.setPosition(ab)
        c.movePosition(QTextCursor.MoveOperation.End, QTextCursor.MoveMode.KeepAnchor)
        return c

    def nachbessern(self, ab):
        """Entfernt übrig gebliebene Sternchen und macht Internetadressen anklickbar."""
        c = self._ab(ab)
        alt = c.selectedText()
        if "**" in alt:
            c.insertText(alt.replace("**", "").replace("\u2029", "\n"))
            alt = self._ab(ab).selectedText()
        # Qt zählt in UTF-16, Python in Zeichen: Emojis davor verschieben die Stelle.
        stelle = lambda i: ab + len(alt[:i].encode("utf-16-le")) // 2
        for m in LINK.finditer(alt):
            c.setPosition(stelle(m.start()))
            c.setPosition(stelle(m.end()), QTextCursor.MoveMode.KeepAnchor)
            f = QTextCharFormat()
            f.setAnchor(True)
            f.setAnchorHref(m.group())
            f.setFontUnderline(True)
            f.setForeground(QColor("#e08a6b"))
            c.mergeCharFormat(f)


class Eingabe(QPlainTextEdit):
    abgeschickt = pyqtSignal()

    def __init__(self, name, platzhalter=""):
        super().__init__()
        self.setAccessibleName(name)
        self.setPlaceholderText(platzhalter)
        self.setFrameShape(QPlainTextEdit.Shape.NoFrame)
        self.setTabChangesFocus(True)
        self.setStyleSheet(f"background:{FLAECHE}; color:{HELL}; padding:6px; border-radius:6px;")

    def keyPressEvent(self, e):
        if e.key() in (Qt.Key.Key_Return, Qt.Key.Key_Enter) and not e.modifiers() & Qt.KeyboardModifier.ShiftModifier:
            self.abgeschickt.emit()
        elif e.key() == Qt.Key.Key_Escape:
            e.ignore()
        else:
            super().keyPressEvent(e)


def knopf(text, farbe=FLAECHE):
    b = QPushButton(text)
    hell = QColor(farbe).lighter(118).name()
    b.setStyleSheet(f"QPushButton{{background:{farbe}; color:{HELL}; border:1px solid {farbe}; border-radius:6px; padding:8px 16px;}}"
                    f"QPushButton:hover{{background:{hell};}} QPushButton:focus{{border-color:{HELL};}} QPushButton:disabled{{color:#7d7b75; background:{FLAECHE}; border-color:{FLAECHE};}}")
    return b


class Grundfenster(QWidget):
    def __init__(self, titel, breite, hoehe):
        super().__init__()
        self.setWindowTitle(titel)
        platz = (self.screen() or QApplication.primaryScreen()).availableSize()
        self.resize(min(breite, platz.width()), min(hoehe, platz.height()))

    def nach_vorne(self, fokus):
        """Plasma lässt neue Fenster manchmal hinten. Höchstens etwa zwei Sekunden lang nachhelfen, dann Ruhe geben."""
        self.show()
        self.raise_()
        self.activateWindow()
        fokus.setFocus()
        self._versuche = 0

        def pruefen():
            if not self.isVisible() or self.isActiveWindow():
                return
            self._versuche += 1
            try:
                for f in desktop.fenster():
                    if f["pid"] == os.getpid() and f["titel"].startswith(self.windowTitle()):
                        desktop.aktivieren(f["id"])
                        break
            except Exception:
                pass
            fokus.setFocus()
            if self._versuche < 8:
                QTimer.singleShot(150, pruefen)
        QTimer.singleShot(150, pruefen)

    def keyPressEvent(self, e):
        if e.key() == Qt.Key.Key_Escape:
            self.close()
        else:
            super().keyPressEvent(e)

    def closeEvent(self, e):
        e.accept()
        QApplication.quit()
