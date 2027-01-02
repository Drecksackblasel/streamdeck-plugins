#!/usr/bin/env python3
"""Richtet die Tasten aus diesem Ordner in OpenDeck ein. Darf beliebig oft laufen.

  python3 installieren.py                   einrichten, was in diesem Paket steckt (ohne Paket: Auswahl zum Herunterladen)
  python3 installieren.py --pet miu         gemalte Figur laden, mehrere mit Leerzeichen, "all" für alle zwölf
  python3 installieren.py --profile         die neun fertigen Seiten noch einmal neu anlegen (nur bei "everything")
  python3 installieren.py --check           nur zeigen, welche Programme noch fehlen
"""

import json, os, re, shlex, shutil, subprocess, sys, tempfile, time, urllib.request, zipfile
from datetime import datetime
from pathlib import Path

LANGUAGE = "german"
DOWNLOAD = "https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/"
HERE = Path(__file__).resolve().parent
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
DATA = Path.home() / ".local/share/streamdeck-claude"
PROGRAMS, PICTURES, PETS = DATA / "programme", DATA / "bilder", DATA / "tiere"
FLATPAK = "me.amankhanna.opendeck"
STARTER = "com.amansprojects.starterpack.sdPlugin"
LEGCORD_PART = "streamdeck-sprachnachricht"
KEYS = 15
PAGE = "Seite"

PACKAGES = {
    "everything": "Alles zusammen, mit fertigem Profil",
    "pets": "Haustiere",
    "media": "Medientasten",
    "soundboard": "Soundboard",
    "discord": "Discord-Tasten (braucht Legcord)",
    "weather": "Wetter",
    "system-load": "Auslastung",
    "claude-status": "Claude Status",
    "claude-programs": "Claude-Programme",
}
# Name im Download: Ordner der Figur
CHARACTERS = {"penguin": "pinguin", "mimikyu": "mimigma", "chimchar": "panflam", "eevee": "evoli", "pikachu": "pikachu", "munchlax": "mampfaxo", "miu": "miu", "yoru": "yoru", "ai": "ai", "suisei": "suisei", "dawn": "lucia", "nagi": "nagi"}

# Programm oder Python-Modul -> Paket in (Arch, Fedora, Debian/Ubuntu)
NEEDS = {
    "node": ("nodejs", "nodejs", "nodejs"),
    "gi": ("python-gobject", "python3-gobject", "python3-gi"),
    "PIL": ("python-pillow", "python3-pillow", "python3-pil"),
    "numpy": ("python-numpy", "python3-numpy", "python3-numpy"),
    "PyQt6": ("python-pyqt6", "python3-pyqt6", "python3-pyqt6"),
    "PyQt6.QtQml": ("python-pyqt6", "python3-pyqt6", "python3-pyqt6.qtqml"),
    "evdev": ("python-evdev", "python3-evdev", "python3-evdev"),
    "pacat": ("libpulse", "pulseaudio-utils", "pulseaudio-utils"),
    "ffmpeg": ("ffmpeg", "ffmpeg", "ffmpeg"),
    "yt-dlp": ("yt-dlp", "yt-dlp", "yt-dlp"),
    "deno": ("deno", "", ""),
    "konsole": ("konsole", "konsole", "konsole"),
    "kdialog": ("kdialog", "kdialog", "kdialog"),
    "kstart": ("kde-cli-tools", "kde-cli-tools", "kde-cli-tools"),
    "spectacle": ("spectacle", "spectacle", "kde-spectacle"),
    "chromium": ("chromium", "chromium", "chromium"),
    "claude": ("", "", ""),
    "nvidia-smi": ("", "", ""),
}
BY_PART = {
    "local.medien.sdPlugin": ["gi", "PIL"],
    "local.soundboard.sdPlugin": ["numpy", "PyQt6", "pacat", "ffmpeg", "yt-dlp", "deno"],
    "local.auslastung.sdPlugin": ["nvidia-smi"],
    "local.claude-status.sdPlugin": ["claude", "gi", "evdev", "konsole"],
    "frag-claude.py": ["claude", "PyQt6", "PyQt6.QtQml", "evdev", "konsole", "kdialog", "kstart", "spectacle", "chromium"],
}


def say(text=""):
    print(text, flush=True)


def stop(text):
    sys.exit(f"\n{text}")


def backup_of(file):
    target = file.with_name(f"{file.name}.backup-{datetime.now():%Y%m%d-%H%M%S-%f}")
    shutil.copy2(file, target)
    return target


def write_safely(file, text):
    # Erst daneben schreiben, dann austauschen: So bleibt bei einem Absturz die alte Datei ganz.
    file = Path(os.path.realpath(file))
    file.parent.mkdir(parents=True, exist_ok=True)
    new = file.with_name(f"{file.name}.new-{os.getpid()}")
    new.write_text(text, "utf-8")
    if file.exists():
        shutil.copymode(file, new)
    os.replace(new, file)


# ---- OpenDeck ----

def find_opendeck():
    """(Ordner mit den Einstellungen, Befehl zum Starten)"""
    flat = Path.home() / ".var/app" / FLATPAK / "config/opendeck"
    plain = CONFIG / "opendeck"
    if plain.is_dir() and (shutil.which("opendeck") or not flat.is_dir()):
        return plain, ["opendeck"]
    if flat.is_dir():
        return flat, ["flatpak", "run", FLATPAK]
    stop("OpenDeck wurde nicht gefunden. Bitte zuerst installieren und einmal öffnen: https://github.com/nekename/OpenDeck")


def running():
    return subprocess.run(["pgrep", "-x", "opendeck"], stdout=subprocess.DEVNULL).returncode == 0


def quit_opendeck():
    """Beendet OpenDeck. Zurück kommt der Dienst, mit dem es beim Anmelden gestartet wurde, oder None."""
    service = None
    if shutil.which("systemctl"):
        out = subprocess.run(["systemctl", "--user", "list-units", "--plain", "--no-legend", "app-opendeck*", f"app-{FLATPAK}*"],
                             capture_output=True, text=True).stdout
        for line in out.splitlines():
            unit = line.split()[0]
            subprocess.run(["systemctl", "--user", "stop", unit], stderr=subprocess.DEVNULL)
            if unit.endswith("@autostart.service"):
                service = unit
    if running():
        subprocess.run(["pkill", "-TERM", "-x", "opendeck"])
    for _ in range(50):
        if not running():
            return service
        time.sleep(0.2)
    stop("OpenDeck ließ sich nicht beenden. Bitte von Hand beenden und noch einmal versuchen. Es wurde nichts geändert.")


def start_opendeck(command, service):
    if service and subprocess.run(["systemctl", "--user", "start", service], stderr=subprocess.DEVNULL).returncode == 0:
        return
    try:
        subprocess.Popen(command, start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        say("OpenDeck bitte von Hand wieder starten.")


# ---- Plugins ----

def copy_plugin(source, plugins):
    """Ersetzt das Plugin. Was schon eingestellt ist (Ort der Sounds), bleibt."""
    target, new = plugins / source.name, plugins / f".{source.name}.new-{os.getpid()}"
    shutil.copytree(source, new, ignore=shutil.ignore_patterns("__pycache__"))
    if source.name == "local.soundboard.sdPlugin":
        (new / "ordner.txt").write_text(str(sound_folder(target)), "utf-8")
    pictures = target / "tiere"
    if source.name == "local.haustier.sdPlugin" and pictures.is_dir():
        for folder in pictures.iterdir():
            if folder.is_dir() and not (new / "tiere" / folder.name).exists():
                shutil.move(folder, new / "tiere" / folder.name)
    if target.is_symlink() or target.is_file():
        target.unlink()
    elif target.exists():
        shutil.rmtree(target)
    os.replace(new, target)


def sound_folder(installed):
    try:
        old = Path((installed / "ordner.txt").read_text("utf-8-sig").strip())
        if old.is_absolute() and old.is_dir():
            return old
    except OSError:
        pass
    music = ""
    if shutil.which("xdg-user-dir"):
        music = subprocess.run(["xdg-user-dir", "MUSIC"], capture_output=True, text=True).stdout.strip()
    # Ohne eigenen Musikordner nennt xdg-user-dir den ganzen persönlichen Ordner
    base = Path(music) if music and Path(music) != Path.home() else Path.home() / "Music"
    (base / "Soundboard").mkdir(parents=True, exist_ok=True)
    return base / "Soundboard"


def discord_part(source):
    """Der Teil, der in Legcord läuft. Legcord liest seine Einstellungen nur beim Start und schreibt sie selbst, deshalb muss es aus sein."""
    folder = CONFIG / "legcord"
    file = folder / "storage/settings.json"
    if not file.is_file():
        say("Legcord wurde nicht gefunden. Die Discord-Tasten brauchen es: installieren, einmal öffnen, dann noch einmal einrichten.")
        return False
    if legcord_running():
        say("Legcord läuft noch. Bitte ganz beenden (auch das Symbol in der Leiste) und noch einmal einrichten. Der Rest ist schon fertig.")
        return False
    settings = json.loads(file.read_text("utf-8"))
    if "equicord" not in settings.get("mods", []):
        say("Achtung: In Legcord ist Equicord nicht eingeschaltet. Ohne Equicord gehen die Discord-Tasten nicht.")
    target = folder / "plugins" / LEGCORD_PART
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(source, target)
    if settings.get("pluginStates", {}).get(LEGCORD_PART) is not True:
        backup_of(file)
        settings.setdefault("pluginStates", {})[LEGCORD_PART] = True
        write_safely(file, json.dumps(settings, indent=4, ensure_ascii=False))
    return True


def legcord_running():
    # Solange Legcord läuft, zeigt diese Verknüpfung auf "<Rechnername>-<Prozessnummer>"
    try:
        os.kill(int(os.readlink(CONFIG / "legcord/SingletonLock").rsplit("-", 1)[-1]), 0)
        return True
    except (OSError, ValueError):
        return False


def dictation():
    """Claude Code schickt Diktiertes beim Loslassen selbst ab. Alles andere in der Datei bleibt, wie es ist."""
    file = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude") / "settings.json"
    try:
        settings = json.loads(file.read_text("utf-8")) if file.is_file() else {}
        voice = settings.get("voice", {})
        wanted = {"enabled": True, "mode": "hold", "autoSubmit": True}
        if wanted.items() <= voice.items():
            return
    except (ValueError, AttributeError):
        return say(f"{file} ist nicht lesbar, Diktat bleibt unverändert.")
    if file.is_file():
        say(f"Diktat in Claude Code eingeschaltet. Alte Einstellungen: {backup_of(file)}")
    write_safely(file, json.dumps({**settings, "voice": {**voice, **wanted}}, indent=2, ensure_ascii=False) + "\n")


def command(name):
    table = {
        "claude-code": ["python3", PROGRAMS / "projekt.py"],
        "frag-claude": ["python3", PROGRAMS / "frag-claude.py"],
        "claude-call": ["python3", PROGRAMS / "claude-fenster.py", "anruf"],
        "neuer-chat": ["python3", PROGRAMS / "claude-fenster.py", "chat"],
        **{n: ["python3", PROGRAMS / "claude-text.py", n] for n in ("antworten", "erklaeren", "verbessern", "uebersetzen", "tagesbericht")},
    }
    return shlex.join(map(str, table[name]))


def show_commands():
    names = {
        "frag-claude": "Frage zum Bildschirm",
        "verbessern": "Text verbessern",
        "antworten": "Antwort vorschlagen",
        "erklaeren": "Text erklären",
        "uebersetzen": "Übersetzen",
        "tagesbericht": "Tagesbericht",
        "claude-code": "Claude Code in einem Projekt",
        "claude-call": "Anruf mit Claude",
        "neuer-chat": "Neuer Chat",
    }
    say("\nLege in OpenDeck die Aktion „Run Command“ auf eine Taste und trage bei „down“ einen dieser Befehle ein:")
    for name, title in names.items():
        say(f"\n  {title}\n    {command(name)}")
    say(f"\nPassende Bilder liegen in {PICTURES}")


# ---- Fertige Seiten ----

def actions(folder):
    """Alle Aktionen eines Plugins: UUID -> Eintrag, wie OpenDeck ihn in einem Profil speichert."""
    m = json.loads((folder / "manifest.json").read_text("utf-8"))
    plugin, result = folder.name, {}

    def path(p):
        return f"plugins/{plugin}/{p}" + ("" if Path(p).suffix else ".png")
    for a in m["Actions"]:
        page = a.get("PropertyInspectorPath") or m.get("PropertyInspectorPath")
        result[a["UUID"]] = {
            "name": a["Name"], "uuid": a["UUID"], "plugin": plugin, "tooltip": a.get("Tooltip", ""), "icon": path(a["Icon"]),
            "disable_automatic_states": a.get("DisableAutomaticStates", False), "visible_in_action_list": True,
            "supported_in_multi_actions": a.get("SupportedInMultiActions", True),
            "property_inspector": f"plugins/{plugin}/{page}" if page else "",
            "controllers": a.get("Controllers", ["Keypad"]), "encoder": None,
            "states": [{"image": path(s.get("Image") or a["Icon"]), "show": False} for s in a["States"]],
        }
    return result


def find_device(opendeck):
    """Kennung des Stream Decks mit 15 Tasten, oder None."""
    found = []
    for folder in sorted(p for p in (opendeck / "profiles").glob("*") if p.is_dir()):
        for file in folder.glob("*.json"):
            try:
                if len(json.loads(file.read_text("utf-8"))["keys"]) == KEYS:
                    found.append(folder.name)
                    break
            except (ValueError, KeyError, TypeError, OSError):
                continue
    if len(found) > 1 and sys.stdin.isatty():
        for i, name in enumerate(found, 1):
            say(f"  {i}  {name}")
        answer = input("Auf welches Gerät sollen die Seiten? Nummer: ").strip()
        return found[int(answer) - 1] if answer.isdigit() and 1 <= int(answer) <= len(found) else None
    return found[0] if len(found) == 1 else None


def create_pages(opendeck, again):
    pages = json.loads((HERE / "files/seiten.json").read_text("utf-8"))
    device = find_device(opendeck)
    if not device:
        return say("Die fertigen Seiten wurden nicht angelegt: Kein eindeutiges Stream Deck mit 15 Tasten gefunden. Anschließen, OpenDeck einmal öffnen, dann mit --profile noch einmal einrichten.")
    folder, pictures = opendeck / "profiles" / device, opendeck / "images" / device
    if not again and any((folder / f"{name}.json").exists() for name in pages):
        return say("Die fertigen Seiten gibt es schon, sie bleiben, wie sie sind. Neu anlegen: --profile")
    all_actions = {}
    for plugin in [opendeck / "plugins" / STARTER, *sorted((opendeck / "plugins").glob("local.*.sdPlugin"))]:
        if not (plugin / "manifest.json").is_file():
            return say("Die fertigen Seiten wurden nicht angelegt: In OpenDeck fehlt das mitgelieferte „Starter Pack“.")
        all_actions |= actions(plugin)
    store = DATA / "sicherungen" / f"{datetime.now():%Y-%m-%d_%H-%M-%S-%f}"
    for name in ("profiles", "images"):
        if (opendeck / name).is_dir():
            shutil.copytree(opendeck / name, store / name)
    for name, keys in pages.items():
        shutil.rmtree(pictures / name, ignore_errors=True)
        entries = [None] * KEYS
        for i, key in enumerate(keys):
            if "plugin" in key:
                uuid, settings = key["plugin"], dict(key.get("settings", {}))
                if "halten" in settings:
                    settings["halten"] = command(settings["halten"])
            elif "program" in key:
                uuid = "com.amansprojects.starterpack.runcommand"
                settings = {"down": command(key["program"]), "up": "", "rotate": "", "file": "", "show": False}
            else:
                uuid, settings = "com.amansprojects.starterpack.switchprofile", {"device": device, "profile": key["page"]}
            a = all_actions[uuid]
            states = [{**s, **({"image_override": "0-user.png"} if "picture" in key else {})} for s in a["states"]]
            entries[i] = {"action": a, "context": f"Keypad.{i}.0", "states": states, "current_state": 0, "settings": settings, "children": None}
            if "picture" in key:
                place = pictures / name / f"Keypad.{i}.0"
                place.mkdir(parents=True)
                shutil.copy2(HERE / "files/bilder" / f"{key['picture']}.png", place / "0-user.png")
        write_safely(folder / f"{name}.json", json.dumps({"keys": entries, "sliders": [], "infobars": []}, indent=2, ensure_ascii=False))
    chosen = opendeck / "profiles" / f"{device}.json"
    try:
        old = json.loads(chosen.read_text("utf-8"))
    except (OSError, ValueError):
        old = {}
    write_safely(chosen, json.dumps({**old, "selected_profile": next(iter(pages))}, indent=2, ensure_ascii=False))
    say(f"Neun Seiten angelegt ({PAGE} 1 bis {PAGE} 9). Deine bisherigen Profile sind noch da. Sicherung: {store}")


# ---- Herunterladen ----

def fetch(name, target):
    say(f"Lädt {name} …")
    try:
        with urllib.request.urlopen(DOWNLOAD + name, timeout=60) as source, open(target, "wb") as file:
            total, done = int(source.headers.get("Content-Length") or 0), 0
            while part := source.read(1 << 20):
                file.write(part)
                done += len(part)
                if total and sys.stdout.isatty():
                    print(f"\r  {done * 100 // total} %  ", end="", flush=True)
            if sys.stdout.isatty():
                print("\r          \r", end="")
            if done < total:
                raise OSError("Verbindung abgebrochen")
    except OSError as e:
        stop(f"{name} ließ sich nicht laden ({e}). Bitte das Internet prüfen und noch einmal versuchen.")


def unpack(archive, target, inside=""):
    with zipfile.ZipFile(archive) as z:
        for entry in z.infolist():
            # Die Pakete der Figuren wurden unter Windows gepackt und trennen Ordner mit \\
            name = entry.filename.replace("\\", "/")
            parts = name.split("/")
            if name.endswith("/") or not name.startswith(inside) or ".." in parts or name.startswith("/"):
                continue
            file = target.joinpath(*parts)
            file.parent.mkdir(parents=True, exist_ok=True)
            with z.open(entry) as source, open(file, "wb") as out:
                shutil.copyfileobj(source, out, 1 << 20)


def place_character(source):
    """source: Ordner mit den Bildpaketen, wird verschoben"""
    PETS.mkdir(parents=True, exist_ok=True)
    old = PETS / source.name
    if old.exists():
        shutil.rmtree(old)
    shutil.move(source, old)


def characters(names):
    if "all" in names:
        names = list(CHARACTERS)
    if unknown := [n for n in names if n not in CHARACTERS]:
        stop(f"Diese Figur gibt es nicht: {', '.join(unknown)}. Es gibt: {', '.join(CHARACTERS)}, all")
    DATA.mkdir(parents=True, exist_ok=True)
    # Neben dem Ziel statt in /tmp, das liegt oft im Arbeitsspeicher
    with tempfile.TemporaryDirectory(dir=DATA) as work:
        for name in names:
            archive, folder = Path(work) / "pet.zip", Path(work) / name
            fetch(f"{LANGUAGE}-pet-{name}.zip", archive)
            unpack(archive, folder, f"tiere/{CHARACTERS[name]}/")
            if not (folder / "tiere" / CHARACTERS[name]).is_dir():
                stop(f"Im Paket {name} fehlt die Figur.")
            place_character(folder / "tiere" / CHARACTERS[name])
            archive.unlink()
    say("Die Figuren sind da. Nach dem nächsten Start von OpenDeck erscheinen sie.")


def choose():
    names = list(PACKAGES)
    say("Was möchtest du einrichten?\n")
    for i, name in enumerate(names, 1):
        say(f"  {i}  {PACKAGES[name]}")
    try:
        answer = input("\nNummern mit Leerzeichen dazwischen, leer = nichts: ")
    except EOFError:
        answer = ""
    picked = [names[int(n) - 1] for n in re.findall(r"\d+", answer) if 1 <= int(n) <= len(names)]
    if "everything" in picked:
        picked = ["everything"]
    DATA.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DATA) as work:
        for name in dict.fromkeys(picked):
            archive, folder = Path(work) / "package.zip", Path(work) / name
            fetch(f"linux-{LANGUAGE}-{name}.zip", archive)
            unpack(archive, folder)
            say(f"\n==== {PACKAGES[name]} ====")
            subprocess.run([sys.executable, str(folder / "installieren.py")])


# ---- Was noch fehlt ----

def there(name):
    if name == "chromium":
        return any(map(shutil.which, ("chromium", "chromium-browser")))
    if name in ("gi", "PIL", "numpy", "PyQt6", "PyQt6.QtQml", "evdev"):
        return subprocess.run(["python3", "-c", f"import {name}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    return bool(shutil.which(name) or (Path.home() / ".local/bin" / name).exists())


def missing():
    parts = [p.name for p in (HERE / "files/plugins").glob("*")] + [p.name for p in (HERE / "files/programme").glob("*")]
    wanted = list(dict.fromkeys(["node", *(n for p in parts for n in BY_PART.get(p, []))]))
    gone = [n for n in wanted if not there(n)]
    if "node" not in gone:
        version = subprocess.run(["node", "--version"], capture_output=True, text=True).stdout.strip()
        if (m := re.match(r"v(\d+)", version)) and int(m[1]) < 22:
            say(f"\nNode.js {version} ist zu alt, die Tasten brauchen mindestens Version 22.")
    if "nvidia-smi" in gone:
        gone.remove("nvidia-smi")
        say("\nOhne NVIDIA-Karte zeigt die Auslastung nur Prozessor und Speicher.")
    if "claude" in gone:
        gone.remove("claude")
        say("\nClaude Code fehlt noch: https://claude.com/claude-code")
    if not gone:
        return
    say(f"\nEs fehlt noch: {', '.join(gone)}")
    for i, (tool, line) in enumerate((("pacman", "sudo pacman -S --needed"), ("dnf", "sudo dnf install"), ("apt", "sudo apt install"))):
        if shutil.which(tool):
            names = list(dict.fromkeys(NEEDS[n][i] for n in gone if NEEDS[n][i]))
            if names:
                say(f"Das sollte helfen:  {line} {' '.join(names)}")
            if "deno" in gone and not NEEDS["deno"][i]:
                say("Deno gibt es hier: https://deno.com (nur für YouTube-Links)")
            break


def main():
    args = sys.argv[1:]
    if "-h" in args or "--help" in args:
        return say(__doc__)
    if os.geteuid() == 0:
        stop("Bitte ohne sudo starten.")
    if "--check" in args:
        return missing()
    if "--pet" in args:
        names = [a.lower() for a in args[args.index("--pet") + 1:] if not a.startswith("-")]
        return characters(names or ["?"])
    if unknown := [a for a in args if a != "--profile"]:
        stop(f"Unbekannt: {' '.join(unknown)}")
    files = HERE / "files"
    if not files.is_dir():
        return choose()

    plugins, programs = files / "plugins", files / "programme"
    everything = (files / "seiten.json").is_file()
    complete = True
    if programs.is_dir():
        shutil.copytree(programs, PROGRAMS, dirs_exist_ok=True)
    if (files / "bilder").is_dir():
        shutil.copytree(files / "bilder", PICTURES, dirs_exist_ok=True)
    if everything:
        have = [n for n, folder in CHARACTERS.items() if (PETS / folder).is_dir()]
        if len(have) < len(CHARACTERS):
            say("Die gemalten Figuren sind zusammen rund 640 MB groß.")
            try:
                answer = input("Alle jetzt laden? [J/n] ").strip().lower() if sys.stdin.isatty() else "n"
            except EOFError:
                answer = "n"
            if answer in ("", "j", "ja", "y", "yes"):
                characters([n for n in CHARACTERS if n not in have])
            else:
                say("Später geht es mit:  python3 installieren.py --pet all")
    if plugins.is_dir():
        opendeck, start = find_opendeck()
        was_running = running()
        service = quit_opendeck() if was_running else None
        try:
            (opendeck / "plugins").mkdir(exist_ok=True)
            for plugin in sorted(plugins.glob("*.sdPlugin")):
                copy_plugin(plugin, opendeck / "plugins")
                name = json.loads((plugin / "manifest.json").read_text("utf-8"))["Name"]
                say(f"Eingerichtet: {name}")
            if everything:
                create_pages(opendeck, "--profile" in args)
        finally:
            if was_running:
                start_opendeck(start, service)
        if (plugins / "local.claude-status.sdPlugin").is_dir():
            dictation()
        if (files / "legcord").is_dir():
            complete = discord_part(files / "legcord")
    if (programs / "frag-claude.py").is_file() and not everything:
        show_commands()
    missing()
    if complete:
        say("\nFertig.")
    else:
        sys.exit(1)


if __name__ == "__main__":
    main()
