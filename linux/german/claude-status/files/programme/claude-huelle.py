#!/usr/bin/env python3
"""Startet Claude Code in einem eigenen Pseudo-Terminal, damit das Stream Deck Tasten hineinschicken kann.

  claude-huelle.py [programm argumente ...]      ohne Angabe: claude

Alles läuft unverändert durch. Über den Socket $XDG_RUNTIME_DIR/streamdeck-claude/<pid von Claude>.sock kommen
ausschließlich die Tastencodes 27 (Esc), 32 (Leertaste) und 49 ("1") hinein, je Zeile einer, Antwort "ok" oder "nein".
"""
import fcntl, os, pty, select, signal, socket, sys, termios, tty
from pathlib import Path

ERLAUBT = {b"27": b"\x1b", b"32": b" ", b"49": b"1"}
ORDNER = Path(os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}") / "streamdeck-claude"


def aufraeumen():
    """Sockets beendeter Sitzungen löschen."""
    for s in ORDNER.glob("*.sock"):
        try:
            os.kill(int(s.stem), 0)
        except (ProcessLookupError, ValueError):
            s.unlink(missing_ok=True)
        except PermissionError:
            pass


def lauschen(pid):
    ORDNER.mkdir(mode=0o700, exist_ok=True)
    ORDNER.chmod(0o700)
    aufraeumen()
    pfad = ORDNER / f"{pid}.sock"
    pfad.unlink(missing_ok=True)
    s = socket.socket(socket.AF_UNIX)
    alt = os.umask(0o177)
    try:
        s.bind(str(pfad))
    finally:
        os.umask(alt)
    s.listen(4)
    s.setblocking(False)
    return s, pfad


def main():
    befehl = sys.argv[1:] or ["claude"]
    if not (os.isatty(0) and os.isatty(1)):
        os.execvp(befehl[0], befehl)

    signale_r, signale_w = os.pipe2(os.O_NONBLOCK | os.O_CLOEXEC)
    vorher = termios.tcgetattr(0)
    groesse = fcntl.ioctl(0, termios.TIOCGWINSZ, b"\0" * 8)
    kind, fd = pty.fork()
    if not kind:
        try:
            fcntl.ioctl(0, termios.TIOCSWINSZ, groesse)
            termios.tcsetattr(0, termios.TCSANOW, vorher)
            os.execvp(befehl[0], befehl)
        except OSError as e:
            print(f"{befehl[0]}: {e.strerror}", file=sys.stderr)
        os._exit(127)

    signal.set_wakeup_fd(signale_w, warn_on_full_buffer=False)
    for s in (signal.SIGCHLD, signal.SIGWINCH, signal.SIGTERM, signal.SIGHUP, signal.SIGINT, signal.SIGQUIT):
        signal.signal(s, lambda *_: None)
    os.set_blocking(fd, False)
    # Ohne Socket läuft Claude trotzdem, nur eben ohne Stream-Deck-Tasten.
    try:
        server, pfad = lauschen(kind)
    except OSError:
        server = pfad = None

    kunden, zum_kind, eingabe, status = {}, bytearray(), True, None
    try:
        tty.setraw(0)
        while status is None:
            lesen = [fd, signale_r, *kunden] + ([server] if server else [])
            # Hängt Claude, nicht endlos Eingaben ansammeln.
            if eingabe and len(zum_kind) < 1 << 20:
                lesen.append(0)
            bereit, schreibbar, _ = select.select(lesen, [fd] if zum_kind else [], [])
            if signale_r in bereit:
                for s in os.read(signale_r, 512):
                    if s == signal.SIGWINCH:
                        fcntl.ioctl(fd, termios.TIOCSWINSZ, fcntl.ioctl(0, termios.TIOCGWINSZ, b"\0" * 8))
                    elif s == signal.SIGCHLD:
                        p, st = os.waitpid(kind, os.WNOHANG | os.WUNTRACED)
                        if p and os.WIFSTOPPED(st):
                            os.kill(kind, signal.SIGCONT)  # Strg+Z: Hier gibt es keine Shell, die es fortsetzen könnte
                        elif p:
                            status = st
                    else:
                        os.kill(kind, s)
            if fd in bereit:
                try:
                    if daten := os.read(fd, 65536):
                        ausgeben(daten)
                except BlockingIOError:
                    pass
                except OSError:  # Terminal zu, also ist Claude beendet
                    if status is None:
                        status = os.waitpid(kind, 0)[1]
                    break
            if 0 in bereit:
                try:
                    daten = os.read(0, 65536)
                except OSError:
                    daten = b""
                eingabe = bool(daten)
                zum_kind += daten
                if not daten:
                    os.kill(kind, signal.SIGHUP)
            if server in bereit:
                k = server.accept()[0]
                k.setblocking(False)
                kunden[k] = b""
            for k in [k for k in bereit if k in kunden]:
                try:
                    daten = k.recv(256)
                except OSError:
                    daten = b""
                *zeilen, rest = (kunden[k] + daten).split(b"\n")
                try:
                    for z in zeilen:
                        zum_kind += ERLAUBT.get(z.strip(), b"")
                        k.send(b"ok\n" if z.strip() in ERLAUBT else b"nein\n")
                except OSError:
                    daten = b""
                kunden[k] = rest
                if not daten or len(rest) > 16:
                    del kunden[k]
                    k.close()
            if schreibbar or zum_kind:
                try:
                    del zum_kind[:os.write(fd, zum_kind[:4096])]
                except BlockingIOError:
                    pass
                except OSError:
                    zum_kind.clear()
        # Letzte Ausgaben noch zeigen.
        try:
            while select.select([fd], [], [], 0)[0] and (daten := os.read(fd, 65536)):
                ausgeben(daten)
        except OSError:
            pass
    finally:
        if pfad:
            pfad.unlink(missing_ok=True)
        try:
            termios.tcsetattr(0, termios.TCSAFLUSH, vorher)
        except termios.error:
            pass
    return 128 + os.WTERMSIG(status) if os.WIFSIGNALED(status) else os.WEXITSTATUS(status)


def ausgeben(daten):
    try:
        while daten:
            daten = daten[os.write(1, daten):]
    except OSError:
        pass  # Fenster ist zu, SIGHUP kommt gleich


if __name__ == "__main__":
    sys.exit(main())
