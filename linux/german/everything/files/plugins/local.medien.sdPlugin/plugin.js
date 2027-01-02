// Tasten "Zurück", "Play/Pause" und "Weiter": zeigen zusammen, was gerade läuft.
// Musikprogramm: kurz = Song wechseln, halten = spulen. Browser: kurz = 10 s spulen, halten = Video wechseln.
// Auf der Cover-Seite liegt das Bild über allen Tasten: Medientasten mit der Einstellung "gross", der Rest als "kachel".
// Kachel mit der Einstellung "ansicht": wechselt durch Cover, dann jedes vorhandene Haustier groß über alle Tasten, dann wieder Cover.
// Gelesen und gesteuert wird über einen Helfer (Windows: Medien.exe, Linux: medien.py), der nur läuft, solange eine der Tasten sichtbar ist.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");

const SCHRITT_MS = 10 * 1000;
const HALTEN_MS = 600;
const WIEDERHOLEN_MS = 500;
const NEUSTART_MS = 10 * 1000;
// Beim Seitenwechsel verschwinden erst die alten Tasten. So lange bleibt der Helfer noch da.
const NACHLAUF_MS = 1500;
const SPALTEN = 5;
// Name wie im Manifest unter "Profiles". Nur in diesem mitgelieferten Profil darf das Plugin blättern.
const PROFIL = "Pixeldeck";
// Seitennummern der sechs Soundseiten, Seite 4 dazwischen ist die Cover-Seite.
const SOUNDSEITEN = [3, 5, 6, 7, 8, 9];

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));
// Nie Titel oder Interpreten ins Protokoll schreiben.
const log = (message) => an({ event: "logMessage", payload: { message: `Medien: ${message}` } });

const tasten = new Map(); // context -> { art: "zurueck" | "play" | "weiter" | "kachel" | "seite", platz, uhr, lang, bild }

// Für das Haustier: Zustand als kleine Datei, nur bei Änderung geschrieben. Nie Titel oder Namen hineinschreiben.
const ZUSTAND =
    process.env.STREAMDECK_ZUSTAND ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "zustand") : path.join(os.homedir(), ".local/share/streamdeck-claude/zustand"));
const gemeldet = {};
// Manche dieser Dateien schreiben zwei Plugins, beim Seitenwechsel auch gleichzeitig. Direkt geschrieben könnten sich die Inhalte mischen, deshalb erst daneben ablegen und dann austauschen.
function ablegen(name, daten) {
    const ziel = path.join(ZUSTAND, `${name}.json`);
    const neben = `${ziel}.${process.pid}`;
    fs.mkdirSync(ZUSTAND, { recursive: true });
    fs.writeFileSync(neben, JSON.stringify(daten));
    for (let i = 0; ; i++) {
        try {
            return fs.renameSync(neben, ziel);
        } catch (e) {
            // Windows lehnt ab, wenn das andere Plugin im selben Augenblick austauscht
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

// ---- Helfer ----

// Das Haustier-Plugin soll klein und groß auch ohne Medientasten auf derselben Seite zur Musik tanzen.
// Solange ein Tier zu sehen ist (Datei grosstier, geschrieben von einem anderen Prozess), läuft der Helfer deshalb auch ohne eigene Taste.
let fremdesTier = false;
const gebraucht = () => tasten.size > 0 || fremdesTier;
// Wer meldet gerade ein großes Tier? Prozessnummer, 0 = niemand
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
// Erst am Ende noch einmal nachsehen: Beim Seitenwechsel kommt das "ja" des Haustiers oft etwas später als das eigene "nein".
function helferAuslaufen() {
    clearTimeout(nachlauf);
    nachlauf = setTimeout(() => {
        fremdesTier = fremdesTierDa();
        if (!gebraucht()) helferBeenden();
    }, NACHLAUF_MS);
}
setInterval(() => {
    // Wechselt man direkt vom großen Haustier zur Cover-Seite, kann dessen "nein" das eigene "ja" überschreiben. Dann noch einmal melden.
    if (gemeldet.grosstier === "ja" && !tierMelder()) {
        gemeldet.grosstier = undefined;
        zustandMelden("ja", "grosstier");
    }
    if (tasten.size) ansichtAbgleichen(); // auf einem zweiten Deck könnte ein anderes Tier gewählt worden sein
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
let stand = null; // null = noch nichts gehört, sonst { id: 0 } oder die laufende Quelle
let cover = { id: "", daten: "", farbe: null, kacheln: [] };
let nummer = 0;
const offen = new Map(); // nr -> Rückruf(ok, grund)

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
                log(`Meldung nicht verstanden (${e.name})`);
            }
        }
    });
    prozess.stdin.on("error", () => {});
    const weg = (grund) => {
        if (helfer !== prozess) return;
        helfer = null;
        log(`Helfer beendet (${grund})`);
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
    for (const r of rueckrufe) r(false, "Helfer beendet");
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
    } else if (m.typ === "fehler") log(`Helfer: ${m.grund}`);
}

// Schickt einen Befehl an eine Quelle (0 = normale Medientaste). Klappt er nicht, zeigt die Taste das Warndreieck.
function befehl(context, id, cmd, ms = 0, danach) {
    const antwort = (ok, grund) => {
        if (!ok) {
            log(`${cmd}: ${grund}`);
            an({ event: "showAlert", context });
        }
        danach?.(ok);
    };
    if (!helfer) return antwort(false, "Helfer läuft nicht");
    const nr = ++nummer;
    offen.set(nr, antwort);
    helfer.stdin.write(JSON.stringify({ nr, cmd, id, ms }) + "\n");
}

// ---- Quelle ----

// Kennungen, unter denen sich Browser bei Windows melden. Firefox und Abkömmlinge (Zen, LibreWolf) nutzen 16 Hexziffern.
const BROWSER = /^(msedge|chrome|chromium|brave|vivaldi|opera|firefox|zen|librewolf|waterfox|floorp|thorium|thebrowsercompany|arc\b|duckduckgo|[0-9A-F]{16}$)|_crx_/i;
const imBrowser = () => BROWSER.test((stand?.app ?? "").split("\\").at(-1));

function position() {
    if (!stand?.id) return 0;
    const seither = stand.spielt && stand.zeit ? Math.max(0, Date.now() - stand.zeit) * stand.rate : 0;
    return stand.dauer ? Math.min(stand.dauer, stand.pos + seither) : stand.pos + seither;
}

// ---- Text einpassen ----

// Zeichenbreiten von Segoe UI Bold in Hundertstel der Schriftgröße, ab Leerzeichen bzw. ab 160.
const ASCII = [28,33,50,60,58,87,85,30,37,37,46,71,28,41,28,45,58,58,58,58,58,58,58,58,58,58,28,28,71,71,71,44,96,71,65,63,74,54,53,72,77,32,45,65,52,96,80,76,62,76,66,57,59,73,67,101,66,61,61,37,44,37,71,42,32,54,63,48,62,55,39,62,61,29,29,56,29,92,61,62,63,62,40,44,39,61,55,80,56,54,48,37,33,37,71]; // prettier-ignore
const LATIN = [28,33,58,58,56,58,33,49,47,88,42,59,71,41,88,42,38,71,41,41,31,62,51,28,22,40,46,59,96,97,98,44,71,71,71,71,71,71,94,63,54,54,54,54,32,32,32,32,74,80,76,76,76,76,76,71,76,73,73,73,73,61,62,63,54,54,54,54,54,54,83,48,55,55,55,55,29,29,29,29,60,61,62,62,62,62,62,71,62,61,61,61,61,54,63,54]; // prettier-ignore
// Andere Schriftarten (Linux) laufen breiter.
const RESERVE = process.platform === "win32" ? 1.03 : 1.12;

function zeichenbreite(z) {
    const c = z.codePointAt(0);
    if (c >= 32 && c < 127) return ASCII[c - 32];
    if (c >= 160 && c < 256) return LATIN[c - 160];
    if (c >= 0x300 && c < 0x370) return 0; // Akzente, die auf dem Zeichen davor sitzen
    if (c < 0x250) return 80; // Latein erweitert
    if (c < 0x1100) return 95; // Griechisch, Kyrillisch und andere, breiteste Fälle
    if (c >= 0x2010 && c <= 0x2027) return 100;
    return 140; // Ostasiatisch, Emoji, Symbole
}

const zeichenListe = new Intl.Segmenter("de", { granularity: "grapheme" });
const zeichen = (s) => [...zeichenListe.segment(s)].map((x) => x.segment);
const breite = (s, px) => ([...s].reduce((n, z) => n + zeichenbreite(z), 0) * px * RESERVE) / 100;
// Steuerzeichen und halbe Ersatzzeichen sind in XML verboten.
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
        // Ein einzelnes Wort, das nicht in eine Zeile passt, hart trennen.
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

// Größte Schrift nehmen, in der alles ohne zerrissene Wörter passt, sonst die kleinste mit "…".
function einpassen(inhalt, platz) {
    const laengstes = (px) => Math.max(...inhalt.split(" ").map((w) => breite(w, px)));
    for (const px of [28, 25, 22, 20]) {
        const zeilen = umbrechen(inhalt, px, platz);
        // Drei Zeilen haben nur in kleiner Schrift unter dem Symbol Platz.
        if (zeilen.length <= (px > 22 ? 2 : 3) && (laengstes(px) <= platz || px === 20)) return { px, zeilen };
    }
    const px = 20;
    const zeilen = umbrechen(inhalt, px, platz).slice(0, 3);
    const letzte = zeichen(zeilen[2]);
    while (letzte.length && breite(`${letzte.join("")}…`, px) > platz) letzte.pop();
    zeilen[2] = `${letzte.join("").replace(/[\s.,;:([-]+$/, "")}…`;
    return { px, zeilen };
}

// ---- Hintergrund von Zurück und Weiter: Hauptfarbe des Covers ----

const GRUND = "#1A1B1E";

// So weit abdunkeln, dass weiße Schrift immer gut lesbar bleibt (Kontrast mindestens 5:1). Bei Pause noch dunkler.
function hintergrund() {
    if (!stand.id || !stand.bild || stand.bild !== cover.id || !cover.farbe) return null;
    const linear = [1, 3, 5].map((i) => {
        const v = parseInt(cover.farbe.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const helligkeit = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    if (helligkeit < 0.012) return null; // fast schwarz: normaler Hintergrund
    const faktor = Math.min(1, 0.16 / helligkeit) * (stand.spielt ? 1 : 0.4);
    return `#${linear.map((v) => {
        const x = v * faktor;
        return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0");
    }).join("")}`;
}

// ---- Anzeige ----

const HELL = "#fff";
const GRAU = "#868E96";
const DUNKEL = "#5C5F66";

const text = (x, y, px, inhalt, fuellung = HELL) =>
    `<text x="${x}" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${px}" fill="${fuellung}" text-anchor="middle">${maskieren(inhalt)}</text>`;

// Pixelbild aus Textzeilen: Ecke x/y, Größe p je Punkt, farben = Farbe oder { Buchstabe: Farbe }.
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

// Songwechsel: Dreiecke mit Strich, Mitte in der Höhe y. Rückwärts wird gespiegelt.
// Auf dem Cover: das Bild bleibt hell, dafür liegt unter Schrift und Symbolen ein dunkler Rand. Zweimal gezeichnet, weil nicht jede Software paint-order kennt.
const mitRand = (s) => `<g id="rand" opacity="0.75" fill="#000" stroke="#000" stroke-width="7" stroke-linejoin="round">${s}</g><g id="oben">${s}</g>`;
// Abdunkeln nur bei Pause, auf allen Tasten gleich.
const abdunkeln = () => (stand.spielt ? "" : '<rect width="144" height="144" fill="#000" fill-opacity="0.5"/>');

const songSymbol = (y, vor, f) => pixel(42, y - 21, 6, vor ? SONG : gespiegelt(SONG), f);

// 10 Sekunden: Zahl und Doppeldreieck in Spulrichtung.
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
    const rand = bild ? mitRand : (s) => s; // Auf der Cover-Seite setzt zeigen() den Rand
    const symbol = spielt ? pauseSymbol : playSymbol;
    // Ohne Länge (Livestream) gibt es weder Balken noch Endzeit.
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
    // Blasses Symbol: Der kurze Druck geht bei dieser Quelle gerade nicht.
    const geht = browser ? stand.kannSpulen : vor ? stand.kannVor : stand.kannZurueck;
    const symbol = browser ? spulSymbol : songSymbol;
    // Auf farbigem Grund wären die festen Grautöne schlecht zu lesen.
    // Ohne achtstellige Farbe: Die Elgato-Software (Qt) kennt sie nicht und zeichnet dann schwarz.
    const blass = farbig ? '#fff" fill-opacity="0.4' : DUNKEL;
    const ruhig = farbig ? "#D5D8DC" : GRAU;
    const inhalt = saubern(vor ? stand.titel : stand.interpret);
    if (!inhalt) return symbol(72, vor, geht ? HELL : blass);
    const { px, zeilen } = einpassen(inhalt, 130);
    const hoehe = px * 1.12;
    const erste = 101 - ((zeilen.length - 1) * hoehe) / 2 + px * 0.35;
    return symbol(37, vor, geht ? HELL : blass) + zeilen.map((z, i) => text(72, Math.round((erste + i * hoehe) * 10) / 10, px, z, stand.spielt ? HELL : ruhig)).join("");
}

// ---- Großes Tier: Zeichnung und Zustände kommen aus dem Plugin "Haustier" ----

const TIER_MS = 250;
// Läuft Musik, steht ein gepixeltes großes Tier auf dem Albumcover statt auf bunten Flächen. Bei Videos im Browser und bei Pause nicht. false = nie.
// Gemalte Tiere und Figuren stehen nie darauf, sie füllen alle Tasten selbst aus und tanzen in ihrer eigenen Umgebung. Die Ansicht "nur Cover" hat damit nichts zu tun.
const TIER_AUF_COVER = true;
// Beim Songwechsel kommt das neue Cover oft etwas später als der Titel. So lange bleibt das alte hinter dem Tier stehen.
const COVER_BLEIBT_MS = 2500;
let tierCover = { kacheln: null, bis: 0 };
let haustier = null;
for (const ordner of [path.join(__dirname, "..", "local.haustier.sdPlugin"), path.join(__dirname, "..", "..", "haustier", "local.haustier.sdPlugin")]) {
    if (haustier || !fs.existsSync(path.join(ordner, "umsehen.js"))) continue;
    try {
        haustier = { ...require(path.join(ordner, "zeichnung.js")), ...require(path.join(ordner, "umsehen.js")) };
    } catch {}
}
// Dieses Tier oder das nächste, zu dem es Bilder gibt. Ein älteres Haustier-Plugin kennt das noch nicht, dort sind alle da.
const vorhandenes = (fell) => haustier.vorhandenes?.(fell) ?? fell % haustier.TIERE.length;
let ansicht = 0; // 0 = Cover, sonst das wievielte Tier (Nummer in TIERE + 1, auch wenn davor welche fehlen)
let tier = null; // { fell, gestreichelt, gekitzelt, drucke }
let tierBild = null; // 15 Bilder
let tierTakt = 0;
let tierUhr = null;

function tierZeichnen() {
    if (tierTakt++ % 4 === 0) haustier.umsehen();
    // Was gerade läuft, weiß dieses Plugin selbst am schnellsten. Aus der Zustandsdatei käme es bis zu 1 s später.
    const los = { ...haustier.los(), musik: gemeldet.medien === "spielt", video: gemeldet.medien === "video" };
    // Wartet Claude, blinkt der Hintergrund weiter orange.
    if (los.musik && coverDa() && cover.kacheln.length) tierCover = { kacheln: cover.kacheln, bis: Date.now() + COVER_BLEIBT_MS };
    const gemalt = haustier.TIERE[tier.fell % haustier.TIERE.length].gemalt;
    const kacheln = TIER_AUF_COVER && !gemalt && los.musik && los.claude !== "wartet" && Date.now() < tierCover.bis ? tierCover.kacheln : null;
    tierBild = haustier.bild(tier, tierTakt, los, haustier.lage(), true, !!kacheln);
    if (kacheln) tierBild = tierBild.map((b, i) => coverBild(kacheln[i]) + b);
    for (const [context, t] of tasten) if (t.platz >= 0) zeigen(context);
}

// Läuft nur, solange das Tier zu sehen ist. Auslastung, Claude und Discord melden dann weiter, obwohl ihre Tasten nicht da sind.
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

// Das große Tier ist immer dasselbe wie das kleine auf Seite 1. Beim Cover behält das kleine sein Tier, und wechselt man dort, zeigt auch das große das neue.
// Die gemeinsame Wahl gibt es seit Haustier 2.0, mit einem älteren merkt sich jedes seine eigene.
function ansichtAbgleichen() {
    const w = haustier?.wahl?.();
    if (!w || w.fell >= haustier.TIERE.length) return;
    const neu = w.cover ? 0 : vorhandenes(w.fell) + 1;
    if (neu !== ansicht) ansichtSetzen(neu, false);
}

// Ein Druck weiter: das nächste vorhandene Tier, nach dem letzten wieder das Cover.
function naechsteAnsicht() {
    const fell = vorhandenes(ansicht); // ansicht ist schon die Nummer des Tiers danach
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
    // Hat der Helfer noch nichts gemeldet, bliebe sonst das letzte Tier stehen
    if (!ansicht) stand ??= { id: 0 };
    tierAnpassen();
    alleZeigen();
}

// Druck auf eine Kachel ohne eigene Funktion: wie beim kleinen Tier streicheln, dreimal schnell = kitzeln.
function streicheln() {
    if (!tierUhr) return;
    tier.gestreichelt = Date.now();
    tier.drucke = [...(tier.drucke ?? []), tier.gestreichelt].filter((z) => tier.gestreichelt - z < 2000);
    if (tier.drucke.length >= 3) tier.gekitzelt = tier.gestreichelt;
}

// Auf dem großen Tier sind die Tasten unten nur kleine Zeichen auf dem Boden, damit man das Tier sieht.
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
    // Nur bei laufender Wiedergabe weiterzählen, und zwar genau dann, wenn die nächste Sekunde umspringt.
    clearTimeout(sekundenUhr);
    if (!stand?.id || !stand.spielt || !stand.zeit || !(stand.rate > 0) || ![...tasten.values()].some((t) => t.art === "play")) return;
    if (stand.dauer && position() >= stand.dauer) return;
    sekundenUhr = setTimeout(alleZeigen, Math.max(100, (1000 - (position() % 1000)) / stand.rate + 15));
}

// ---- Bedienung ----

function loslassen(t) {
    clearTimeout(t.uhr);
    t.gedrueckt = false;
}

// Spult weiter, solange die Taste gehalten wird. Nach einem Fehler nicht weiter versuchen.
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
    // Was die Taste beim Drücken gezeigt hat, gilt bis zum Loslassen.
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

// Seiten zählen hier ab 0.
function blaettern(device, page, context) {
    if (process.platform === "win32") return an({ event: "switchToProfile", context: argumente.pluginUUID, device, payload: { profile: PROFIL, page } });
    // OpenDeck kennt switchToProfile nicht. Dort sind die Seiten eigene Profile, gewechselt wird über den laufenden OpenDeck.
    const wechsel = JSON.stringify({ event: "switchProfile", device, profile: `Seite ${page + 1}` });
    execFile(process.env.STREAMDECK_OPENDECK || "opendeck", ["--process-message", wechsel], { timeout: 5000 }, (fehler) => {
        if (!fehler) return;
        log(`Seitenwechsel: ${fehler.code ?? fehler.signal}`);
        if (context) an({ event: "showAlert", context });
    });
}

// Pfeil mit der Einstellung "soundseite": führt zu der Soundseite, auf der man zuletzt war. Die merkt sich das Plugin "Soundboard" in einer Datei.
// Ob dessen Prozess noch läuft, ist hier egal: Die Seite soll auch nach einem Neustart stimmen.
function zielSeite(t) {
    if (!t.soundseite) return t.seite;
    try {
        const { wert } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "soundseite.json"), "utf8"));
        if (SOUNDSEITEN.includes(wert)) return wert;
    } catch {}
    return t.seite;
}

// Kachel mit der Einstellung "starten": führt den Befehl unsichtbar aus. Das Bild bleibt, nur ein Fehlschlag zeigt kurz das Warndreieck.
const laufend = new Set(); // Befehle, die noch laufen: nochmal drücken startet sie nicht doppelt
function starten(context, zeile) {
    if (laufend.has(zeile)) return;
    laufend.add(zeile);
    const fertig = (grund) => {
        if (!laufend.delete(zeile) || !grund) return;
        log(`Starten: ${grund}`);
        an({ event: "showAlert", context });
    };
    const prozess = spawn(zeile, { shell: true, windowsHide: true, stdio: "ignore" });
    prozess.on("error", (e) => fertig(e.code ?? e.name));
    prozess.on("exit", (code, signal) => fertig(code === 0 ? null : `Code ${code ?? signal}`));
}

function ereignis({ event, context, action, payload, device }) {
    // Zum Testen ohne Gerät: streamdeck://plugins/message/local.medien/seite/<1-9>?streamdeck=hidden
    if (event === "didReceiveDeepLink") {
        const ziel = /^\/?seite\/([1-9])\b/.exec(payload?.url ?? "")?.[1];
        const tierNr = /^\/?ansicht\/(\d{1,2})\b/.exec(payload?.url ?? "")?.[1]; // ebenso .../ansicht/<0-12>, 0 = Cover, fehlt das Tier, das nächste vorhandene
        if (tierNr) return ansichtSetzen(Number(tierNr));
        const geraet = JSON.parse(argumente.info ?? "{}").devices?.[0]?.id;
        if (ziel && geraet) blaettern(geraet, ziel - 1);
        return;
    }
    if (event === "willAppear") {
        const art = String(action).split(".").at(-1);
        if (!["zurueck", "play", "weiter", "kachel", "seite"].includes(art)) return;
        const { column = 0, row = 0 } = payload?.coordinates ?? {};
        // Ein Pfeil mit fester Farbe liegt nicht auf der Cover-Seite und zeigt deshalb weder Cover noch großes Tier.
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
            log("Plugin Haustier fehlt oder ist zu alt");
            an({ event: "showAlert", context });
        } else if (t.starten) starten(context, t.starten);
        else streicheln();
    }
    // Erst beim Loslassen, sonst bekäme die Taste der neuen Seite das Loslassen ab.
    else if (t.art === "seite") event === "keyUp" && blaettern(device, zielSeite(t) - 1, context);
    else if (event === "keyDown") gedrueckt(context, t);
    else if (event === "keyUp") losgelassen(context, t);
}

// Bei einem harten Abbruch schließt Windows die Leitung, und der Helfer beendet sich selbst.
process.on("exit", () => helfer?.kill());
ws.addEventListener("open", () => an({ event: argumente.registerEvent, uuid: argumente.pluginUUID }));
ws.addEventListener("message", ({ data }) => ereignis(JSON.parse(data)));
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("error", () => process.exit(1));
