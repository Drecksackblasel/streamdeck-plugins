#!/usr/bin/env python3

"""Sets up the buttons from this folder in OpenDeck. Can be run as often as you like.

  python3 install.py                   set up what is in this package (without a package: choose what to download)
  python3 install.py --pet miu         download a painted character, several with spaces, "all" for all twelve
  python3 install.py --profile         create the nine ready-made pages again (only with "everything")
  python3 install.py --check           only show which programs are still missing
"""
import json, os, re, shlex, shutil, subprocess, sys, tempfile, time, urllib.request, zipfile
from datetime import datetime
from pathlib import Path

LANGUAGE = "english"
DOWNLOAD = "https://github.com/Drecksackblasel/streamdeck-plugins/releases/latest/download/"
HERE = Path(__file__).resolve().parent
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
DATA = Path.home() / ".local/share/streamdeck-claude"
PROGRAMS, PICTURES, PETS = DATA / "programme", DATA / "bilder", DATA / "tiere"
FLATPAK = "me.amankhanna.opendeck"
STARTER = "com.amansprojects.starterpack.sdPlugin"
LEGCORD_PART = "streamdeck-sprachnachricht"
KEYS = 15
PAGE = "Page"

PACKAGES = {
    "everything": "Everything together, with the ready-made profile",
    "pets": "Pets",
    "media": "Media buttons",
    "soundboard": "Soundboard",
    "discord": "Discord buttons (needs Legcord)",
    "weather": "Weather",
    "system-load": "System load",
    "claude-status": "Claude Status",
    "claude-programs": "Claude programs",
}
# name of the download: folder of the character
CHARACTERS = {"penguin": "pinguin", "mimikyu": "mimigma", "chimchar": "panflam", "eevee": "evoli", "pikachu": "pikachu", "munchlax": "mampfaxo", "miu": "miu", "yoru": "yoru", "ai": "ai", "suisei": "suisei", "dawn": "lucia", "nagi": "nagi"}

# program or Python module -> package in (Arch, Fedora, Debian/Ubuntu)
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
    # Write next to it first, then swap: that way the old file stays intact if something crashes.
    file = Path(os.path.realpath(file))
    file.parent.mkdir(parents=True, exist_ok=True)
    new = file.with_name(f"{file.name}.new-{os.getpid()}")
    new.write_text(text, "utf-8")
    if file.exists():
        shutil.copymode(file, new)
    os.replace(new, file)


# ---- OpenDeck ----

def find_opendeck():
    """(config folder, command that starts it)"""
    flat = Path.home() / ".var/app" / FLATPAK / "config/opendeck"
    plain = CONFIG / "opendeck"
    if plain.is_dir() and (shutil.which("opendeck") or not flat.is_dir()):
        return plain, ["opendeck"]
    if flat.is_dir():
        return flat, ["flatpak", "run", FLATPAK]
    stop("OpenDeck was not found. Please install it and open it once first: https://github.com/nekename/OpenDeck")


def running():
    return subprocess.run(["pgrep", "-x", "opendeck"], stdout=subprocess.DEVNULL).returncode == 0


def quit_opendeck():
    """Quits OpenDeck. Returns the service that started it at login, or None."""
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
    stop("OpenDeck could not be closed. Please quit it yourself and try again. Nothing was changed.")


def start_opendeck(command, service):
    if service and subprocess.run(["systemctl", "--user", "start", service], stderr=subprocess.DEVNULL).returncode == 0:
        return
    try:
        subprocess.Popen(command, start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        say("Please start OpenDeck again yourself.")


# ---- Plugins ----

def copy_plugin(source, plugins):
    """Replaces the plugin. What is already set (location of the sounds) stays."""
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
    # Without a music folder, xdg-user-dir returns the whole home folder
    base = Path(music) if music and Path(music) != Path.home() else Path.home() / "Music"
    (base / "Soundboard").mkdir(parents=True, exist_ok=True)
    return base / "Soundboard"


def discord_part(source):
    """The part that runs inside Legcord. Legcord only reads its settings when it starts and writes them itself, so it has to be closed."""
    folder = CONFIG / "legcord"
    file = folder / "storage/settings.json"
    if not file.is_file():
        say("Legcord was not found. The Discord buttons need it: install it, open it once, then run this again.")
        return False
    if legcord_running():
        say("Legcord is still running. Please quit it completely (also the tray icon) and run this again. Everything else is done.")
        return False
    settings = json.loads(file.read_text("utf-8"))
    if "equicord" not in settings.get("mods", []):
        say("Note: Equicord is not enabled in Legcord. The Discord buttons do not work without Equicord.")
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
    # While Legcord is running, this link points to "<host name>-<process ID>"
    try:
        os.kill(int(os.readlink(CONFIG / "legcord/SingletonLock").rsplit("-", 1)[-1]), 0)
        return True
    except (OSError, ValueError):
        return False


def dictation():
    """Claude Code sends dictated text by itself when you let go. Everything else in the file stays as it is."""
    file = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude") / "settings.json"
    try:
        settings = json.loads(file.read_text("utf-8")) if file.is_file() else {}
        voice = settings.get("voice", {})
        wanted = {"enabled": True, "mode": "hold", "autoSubmit": True}
        if wanted.items() <= voice.items():
            return
    except (ValueError, AttributeError):
        return say(f"{file} cannot be read, dictation stays as it is.")
    if file.is_file():
        say(f"Turned on dictation in Claude Code. Old settings: {backup_of(file)}")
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
        "frag-claude": "Ask about your screen",
        "verbessern": "Improve text",
        "antworten": "Suggest a reply",
        "erklaeren": "Explain text",
        "uebersetzen": "Translate",
        "tagesbericht": "Daily report",
        "claude-code": "Claude Code in a project",
        "claude-call": "Call with Claude",
        "neuer-chat": "New chat",
    }
    say("\nIn OpenDeck, put the action “Run Command” on a button and enter one of these commands for “down”:")
    for name, title in names.items():
        say(f"\n  {title}\n    {command(name)}")
    say(f"\nMatching pictures are in {PICTURES}")


# ---- Ready-made pages ----

def actions(folder):
    """All actions of a plugin: UUID -> entry the way OpenDeck stores it in a profile."""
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
    """ID of the Stream Deck with 15 keys, or None."""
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
        answer = input("Which device should get the pages? Number: ").strip()
        return found[int(answer) - 1] if answer.isdigit() and 1 <= int(answer) <= len(found) else None
    return found[0] if len(found) == 1 else None


def create_pages(opendeck, again):
    pages = json.loads((HERE / "files/seiten.json").read_text("utf-8"))
    device = find_device(opendeck)
    if not device:
        return say("The ready-made pages were not created: no single Stream Deck with 15 keys was found. Plug it in, open OpenDeck once, then run this again with --profile.")
    folder, pictures = opendeck / "profiles" / device, opendeck / "images" / device
    if not again and any((folder / f"{name}.json").exists() for name in pages):
        return say("The ready-made pages already exist and stay as they are. To create them again: --profile")
    all_actions = {}
    for plugin in [opendeck / "plugins" / STARTER, *sorted((opendeck / "plugins").glob("local.*.sdPlugin"))]:
        if not (plugin / "manifest.json").is_file():
            return say("The ready-made pages were not created: the “Starter Pack” that comes with OpenDeck is missing.")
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
    say(f"Created nine pages ({PAGE} 1 to {PAGE} 9). Your previous profiles are still there. Backup: {store}")


# ---- Downloading ----

def fetch(name, target):
    say(f"Downloading {name} …")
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
                raise OSError("connection lost")
    except OSError as e:
        stop(f"Could not download {name} ({e}). Please check your internet and try again.")


def unpack(archive, target, inside=""):
    with zipfile.ZipFile(archive) as z:
        for entry in z.infolist():
            # The character packages were made on Windows and separate folders with \\
            name = entry.filename.replace("\\", "/")
            parts = name.split("/")
            if name.endswith("/") or not name.startswith(inside) or ".." in parts or name.startswith("/"):
                continue
            file = target.joinpath(*parts)
            file.parent.mkdir(parents=True, exist_ok=True)
            with z.open(entry) as source, open(file, "wb") as out:
                shutil.copyfileobj(source, out, 1 << 20)


def place_character(source):
    """source: folder with the picture packs, is moved"""
    PETS.mkdir(parents=True, exist_ok=True)
    old = PETS / source.name
    if old.exists():
        shutil.rmtree(old)
    shutil.move(source, old)


def characters(names):
    if "all" in names:
        names = list(CHARACTERS)
    if unknown := [n for n in names if n not in CHARACTERS]:
        stop(f"There is no such character: {', '.join(unknown)}. Available: {', '.join(CHARACTERS)}, all")
    DATA.mkdir(parents=True, exist_ok=True)
    # Next to the target instead of /tmp, which is often in memory
    with tempfile.TemporaryDirectory(dir=DATA) as work:
        for name in names:
            archive, folder = Path(work) / "pet.zip", Path(work) / name
            fetch(f"{LANGUAGE}-pet-{name}.zip", archive)
            unpack(archive, folder, f"tiere/{CHARACTERS[name]}/")
            if not (folder / "tiere" / CHARACTERS[name]).is_dir():
                stop(f"The character is missing in the package {name}.")
            place_character(folder / "tiere" / CHARACTERS[name])
            archive.unlink()
    say("The characters are ready. They show up after the next start of OpenDeck.")


def choose():
    names = list(PACKAGES)
    say("What would you like to set up?\n")
    for i, name in enumerate(names, 1):
        say(f"  {i}  {PACKAGES[name]}")
    try:
        answer = input("\nNumbers separated by spaces, empty = nothing: ")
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
            subprocess.run([sys.executable, str(folder / "install.py")])


# ---- What is still missing ----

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
            say(f"\nNode.js {version} is too old, the buttons need at least version 22.")
    if "nvidia-smi" in gone:
        gone.remove("nvidia-smi")
        say("\nWithout an NVIDIA card, system load only shows processor and memory.")
    if "claude" in gone:
        gone.remove("claude")
        say("\nClaude Code is still missing: https://claude.com/claude-code")
    if not gone:
        return
    say(f"\nStill missing: {', '.join(gone)}")
    for i, (tool, line) in enumerate((("pacman", "sudo pacman -S --needed"), ("dnf", "sudo dnf install"), ("apt", "sudo apt install"))):
        if shutil.which(tool):
            names = list(dict.fromkeys(NEEDS[n][i] for n in gone if NEEDS[n][i]))
            if names:
                say(f"This should help:  {line} {' '.join(names)}")
            if "deno" in gone and not NEEDS["deno"][i]:
                say("Get Deno here: https://deno.com (only for YouTube links)")
            break


def main():
    args = sys.argv[1:]
    if "-h" in args or "--help" in args:
        return say(__doc__)
    if os.geteuid() == 0:
        stop("Please run this without sudo.")
    if "--check" in args:
        return missing()
    if "--pet" in args:
        names = [a.lower() for a in args[args.index("--pet") + 1:] if not a.startswith("-")]
        return characters(names or ["?"])
    if unknown := [a for a in args if a != "--profile"]:
        stop(f"Unknown: {' '.join(unknown)}")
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
            say("The painted characters are about 640 MB in total.")
            try:
                answer = input("Download all of them now? [Y/n] ").strip().lower() if sys.stdin.isatty() else "n"
            except EOFError:
                answer = "n"
            if answer in ("", "j", "ja", "y", "yes"):
                characters([n for n in CHARACTERS if n not in have])
            else:
                say("You can do it later with:  python3 install.py --pet all")
    if plugins.is_dir():
        opendeck, start = find_opendeck()
        was_running = running()
        service = quit_opendeck() if was_running else None
        try:
            (opendeck / "plugins").mkdir(exist_ok=True)
            for plugin in sorted(plugins.glob("*.sdPlugin")):
                copy_plugin(plugin, opendeck / "plugins")
                name = json.loads((plugin / "manifest.json").read_text("utf-8"))["Name"]
                say(f"Set up: {name}")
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
        say("\nDone.")
    else:
        sys.exit(1)


if __name__ == "__main__":
    main()
