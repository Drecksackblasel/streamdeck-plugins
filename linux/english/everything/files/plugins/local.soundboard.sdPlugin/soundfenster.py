"""Window of the soundboard: load, trim, preview and save a sound. Modeled on SoundFenster.cs.

gemeinsam.py and desktop.py are next to it.
"""
import fcntl, io, math, re, shutil, socket, threading, time, unicodedata
from pathlib import Path

import numpy as np
from PyQt6.QtCore import QLineF, QRect, QRectF, Qt, QTimer, QUrl, pyqtSignal
from PyQt6.QtGui import QColor, QPainter, QPen
from PyQt6.QtNetwork import QLocalServer
from PyQt6.QtWidgets import QFileDialog, QLabel, QLineEdit, QMessageBox, QPushButton, QWidget

import desktop, gemeinsam
import soundboard as sb

GRUND, FLAECHE, HELL, MATT, AKZENT = gemeinsam.GRUND, gemeinsam.FLAECHE, gemeinsam.HELL, gemeinsam.MATT, gemeinsam.AKZENT
RAND, WARNUNG, ROT, BLASS, GRAU, AUSWAHL, ORANGE = "#42413e", "#f0aa6e", "#96342c", "#7a7872", "#686660", "#423a34", "#d97757"
LEER = "No sound yet. Paste a link above or drag a file here."
ENDUNGEN = "mp3 mp4 m4a wav ogg opus flac aac wma mkv webm mov avi wmv m4v mpg mpeg 3gp aif aiff".split()


# ---- Times ----

def zeit_text(s):
    """Up to one minute “12.5”, above that “3:07.5”. Hundredths only if there are any."""
    h = round(s * 100)
    rest = str(h % 100 // 10) if h % 10 == 0 else f"{h % 100:02}"
    sek = h // 100
    if sek < 60:
        return f"{sek}.{rest}"
    if sek < 3600:
        return f"{sek // 60}:{sek % 60:02}.{rest}"
    return f"{sek // 3600}:{sek // 60 % 60:02}:{sek % 60:02}.{rest}"


def zeit_lesen(t):
    m = re.fullmatch(r"(?:(?:(\d{1,2}):)?(\d{1,3}):)?(\d{1,5})(?:,(\d{1,3}))?\s*s?", t.strip().replace(".", ","), re.ASCII)
    return int(m[1] or 0) * 3600 + int(m[2] or 0) * 60 + int(m[3]) + float(f"0.{m[4] or 0}") if m else None


# ---- Waveform with two handles. Also shows the empty state and the loading progress. ----

class Wellenbild(QWidget):
    LASCHE, FUSS, LEISTE = 13, 34, 11
    geaendert = pyqtSignal()

    def __init__(self, eltern):
        super().__init__(eltern)
        self.setMouseTracking(True)
        self.setAccessibleName("Waveform")
        self.a = None
        self.von = self.bis = self.anfang = self.ende = 0.0  # visible range and selection in seconds
        self.strich = -1                                     # current position during the preview
        self.hinweis, self.laedt, self.anteil = LEER, False, -1
        self.zug, self.zug_abstand = None, 0
        self._spalten = (None, None)

    def setzen(self, a):
        self.a, self.von, self.bis, self.strich = a, 0.0, a.dauer, -1
        # One more value at the end, so that reduceat can limit the last column too
        self._tief, self._hoch = (np.append(w, w[-1]).astype(np.int32) for w in (a.tief, a.hoch))
        self._hoechste = max(int(self._hoch.max()), -int(self._tief.min()), 300)  # don't draw the noise of a silent file huge
        self._spalten = (None, None)
        self.anfang = 0.0
        self.ende = min(a.dauer, sb.HOECHST_SEKUNDEN) if a.vorhanden or a.gespeichert or a.dauer <= 30 else 10.0
        self.update()

    @property
    def kleinst(self):
        return min(0.05, self.a.dauer)

    def anfang_setzen(self, z):
        laenge = self.ende - self.anfang
        z = max(0, min(z, self.a.dauer - self.kleinst))
        if z > self.ende - self.kleinst:
            self.ende = min(self.a.dauer, z + laenge)
        self.anfang = z
        self.ende = min(self.ende, z + sb.HOECHST_SEKUNDEN)
        self._hinzeigen(self.anfang)

    def ende_setzen(self, z):
        laenge = self.ende - self.anfang
        z = max(self.kleinst, min(z, self.a.dauer))
        if z < self.anfang + self.kleinst:
            self.anfang = max(0, z - laenge)
        self.ende = min(z, self.anfang + sb.HOECHST_SEKUNDEN)
        self._hinzeigen(self.ende)

    def _hinzeigen(self, stelle):
        if not self.von <= stelle <= self.bis:
            self._schieben(stelle - (self.bis - self.von) / 2)
        self._neu()

    def _neu(self):
        self.update()
        self.geaendert.emit()

    def _schieben(self, neu):
        breite = self.bis - self.von
        self.von = max(0, min(neu, self.a.dauer - breite))
        self.bis = self.von + breite

    def _x(self, s):
        return (s - self.von) / (self.bis - self.von) * self.width()

    def _s(self, x):
        return self.von + x / self.width() * (self.bis - self.von)

    def _vergroessert(self):
        return self.bis - self.von < self.a.dauer - 0.001

    # ---- Drawing ----
    def paintEvent(self, _):
        p = QPainter(self)
        p.fillRect(self.rect(), QColor(FLAECHE))
        if self.a is None or self.laedt:
            return self._leer(p)
        w, unten = self.width(), self.height() - self.FUSS
        xa, xe = round(self._x(self.anfang)), round(self._x(self.ende))
        p.fillRect(xa, 0, max(1, xe - xa), unten + 4, QColor(AUSWAHL))
        tief, hoch = self._spaltenwerte(w)
        mitte, halb = (6 + unten) / 2, (unten - 6) / 2
        drin, draussen = [], []
        for x, (t, h) in enumerate(zip(tief, hoch)):
            y = mitte - halb * h / self._hoechste
            (drin if xa <= x < xe else draussen).append(QLineF(x + 0.5, y, x + 0.5, max(mitte - halb * t / self._hoechste, y + 1)))
        for linien, farbe in ((drin, ORANGE), (draussen, GRAU)):
            p.setPen(QColor(farbe))
            p.drawLines(linien)
        self._zeiten(p, unten + 5)
        self._griff(p, xa, unten, True)
        self._griff(p, xe, unten, False)
        if self.strich >= 0:
            p.fillRect(QRectF(self._x(self.strich) - 1, 0, 2, unten + 4), QColor(HELL))
        if self._vergroessert():
            oben, breite = self.height() - self.LEISTE, max(24, (self.bis - self.von) / self.a.dauer * w)
            p.fillRect(0, oben, w, self.LEISTE, QColor(GRUND))
            x = self.von / max(1e-9, self.a.dauer - (self.bis - self.von)) * (w - breite)
            p.fillRect(QRectF(x, oben + 3, breite, self.LEISTE - 4), QColor(GRAU))

    def _spaltenwerte(self, w):
        schluessel = (self.von, self.bis, w)
        if self._spalten[0] != schluessel:
            n = len(self._hoch) - 1
            stellen = ((self.von + np.arange(w + 1) / w * (self.bis - self.von)) * sb.RATE / sb.FELD).astype(np.int64)
            ab = stellen[:-1][stellen[:-1] < n]
            bis = np.minimum(n, np.maximum(ab + 1, stellen[1:len(ab) + 1]))
            paare = np.column_stack((ab, bis)).ravel()
            self._spalten = (schluessel, (np.minimum.reduceat(self._tief, paare)[::2].tolist(), np.maximum.reduceat(self._hoch, paare)[::2].tolist()))
        return self._spalten[1]

    def _leer(self, p):
        w, h = self.width(), self.height()
        p.setPen(QColor(HELL if self.laedt else MATT))
        if not self.laedt:
            p.drawText(self.rect(), Qt.AlignmentFlag.AlignCenter, self.hinweis)
            p.setPen(QPen(QColor(GRAU), 1, Qt.PenStyle.DashLine))
            p.drawRect(8, 8, w - 17, h - 17)
            return
        p.drawText(QRect(0, 0, w, h // 2 - 8), Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignBottom, self.hinweis)
        x, y, breite = (w - 320) / 2, h // 2 + 2, 320
        p.fillRect(QRectF(x, y, breite, 6), QColor("#464542"))
        if self.anteil >= 0:
            p.fillRect(QRectF(x, y, breite * min(1, self.anteil), 6), QColor(ORANGE))
        else:  # unknown: a piece moves back and forth
            t = time.monotonic() % 2
            p.fillRect(QRectF(x + breite * 0.75 * min(t, 2 - t), y, breite / 4, 6), QColor(ORANGE))

    def _zeiten(self, p, y):
        je_punkt = (self.bis - self.von) / self.width()
        schritt = next((s for s in (0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800) if s / je_punkt >= 70), 3600)
        schrift = self.font()
        schrift.setPixelSize(11)
        p.setFont(schrift)
        for i in range(math.ceil(self.von / schritt - 1e-6), int(self.bis / schritt + 1e-9) + 1):
            x, t = int(self._x(i * schritt)), zeit_text(i * schritt)
            if schritt >= 1:
                t = t.rsplit(".", 1)[0]
                t = t if ":" in t else t + " s"
            p.fillRect(x, y - 1, 1, 5, QColor(GRAU))
            if x + 4 + p.fontMetrics().horizontalAdvance(t) <= self.width():
                p.setPen(QColor(MATT))
                p.drawText(x + 4, y + 10, t)

    def _links_vom(self, x, anfang):
        """The tabs point outward, so both can still be grabbed when the selection is tiny. At the edge they flip inward."""
        return x >= self.LASCHE if anfang else x > self.width() - self.LASCHE

    def _griff(self, p, x, unten, anfang):
        if not -1 <= x <= self.width() + 1:
            return
        breit, hoch = self.LASCHE, 34
        oben, links = (unten - hoch) // 2 + 3, x - breit if self._links_vom(x, anfang) else x
        p.fillRect(min(self.width() - 2, max(0, x - 1)), 0, 2, unten + 4, QColor(HELL))
        p.fillRect(links, oben, breit, hoch, QColor(HELL))
        for i in (-2, 2):
            p.fillRect(links + breit // 2 + i, oben + 10, 1, hoch - 20, QColor("#5a5852"))

    # ---- Mouse ----
    def _treffer(self, x, y):
        if self._vergroessert() and y >= self.height() - self.LEISTE - 2:
            return "leiste"
        xa, xe, rand = round(self._x(self.anfang)), round(self._x(self.ende)), 4

        def bei(stelle, links):
            return stelle - (self.LASCHE if links else rand) <= x <= stelle + (rand if links else self.LASCHE)
        bei_a, bei_e = bei(xa, self._links_vom(xa, True)), bei(xe, self._links_vom(xe, False))
        if bei_a and bei_e:
            return "anfang" if x < (xa + xe) / 2 else "ende"
        return "anfang" if bei_a else "ende" if bei_e else "ganz"

    def mousePressEvent(self, e):
        if self.a is None or self.laedt or e.button() != Qt.MouseButton.LeftButton:
            return
        x = e.position().x()
        s, self.zug = self._s(x), self._treffer(x, e.position().y())
        if self.zug == "leiste":
            return self._leiste_ziehen(x)
        if self.zug == "ganz" and not self.anfang <= s <= self.ende:
            self._verschieben(s)  # Click next to the selection: it jumps there and keeps its length.
        self.zug_abstand = s - (self.ende if self.zug == "ende" else self.anfang)

    def mouseMoveEvent(self, e):
        if self.a is None or self.laedt:
            return self.unsetCursor()
        x = e.position().x()
        wo = self.zug or self._treffer(x, e.position().y())
        self.setCursor({"anfang": Qt.CursorShape.SizeHorCursor, "ende": Qt.CursorShape.SizeHorCursor, "leiste": Qt.CursorShape.ArrowCursor}.get(wo, Qt.CursorShape.PointingHandCursor))
        s = self._s(max(0, min(self.width(), x))) - self.zug_abstand
        if self.zug == "anfang":
            self.anfang = max(0, self.ende - sb.HOECHST_SEKUNDEN, min(self._runden(s), self.ende - self.kleinst))
            self._neu()
        elif self.zug == "ende":
            neu = self.a.dauer if s >= self.a.dauer - 0.005 else self._runden(s)
            self.ende = min(self.a.dauer, self.anfang + sb.HOECHST_SEKUNDEN, max(neu, self.anfang + self.kleinst))
            self._neu()
        elif self.zug == "ganz":
            self._verschieben(s)
        elif self.zug == "leiste":
            self._leiste_ziehen(x)

    def mouseReleaseEvent(self, _):
        self.zug = None

    def _verschieben(self, neu):
        laenge = self.ende - self.anfang
        self.anfang = max(0, min(self._runden(neu), self.a.dauer - laenge))
        self.ende = self.anfang + laenge
        self._neu()

    def _leiste_ziehen(self, x):
        self._schieben(x / self.width() * self.a.dauer - (self.bis - self.von) / 2)
        self.update()

    def _runden(self, s):
        """Zoomed out, tenths are enough, zoomed in it is accurate to hundredths."""
        return round(s, 1 if (self.bis - self.von) / self.width() > 0.02 else 2)

    def wheelEvent(self, e):
        e.accept()
        drehung = e.angleDelta().y()
        if self.a is None or self.laedt or not drehung:
            return
        x = e.position().x()
        s, breite = self._s(x), min(self.a.dauer, max(min(1, self.a.dauer), (self.bis - self.von) * 0.75 ** (drehung / 120)))
        self.von = max(0, min(s - x / self.width() * breite, self.a.dauer - breite))
        self.bis = self.von + breite
        self.update()


class Regler(QWidget):
    geaendert = pyqtSignal(int)

    def __init__(self, eltern, wert, name):
        super().__init__(eltern)
        self.wert = wert
        self.setAccessibleName(name)
        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)

    def setzen(self, wert):
        wert = sb.begrenzt(wert, 0, sb.HOECHST_LAUT)
        if wert != self.wert:
            self.wert = wert
            self.update()
            self.geaendert.emit(wert)

    def paintEvent(self, _):
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        y, breite = self.height() / 2, self.width() - 16
        x = 8 + breite * self.wert / sb.HOECHST_LAUT
        an = self.isEnabled()
        p.setPen(QPen(QColor("#54534f"), 4))
        p.drawLine(QLineF(8, y, 8 + breite, y))
        p.setPen(QPen(QColor(ORANGE if an else "#6e6c66"), 4))
        p.drawLine(QLineF(8, y, x, y))
        p.setPen(QPen(QColor(ORANGE), 2) if self.hasFocus() else Qt.PenStyle.NoPen)
        p.setBrush(QColor(HELL if an else "#82807a"))
        p.drawEllipse(QRectF(x - 7, y - 7, 14, 14))

    def _maus(self, e):
        if e.buttons() & Qt.MouseButton.LeftButton:
            self.setzen(round((e.position().x() - 8) / (self.width() - 16) * sb.HOECHST_LAUT))

    mousePressEvent = mouseMoveEvent = _maus

    def wheelEvent(self, e):
        e.accept()
        self.setzen(self.wert + 5 * (e.angleDelta().y() > 0) - 5 * (e.angleDelta().y() < 0))

    def keyPressEvent(self, e):
        k = Qt.Key
        if e.key() in (k.Key_Left, k.Key_Down):
            self.setzen(self.wert - 5)
        elif e.key() in (k.Key_Right, k.Key_Up):
            self.setzen(self.wert + 5)
        else:
            super().keyPressEvent(e)


class Zeitfeld(QLineEdit):
    schritt = pyqtSignal(int)
    uebernehmen = pyqtSignal()

    def wheelEvent(self, e):
        e.accept()
        if d := e.angleDelta().y():
            self.schritt.emit(1 if d > 0 else -1)

    def keyPressEvent(self, e):
        k = Qt.Key
        if e.key() in (k.Key_Up, k.Key_Down):
            self.uebernehmen.emit()
            self.schritt.emit(1 if e.key() == k.Key_Up else -1)
        elif e.key() in (k.Key_Return, k.Key_Enter):
            self.uebernehmen.emit()
            self.selectAll()
        else:
            super().keyPressEvent(e)

    def focusOutEvent(self, e):
        super().focusOutEvent(e)
        self.uebernehmen.emit()


def _quelle(daten):
    """File or link from what was dragged in, otherwise None."""
    for u in daten.urls():
        if u.isLocalFile():
            return u.toLocalFile()
    texte = [u.toString(QUrl.ComponentFormattingOption.FullyEncoded) for u in daten.urls()] + [daten.text()]
    return next((t.strip() for t in texte if sb.ist_link(t.strip())), None)


class SoundFenster(gemeinsam.Grundfenster):
    # Both only for tests: replace the clipboard, don't bring the window to the front.
    ablage = staticmethod(desktop.lesen)
    leise = False
    rufen = pyqtSignal(object)  # runs a function in the window thread

    def __init__(self, platz, ort):
        spalte, reihe = (int(t) + 1 for t in ort.split(","))
        self.platz, self.wo = platz, f"column {spalte}, row {reihe}"
        self.eintrag, self.gesperrt = None, None
        mit = sb.STANDARD_MITHOEREN
        try:
            self.eintrag = sb.lesen().get(platz)
            mit = sb.mithoeren()
        except Exception as f:
            self.gesperrt = sb.fehlertext(f)
        super().__init__(f"{'Add' if self.eintrag is None else 'Edit'} sound ({self.wo})", 780, 674)
        self.setFixedSize(780, 674)
        self.setAcceptDrops(True)
        self.setStyleSheet("QWidget{font-size:14px;}")
        self.rufen.connect(lambda f: f())
        self.temp = self.auftrag = self.faden = self.aufnahme = self.wiedergabe = None
        self.probe_anfang = 0
        self.verschiebt = False   # closed in order to move the sound to another button on the deck
        self.laut_vorher = None   # slider before a restored sound brought its own volume
        self.still_bestaetigt = self.schreibt = self.waehlt = self.oeffnet_nur = self.abgelehnt = self.zu = False
        self.nur_mit_sound = []
        self._aufbau(mit)
        self.alt = self._angaben()
        self.uhr = QTimer(self, interval=30, timeout=self._tick)
        self.frage_uhr = QTimer(self, interval=4000, singleShot=True, timeout=self._frage_zurueck)
        self._frage_zurueck()
        self._zustand()
        if self.gesperrt:
            self.melden(self.gesperrt, True)

    # ---- Layout ----
    def _beschriftung(self, text, x, y, breite, farbe=HELL, klein=False):
        b = QLabel(text, self)
        b.setTextFormat(Qt.TextFormat.PlainText)
        b.setGeometry(x, y, breite, 22)
        b.setStyleSheet(f"QLabel{{color:{farbe}; font-size:{13 if klein else 14}px;}} QLabel:disabled{{color:{BLASS};}}")
        return b

    def _farbe(self, knopf, farbe):
        knopf.setStyleSheet(f"QPushButton{{background:{farbe}; color:{HELL}; border:1px solid {farbe}; border-radius:5px; padding:0;}}"
                            f"QPushButton:hover{{background:{QColor(farbe).lighter(118).name()};}} QPushButton:focus{{border-color:{HELL};}}"
                            f"QPushButton:disabled{{background:{FLAECHE}; border-color:{FLAECHE}; color:{BLASS};}}")

    def _taste(self, text, farbe, x, y, breite, hoehe, tun, eltern=None):
        k = QPushButton(text, eltern or self)
        k.setGeometry(x, y, breite, hoehe)
        self._farbe(k, farbe)
        k.clicked.connect(lambda *_: tun())
        return k

    def _feld(self, feld, name, x, y, breite):
        feld.setParent(self)
        feld.setAccessibleName(name)
        feld.setGeometry(x, y, breite, 34)
        feld.setStyleSheet(f"QLineEdit{{background:{FLAECHE}; color:{HELL}; border:1px solid {FLAECHE}; border-radius:5px; padding:0 8px;}}"
                           f"QLineEdit:focus{{border-color:{GRAU};}} QLineEdit:disabled{{color:{MATT};}}")
        return feld

    def _aufbau(self, mit):
        nur = self.nur_mit_sound
        self._beschriftung("Link to a video or sound (YouTube, TikTok and many other sites)", 20, 14, 740)
        self.link = self._feld(QLineEdit(), "Link", 20, 40, 470)
        self.link.returnPressed.connect(self.link_laden)
        self.laden = self._taste("Load", AKZENT, 500, 40, 100, 34, self.link_laden)
        self.datei = self._taste("Choose file …", RAND, 610, 40, 150, 34, lambda: self.datei_waehlen())
        self._beschriftung("Or drag a file into this window: MP3, MP4, WAV and almost anything else.", 20, 80, 570, MATT, True)
        self.geloeschte = self._taste("Deleted …", RAND, 610, 78, 150, 28, lambda: self.datei_waehlen(sb.geloeschte()))
        self.geloeschte.setToolTip("Restore a deleted sound, with picture, name and volume")
        self.geloeschte.setVisible(not self.gesperrt and sb.geloeschte() is not None)

        self.welle = Wellenbild(self)
        self.welle.setGeometry(20, 110, 740, 190)
        self.welle.geaendert.connect(self._ausschnitt_geaendert)
        self.laden_aus = self._taste("Cancel loading", RAND, 290, 121, 160, 32, self._laden_abbrechen, self.welle)
        self.laden_aus.hide()
        self.rad = self._beschriftung("Drag the white handles. A click moves the selection, the mouse wheel zooms in.", 20, 304, 740, MATT, True)

        self.anfang, self.ende = self._zeitfeld("Start", 20, True), self._zeitfeld("End", 262, False)
        self.laenge = self._beschriftung("", 492, 342, 268, MATT)

        self.probe = self._taste("▶  Preview", RAND, 20, 386, 160, 36, lambda: self.probe_stoppen() if self.wiedergabe else self.probe_starten())
        nur += [self.probe, self._beschriftung("Only you hear this, as loud as set under “For me”.", 192, 393, 560, MATT)]

        def regler(text, y, wert, name):
            r = Regler(self, wert, name)
            r.setGeometry(152, y - 4, 520, 30)
            prozent = self._beschriftung(f"{wert} %", 684, y, 76)
            prozent.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
            r.geaendert.connect(lambda w: prozent.setText(f"{w} %"))
            nur.extend([self._beschriftung(text, 20, y, 130), r, prozent])
            return r
        self.laut = regler("For others", 441, sb.laut_von(self.eintrag), "Volume for others")
        self.mit = regler("For me", 481, mit, "Volume for me, applies to all sounds")
        self.mit.setToolTip("Applies to all sounds")
        self.mit.geaendert.connect(self._mit_geaendert)

        self.name = self._feld(QLineEdit(), "Name", 112, 520, 648)
        self.name.setMaxLength(60)
        self.name.setText(sb.text(self.eintrag, "name"))
        self.name.returnPressed.connect(lambda: self.speichern.isEnabled() and self.sound_speichern())
        nur += [self._beschriftung("Name", 20, 526, 90), self.name]

        self.status = self._beschriftung("", 20, 562, 740)
        self.status.setFixedHeight(42)
        self.status.setWordWrap(True)
        self.status.setAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignTop)

        self.loeschen = self._taste("Delete", RAND, 20, 618, 170, 38, self.sound_loeschen)
        self.loeschen.setToolTip("Clears the button. You can restore the sound with “Deleted …”.")
        self.verschieben = self._taste("Move …", RAND, 200, 618, 160, 38, self.sound_verschieben)
        self.verschieben.setToolTip("Then press the button on the Stream Deck where the sound should go. It can be on another page.")
        for k in (self.loeschen, self.verschieben):
            k.setVisible(self.eintrag is not None)
        self.abbrechen = self._taste("Cancel", RAND, 500, 618, 120, 38, self.close)
        self.speichern = self._taste("Save", AKZENT, 630, 618, 130, 38, self.sound_speichern)
        nur.append(self.speichern)

    def _zeitfeld(self, text, x, ist_anfang):
        def schritt(zehntel):
            if self.aufnahme:
                alt = self.welle.anfang if ist_anfang else self.welle.ende
                self._zeit_setzen(ist_anfang, round(alt * 10 + zehntel) / 10)
        weniger = self._taste("–", RAND, x + 62, 336, 32, 34, lambda: schritt(-1))
        feld = self._feld(Zeitfeld(), text, x + 97, 336, 84)
        mehr = self._taste("+", RAND, x + 184, 336, 32, 34, lambda: schritt(1))
        for k, tipp in ((weniger, "earlier"), (mehr, "later")):
            k.setFocusPolicy(Qt.FocusPolicy.NoFocus)
            k.setToolTip(f"0,1 Sekunden {tipp}")
        feld.setAlignment(Qt.AlignmentFlag.AlignCenter)
        feld.schritt.connect(schritt)
        feld.uebernehmen.connect(lambda: self._zeit_uebernehmen(feld, ist_anfang))
        self.nur_mit_sound += [self._beschriftung(text, x, 342, 62), weniger, feld, mehr]
        return feld

    def _zeit_setzen(self, ist_anfang, s):
        if ist_anfang:
            return self.welle.anfang_setzen(s)
        grenze = self.welle.anfang + sb.HOECHST_SEKUNDEN
        self.welle.ende_setzen(s)
        if s > grenze and self.aufnahme.dauer > grenze:
            self.melden("A sound can be at most 5 minutes long. For a later part, set the start first.", True)

    def _zeit_uebernehmen(self, feld, ist_anfang):
        if not self.aufnahme or not feld.isModified():
            return
        feld.setModified(False)
        s = zeit_lesen(feld.text())
        self._felder_zeigen() if s is None else self._zeit_setzen(ist_anfang, s)

    def _felder_zeigen(self):
        da, w = self.aufnahme is not None, self.welle
        laenge = w.ende - w.anfang
        self.anfang.setText(zeit_text(w.anfang) if da else "")
        self.ende.setText(zeit_text(w.ende) if da else "")
        self.laenge.setText(f"Length: {zeit_text(laenge)} {'seconds' if laenge < 60 else 'minutes'}" if da else "")

    def _ausschnitt_geaendert(self):
        self.probe_stoppen()
        self.still_bestaetigt = False
        self.melden("")
        self._felder_zeigen()

    # ---- Window ----
    def zeigen(self):
        self.show() if self.leise else self.nach_vorne(self.link)
        if self.gesperrt:
            return
        if self.eintrag is not None:
            p = sb.pfad(sb.text(self.eintrag, "datei"))
            if p:
                return self.quelle_laden(str(p), True)
            return self.melden("The saved sound file is missing. You can load a new sound or clear the button with “Delete”.", True)
        try:
            t = self.ablage().strip()
        except Exception:
            t = ""
        if len(t) < 2000 and sb.ist_link(t):
            self.link.setText(t)
            self.link.selectAll()
            self.melden("The link comes from your clipboard. Click “Load” to use it.")

    def hervorholen(self):
        if self.isMinimized():
            self.showNormal()
        if not self.leise:
            self.nach_vorne(self.focusWidget() or self.link)

    def _angaben(self):
        return self.name.text(), self.laut.wert, self.mit.wert

    def ungespeichert(self):
        """Would anything be lost when closing? Opening the sound that is already saved does not count."""
        if self.waehlt or any(f.isModified() for f in (self.link, self.anfang, self.ende)) or self.auftrag and not self.oeffnet_nur:
            return True
        a, w = self.aufnahme, self.welle
        return a is not None and (not a.vorhanden or w.anfang > 0 or w.ende < min(a.dauer, sb.HOECHST_SEKUNDEN) or self._angaben() != self.alt)

    def gerufen(self, platz):
        """A button was pressed while this window is open. Answer: frei = it closes, otherwise it stays."""
        if platz == self.platz:
            QTimer.singleShot(0, self.hervorholen)
            return "bleibt"
        if self.schreibt or not self.ungespeichert():  # when saving it closes by itself afterwards
            QTimer.singleShot(0, lambda: self.schreibt or self.close())
            return "frei"
        self.abgelehnt = self.auftrag is not None  # show again after loading
        self._gehoert_melden()
        QTimer.singleShot(0, self.hervorholen)
        return "bleibt"

    def _gehoert_melden(self):
        self.melden(f"This window belongs to the button in {self.wo} and is not saved yet. Save or cancel first, then press the other button again.", True)

    def keyPressEvent(self, e):
        k = self.focusWidget()
        if e.key() in (Qt.Key.Key_Return, Qt.Key.Key_Enter) and isinstance(k, QPushButton):
            k.click()
        else:
            super().keyPressEvent(e)

    def closeEvent(self, e):
        if self.schreibt:  # takes a few seconds at most
            return e.ignore()
        self.zu = True
        super().closeEvent(e)

    def aufraeumen(self):
        """After the end of the event loop, also after SIGTERM."""
        self.zu = True
        self.hide()
        self.uhr.stop()
        self.frage_uhr.stop()
        self.probe_stoppen()
        if self.auftrag and not self.schreibt:
            self.auftrag.abbrechen()
        if self.faden:
            self.faden.join(5)
        if self.temp:
            shutil.rmtree(self.temp, ignore_errors=True)

    def melden(self, text, warnung=False):
        self.status.setStyleSheet(f"color:{WARNUNG if warnung else MATT}; font-size:13px;")
        self.status.setText(text)

    def _zustand(self):
        frei = not self.gesperrt and self.auftrag is None
        for w in self.nur_mit_sound:
            w.setEnabled(frei and self.aufnahme is not None)
        for w in (self.link, self.laden, self.datei, self.geloeschte, self.loeschen):
            w.setEnabled(frei)
        self.verschieben.setEnabled(not self.gesperrt and not self.schreibt and (frei or self.oeffnet_nur))  # the sound does not have to be opened for this
        self.abbrechen.setEnabled(not self.schreibt)
        self.rad.setVisible(self.aufnahme is not None and not self.welle.laedt)
        self._felder_zeigen()
        if self.auftrag:
            self.uhr.start()

    def _tick(self):
        if self.wiedergabe:
            self.welle.strich = min(self.welle.ende, self.probe_anfang + self.wiedergabe.sekunden())
        elif not self.welle.laedt:
            self.uhr.stop()
        self.welle.update()

    # ---- Loading ----
    def dragEnterEvent(self, e):
        if not self.gesperrt and self.auftrag is None and _quelle(e.mimeData()):
            e.setDropAction(Qt.DropAction.CopyAction)
            e.accept()

    def dropEvent(self, e):
        q = _quelle(e.mimeData())
        e.setDropAction(Qt.DropAction.CopyAction)
        e.accept()
        if sb.ist_link(q):
            self.link.setText(q)
        self.activateWindow()
        QTimer.singleShot(0, lambda: self.quelle_laden(q))  # otherwise the other program waits for us

    def link_laden(self):
        t = self.link.text().strip()
        if t.startswith("file://"):
            t = QUrl(t).toLocalFile()
        if not t:
            self.melden("Please paste a link above first.", True)
            return self.link.setFocus()
        if not sb.ist_link(t) and re.fullmatch(r"(www\.|m\.|vm\.)?[a-z0-9-]+\.[a-z]{2,6}/\S+", t, re.I):
            t = "https://" + t
            self.link.setText(t)
        try:
            datei = Path(t.strip('"')).expanduser().is_file()
        except (OSError, ValueError, RuntimeError):
            datei = False
        if not sb.ist_link(t) and not datei:
            self.melden("This is not a link. It must start with http:// or https://.", True)
            return self.link.setFocus()
        self.quelle_laden(t)

    def datei_waehlen(self, ordner=None):
        """ordner: the one with the deleted sounds, otherwise None."""
        muster = " ".join(f"*.{e} *.{e.upper()}" for e in ENDUNGEN)
        titel, filter_ = ("Restore a deleted sound", "Deleted sounds (*.wav *.WAV)") if ordner else ("Choose a sound or video", f"Sounds and videos ({muster});;All files (*)")
        self.waehlt = True
        try:
            p, _ = QFileDialog.getOpenFileName(self, titel, str(ordner or ""), filter_)
        finally:
            self.waehlt = False
        if p and not self.zu:
            self.quelle_laden(p)

    def _laden_abbrechen(self):
        if self.auftrag:
            self.auftrag.abbrechen()
        self.laden_aus.setEnabled(False)

    def quelle_laden(self, quelle, vorhanden=False):
        if self.auftrag or self.gesperrt or self.zu:
            return
        self.probe_stoppen()
        self._frage_zurueck()
        self.melden("")
        self.oeffnet_nur, w = vorhanden, self.welle

        def fortschritt(text, anteil):
            def zeigen():
                if self.auftrag is meiner and not meiner.aus:
                    w.hinweis, w.anteil = text, anteil
            self.rufen.emit(zeigen)
        meiner = self.auftrag = sb.Auftrag(fortschritt)
        w.laedt, w.hinweis, w.anteil = True, "Opening the sound …" if vorhanden else "One moment …", -1
        self.laden_aus.setEnabled(True)
        self.laden_aus.show()

        def arbeit():
            neu = fehler = None
            try:
                self.temp = self.temp or sb.temp_neu()
                neu = sb.holen(quelle, self.temp, meiner)
            except sb.Abgebrochen:
                pass
            except Exception as f:
                fehler = sb.fehlertext(f)
            self.rufen.emit(lambda: self._geladen(neu, fehler, vorhanden))
        self._zustand()
        self.faden = threading.Thread(target=arbeit, daemon=True)
        self.faden.start()

    def _geladen(self, neu, fehler, vorhanden):
        abgebrochen, self.auftrag, w = self.auftrag.aus, None, self.welle
        w.laedt = False
        self.laden_aus.hide()
        if neu and not abgebrochen:
            if self.aufnahme:
                self.aufnahme.weg()
            self.aufnahme, neu.vorhanden = neu, vorhanden
            if vorhanden:
                neu.quelle = sb.text(self.eintrag, "quelle")
            elif neu.gespeichert:
                self.name.setText(neu.titel)
                self.laut_vorher = self.laut.wert if self.laut_vorher is None else self.laut_vorher
                self.laut.setzen(neu.laut)
            else:
                self.name.setText(sb.kurzer_name(neu.titel))
                if self.laut_vorher is not None:
                    self.laut.setzen(self.laut_vorher)
                    self.laut_vorher = None
            w.setzen(neu)
            self.still_bestaetigt = False
            if neu.gespeichert and not vorhanden:
                self.melden(("Restored, the picture is included." if neu.vorschau else "Restored. There is no picture for it.") + " Click “Save” to use it.")
            elif neu.dauer > 30 and not vorhanden:
                self.melden("The first 10 seconds are selected. Click the waveform to use another part.")
            if self.abgelehnt:
                self._gehoert_melden()
        else:
            if neu:
                neu.weg()
            w.hinweis = LEER
            self.melden("Loading canceled." if abgebrochen else fehler, not abgebrochen)
        self.abgelehnt = False
        w.update()
        self._zustand()
        if self.aufnahme and not self.leise:
            self.probe.setFocus()

    # ---- Preview, always on the default device ----
    def _mit_geaendert(self, wert):
        if self.wiedergabe:
            self.wiedergabe.faktor = wert / 100

    def probe_starten(self):
        self.probe_stoppen()
        if not self.aufnahme:
            return
        try:
            geraet = sb.probegeraet()
            werte, still = sb.ausschnitt(self.aufnahme, *sb.grenzen(self.aufnahme, self.welle.anfang, self.welle.ende))
            self.melden("There is almost nothing to hear in this selection." if still else "", still)

            def ende(ok):
                self.rufen.emit(lambda: self._probe_zu_ende(w, ok))
            w = sb.Wiedergabe(io.BytesIO(werte.tobytes()).read, sb.RATE, 2, self.mit.wert / 100, geraet, ende)
            self.wiedergabe, self.probe_anfang = w, self.welle.anfang
            w.starten()
            self.probe.setText("■  Stopp")
            self.uhr.start()
        except Exception as f:
            self.melden(sb.fehlertext(f), True)

    def _probe_zu_ende(self, w, ok):
        if self.wiedergabe is w:
            self.probe_stoppen()
            if not ok:
                self.melden("The audio device is not available.", True)

    def probe_stoppen(self):
        if self.wiedergabe:
            w, self.wiedergabe = self.wiedergabe, None
            w.stoppen()
            self.welle.strich = -1
            self.welle.update()
            self.probe.setText("▶  Preview")

    # ---- Saving and deleting ----
    def sound_speichern(self):
        if not self.aufnahme or self.auftrag:
            return
        self.probe_stoppen()
        self._zeit_uebernehmen(self.anfang, True)
        self._zeit_uebernehmen(self.ende, False)
        name = "".join(" " if z.isspace() else z for z in self.name.text() if z.isspace() or unicodedata.category(z) not in ("Cc", "Co", "Cn"))
        name = re.sub(r"\s+", " ", name).strip() or "Sound"
        a, laut, mit, von, bis = self.aufnahme, self.laut.wert, self.mit.wert, self.welle.anfang, self.welle.ende
        nur_angaben = a.vorhanden and von == 0 and bis >= a.dauer
        if not nur_angaben and not self.still_bestaetigt:
            try:
                still = sb.pegel(a.werte(*sb.grenzen(a, von, bis))) is None
            except OSError as f:
                return self.melden(sb.fehlertext(f), True)
            if still:
                self.still_bestaetigt = True
                return self.melden("There is almost nothing to hear in this selection. If that is intended, click “Save” again.", True)
        self.melden("Saving …")
        self.auftrag, self.schreibt, self.oeffnet_nur = sb.Auftrag(), True, False

        def arbeit():
            fehler = None
            try:
                # The sound comes last: nothing may fail after that, because its picture in “Deleted” is gone by then.
                if mit != self.alt[2]:
                    sb.mithoeren_setzen(mit)
                if nur_angaben:
                    sb.nur_angaben(self.platz, name, laut)
                else:
                    sb.speichern(self.platz, a, von, bis, name, laut, self.auftrag)
            except Exception as f:
                fehler = sb.fehlertext(f)
            self.rufen.emit(lambda: self._gespeichert(fehler))
        self._zustand()
        self.faden = threading.Thread(target=arbeit, daemon=True)
        self.faden.start()

    def _gespeichert(self, fehler):
        self.auftrag, self.schreibt = None, False
        if fehler is None:
            self.close()
            return
        self.melden("Saving failed. " + fehler, True)
        self._zustand()

    def _frage_zurueck(self):
        self.frage_uhr.stop()
        self.loeschen.setText("Delete")
        self._farbe(self.loeschen, RAND)

    def sound_verschieben(self):
        """The user picks the target on the deck, also on another page. The plugin takes care of that."""
        self._frage_zurueck()
        if self.ungespeichert():
            return self.melden("Something here is not saved yet. Click “Save” or “Cancel” first, then hold the button again and move it.", True)
        self.verschiebt = True
        self.close()

    def sound_loeschen(self):
        if not self.frage_uhr.isActive():
            self.loeschen.setText("Really delete?")
            self._farbe(self.loeschen, ROT)
            return self.frage_uhr.start()
        self._frage_zurueck()
        self.probe_stoppen()
        try:
            sb.loeschen(self.platz)
            self.close()
        except Exception as f:
            self.melden("Deleting failed. " + sb.fehlertext(f), True)


# ---- There is only ever one window ----

def _fragen(verbindung, platz):
    """Tells the open window which button was pressed. None = nobody answers (yet)."""
    try:
        with socket.socket(socket.AF_UNIX) as s:
            s.settimeout(3)
            s.connect(str(verbindung))
            s.sendall(f"{platz}\n".encode())
            return s.recv(100).decode().strip() or None
    except OSError:
        return None


def _belegen(sperre, verbindung, platz):
    """True if this window may open."""
    ende, frei = time.monotonic() + 5, False
    while time.monotonic() < ende:
        try:
            fcntl.flock(sperre, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except BlockingIOError:
            pass
        if not frei:
            antwort = _fragen(verbindung, platz)
            if antwort == "bleibt":
                return False
            frei = antwort == "frei"
        time.sleep(0.05)
    return False


def zeigen(platz, ort):
    if not (sb.platz_gueltig(platz) and sb.platz_gueltig(ort)):
        app = gemeinsam.anwendung()
        QMessageBox.warning(None, "Soundboard", f"The button ID “{platz}” is invalid.")
        return 1
    try:
        verbindung = sb.merker("sock")
    except (sb.Meldung, OSError) as f:
        app = gemeinsam.anwendung()
        QMessageBox.warning(None, "Soundboard", sb.fehlertext(f))
        return 1
    with open(sb.merker("fenster"), "w") as sperre:
        if not _belegen(sperre, verbindung, platz):
            return 0
        app = gemeinsam.anwendung()
        fenster, server = SoundFenster(platz, ort), QLocalServer()
        QLocalServer.removeServer(str(verbindung))  # leftovers of a crashed window, after all the lock is ours
        server.setSocketOptions(QLocalServer.SocketOption.UserAccessOption)

        def verbunden():
            s = server.nextPendingConnection()

            def lies():
                if s.canReadLine():
                    s.write(f"{fenster.gerufen(bytes(s.readLine()).decode('utf8', 'replace').strip())}\n".encode())
                    s.flush()
                    s.disconnectFromServer()
            s.readyRead.connect(lies)
            s.disconnected.connect(s.deleteLater)
            lies()
        server.newConnection.connect(verbunden)
        server.listen(str(verbindung))
        QTimer.singleShot(0, fenster.zeigen)
        try:
            app.exec()
        finally:
            server.close()
            fenster.aufraeumen()
    return sb.CODE_VERSCHIEBEN if fenster.verschiebt else 0
