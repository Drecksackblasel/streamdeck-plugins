// Soundboard: je Taste ein Sound. Kurz = abspielen, nochmal = noch einmal dazu, "Stopp" hält alles an, halten = bearbeiten. Leere Taste = Sound hinzufügen.
// Abspielen und das Fenster übernimmt Soundboard.exe. Welche Sounds es gibt, steht in sounds.json im Ordner "Soundboard" des Projekts,
// Schlüssel ist die Kennung aus den Einstellungen der Taste ("sound"), deshalb wandert der Sound beim Verschieben mit.
// Nur Soundboard.exe schreibt diese Datei, hier wird sie nur gelesen.
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const HALTEN_MS = 800;
const BILD_MS = 250; // Fortschritt beim Abspielen
const LESEN_MS = 1000;
const NACHLAUF_MS = 2000;
const NEUSTART_MS = 3000;
const UMZUG_MS = 60000; // so lange wartet „Verschieben“ auf die Zieltaste
const CODE_VERSCHIEBEN = 10; // damit endet das Fenster nach „Verschieben“
const FILTER_MS = 1500;
const FILTER_NACHLAUF_MS = 300;
// Tests setzen STREAMDECK_PIPE, damit sie nie mit dem echten Legcord sprechen.
const PIPE = process.env.STREAMDECK_PIPE || "\\\\.\\pipe\\streamdeck-sprachnachricht";
// Wo die Sounds liegen, schreibt einrichten.ps1 in ordner.txt, damit der Projektordner nirgends fest im Code steht.
function soundOrdner() {
    if (process.env.STREAMDECK_SOUNDBOARD) return process.env.STREAMDECK_SOUNDBOARD;
    try {
        return fs.readFileSync(path.join(__dirname, "ordner.txt"), "utf8").replace(/^\uFEFF/, "").trim();
    } catch {
        return "";
    }
}
const ORDNER = soundOrdner();
// Tests ersetzen das Programm: Teile mit || getrennt.
const PROGRAMM = process.env.STREAMDECK_SOUNDPROGRAMM?.split("||") ?? [path.join(__dirname, "Soundboard.exe")];
const UMGEBUNG = { ...process.env, STREAMDECK_SOUNDBOARD: ORDNER };

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));
// Namen von Sounds nie ins Protokoll schreiben.
const log = (message) => an({ event: "logMessage", payload: { message: `Soundboard: ${message}` } });

const tasten = new Map(); // context -> { art: "klang" | "stopp", id, ort, uhr, lang, bild }, id = Kennung des Sounds, ort = "Spalte,Zeile"

// ---- Zuletzt benutzte Soundseite ----

// Die Stopp-Taste jeder Soundseite kennt deren Seitennummer (Einstellung "seite"). Die Pfeile, die zum Soundboard führen, gehören zum Plugin "Medien",
// lesen diese Datei und landen dadurch wieder auf derselben Soundseite.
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

// ---- Sounds einlesen ----

let sounds = {};
let stand = "";
// Fehlt der Ordner (Platte nicht da, Projekt umbenannt), sagen die Tasten das. Angelegt wird er hier nie, sonst entstünde am alten Ort ein leerer.
let ordnerDa = true;
function lesen() {
    const da = fs.existsSync(ORDNER);
    if (da !== ordnerDa) {
        ordnerDa = da;
        if (!da) log("Der Ordner mit den Sounds fehlt. Nach einem Umzug soundboard\\einrichten.ps1 ausführen");
        alleZeigen();
    }
    const datei = path.join(ORDNER, "sounds.json");
    try {
        const s = fs.statSync(datei);
        const neu = `${s.mtimeMs} ${s.size}`;
        if (neu === stand) return;
        const liste = JSON.parse(fs.readFileSync(datei, "utf8").replace(/^\uFEFF/, ""));
        // Gültiges JSON, aber keine Liste von Sounds: das Fenster lehnt sie auch ab, der bisherige Stand bleibt.
        const objekt = (w) => w !== null && typeof w === "object" && !Array.isArray(w);
        if (!objekt(liste) || !Object.values(liste).every(objekt)) return;
        sounds = liste;
        stand = neu;
    } catch (e) {
        if (e.code !== "ENOENT") return; // wird vielleicht gerade geschrieben, gleich nochmal
        if (!stand) return;
        sounds = {};
        stand = "";
    }
    alleZeigen();
}

// Sieht aus wie ein Platz ("1,2"), weil früher der Platz selbst der Schlüssel war. Neue Tasten bekommen eine zufällige Kennung,
// die es auf keinem Deck als Platz gibt, sonst tauchte auf einer neuen Taste ein fremder Sound auf.
const KENNUNG = /^\d{1,2},\d{1,2}$/;
function neueKennung() {
    for (;;) {
        const id = `${10 + Math.floor(Math.random() * 90)},${Math.floor(Math.random() * 100)}`;
        if (!sounds[id] && ![...tasten.values()].some((t) => t.id === id)) return id;
    }
}

// Nur Dateien direkt im Ordner, egal was in sounds.json steht.
const inOrdner = (name) => path.join(ORDNER, path.basename(String(name)));

const bilder = new Map(); // Dateiname -> data-Adresse oder null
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

// ---- Discord: Solange ein Sound läuft, sind dort die Tonfilter aus. Krisp hält Sounds sonst für Störgeräusche. ----
// Das macht unser Teil in Legcord (Plugin "Sprachnachricht"). Ohne Legcord oder mit einer alten Fassung wird einfach so abgespielt.

let leitung = null;
let frageNr = 0;
let filterUhr = null;
let gemeckert = false;
const fragen = new Map(); // id -> nimmt die Antwort entgegen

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

// Antwortet spätestens nach FILTER_MS, damit der Sound auf jeden Fall kommt.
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
    log(antwort.text === "Unbekannter Befehl" ? "Legcord neu starten, sonst filtert Discord die Sounds" : `Discords Tonfilter: ${antwort.text ?? antwort.code}`);
}

// Kurz warten, sonst fehlt den anderen das Ende: Bis der Ton durch GoXLR und Discord ist, vergeht ein Moment. Länger hieße nur mehr Nebengeräusche.
function filterAn() {
    clearTimeout(filterUhr);
    filterUhr = setTimeout(() => leitung && discord("klangAus"), FILTER_NACHLAUF_MS);
}

// ---- Abspielen: ein Dauerprozess, solange die Seite zu sehen ist oder noch etwas läuft ----

let spieler = null;
let spielerAb = 0;
let nachlauf = null;
let nr = 0;
// Alles, was gerade läuft, auch derselbe Sound mehrmals: nr -> { nr, id, seit, dauer, wartet, druck, start, bereit }
// seit = null bis zur Antwort, wartet = Discord stellt noch um, druck und start = Zeitpunkt des Drucks und des Abspielbefehls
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
        log(`Wiedergabe beendet (${grund})`);
        for (const id of new Set([...laeufe.values()].map((l) => l.id))) warnen(id);
        laeufe.clear();
        stille();
    };
    prozess.on("error", (e) => weg(e.message));
    prozess.on("exit", (code) => weg(`Code ${code}`));
}

function gemeldet(zeile) {
    const [art, nummer, ...rest] = zeile.split(" ");
    if (art === "geraet") return log("Sample-Kanal nicht gefunden, Ton kommt über das Standardgerät");
    const lauf = laeufe.get(Number(nummer));
    if (!lauf) return;
    if (art === "start") {
        Object.assign(lauf, { seit: Date.now(), dauer: Number(rest[0]) || 1 });
        alleZeigen();
    } else if (art === "ende") fertig(lauf);
    else if (art === "fehler") {
        log(`Abspielen: ${rest.join(" ").replaceAll(ORDNER, "…")}`);
        warnen(lauf.id);
        fertig(lauf);
    }
}

function fertig(lauf) {
    laeufe.delete(lauf.nr);
    if (laeufe.size) alleZeigen();
    else stille();
}

// Der letzte Sound ist zu Ende.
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
        // Mehrere Drücke, während Discord noch umstellt: Der Abstand bleibt, sonst fingen alle im selben Moment an und klängen wie einer.
        if (vor) {
            await vor.bereit;
            await new Promise((ja) => setTimeout(ja, vor.start + lauf.druck - vor.druck - Date.now()));
        }
        lauf.start = Date.now();
    })();
    await lauf.bereit;
    if (!laeufe.has(lauf.nr)) return; // inzwischen gestoppt
    lauf.wartet = false;
    const laut = Math.min(150, Math.max(0, Math.round(Number(sound.laut ?? 100)) || 0));
    spieler.stdin.write(`spiel ${lauf.nr} ${laut} ${datei}\n`);
}

function stoppen() {
    spieler?.stdin.write("stopp\n");
    // Was noch nicht angefangen hat, dazu meldet das Programm auch kein Ende.
    for (const lauf of [...laeufe.values()]) if (lauf.wartet) fertig(lauf);
}

function warnen(id) {
    for (const [context, t] of tasten) if (t.id === id) an({ event: "showAlert", context });
}

// ---- Fenster zum Hinzufügen und Bearbeiten ----

function fensterOeffnen({ id, ort }) {
    if (!ordnerDa) return warnen(id);
    // Ohne windowsHide, sonst bleibt das Fenster selbst unsichtbar.
    const prozess = spawn(PROGRAMM[0], [...PROGRAMM.slice(1), "--fenster", id, ort], { stdio: "ignore", env: UMGEBUNG });
    prozess.on("error", (e) => {
        log(`Fenster: ${e.message}`);
        warnen(id);
    });
    prozess.on("exit", (code) => {
        lesen();
        if (code === CODE_VERSCHIEBEN && sounds[id]) umzugStarten(id);
    });
}

// ---- Verschieben: Nach dem Knopf im Fenster ist die nächste gedrückte Sound-Taste das Ziel, auch auf einer anderen Seite ----

let umzug = null; // { id, uhr }, id = Kennung des Sounds, der umziehen soll
let tauscht = false; // Soundboard.exe schreibt gerade, solange tun die Sound-Tasten nichts

function umzugStarten(id) {
    clearTimeout(umzug?.uhr);
    umzug = { id, uhr: setTimeout(umzugBeenden, UMZUG_MS) };
    // Eine Taste, die gerade schon unten ist, soll beim Loslassen nichts mehr tun.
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
    if (nach === von) return; // dieselbe Taste noch einmal: doch nicht
    if (!ordnerDa) return warnen(nach);
    tauscht = true;
    const prozess = spawn(PROGRAMM[0], [...PROGRAMM.slice(1), "--tauschen", von, nach], { windowsHide: true, stdio: "ignore", env: UMGEBUNG });
    prozess.on("error", (e) => {
        tauscht = false;
        log(`Verschieben: ${e.message}`);
        warnen(nach);
    });
    prozess.on("exit", (code) => {
        tauscht = false;
        if (code) {
            log(`Verschieben hat nicht geklappt (Code ${code})`);
            return warnen(nach);
        }
        // Läuft einer der beiden gerade, leuchtet jetzt seine neue Taste.
        for (const lauf of laeufe.values()) {
            if (lauf.id === von) lauf.id = nach;
            else if (lauf.id === nach) lauf.id = von;
        }
        lesen();
        alleZeigen();
    });
}

// ---- Anzeige ----

const GRAU = "#36373D";
const FARBEN = ["#7048E8", "#D6336C", "#2B8A3E", "#C2255C", "#0B7285", "#A61E4D", "#1864AB", "#5F3DC4"];
const NOTE = ["____wwwwwww", "____wwwwwww", "____w_____w", "____w_____w", "____w_____w", "____w_____w", "__www___www", "_wwww__wwww", "_wwww__wwww", "__ww____ww_"];
const PLUS = ["___ww___", "___ww___", "___ww___", "wwwwwwww", "wwwwwwww", "___ww___", "___ww___", "___ww___"];
const PFEILE = ["_______w____", "_______ww___", "wwwwwwwwww__", "wwwwwwwwww__", "_______ww___", "____ww_w____", "___ww_______", "__wwwwwwwwww", "__wwwwwwwwww", "___ww_______", "____w_______"];
const KREUZ = ["ww____ww", "www__www", "_wwwwww_", "__wwww__", "__wwww__", "_wwwwww_", "www__www", "ww____ww"];
const ORANGE = "#D9730D";
const RAHMEN = `<rect x="4" y="4" width="136" height="136" fill="none" stroke="${ORANGE}" stroke-width="8"/>`; // beim Verschieben: hierhin geht es
const xml = (t) => t.replace(/[<>&"']/g, (z) => `&#${z.charCodeAt(0)};`);

const pixel = (x, y, p, zeilen, farbe) =>
    `<g shape-rendering="crispEdges">${zeilen.flatMap((z, j) => [...z.matchAll(/w+/g)].map((m) => `<rect x="${x + m.index * p}" y="${y + j * p}" width="${m[0].length * p}" height="${p}" fill="${farbe}"/>`)).join("")}</g>`;

// Dunkler Rand, damit die Schrift auch auf hellen Bildern lesbar ist.
const textTeile = (x, y, px, inhalt) => {
    const t = (mehr) => `<text x="${x}" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${px}" text-anchor="middle" ${mehr}>${xml(inhalt)}</text>`;
    return [t(`fill="#000" stroke="#000" stroke-width="${Math.max(6, Math.round(px / 5))}" stroke-linejoin="round"`), t(`fill="#fff"`)];
};

const text = (...a) => textTeile(...a).join("");

// ---- Name des Sounds: so groß, wie er auf den Knopf passt ----

// Breite der Buchstaben in Segoe UI Bold, in Hundertsteln der Schriftgröße (gemessen). Alles andere, zum Beispiel ein Emoji, zählt 140.
// Noto Sans unter Linux ist etwas breiter.
const BREITEN = new Map(Object.entries({
    27: " ,.:;", 28: "ijl", 29: "'", 31: "`", 32: "I", 33: "!|", 37: "()[]{}", 38: "f", 39: "t", 40: "-r", 42: "_", 44: "/?\\s", 45: "J", 46: "*", 48: "cz", 49: '"', 50: "–", 51: "L", 52: "F", 53: "E",
    54: "aevyäé", 55: "x", 56: "Sk", 58: "$0123456789", 59: "#T", 60: "hnuü", 61: "PYZoö", 62: "Cbdgpq", 63: "ß", 64: "B", 65: "KR", 66: "X", 67: "V", 70: "AÄ", 71: "+<=>G^~", 72: "UÜ", 74: "D", 76: "OQÖ",
    77: "H", 79: "N", 80: "w", 85: "&", 87: "%", 91: "…", 92: "m", 95: "@", 96: "M", 100: "W",
}).flatMap(([b, zeichen]) => [...zeichen].map((z) => [z, Number(b)])));
const zeichenVon = (t) => [...new Intl.Segmenter("de", { granularity: "grapheme" }).segment(t)].map((z) => z.segment); // zerlegt kein Emoji
const zeichenBreite = (z) => BREITEN.get(z) ?? (/^[ÆŒЖМФШЩЫЮ]/u.test(z) ? 110 : /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u.test(z) ? 70 : /^[\p{L}\p{N}]/u.test(z) ? 110 : 140);
const breite = (t) => zeichenVon(t).reduce((s, z) => s + zeichenBreite(z), 0) / (process.platform === "win32" ? 100 : 91);

const FELD = { breit: 128, hoch: 118 }; // Platz für die Schrift, darum bleibt Rand
const DUNKEL = 0.45; // so stark wird das Bild abgedunkelt, sonst ist die Schrift auf hellen Bildern schlecht zu lesen
const SCHRIFT_MAX = 46;
const SCHRIFT_MIN = 23; // kleiner wird sie nie, dann wird gekürzt
const ZEILEN_MAX = 4;
const ZEICHEN_MAX = 60; // so lang darf ein Name im Fenster sein, von Hand eingetragene längere würden nur Rechenzeit kosten
const TRENNEN_AB = 1.15; // ein Wort wird nur getrennt, wenn die Schrift dadurch mindestens so viel größer wird
const STUMMEL = 1.1; // lieber "Schmetter-ling" als "Schmet-terling", auch wenn die Schrift dadurch etwas kleiner ist
const ZEILE_MEHR = 1.04; // eine Zeile mehr nur, wenn es sich lohnt
const buchstaben = (t) => (t.match(/\p{L}/gu) ?? []).length;

// Mögliche Trennstellen in langen Wörtern, nach einfachen Regeln: Der letzte Mitlaut vor einem Selbstlaut kommt auf die neue Zeile, sch, st, gr, ng und so weiter bleiben zusammen.
function silben(wort) {
    if (buchstaben(wort) < 9) return [wort];
    const teile = [];
    let ab = 0;
    for (const m of wort.matchAll(/(?<=[aeiouyäöü]\p{L}*)(?:sch[lmnrw]?|chr|ch|ck|ph|sh|sp|st|th|qu|[bdfgkp]r|[bfgkp]l|[b-dfhj-np-tv-xzß]|(?<!n)g)(?=[aeiouyäöü])/giu)) {
        if (buchstaben(wort.slice(ab, m.index)) < 3 || buchstaben(wort.slice(m.index)) < 3) continue;
        teile.push(wort.slice(ab, m.index));
        ab = m.index;
    }
    return [...teile, wort.slice(ab)];
}

// Was allein schon zu breit für eine Zeile ist ("HAHAHAHA", lange Zahlen), in gleich lange Teile schneiden.
function hart(teil) {
    const viele = Math.ceil((breite(teil) * SCHRIFT_MIN) / (FELD.breit - 0.5 * SCHRIFT_MIN));
    if (viele < 2 || breite(teil) * SCHRIFT_MIN <= FELD.breit) return [teil];
    const zeichen = zeichenVon(teil);
    const laenge = Math.ceil(zeichen.length / viele);
    return Array.from({ length: Math.ceil(zeichen.length / laenge) }, (_, i) => zeichen.slice(i * laenge, (i + 1) * laenge).join(""));
}

// Probiert alle Umbrüche durch und nimmt den mit der größten Schrift, bei fast gleicher Größe den mit weniger Zeilen. px = 0: passt nicht.
function anordnen(name) {
    // fuge = was beim Umbruch nach diesem Stück dazukommt, abstand = was ohne Umbruch dazwischen steht, kostet = Abzug für den Umbruch.
    // Nach "-" und "_" und vor einem Emoji darf ohne Trennstrich umgebrochen werden.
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

const anordnungen = new Map(); // Name -> { zeilen, px }, wird beim Abspielen viermal je Sekunde gebraucht
function schrift(name) {
    if (!anordnungen.has(name)) {
        const ganz = name.normalize("NFC").trim().replace(/\s+/g, " ") || "Sound";
        let zeichen = zeichenVon(ganz.slice(0, 2000));
        let a = zeichen.length > ZEICHEN_MAX ? { px: 0 } : anordnen(ganz);
        zeichen = zeichen.slice(0, ZEICHEN_MAX);
        // Passt nicht groß genug: hinten Zeichen weglassen, bis es geht.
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
    if (!sound) return `<rect width="144" height="144" fill="${GRAU}"/><g opacity="${umzug ? 1 : 0.5}">${pixel(48, 26, 6, PLUS, "#fff")}${text(72, 116, 18, ordnerDa ? (umzug ? "Hierher" : "Sound dazu") : "Ordner fehlt")}</g>${umzug ? RAHMEN : ""}`;
    const name = String(sound.name || "Sound");
    if (umzug?.id === id) return `<rect width="144" height="144" fill="${ORANGE}"/>${pixel(36, 24, 6, PFEILE, "#fff")}${text(72, 116, 24, "Wohin?")}`;
    const bild = bildVon(sound);
    const farbe = FARBEN[[...name].reduce((s, z) => (s * 31 + z.codePointAt(0)) % 9973, 7) % FARBEN.length];
    const { zeilen, px } = schrift(name);
    let inhalt = bild ? `<image x="0" y="0" width="144" height="144" xlink:href="${bild}"/><rect width="144" height="144" fill="#000" fill-opacity="${DUNKEL}"/>` : `<rect width="144" height="144" fill="${farbe}"/><g opacity="0.3">${pixel(39, 42, 6, NOTE, "#fff")}</g>`;
    // Genau in der Mitte: Großbuchstaben sind 0,7 der Schriftgröße hoch, y ist die Grundlinie.
    const teile = zeilen.map((z, i) => textTeile(72, Math.round(72 + px * (0.35 + i - (zeilen.length - 1) / 2)), px, z));
    inhalt += [0, 1].flatMap((k) => teile.map((t) => t[k])).join(""); // erst alle Ränder, sonst schneidet der Rand einer Zeile in die darüber
    const lauf = [...laeufe.values()].findLast((l) => l.id === id); // mehrmals gedrückt: Balken des letzten
    if (lauf) {
        const anteil = lauf.seit ? Math.min(1, (Date.now() - lauf.seit) / lauf.dauer) : 0;
        inhalt += `<rect x="4" y="4" width="136" height="136" fill="none" stroke="#51CF66" stroke-width="8"/><rect x="8" y="128" width="128" height="8" fill="#000" fill-opacity="0.6"/><rect x="8" y="128" width="${Math.round((128 * anteil) / 4) * 4}" height="8" fill="#51CF66"/>`;
    }
    if (umzug) inhalt += RAHMEN;
    return inhalt;
}

const stoppBild = () =>
    umzug ? `<rect width="144" height="144" fill="${GRAU}"/>${pixel(48, 26, 6, KREUZ, "#fff")}${text(72, 116, 20, "Abbrechen")}${RAHMEN}` :
    `<rect width="144" height="144" fill="${laeufe.size ? "#C92A2A" : GRAU}"/><g opacity="${laeufe.size ? 1 : 0.5}"><rect x="48" y="26" width="48" height="48" fill="#fff"/>${text(72, 116, 22, "Stopp")}</g>`;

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

// ---- Bedienung ----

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
            t.lang = true; // das Loslassen darf den Sound nicht auch noch abspielen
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
        // Erst beim Loslassen, sonst hören die anderen den Sound auch, wenn man ihn nur bearbeiten will.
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
