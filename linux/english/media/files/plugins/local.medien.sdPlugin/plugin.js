// Buttons "Back", "Play/Pause" and "Next": together they show what is playing.
// Musikprogramm: kurz = Song wechseln, halten = spulen. Browser: kurz = 10 s spulen, halten = Video wechseln.
// On the cover page the picture covers all keys: media buttons with the setting "gross", the rest as "kachel".
// Tile with the setting "ansicht": switches from the cover to each available pet, big across all keys, then back to the cover.
// Reading and controlling goes through a helper (Windows: Medien.exe, Linux: medien.py) that only runs while one of the buttons is visible.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");

const SCHRITT_MS = 10 * 1000;
const HALTEN_MS = 600;
const WIEDERHOLEN_MS = 500;
const NEUSTART_MS = 10 * 1000;
// When the page changes, the old buttons disappear first. The helper stays around for this long.
const NACHLAUF_MS = 1500;
const SPALTEN = 5;
// Name as in the manifest under "Profiles". The plugin may only switch pages in this bundled profile.
const PROFIL = "Pixel-Deck";
// Page numbers of the six sound pages, page 4 in between is the cover page.
const SOUNDSEITEN = [3, 5, 6, 7, 8, 9];

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));
// Never write titles or artists to the log.
const log = (message) => an({ event: "logMessage", payload: { message: `Media: ${message}` } });

const tasten = new Map(); // context -> { art: "zurueck" | "play" | "weiter" | "kachel" | "seite", platz, uhr, lang, bild }

// For the pet: state as a small file, only written when it changes. Never put titles or names in it.
const ZUSTAND =
    process.env.STREAMDECK_ZUSTAND ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "zustand") : path.join(os.homedir(), ".local/share/streamdeck-claude/zustand"));
const gemeldet = {};
// Two plugins write some of these files, sometimes at the same moment when the page changes. Written directly, the contents could get mixed up, so put them next to it first and then swap.
function ablegen(name, daten) {
    const ziel = path.join(ZUSTAND, `${name}.json`);
    const neben = `${ziel}.${process.pid}`;
    fs.mkdirSync(ZUSTAND, { recursive: true });
    fs.writeFileSync(neben, JSON.stringify(daten));
    for (let i = 0; ; i++) {
        try {
            return fs.renameSync(neben, ziel);
        } catch (e) {
            // Windows refuses if the other plugin swaps at the same moment
            if (i < 20) continue;
            fs.rmSync(neben, { force: true });
            throw e;
        }
    }
}
function zustandMelden(wert, name = "medien") {
    if (wert === gemeldet[name]) return;
    gemeldet[name] = wert;
    try {
        ablegen(name, { pid: process.pid, wert });
    } catch {}
}

// ---- Helper ----

// The pet plugin should dance to the music, small and big, even without media buttons on the same page.
// So while a pet is visible (file grosstier, written by another process), the helper also runs without a button of our own.
let fremdesTier = false;
const gebraucht = () => tasten.size > 0 || fremdesTier;
// Who is reporting a big pet right now? Process id, 0 = nobody
function tierMelder() {
    try {
        const { pid, wert } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "grosstier.json"), "utf8"));
        if (wert !== "ja") return 0;
        process.kill(pid, 0);
        return pid;
    } catch {
        return 0;
    }
}
const fremdesTierDa = () => ![0, process.pid].includes(tierMelder());
// Check once more only at the end: on a page change the pet's "ja" (yes) often arrives a bit later than our own "nein" (no).
function helferAuslaufen() {
    clearTimeout(nachlauf);
    nachlauf = setTimeout(() => {
        fremdesTier = fremdesTierDa();
        if (!gebraucht()) helferBeenden();
    }, NACHLAUF_MS);
}
setInterval(() => {
    // Going straight from the big pet to the cover page, its "nein" (no) can overwrite our own "ja" (yes). Then report it again.
    if (gemeldet.grosstier === "ja" && !tierMelder()) {
        gemeldet.grosstier = undefined;
        zustandMelden("ja", "grosstier");
    }
    if (tasten.size) ansichtAbgleichen(); // a different pet may have been chosen on a second deck
    const da = fremdesTierDa();
    if (da === fremdesTier) return;
    fremdesTier = da;
    if (da) {
        clearTimeout(nachlauf);
        helferStarten();
    } else if (!tasten.size) helferAuslaufen();
}, 1000);

let helfer = null;
let naechsterStart = 0;
let neustartUhr = null;
let stand = null; // null = nothing heard yet, otherwise { id: 0 } or the current source
let cover = { id: "", daten: "", farbe: null, kacheln: [] };
let nummer = 0;
const offen = new Map(); // nr -> callback(ok, grund)

function helferStarten() {
    if (helfer) return;
    clearTimeout(neustartUhr);
    const wartezeit = naechsterStart - Date.now();
    if (wartezeit > 0) {
        neustartUhr = setTimeout(() => gebraucht() && helferStarten(), wartezeit);
        return;
    }
    naechsterStart = Date.now() + NEUSTART_MS;
    const [befehl, ...rest] = process.env.STREAMDECK_MEDIEN?.split("||") ?? (process.platform === "win32" ? [path.join(__dirname, "Medien.exe")] : ["python3", path.join(__dirname, "medien.py")]);
    const prozess = spawn(befehl, rest, { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    helfer = prozess;
    let puffer = "";
    prozess.stdout.setEncoding("utf8");
    prozess.stdout.on("data", (daten) => {
        puffer += daten;
        const zeilen = puffer.split("\n");
        puffer = zeilen.pop();
        if (helfer !== prozess) return;
        for (const zeile of zeilen) {
            try {
                meldung(JSON.parse(zeile));
            } catch (e) {
                log(`Message not understood (${e.name})`);
            }
        }
    });
    prozess.stdin.on("error", () => {});
    const weg = (grund) => {
        if (helfer !== prozess) return;
        helfer = null;
        log(`Helper stopped (${grund})`);
        stand = { id: 0 };
        offeneAbbrechen();
        alleZeigen();
        if (gebraucht()) helferStarten();
    };
    prozess.on("error", (e) => weg(e.code ?? e.name));
    prozess.on("exit", (code) => weg(`Code ${code}`));
}

function helferBeenden() {
    clearTimeout(neustartUhr);
    const prozess = helfer;
    helfer = null;
    stand = null;
    cover = { id: "", daten: "", farbe: null, kacheln: [] };
    naechsterStart = 0;
    zustandMelden("ruhig");
    offeneAbbrechen();
    prozess?.stdin.end();
}

function offeneAbbrechen() {
    const rueckrufe = [...offen.values()];
    offen.clear();
    for (const r of rueckrufe) r(false, "helper stopped");
}

function meldung(m) {
    if (m.typ === "bild") cover = { id: m.id, daten: m.daten, farbe: /^#[0-9a-f]{6}$/i.test(m.farbe ?? "") ? m.farbe : null, kacheln: m.kacheln ?? [] };
    else if (m.typ === "stand") {
        stand = m;
        alleZeigen();
    } else if (m.typ === "antwort") {
        const r = offen.get(m.nr);
        offen.delete(m.nr);
        r?.(m.ok, m.grund);
    } else if (m.typ === "fehler") log(`Helper: ${m.grund}`);
}

// Sends a command to a source (0 = regular media key). If it fails, the button shows the warning triangle.
function befehl(context, id, cmd, ms = 0, danach) {
    const antwort = (ok, grund) => {
        if (!ok) {
            log(`${cmd}: ${grund}`);
            an({ event: "showAlert", context });
        }
        danach?.(ok);
    };
    if (!helfer) return antwort(false, "helper is not running");
    const nr = ++nummer;
    offen.set(nr, antwort);
    helfer.stdin.write(JSON.stringify({ nr, cmd, id, ms }) + "\n");
}

// ---- Source ----

// IDs that browsers use to identify themselves to Windows. Firefox and its offshoots (Zen, LibreWolf) use 16 hex digits.
const BROWSER = /^(msedge|chrome|chromium|brave|vivaldi|opera|firefox|zen|librewolf|waterfox|floorp|thorium|thebrowsercompany|arc\b|duckduckgo|[0-9A-F]{16}$)|_crx_/i;
const imBrowser = () => BROWSER.test((stand?.app ?? "").split("\\").at(-1));

function position() {
    if (!stand?.id) return 0;
    const seither = stand.spielt && stand.zeit ? Math.max(0, Date.now() - stand.zeit) * stand.rate : 0;
    return stand.dauer ? Math.min(stand.dauer, stand.pos + seither) : stand.pos + seither;
}

// ---- Fitting text ----

// Character widths of Segoe UI Bold in hundredths of the font size, starting at the space character and at 160.
const ASCII = [28,33,50,60,58,87,85,30,37,37,46,71,28,41,28,45,58,58,58,58,58,58,58,58,58,58,28,28,71,71,71,44,96,71,65,63,74,54,53,72,77,32,45,65,52,96,80,76,62,76,66,57,59,73,67,101,66,61,61,37,44,37,71,42,32,54,63,48,62,55,39,62,61,29,29,56,29,92,61,62,63,62,40,44,39,61,55,80,56,54,48,37,33,37,71]; // prettier-ignore
const LATIN = [28,33,58,58,56,58,33,49,47,88,42,59,71,41,88,42,38,71,41,41,31,62,51,28,22,40,46,59,96,97,98,44,71,71,71,71,71,71,94,63,54,54,54,54,32,32,32,32,74,80,76,76,76,76,76,71,76,73,73,73,73,61,62,63,54,54,54,54,54,54,83,48,55,55,55,55,29,29,29,29,60,61,62,62,62,62,62,71,62,61,61,61,61,54,63,54]; // prettier-ignore
// Other fonts (Linux) run wider.
const RESERVE = process.platform === "win32" ? 1.03 : 1.12;

function zeichenbreite(z) {
    const c = z.codePointAt(0);
    if (c >= 32 && c < 127) return ASCII[c - 32];
    if (c >= 160 && c < 256) return LATIN[c - 160];
    if (c >= 0x300 && c < 0x370) return 0; // accents that sit on the character before them
    if (c < 0x250) return 80; // Latin Extended
    if (c < 0x1100) return 95; // Greek, Cyrillic and others, widest cases
    if (c >= 0x2010 && c <= 0x2027) return 100;
    return 140; // East Asian, emoji, symbols
}

const zeichenListe = new Intl.Segmenter("en", { granularity: "grapheme" });
const zeichen = (s) => [...zeichenListe.segment(s)].map((x) => x.segment);
const breite = (s, px) => ([...s].reduce((n, z) => n + zeichenbreite(z), 0) * px * RESERVE) / 100;
// Control characters and lone surrogates are forbidden in XML.
const saubern = (s) => String(s ?? "").toWellFormed().replace(/[\u0000-\u001f\u007f-\u009f\u200b\u2028-\u202e\u2066-\u2069\ufeff\ufffe\uffff]/g, " ").replace(/\s+/g, " ").trim();
const maskieren = (s) => s.replace(/[&<>"']/g, (z) => `&#${z.charCodeAt(0)};`);

function umbrechen(inhalt, px, platz) {
    const zeilen = [];
    let zeile = "";
    for (let wort of inhalt.split(" ")) {
        if (breite(zeile ? `${zeile} ${wort}` : wort, px) <= platz) {
            zeile = zeile ? `${zeile} ${wort}` : wort;
            continue;
        }
        if (zeile) zeilen.push(zeile);
        // Hard-break a single word that does not fit on one line.
        while (breite(wort, px) > platz) {
            let teil = "";
            for (const z of zeichen(wort)) {
                if (teil && breite(teil + z, px) > platz) break;
                teil += z;
            }
            zeilen.push(teil);
            wort = wort.slice(teil.length);
            if (!wort) break;
        }
        zeile = wort;
    }
    if (zeile) zeilen.push(zeile);
    return zeilen;
}

// Use the largest font in which everything fits without broken words, otherwise the smallest one with "…".
function einpassen(inhalt, platz) {
    const laengstes = (px) => Math.max(...inhalt.split(" ").map((w) => breite(w, px)));
    for (const px of [28, 25, 22, 20]) {
        const zeilen = umbrechen(inhalt, px, platz);
        // Three lines only fit below the symbol in a small font.
        if (zeilen.length <= (px > 22 ? 2 : 3) && (laengstes(px) <= platz || px === 20)) return { px, zeilen };
    }
    const px = 20;
    const zeilen = umbrechen(inhalt, px, platz).slice(0, 3);
    const letzte = zeichen(zeilen[2]);
    while (letzte.length && breite(`${letzte.join("")}…`, px) > platz) letzte.pop();
    zeilen[2] = `${letzte.join("").replace(/[\s.,;:([-]+$/, "")}…`;
    return { px, zeilen };
}

// ---- Background of Back and Next: main color of the cover ----

const GRUND = "#1A1B1E";

// Darken it enough that white text always stays readable (contrast at least 5:1). Even darker when paused.
function hintergrund() {
    if (!stand.id || !stand.bild || stand.bild !== cover.id || !cover.farbe) return null;
    const linear = [1, 3, 5].map((i) => {
        const v = parseInt(cover.farbe.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const helligkeit = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    if (helligkeit < 0.012) return null; // almost black: regular background
    const faktor = Math.min(1, 0.16 / helligkeit) * (stand.spielt ? 1 : 0.4);
    return `#${linear.map((v) => {
        const x = v * faktor;
        return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0");
    }).join("")}`;
}

// ---- Display ----

const HELL = "#fff";
const GRAU = "#868E96";
const DUNKEL = "#5C5F66";

const text = (x, y, px, inhalt, fuellung = HELL) =>
    `<text x="${x}" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${px}" fill="${fuellung}" text-anchor="middle">${maskieren(inhalt)}</text>`;

// Pixel image from lines of text: corner x/y, size p per dot, farben = color or { letter: color }.
const pixel = (x, y, p, zeilen, farben) =>
    `<g shape-rendering="crispEdges">${zeilen
        .flatMap((z, j) => [...z.matchAll(/([a-z])\1*/g)].map((m) => `<path fill="${farben[m[1]] ?? farben}" d="M${x + m.index * p} ${y + j * p}h${m[0].length * p}v${p}h-${m[0].length * p}z"/>`))
        .join("")}</g>`;
const gespiegelt = (zeilen) => zeilen.map((z) => [...z].reverse().join(""));
const SONG = ["w___w___ww", "ww__ww__ww", "www_www_ww", "wwwwwwwwww", "www_www_ww", "ww__ww__ww", "w___w___ww"];
const SPULEN = ["w___w___", "ww__ww__", "www_www_", "wwwwwwww", "www_www_", "ww__ww__", "w___w___"];
const PLAY = ["ww______", "wwww____", "wwwwww__", "wwwwwwww", "wwwwwwww", "wwwwww__", "wwww____", "ww______"];
const PAUSE = Array(8).fill("www__www");
const PFEIL = ["www_____", "_www____", "__www___", "___www__", "____www_", "_____www", "____www_", "___www__", "__www___", "_www____", "www_____"];

// Song change: triangles with a bar, centered at height y. Mirrored for going back.
// On the cover: the picture stays bright, but text and symbols get a dark outline. Drawn twice, because not every app knows paint-order.
const mitRand = (s) => `<g id="rand" opacity="0.75" fill="#000" stroke="#000" stroke-width="7" stroke-linejoin="round">${s}</g><g id="oben">${s}</g>`;
// Only darken when paused, the same on all buttons.
const abdunkeln = () => (stand.spielt ? "" : '<rect width="144" height="144" fill="#000" fill-opacity="0.5"/>');

const songSymbol = (y, vor, f) => pixel(42, y - 21, 6, vor ? SONG : gespiegelt(SONG), f);

// 10 seconds: number and double triangle in the seek direction.
const spulSymbol = (y, vor, f) => text(vor ? 38 : 106, y + 9, 26, "10", f) + pixel(vor ? 62 : 34, y - 21, 6, vor ? SPULEN : gespiegelt(SPULEN), f);

const uhrzeit = (ms) => {
    const s = Math.floor(ms / 1000);
    const zwei = (n) => String(n).padStart(2, "0");
    return s >= 3600 ? `${Math.floor(s / 3600)}:${zwei(Math.floor(s / 60) % 60)}:${zwei(s % 60)}` : `${Math.floor(s / 60)}:${zwei(s % 60)}`;
};

const playSymbol = (y, f) => `<g id="play">${pixel(50, y - 24, 6, PLAY, f)}</g>`;
const pauseSymbol = (y, f) => `<g id="pause">${pixel(48, y - 24, 6, PAUSE, f)}</g>`;

function mitte(gross) {
    if (!stand.id) return playSymbol(72, DUNKEL);
    const pos = position();
    const { dauer, spielt } = stand;
    let bild = "";
    if (!gross && stand.bild && stand.bild === cover.id) bild = `<image x="0" y="0" width="144" height="144" xlink:href="${cover.daten}"/>${abdunkeln()}`;
    const rand = bild ? mitRand : (s) => s; // On the cover page zeigen() adds the outline
    const symbol = spielt ? pauseSymbol : playSymbol;
    // Without a length (livestream) there is neither a bar nor an end time.
    if (!dauer) return bild + rand(symbol(pos >= 1000 ? 58 : 72, HELL) + (pos >= 1000 ? text(72, 122, 25, uhrzeit(pos)) : ""));
    const eine = `${uhrzeit(pos)} / ${uhrzeit(dauer)}`;
    const px = [23, 21, 19].find((p) => breite(eine, p) <= 130);
    const gefuellt = Math.round((16 * pos) / dauer);
    return (
        bild +
        rand((px ? symbol(50, HELL) + text(72, 113, px, eine) : symbol(36, HELL) + text(72, 92, 25, uhrzeit(pos)) + text(72, 115, 19, `/ ${uhrzeit(dauer)}`, "#CED4DA")) +
        Array.from({ length: 16 }, (_, i) => `<rect x="${9 + i * 8}" y="126" width="6" height="8" fill="#fff"${i < gefuellt ? "" : ' fill-opacity="0.3"'} shape-rendering="crispEdges"/>`).join(""))
    );
}

function seite(vor, farbig) {
    if (!stand.id) return songSymbol(72, vor, DUNKEL);
    const browser = imBrowser();
    // Pale symbol: a short press does not work with this source right now.
    const geht = browser ? stand.kannSpulen : vor ? stand.kannVor : stand.kannZurueck;
    const symbol = browser ? spulSymbol : songSymbol;
    // The fixed grays would be hard to read on a colored background.
    // No eight-digit colors: the Elgato app (Qt) does not know them and draws black instead.
    const blass = farbig ? '#fff" fill-opacity="0.4' : DUNKEL;
    const ruhig = farbig ? "#D5D8DC" : GRAU;
    const inhalt = saubern(vor ? stand.titel : stand.interpret);
    if (!inhalt) return symbol(72, vor, geht ? HELL : blass);
    const { px, zeilen } = einpassen(inhalt, 130);
    const hoehe = px * 1.12;
    const erste = 101 - ((zeilen.length - 1) * hoehe) / 2 + px * 0.35;
    return symbol(37, vor, geht ? HELL : blass) + zeilen.map((z, i) => text(72, Math.round((erste + i * hoehe) * 10) / 10, px, z, stand.spielt ? HELL : ruhig)).join("");
}

// ---- Big pet: drawing and states come from the "Pet" plugin ----

const TIER_MS = 250;
// While music plays, a big pixel pet stands on the album cover instead of on colored areas. Not for videos in the browser and not when paused. false = never.
// Painted pets and characters never stand on it, they fill all buttons themselves and dance in their own surroundings. This has nothing to do with the "cover only" view.
const TIER_AUF_COVER = true;
// When the song changes, the new cover often arrives a bit later than the title. Until then the old one stays behind the pet.
const COVER_BLEIBT_MS = 2500;
let tierCover = { kacheln: null, bis: 0 };
let haustier = null;
for (const ordner of [path.join(__dirname, "..", "local.haustier.sdPlugin"), path.join(__dirname, "..", "..", "haustier", "local.haustier.sdPlugin")]) {
    if (haustier || !fs.existsSync(path.join(ordner, "umsehen.js"))) continue;
    try {
        haustier = { ...require(path.join(ordner, "zeichnung.js")), ...require(path.join(ordner, "umsehen.js")) };
    } catch {}
}
// This pet or the next one that has images. An older pet plugin does not know this yet, there all of them are available.
const vorhandenes = (fell) => haustier.vorhandenes?.(fell) ?? fell % haustier.TIERE.length;
let ansicht = 0; // 0 = cover, otherwise the position of the pet (index in TIERE + 1, even if some before it are missing)
let tier = null; // { fell, gestreichelt, gekitzelt, drucke }
let tierBild = null; // 15 images
let tierTakt = 0;
let tierUhr = null;

function tierZeichnen() {
    if (tierTakt++ % 4 === 0) haustier.umsehen();
    // This plugin is the first to know what is playing. From the state file it would arrive up to 1 s later.
    const los = { ...haustier.los(), musik: gemeldet.medien === "spielt", video: gemeldet.medien === "video" };
    // If Claude is waiting, the background keeps flashing orange.
    if (los.musik && coverDa() && cover.kacheln.length) tierCover = { kacheln: cover.kacheln, bis: Date.now() + COVER_BLEIBT_MS };
    const gemalt = haustier.TIERE[tier.fell % haustier.TIERE.length].gemalt;
    const kacheln = TIER_AUF_COVER && !gemalt && los.musik && los.claude !== "wartet" && Date.now() < tierCover.bis ? tierCover.kacheln : null;
    tierBild = haustier.bild(tier, tierTakt, los, haustier.lage(), true, !!kacheln);
    if (kacheln) tierBild = tierBild.map((b, i) => coverBild(kacheln[i]) + b);
    for (const [context, t] of tasten) if (t.platz >= 0) zeigen(context);
}

// Only runs while the pet is visible. System Load, Claude and Discord then keep reporting even though their buttons are not there.
function tierAnpassen() {
    const da = ansicht > 0 && [...tasten.values()].some((t) => t.platz >= 0);
    zustandMelden(da ? "ja" : "nein", "grosstier");
    if (da && !tierUhr) {
        tierTakt = 0;
        tierZeichnen();
        tierUhr = setInterval(tierZeichnen, TIER_MS);
    } else if (!da && tierUhr) {
        clearInterval(tierUhr);
        tierUhr = null;
        tierBild = null;
    }
}

// The big pet is always the same as the small one on page 1. With the cover the small one keeps its pet, and if you change it there, the big one shows the new pet too.
// The shared choice exists since Pet 2.0, with an older version each one remembers its own.
function ansichtAbgleichen() {
    const w = haustier?.wahl?.();
    if (!w || w.fell >= haustier.TIERE.length) return;
    const neu = w.cover ? 0 : vorhandenes(w.fell) + 1;
    if (neu !== ansicht) ansichtSetzen(neu, false);
}

// One press further: the next installed pet, after the last one the cover again.
function naechsteAnsicht() {
    const fell = vorhandenes(ansicht); // ansicht is already the index of the pet after it
    return fell < ansicht ? 0 : fell + 1;
}

function ansichtSetzen(neu, merken = true) {
    const vorher = tier?.fell ?? -1;
    const nr = haustier ? neu % (haustier.TIERE.length + 1) : 0;
    ansicht = nr ? vorhandenes(nr - 1) + 1 : 0;
    const fell = ansicht ? ansicht - 1 : (haustier?.wahl?.()?.fell ?? vorher);
    if (merken && fell >= 0) haustier?.waehlen?.(fell, !ansicht);
    clearInterval(tierUhr);
    tierUhr = tierBild = null;
    tier = { fell: ansicht - 1, gestreichelt: -Infinity };
    // If the helper has not reported anything yet, the last pet would otherwise stay on screen
    if (!ansicht) stand ??= { id: 0 };
    tierAnpassen();
    alleZeigen();
}

// Pressing a tile without a function of its own: pet it, just like the small one, three quick presses = tickle.
function streicheln() {
    if (!tierUhr) return;
    tier.gestreichelt = Date.now();
    tier.drucke = [...(tier.drucke ?? []), tier.gestreichelt].filter((z) => tier.gestreichelt - z < 2000);
    if (tier.drucke.length >= 3) tier.gekitzelt = tier.gestreichelt;
}

// On the big pet the bottom buttons are just small symbols on the floor, so the pet stays visible.
function klein(t) {
    if (t.art === "kachel") return "";
    const browser = stand?.id && imBrowser();
    const vor = t.art === "weiter" || t.rechts;
    const [p, zeilen] = t.art === "play" ? [5, stand?.spielt ? PAUSE : PLAY] : t.art === "seite" ? [4, PFEIL] : [5, browser ? SPULEN : SONG];
    const geht = t.art === "play" || t.art === "seite" || !stand?.id || (browser ? stand.kannSpulen : vor ? stand.kannVor : stand.kannZurueck);
    const symbol = pixel(72 - (zeilen[0].length * p) / 2, 120 - (zeilen.length * p) / 2, p, vor || t.art === "play" ? zeilen : gespiegelt(zeilen), geht ? HELL : '#fff" fill-opacity="0.4');
    return mitRand(`<g id="${t.art === "seite" ? (vor ? "rechts" : "links") : t.art}">${symbol}</g>`);
}

const coverDa = () => stand?.id && stand.bild && stand.bild === cover.id;
const coverBild = (daten) => `<image x="0" y="0" width="144" height="144" xlink:href="${daten}"/>`;

const pfeilBild = (rechts) => `<g id="${rechts ? "rechts" : "links"}">${pixel(40, 28, 8, rechts ? PFEIL : gespiegelt(PFEIL), "#fff")}</g>`;

function zeigen(context) {
    const t = tasten.get(context);
    if (!t) return;
    if (t.farbe) return bildSetzen(context, t, `<rect width="144" height="144" fill="${t.farbe}"/>${pfeilBild(t.rechts)}`);
    if (tierBild && t.platz >= 0) return bildSetzen(context, t, tierBild[t.platz] + klein(t));
    if (!stand) return;
    const kachel = coverDa() ? cover.kacheln[t.platz] : null;
    const farbe = ["play", "kachel", "seite"].includes(t.art) ? null : hintergrund();
    let inhalt = `<rect width="144" height="144" fill="${farbe ?? GRUND}"/>`;
    if (kachel) {
        inhalt = coverBild(kachel) + abdunkeln();
    }
    let oben = "";
    if (t.art === "play") oben = mitte(!!kachel);
    else if (t.art === "seite") oben = pfeilBild(t.rechts);
    else if (t.art !== "kachel") oben = seite(t.art === "weiter", kachel || farbe);
    bildSetzen(context, t, inhalt + (kachel && oben ? mitRand(oben) : oben));
}

function bildSetzen(context, t, inhalt) {
    if (inhalt === t.bild) return;
    t.bild = inhalt;
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">` +
        `${inhalt}</svg>`;
    an({ event: "setImage", context, payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`, target: 0 } });
}

let sekundenUhr = null;

function alleZeigen() {
    zustandMelden(!stand?.id || !stand.spielt ? "ruhig" : imBrowser() ? "video" : "spielt");
    for (const context of tasten.keys()) zeigen(context);
    // Only keep counting during playback, exactly when the next second ticks over.
    clearTimeout(sekundenUhr);
    if (!stand?.id || !stand.spielt || !stand.zeit || !(stand.rate > 0) || ![...tasten.values()].some((t) => t.art === "play")) return;
    if (stand.dauer && position() >= stand.dauer) return;
    sekundenUhr = setTimeout(alleZeigen, Math.max(100, (1000 - (position() % 1000)) / stand.rate + 15));
}

// ---- Controls ----

function loslassen(t) {
    clearTimeout(t.uhr);
    t.gedrueckt = false;
}

// Keeps seeking while the button is held. Stop trying after an error.
function spulenHalten(context, t, ms) {
    if (!t.gedrueckt) return;
    let fehler = false;
    befehl(context, t.quelle, "spulen", ms, (ok) => {
        if (ok) return;
        fehler = true;
        clearTimeout(t.uhr);
    });
    if (!fehler) t.uhr = setTimeout(() => spulenHalten(context, t, ms), WIEDERHOLEN_MS);
}

function gedrueckt(context, t) {
    loslassen(t);
    t.gedrueckt = true;
    t.lang = false;
    // Whatever the button showed when pressed applies until it is released.
    t.quelle = stand?.id ?? 0;
    t.browser = t.quelle > 0 && imBrowser();
    if (t.art === "play") return befehl(context, t.quelle, "play");
    if (!t.quelle) return;
    t.uhr = setTimeout(() => {
        t.lang = true;
        if (t.browser) befehl(context, t.quelle, t.art === "weiter" ? "vor" : "zurueck");
        else spulenHalten(context, t, t.art === "weiter" ? SCHRITT_MS : -SCHRITT_MS);
    }, HALTEN_MS);
}

function losgelassen(context, t) {
    if (!t.gedrueckt) return;
    loslassen(t);
    if (t.art === "play" || t.lang) return;
    if (t.browser) befehl(context, t.quelle, "spulen", t.art === "weiter" ? SCHRITT_MS : -SCHRITT_MS);
    else befehl(context, t.quelle, t.art === "weiter" ? "vor" : "zurueck");
}

let nachlauf = null;

// Pages count from 0 here.
function blaettern(device, page, context) {
    if (process.platform === "win32") return an({ event: "switchToProfile", context: argumente.pluginUUID, device, payload: { profile: PROFIL, page } });
    // OpenDeck does not know switchToProfile. There the pages are separate profiles, switched through the running OpenDeck.
    const wechsel = JSON.stringify({ event: "switchProfile", device, profile: `Page ${page + 1}` });
    execFile(process.env.STREAMDECK_OPENDECK || "opendeck", ["--process-message", wechsel], { timeout: 5000 }, (fehler) => {
        if (!fehler) return;
        log(`Seitenwechsel: ${fehler.code ?? fehler.signal}`);
        if (context) an({ event: "showAlert", context });
    });
}

// Arrow with the setting "soundseite": leads to the sound page you were on last. The "Soundboard" plugin remembers it in a file.
// Whether its process is still running does not matter here: the page should also be right after a restart.
function zielSeite(t) {
    if (!t.soundseite) return t.seite;
    try {
        const { wert } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "soundseite.json"), "utf8"));
        if (SOUNDSEITEN.includes(wert)) return wert;
    } catch {}
    return t.seite;
}

// Tile with the setting "starten": runs the command invisibly. The picture stays, only a failure briefly shows the warning triangle.
const laufend = new Set(); // commands still running: pressing again does not start them twice
function starten(context, zeile) {
    if (laufend.has(zeile)) return;
    laufend.add(zeile);
    const fertig = (grund) => {
        if (!laufend.delete(zeile) || !grund) return;
        log(`Launch: ${grund}`);
        an({ event: "showAlert", context });
    };
    const prozess = spawn(zeile, { shell: true, windowsHide: true, stdio: "ignore" });
    prozess.on("error", (e) => fertig(e.code ?? e.name));
    prozess.on("exit", (code, signal) => fertig(code === 0 ? null : `Code ${code ?? signal}`));
}

function ereignis({ event, context, action, payload, device }) {
    // For testing without a device: streamdeck://plugins/message/local.medien/seite/<1-9>?streamdeck=hidden
    if (event === "didReceiveDeepLink") {
        const ziel = /^\/?seite\/([1-9])\b/.exec(payload?.url ?? "")?.[1];
        const tierNr = /^\/?ansicht\/(\d{1,2})\b/.exec(payload?.url ?? "")?.[1]; // likewise .../ansicht/<0-12>, 0 = cover, if the pet is missing, the next installed one
        if (tierNr) return ansichtSetzen(Number(tierNr));
        const geraet = JSON.parse(argumente.info ?? "{}").devices?.[0]?.id;
        if (ziel && geraet) blaettern(geraet, ziel - 1);
        return;
    }
    if (event === "willAppear") {
        const art = String(action).split(".").at(-1);
        if (!["zurueck", "play", "weiter", "kachel", "seite"].includes(art)) return;
        const { column = 0, row = 0 } = payload?.coordinates ?? {};
        // An arrow with a fixed color is not on the cover page, so it shows neither the cover nor the big pet.
        const farbe = art === "seite" && /^#[0-9a-f]{6}$/i.test(payload?.settings?.farbe ?? "") ? payload.settings.farbe : null;
        const gross = art === "kachel" || (art === "seite" && !farbe) || payload?.settings?.gross;
        tasten.set(context, { art, platz: gross ? row * SPALTEN + column : -1, rechts: art === "seite" && column > 0, farbe, seite: payload?.settings?.seite ?? 1, soundseite: payload?.settings?.soundseite === true, starten: payload?.settings?.starten, ansicht: payload?.settings?.ansicht === true });
        clearTimeout(nachlauf);
        helferStarten();
        ansichtAbgleichen();
        tierAnpassen();
        alleZeigen();
        return;
    }
    const t = tasten.get(context);
    if (!t) return;
    if (event === "willDisappear") {
        loslassen(t);
        tasten.delete(context);
        tierAnpassen();
        if (!tasten.size) {
            clearTimeout(sekundenUhr);
            helferAuslaufen();
        }
    } else if (t.art === "kachel") {
        if (event !== "keyDown") return;
        if (t.ansicht) {
            if (haustier) return ansichtSetzen(naechsteAnsicht());
            log("Pet plugin is missing or too old");
            an({ event: "showAlert", context });
        } else if (t.starten) starten(context, t.starten);
        else streicheln();
    }
    // Only on release, otherwise the button on the new page would receive the release.
    else if (t.art === "seite") event === "keyUp" && blaettern(device, zielSeite(t) - 1, context);
    else if (event === "keyDown") gedrueckt(context, t);
    else if (event === "keyUp") losgelassen(context, t);
}

// On a hard kill Windows closes the pipe, and the helper exits by itself.
process.on("exit", () => helfer?.kill());
ws.addEventListener("open", () => an({ event: argumente.registerEvent, uuid: argumente.pluginUUID }));
ws.addEventListener("message", ({ data }) => ereignis(JSON.parse(data)));
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("error", () => process.exit(1));
