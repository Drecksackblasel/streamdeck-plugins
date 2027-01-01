// Soundboard: one sound per button. Press = play, press again = play it once more on top, "Stop" stops everything, hold = edit. Empty button = add a sound.
// Soundboard.exe does the playing and shows the window. The list of sounds is in sounds.json in the project's "Soundboard" folder,
// keyed by the ID from the button's settings ("sound"), so a sound moves along with its button.
// Only Soundboard.exe writes this file, here it is only read.
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const HALTEN_MS = 800;
const BILD_MS = 250; // Progress while playing
const LESEN_MS = 1000;
const NACHLAUF_MS = 2000;
const NEUSTART_MS = 3000;
const UMZUG_MS = 60000; // how long "Move" waits for the target button
const CODE_VERSCHIEBEN = 10; // the window exits with this code after "Move"
const FILTER_MS = 1500;
const FILTER_NACHLAUF_MS = 300;
// Tests set STREAMDECK_PIPE so that they never talk to the real Legcord.
const PIPE = process.env.STREAMDECK_PIPE || "\\\\.\\pipe\\streamdeck-sprachnachricht";
// einrichten.ps1 writes the location of the sounds to ordner.txt, so the project folder is never hard-coded.
function soundOrdner() {
    if (process.env.STREAMDECK_SOUNDBOARD) return process.env.STREAMDECK_SOUNDBOARD;
    try {
        return fs.readFileSync(path.join(__dirname, "ordner.txt"), "utf8").replace(/^\uFEFF/, "").trim();
    } catch {
        return "";
    }
}
const ORDNER = soundOrdner();
// Tests replace the program: parts separated by ||.
const PROGRAMM = process.env.STREAMDECK_SOUNDPROGRAMM?.split("||") ?? [path.join(__dirname, "Soundboard.exe")];
const UMGEBUNG = { ...process.env, STREAMDECK_SOUNDBOARD: ORDNER };

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));
// Never write names of sounds to the log.
const log = (message) => an({ event: "logMessage", payload: { message: `Soundboard: ${message}` } });

const tasten = new Map(); // context -> { art: "klang" | "stopp", id, ort, uhr, lang, bild }, id = ID of the sound, ort = "column,row"

// ---- Last used sound page ----

// The Stop button of each sound page knows its page number (setting "seite"). The arrows that lead to the soundboard belong to the "Media" plugin.
// They read this file and so return to the same sound page.
const ZUSTAND =
    process.env.STREAMDECK_ZUSTAND ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "zustand") : path.join(os.homedir(), ".local/share/streamdeck-claude/zustand"));
function seiteMerken(wert) {
    if (!Number.isInteger(wert)) return;
    try {
        fs.mkdirSync(ZUSTAND, { recursive: true });
        fs.writeFileSync(path.join(ZUSTAND, "soundseite.json"), JSON.stringify({ pid: process.pid, wert }));
    } catch {}
}

// ---- Read the sounds ----

let sounds = {};
let stand = "";
// If the folder is missing (drive not connected, project renamed), the buttons say so. It is never created here, otherwise an empty one would appear in the old place.
let ordnerDa = true;
function lesen() {
    const da = fs.existsSync(ORDNER);
    if (da !== ordnerDa) {
        ordnerDa = da;
        if (!da) log("The folder with the sounds is missing. Run soundboard\\einrichten.ps1 after moving it");
        alleZeigen();
    }
    const datei = path.join(ORDNER, "sounds.json");
    try {
        const s = fs.statSync(datei);
        const neu = `${s.mtimeMs} ${s.size}`;
        if (neu === stand) return;
        const liste = JSON.parse(fs.readFileSync(datei, "utf8").replace(/^\uFEFF/, ""));
        // Valid JSON, but not a list of sounds: the window rejects it too, the previous state stays.
        const objekt = (w) => w !== null && typeof w === "object" && !Array.isArray(w);
        if (!objekt(liste) || !Object.values(liste).every(objekt)) return;
        sounds = liste;
        stand = neu;
    } catch (e) {
        if (e.code !== "ENOENT") return; // may be being written right now, try again in a moment
        if (!stand) return;
        sounds = {};
        stand = "";
    }
    alleZeigen();
}

// Looks like a position ("1,2") because the position itself used to be the key. New buttons get a random ID
// that is not a position on any deck, otherwise a new button could show some other button's sound.
const KENNUNG = /^\d{1,2},\d{1,2}$/;
function neueKennung() {
    for (;;) {
        const id = `${10 + Math.floor(Math.random() * 90)},${Math.floor(Math.random() * 100)}`;
        if (!sounds[id] && ![...tasten.values()].some((t) => t.id === id)) return id;
    }
}

// Only files directly in the folder, no matter what sounds.json says.
const inOrdner = (name) => path.join(ORDNER, path.basename(String(name)));

const bilder = new Map(); // file name -> data URL or null
function bildVon(sound) {
    if (!sound.bild) return null;
    if (!bilder.has(sound.bild)) {
        let daten = null;
        try {
            daten = `data:image/jpeg;base64,${fs.readFileSync(inOrdner(sound.bild)).toString("base64")}`;
        } catch {}
        if (bilder.size > 60) bilder.clear();
        bilder.set(sound.bild, daten);
    }
    return bilder.get(sound.bild);
}

// ---- Discord: its audio filters are off while a sound is playing. Otherwise Krisp takes sounds for background noise. ----
// Our part inside Legcord does this ("Voice Message" plugin). Without Legcord or with an old version, sounds simply play as they are.

let leitung = null;
let frageNr = 0;
let filterUhr = null;
let gemeckert = false;
const fragen = new Map(); // id -> receives the answer

function verbinden() {
    if (leitung) return leitung;
    const socket = net.connect(PIPE);
    leitung = socket;
    let puffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (daten) => {
        puffer += daten;
        const zeilen = puffer.split("\n");
        puffer = zeilen.pop();
        for (const zeile of zeilen) {
            const antwort = JSON.parse(zeile);
            fragen.get(antwort.id)?.(antwort);
        }
    });
    socket.on("error", () => {});
    socket.on("close", () => {
        if (leitung === socket) leitung = null;
        for (const nimm of [...fragen.values()]) nimm({ ok: false, code: "weg" });
    });
    return socket;
}

// Answers after FILTER_MS at the latest, so that the sound plays in any case.
function discord(befehl) {
    return new Promise((ja) => {
        const id = ++frageNr;
        const nimm = (antwort) => {
            clearTimeout(uhr);
            fragen.delete(id);
            ja(antwort);
        };
        const uhr = setTimeout(() => nimm({ ok: false, code: "zu-langsam" }), FILTER_MS);
        fragen.set(id, nimm);
        verbinden().write(`${JSON.stringify({ id, befehl })}\n`);
    });
}

async function filterAus() {
    clearTimeout(filterUhr);
    const antwort = await discord("klangAn");
    if (antwort.ok || antwort.code === "weg" || gemeckert) return;
    gemeckert = true;
    log(antwort.text === "Unbekannter Befehl" ? "Restart Legcord, otherwise Discord filters the sounds" : `Discord audio filters: ${antwort.text ?? antwort.code}`);
}

// Wait briefly, otherwise the others miss the end: the audio needs a moment to get through the GoXLR and Discord. Waiting longer would only mean more background noise.
function filterAn() {
    clearTimeout(filterUhr);
    filterUhr = setTimeout(() => leitung && discord("klangAus"), FILTER_NACHLAUF_MS);
}

// ---- Playback: one process that keeps running while the page is visible or something is still playing ----

let spieler = null;
let spielerAb = 0;
let nachlauf = null;
let nr = 0;
// Everything that is playing, including the same sound several times: nr -> { nr, id, seit, dauer, wartet, druck, start, bereit }
// seit = null until the answer arrives, wartet = Discord is still switching, druck and start = time of the press and of the play command
const laeufe = new Map();
let bildtakt = null;

function spielerStarten() {
    if (spieler || Date.now() < spielerAb) return;
    spielerAb = Date.now() + NEUSTART_MS;
    const prozess = spawn(PROGRAMM[0], PROGRAMM.slice(1), { windowsHide: true, stdio: ["pipe", "pipe", "ignore"], env: UMGEBUNG });
    spieler = prozess;
    let puffer = "";
    prozess.stdout.setEncoding("utf8");
    prozess.stdout.on("data", (daten) => {
        puffer += daten;
        const zeilen = puffer.split("\n");
        puffer = zeilen.pop();
        for (const zeile of zeilen) spieler === prozess && gemeldet(zeile.trim());
    });
    prozess.stdin.on("error", () => {});
    const weg = (grund) => {
        if (spieler !== prozess) return;
        spieler = null;
        log(`Playback ended (${grund})`);
        for (const id of new Set([...laeufe.values()].map((l) => l.id))) warnen(id);
        laeufe.clear();
        stille();
    };
    prozess.on("error", (e) => weg(e.message));
    prozess.on("exit", (code) => weg(`code ${code}`));
}

function gemeldet(zeile) {
    const [art, nummer, ...rest] = zeile.split(" ");
    if (art === "geraet") return log("Sample channel not found, using the default audio device");
    const lauf = laeufe.get(Number(nummer));
    if (!lauf) return;
    if (art === "start") {
        Object.assign(lauf, { seit: Date.now(), dauer: Number(rest[0]) || 1 });
        alleZeigen();
    } else if (art === "ende") fertig(lauf);
    else if (art === "fehler") {
        log(`Playback: ${rest.join(" ").replaceAll(ORDNER, "…")}`);
        warnen(lauf.id);
        fertig(lauf);
    }
}

function fertig(lauf) {
    laeufe.delete(lauf.nr);
    if (laeufe.size) alleZeigen();
    else stille();
}

// The last sound has ended.
function stille() {
    filterAn();
    clearInterval(bildtakt);
    bildtakt = null;
    alleZeigen();
    spielerPruefen();
}

function spielerPruefen() {
    clearTimeout(nachlauf);
    if (tasten.size) return spielerStarten();
    if (laeufe.size || !spieler) return;
    nachlauf = setTimeout(() => {
        const prozess = spieler;
        spieler = null;
        spielerAb = 0;
        prozess?.stdin.end();
    }, NACHLAUF_MS);
}

async function abspielen(id) {
    const sound = sounds[id];
    const datei = inOrdner(sound.datei);
    spielerStarten();
    if (!spieler || !fs.existsSync(datei)) return warnen(id);
    const vor = [...laeufe.values()].findLast((l) => l.wartet);
    const lauf = { nr: ++nr, id, seit: null, dauer: 1, wartet: true, druck: Date.now() };
    laeufe.set(lauf.nr, lauf);
    bildtakt ??= setInterval(alleZeigen, BILD_MS);
    alleZeigen();
    lauf.bereit = (async () => {
        await filterAus();
        // Several presses while Discord is still switching: keep the time between them, otherwise they would all start at once and sound like one.
        if (vor) {
            await vor.bereit;
            await new Promise((ja) => setTimeout(ja, vor.start + lauf.druck - vor.druck - Date.now()));
        }
        lauf.start = Date.now();
    })();
    await lauf.bereit;
    if (!laeufe.has(lauf.nr)) return; // stopped in the meantime
    lauf.wartet = false;
    const laut = Math.min(150, Math.max(0, Math.round(Number(sound.laut ?? 100)) || 0));
    spieler.stdin.write(`spiel ${lauf.nr} ${laut} ${datei}\n`);
}

function stoppen() {
    spieler?.stdin.write("stopp\n");
    // The program does not report an end for anything that has not started yet.
    for (const lauf of [...laeufe.values()]) if (lauf.wartet) fertig(lauf);
}

function warnen(id) {
    for (const [context, t] of tasten) if (t.id === id) an({ event: "showAlert", context });
}

// ---- Window for adding and editing ----

function fensterOeffnen({ id, ort }) {
    if (!ordnerDa) return warnen(id);
    // Without windowsHide, otherwise the window itself stays hidden.
    const prozess = spawn(PROGRAMM[0], [...PROGRAMM.slice(1), "--fenster", id, ort], { stdio: "ignore", env: UMGEBUNG });
    prozess.on("error", (e) => {
        log(`Window: ${e.message}`);
        warnen(id);
    });
    prozess.on("exit", (code) => {
        lesen();
        if (code === CODE_VERSCHIEBEN && sounds[id]) umzugStarten(id);
    });
}

// ---- Move: after the button in the window, the next sound button you press is the target, even on another page ----

let umzug = null; // { id, uhr }, id = ID of the sound to move
let tauscht = false; // Soundboard.exe is writing, until it is done the sound buttons do nothing

function umzugStarten(id) {
    clearTimeout(umzug?.uhr);
    umzug = { id, uhr: setTimeout(umzugBeenden, UMZUG_MS) };
    // A button that is already held down should do nothing when released.
    for (const t of tasten.values()) {
        clearTimeout(t.uhr);
        t.lang = true;
    }
    alleZeigen();
}

function umzugBeenden() {
    clearTimeout(umzug?.uhr);
    umzug = null;
    alleZeigen();
}

function umziehen(nach) {
    const von = umzug.id;
    umzugBeenden();
    if (nach === von) return; // the same button again: never mind
    if (!ordnerDa) return warnen(nach);
    tauscht = true;
    const prozess = spawn(PROGRAMM[0], [...PROGRAMM.slice(1), "--tauschen", von, nach], { windowsHide: true, stdio: "ignore", env: UMGEBUNG });
    prozess.on("error", (e) => {
        tauscht = false;
        log(`Move: ${e.message}`);
        warnen(nach);
    });
    prozess.on("exit", (code) => {
        tauscht = false;
        if (code) {
            log(`Moving failed (code ${code})`);
            return warnen(nach);
        }
        // If one of the two is playing, its new button lights up now.
        for (const lauf of laeufe.values()) {
            if (lauf.id === von) lauf.id = nach;
            else if (lauf.id === nach) lauf.id = von;
        }
        lesen();
        alleZeigen();
    });
}

// ---- Display ----

const GRAU = "#36373D";
const FARBEN = ["#7048E8", "#D6336C", "#2B8A3E", "#C2255C", "#0B7285", "#A61E4D", "#1864AB", "#5F3DC4"];
const NOTE = ["____wwwwwww", "____wwwwwww", "____w_____w", "____w_____w", "____w_____w", "____w_____w", "__www___www", "_wwww__wwww", "_wwww__wwww", "__ww____ww_"];
const PLUS = ["___ww___", "___ww___", "___ww___", "wwwwwwww", "wwwwwwww", "___ww___", "___ww___", "___ww___"];
const PFEILE = ["_______w____", "_______ww___", "wwwwwwwwww__", "wwwwwwwwww__", "_______ww___", "____ww_w____", "___ww_______", "__wwwwwwwwww", "__wwwwwwwwww", "___ww_______", "____w_______"];
const KREUZ = ["ww____ww", "www__www", "_wwwwww_", "__wwww__", "__wwww__", "_wwwwww_", "www__www", "ww____ww"];
const ORANGE = "#D9730D";
const RAHMEN = `<rect x="4" y="4" width="136" height="136" fill="none" stroke="${ORANGE}" stroke-width="8"/>`; // while moving: it can go here
const xml = (t) => t.replace(/[<>&"']/g, (z) => `&#${z.charCodeAt(0)};`);

const pixel = (x, y, p, zeilen, farbe) =>
    `<g shape-rendering="crispEdges">${zeilen.flatMap((z, j) => [...z.matchAll(/w+/g)].map((m) => `<rect x="${x + m.index * p}" y="${y + j * p}" width="${m[0].length * p}" height="${p}" fill="${farbe}"/>`)).join("")}</g>`;

// Dark outline, so that the text is readable on bright images too.
const textTeile = (x, y, px, inhalt) => {
    const t = (mehr) => `<text x="${x}" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${px}" text-anchor="middle" ${mehr}>${xml(inhalt)}</text>`;
    return [t(`fill="#000" stroke="#000" stroke-width="${Math.max(6, Math.round(px / 5))}" stroke-linejoin="round"`), t(`fill="#fff"`)];
};

const text = (...a) => textTeile(...a).join("");

// ---- Name of the sound: as big as fits on the button ----

// Width of the letters in Segoe UI Bold, in hundredths of the font size (measured). Everything else, such as an emoji, counts as 140.
// Noto Sans on Linux is slightly wider.
const BREITEN = new Map(Object.entries({
    27: " ,.:;", 28: "ijl", 29: "'", 31: "`", 32: "I", 33: "!|", 37: "()[]{}", 38: "f", 39: "t", 40: "-r", 42: "_", 44: "/?\\s", 45: "J", 46: "*", 48: "cz", 49: '"', 50: "–", 51: "L", 52: "F", 53: "E",
    54: "aevyäé", 55: "x", 56: "Sk", 58: "$0123456789", 59: "#T", 60: "hnuü", 61: "PYZoö", 62: "Cbdgpq", 63: "ß", 64: "B", 65: "KR", 66: "X", 67: "V", 70: "AÄ", 71: "+<=>G^~", 72: "UÜ", 74: "D", 76: "OQÖ",
    77: "H", 79: "N", 80: "w", 85: "&", 87: "%", 91: "…", 92: "m", 95: "@", 96: "M", 100: "W",
}).flatMap(([b, zeichen]) => [...zeichen].map((z) => [z, Number(b)])));
const zeichenVon = (t) => [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(t)].map((z) => z.segment); // never splits an emoji
const zeichenBreite = (z) => BREITEN.get(z) ?? (/^[ÆŒЖМФШЩЫЮ]/u.test(z) ? 110 : /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u.test(z) ? 70 : /^[\p{L}\p{N}]/u.test(z) ? 110 : 140);
const breite = (t) => zeichenVon(t).reduce((s, z) => s + zeichenBreite(z), 0) / (process.platform === "win32" ? 100 : 91);

const FELD = { breit: 128, hoch: 118 }; // Space for the text, with a margin around it
const DUNKEL = 0.45; // how much the image is darkened, otherwise the text is hard to read on bright images
const SCHRIFT_MAX = 46;
const SCHRIFT_MIN = 23; // it never gets smaller, the name is shortened instead
const ZEILEN_MAX = 4;
const ZEICHEN_MAX = 60; // longest name the window allows, longer ones entered by hand would only cost time
const TRENNEN_AB = 1.4; // one more split only if it makes the text at least this much bigger
const STUMMEL = 1.1; // rather "Under-standable" than "Un-derstandable", even if the text gets slightly smaller
const ZEILE_MEHR = 1.04; // one more line only if it is worth it
const buchstaben = (t) => (t.match(/\p{L}/gu) ?? []).length;

// Possible places to split words that do not fit on one line, by simple rules: the last consonant before a vowel goes to the new line, groups like st, th, gr and tr stay together, after ck, gh and ng the line ends.
function silben(wort) {
    if (buchstaben(wort) < 9 || breite(wort) * SCHRIFT_MIN <= FELD.breit) return [wort];
    const teile = [];
    let ab = 0;
    for (const m of wort.matchAll(/(?<=[aeiouy]\p{L}*)(?:(?<=ck|gh|ng)|str|scr|spr|thr|ch|ph|sh|sp|st|th|wh|qu|[bcdfgkpt]r|[bcfgkp]l|(?!ck|gh)[b-dfghj-np-tv-xz](?<!ck|gh|ng))(?=[aeiouy])/giu)) {
        if (buchstaben(wort.slice(ab, m.index)) < 3 || buchstaben(wort.slice(m.index)) < 3) continue;
        teile.push(wort.slice(ab, m.index));
        ab = m.index;
    }
    return [...teile, wort.slice(ab)];
}

// Cut anything that is too wide for one line on its own ("HAHAHAHA", long numbers) into equal parts.
function hart(teil) {
    const viele = Math.ceil((breite(teil) * SCHRIFT_MIN) / (FELD.breit - 0.5 * SCHRIFT_MIN));
    if (viele < 2 || breite(teil) * SCHRIFT_MIN <= FELD.breit) return [teil];
    const zeichen = zeichenVon(teil);
    const laenge = Math.ceil(zeichen.length / viele);
    return Array.from({ length: Math.ceil(zeichen.length / laenge) }, (_, i) => zeichen.slice(i * laenge, (i + 1) * laenge).join(""));
}

// Tries every way to break the lines and takes the one with the biggest text, or the one with fewer lines if the size is almost the same. px = 0: does not fit.
function anordnen(name) {
    // fuge = what is added when the line breaks after this piece, abstand = what goes in between without a break, kostet = penalty for the break.
    // After "-" and "_" and before an emoji, the line may break without a hyphen.
    const stuecke = name.split(" ").flatMap((wort) => {
        const teile = wort.split(/(?<=[\p{L}\p{N}][-_])(?=[^-_])|(?<!^|\u200D)(?=\p{Extended_Pictographic})/u).flatMap((teil) => {
            const silbe = silben(teil);
            return silbe.flatMap((t, i) => {
                const stuecke = hart(t);
                return stuecke.map((t, j) => {
                    if (j < stuecke.length - 1) return { t, fuge: "", abstand: "", kostet: TRENNEN_AB };
                    if (i < silbe.length - 1) return { t, fuge: "-", abstand: "", kostet: TRENNEN_AB * (buchstaben(t) < 4 ? STUMMEL : 1) };
                    return { t, fuge: "", abstand: "", kostet: 1 };
                });
            });
        });
        teile.at(-1).abstand = " ";
        return teile;
    });
    for (const s of stuecke) s.breit = breite(s.t);
    let beste = { zeilen: [name], px: 0, wert: 0 };
    const weiter = (ab, zeilen, breiteste, abzug) => {
        let zeile = "";
        let breit = 0;
        for (let i = ab; i < stuecke.length; i++) {
            const { t, fuge, abstand, kostet, breit: b } = stuecke[i];
            zeile += t;
            breit += b;
            if (breit * SCHRIFT_MIN > FELD.breit) return;
            if (i === stuecke.length - 1) {
                const px = Math.floor(Math.min(SCHRIFT_MAX, FELD.breit / Math.max(breiteste, breit), FELD.hoch / (zeilen.length + 1)));
                const wert = px / abzug / ZEILE_MEHR ** zeilen.length;
                if (px >= SCHRIFT_MIN && wert > beste.wert) beste = { zeilen: [...zeilen, zeile], px, wert };
            } else if (zeilen.length < ZEILEN_MAX - 1) weiter(i + 1, [...zeilen, zeile + fuge], Math.max(breiteste, breit + breite(fuge)), abzug * kostet);
            zeile += abstand;
            breit += abstand ? breite(abstand) : 0;
        }
    };
    weiter(0, [], 0, 1);
    return beste;
}

const anordnungen = new Map(); // name -> { zeilen, px }, needed four times a second while playing
function schrift(name) {
    if (!anordnungen.has(name)) {
        const ganz = name.normalize("NFC").trim().replace(/\s+/g, " ") || "Sound";
        let zeichen = zeichenVon(ganz.slice(0, 2000));
        let a = zeichen.length > ZEICHEN_MAX ? { px: 0 } : anordnen(ganz);
        zeichen = zeichen.slice(0, ZEICHEN_MAX);
        // Does not fit at a readable size: drop characters at the end until it does.
        while (!a.px && zeichen.length > 1) {
            zeichen.pop();
            a = anordnen(`${zeichen.join("").trimEnd()}…`);
        }
        if (!a.px) a = { zeilen: ["…"], px: SCHRIFT_MAX };
        if (anordnungen.size > 200) anordnungen.clear();
        anordnungen.set(name, a);
    }
    return anordnungen.get(name);
}
function klangBild(id) {
    const sound = sounds[id];
    if (!sound) return `<rect width="144" height="144" fill="${GRAU}"/><g opacity="${umzug ? 1 : 0.5}">${pixel(48, 26, 6, PLUS, "#fff")}${text(72, 116, 18, ordnerDa ? (umzug ? "Here" : "Add sound") : "No folder")}</g>${umzug ? RAHMEN : ""}`;
    const name = String(sound.name || "Sound");
    if (umzug?.id === id) return `<rect width="144" height="144" fill="${ORANGE}"/>${pixel(36, 24, 6, PFEILE, "#fff")}${text(72, 116, 24, "Where to?")}`;
    const bild = bildVon(sound);
    const farbe = FARBEN[[...name].reduce((s, z) => (s * 31 + z.codePointAt(0)) % 9973, 7) % FARBEN.length];
    const { zeilen, px } = schrift(name);
    let inhalt = bild ? `<image x="0" y="0" width="144" height="144" xlink:href="${bild}"/><rect width="144" height="144" fill="#000" fill-opacity="${DUNKEL}"/>` : `<rect width="144" height="144" fill="${farbe}"/><g opacity="0.3">${pixel(39, 42, 6, NOTE, "#fff")}</g>`;
    // Exactly centered: capital letters are 0.7 of the font size high, y is the baseline.
    const teile = zeilen.map((z, i) => textTeile(72, Math.round(72 + px * (0.35 + i - (zeilen.length - 1) / 2)), px, z));
    inhalt += [0, 1].flatMap((k) => teile.map((t) => t[k])).join(""); // all outlines first, otherwise the outline of one line cuts into the one above
    const lauf = [...laeufe.values()].findLast((l) => l.id === id); // pressed several times: bar of the last one
    if (lauf) {
        const anteil = lauf.seit ? Math.min(1, (Date.now() - lauf.seit) / lauf.dauer) : 0;
        inhalt += `<rect x="4" y="4" width="136" height="136" fill="none" stroke="#51CF66" stroke-width="8"/><rect x="8" y="128" width="128" height="8" fill="#000" fill-opacity="0.6"/><rect x="8" y="128" width="${Math.round((128 * anteil) / 4) * 4}" height="8" fill="#51CF66"/>`;
    }
    if (umzug) inhalt += RAHMEN;
    return inhalt;
}

const stoppBild = () =>
    umzug ? `<rect width="144" height="144" fill="${GRAU}"/>${pixel(48, 26, 6, KREUZ, "#fff")}${text(72, 116, 20, "Cancel")}${RAHMEN}` :
    `<rect width="144" height="144" fill="${laeufe.size ? "#C92A2A" : GRAU}"/><g opacity="${laeufe.size ? 1 : 0.5}"><rect x="48" y="26" width="48" height="48" fill="#fff"/>${text(72, 116, 22, "Stop")}</g>`;

function zeigen(context) {
    const t = tasten.get(context);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">${t.art === "stopp" ? stoppBild() : klangBild(t.id)}</svg>`;
    if (svg === t.bild) return;
    t.bild = svg;
    an({ event: "setImage", context, payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`, target: 0 } });
}
function alleZeigen() {
    for (const context of tasten.keys()) zeigen(context);
}

// ---- Controls ----

function ereignis(event, context, art, payload) {
    if (event === "willAppear") {
        const { column = 0, row = 0 } = payload?.coordinates ?? {};
        const settings = payload?.settings ?? {};
        if (art === "stopp") seiteMerken(settings.seite);
        lesen();
        const t = { art, id: null, ort: `${column},${row}` };
        if (art === "klang") {
            t.id = KENNUNG.test(settings.sound) ? settings.sound : neueKennung();
            if (t.id !== settings.sound) an({ event: "setSettings", context, payload: { ...settings, sound: t.id } });
        }
        tasten.set(context, t);
        zeigen(context);
        spielerPruefen();
        return;
    }
    const t = tasten.get(context);
    if (!t) return;
    if (event === "willDisappear") {
        clearTimeout(t.uhr);
        tasten.delete(context);
        spielerPruefen();
    } else if (art === "stopp") {
        if (event !== "keyDown") return;
        if (umzug) umzugBeenden();
        stoppen();
    } else if (event === "keyDown") {
        t.lang = false;
        clearTimeout(t.uhr);
        if (umzug || tauscht) {
            t.lang = true; // releasing must not play the sound as well
            if (umzug) umziehen(t.id);
            return;
        }
        t.uhr = setTimeout(() => {
            t.lang = true;
            fensterOeffnen(t);
        }, HALTEN_MS);
    } else if (event === "keyUp") {
        clearTimeout(t.uhr);
        if (t.lang) return;
        // Only on release, otherwise the others would hear the sound even if you just want to edit it.
        if (!sounds[t.id]) fensterOeffnen(t);
        else abspielen(t.id);
    }
}

setInterval(() => tasten.size && lesen(), LESEN_MS);
process.on("exit", () => spieler?.kill());
ws.addEventListener("open", () => an({ event: argumente.registerEvent, uuid: argumente.pluginUUID }));
ws.addEventListener("message", ({ data }) => {
    const { event, context, action, payload } = JSON.parse(data);
    const art = action?.split(".").pop();
    if (art === "klang" || art === "stopp") ereignis(event, context, art, payload);
});
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("error", () => process.exit(1));
