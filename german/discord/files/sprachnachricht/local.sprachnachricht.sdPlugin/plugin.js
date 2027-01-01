// Tasten für Legcord: Sprachnachricht, Stammkanal, eigener Status mit Profilbild, Freunde, die online sind, Mikro und Alles stumm.
// Stream-Deck-Seite: meldet Drücken und Loslassen der Taste über eine lokale Pipe
// an das Legcord-Plugin und zeigt auf der Taste an, was gerade passiert.
const net = require("node:net");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// Tests setzen STREAMDECK_PIPE, damit sie nie mit dem echten Legcord sprechen.
const PIPE = process.env.STREAMDECK_PIPE || "\\\\.\\pipe\\streamdeck-sprachnachricht";
const FEHLER_ANZEIGE_MS = 2500;
const GRAU = "#36373D"; // wie Claude Status und Auslastung
const START_MS = 10 * 1000;
const STOP_MS = 120 * 1000;

const FEHLERBILD = {
    "legcord-aus": "legcord-aus",
    "nicht-bereit": "legcord-aus",
    "kein-chat": "kein-chat",
    "kein-recht": "kein-recht",
    "kein-mikro": "kein-mikro",
    "kein-ton": "kein-ton",
};

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));

const bilder = new Map();
function bild(name) {
    if (!bilder.has(name)) {
        const png = fs.readFileSync(path.join(__dirname, "bilder", `${name}.png`));
        bilder.set(name, `data:image/png;base64,${png.toString("base64")}`);
    }
    return bilder.get(name);
}
const zeige = (context, name) => an({ event: "setImage", context, payload: { image: bild(name), target: 0 } });
const log = (message) => an({ event: "logMessage", payload: { message } });

// Für das Haustier: Zustand als kleine Datei, nur bei Änderung geschrieben. Nie Namen hineinschreiben.
const ZUSTAND =
    process.env.STREAMDECK_ZUSTAND ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "zustand") : path.join(os.homedir(), ".local/share/streamdeck-claude/zustand"));
const gemeldet = {};
function zustandMelden(name, wert) {
    if (wert === gemeldet[name]) return;
    gemeldet[name] = wert;
    try {
        fs.mkdirSync(ZUSTAND, { recursive: true });
        fs.writeFileSync(path.join(ZUSTAND, `${name}.json`), JSON.stringify({ pid: process.pid, wert }));
    } catch {}
}
// Auf der Cover-Seite ist gerade das große Tier zu sehen: dann weiter melden, auch ohne sichtbare Taste. Kommt vom Medien-Plugin.
function tierDa() {
    try {
        const { pid, wert } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "grosstier.json"), "utf8"));
        process.kill(pid, 0); // wirft, wenn das Medien-Plugin nicht mehr läuft
        return wert === "ja";
    } catch {
        return false;
    }
}
let nimmtAuf = false;
let lage = []; // "kanal", "stumm", "taub"
const discordMelden = () => zustandMelden("discord", [...lage, ...(nimmtAuf ? ["aufnahme"] : [])].join(" ") || "ruhig");

// Eine Verbindung je Tastendruck. Reißt sie ab, verwirft Legcord die Aufnahme.
class Leitung {
    constructor() {
        this.offen = new Map();
        this.nr = 0;
        let puffer = "";
        this.socket = net.connect(PIPE);
        this.socket.setEncoding("utf8");
        this.socket.on("data", (daten) => {
            puffer += daten;
            const zeilen = puffer.split("\n");
            puffer = zeilen.pop();
            for (const z of zeilen) {
                const antwort = JSON.parse(z);
                this.offen.get(antwort.id)?.(antwort);
            }
        });
        const weg = (e) => {
            this.zu = { ok: false, code: "legcord-aus", text: e?.message ?? "Verbindung beendet" };
            for (const f of [...this.offen.values()]) f(this.zu);
        };
        this.socket.on("error", weg);
        this.socket.on("close", () => this.zu || weg());
    }

    frage(befehl, ms, wert) {
        if (this.zu) return Promise.resolve(this.zu);
        const id = ++this.nr;
        return new Promise((ja) => {
            const uhr = setTimeout(() => fertig({ ok: false, code: "fehler", text: `Keine Antwort auf ${befehl}` }), ms);
            const fertig = (antwort) => {
                clearTimeout(uhr);
                this.offen.delete(id);
                ja(antwort);
            };
            this.offen.set(id, fertig);
            this.socket.write(`${JSON.stringify({ id, befehl, wert })}\n`);
        });
    }

    schliessen() {
        this.socket.destroy();
    }
}

const gehalten = new Map(); // context -> laufender Tastendruck
const letzter = new Map(); // context -> jüngster Druck, damit alte Ergebnisse das Bild nicht überschreiben

// Ruhebild der Sprachnotiz: grau und blass, solange Legcord aus ist
const haltetasten = new Set();
const bereitZeigen = (context) => (legcordDa ? zeige(context, "bereit") : an({ event: "setImage", context, payload: { image: symbolBild(SYMBOL.halten, false), target: 0 } }));

function ergebnis(context, druck, antwort) {
    if (!antwort.ok) log(`Sprachnachricht: ${antwort.code}: ${antwort.text}`);
    if (letzter.get(context) !== druck) return;
    if (antwort.ok) {
        bereitZeigen(context);
        if (antwort.code === "gesendet") an({ event: "showOk", context });
        return;
    }
    zeige(context, FEHLERBILD[antwort.code] ?? "fehler");
    setTimeout(() => letzter.get(context) === druck && bereitZeigen(context), FEHLER_ANZEIGE_MS);
}

async function gedrueckt(context) {
    if (gehalten.has(context)) return;
    const druck = { leitung: new Leitung() };
    gehalten.set(context, druck);
    letzter.set(context, druck);
    druck.start = druck.leitung.frage("start", START_MS);
    const antwort = await druck.start;
    if (antwort.ok) {
        if (gehalten.get(context) === druck) {
            zeige(context, "aufnahme");
            nimmtAuf = true;
            discordMelden();
        }
    } else {
        ergebnis(context, druck, antwort);
    }
}

async function losgelassen(context, befehl) {
    const druck = gehalten.get(context);
    if (!druck) return;
    gehalten.delete(context);
    nimmtAuf = false;
    discordMelden();
    // Sofort schicken, nicht erst auf die Antwort zu "start" warten.
    const antwort = druck.leitung.frage(befehl, STOP_MS);
    if ((await druck.start).ok) {
        if (befehl === "stop" && letzter.get(context) === druck) zeige(context, "senden");
        ergebnis(context, druck, await antwort);
    }
    druck.leitung.schliessen();
}

// ---- Stammkanal: kurz drücken = beitreten oder auflegen, lange halten = aktuellen Kanal merken ----

const HALTEN_MS = 1200;
const ABFRAGE_MS = 2000;
const kanaltasten = new Map(); // context -> { kanal, name, info, meldung, bild, uhr }
let dauerleitung = null;

function fragen(befehl, wert) {
    if (!dauerleitung || dauerleitung.zu) dauerleitung = new Leitung();
    return dauerleitung.frage(befehl, 8000, wert);
}

const MELDUNG = {
    "legcord-aus": ["Legcord", "ist aus"],
    "nicht-bereit": ["Legcord", "lädt noch"],
    "nicht-drin": ["Erst in den", "Kanal gehen"],
    "kein-recht": ["Kein Recht", "beizutreten"],
    alt: ["Legcord", "neu starten"],
};

const xml = (t) => t.replace(/[<>&"']/g, (z) => `&#${z.charCodeAt(0)};`);
// Verzierte Kanalnamen lesbar machen: Schmuckschrift in normale Buchstaben, Emojis und Rahmenzeichen weg.
const schlicht = (t, ersatz = "Stammkanal") => t.normalize("NFKC").replace(/[^\p{L}\p{N}\p{P} ]/gu, "").replace(/^[\p{P} ]+|[\s]+$/gu, "") || ersatz;

const LAUTSPRECHER = ["_____ww_____", "____www__w__", "___wwww___w_", "wwwwwww_w__w", "wwwwwww__w_w", "wwwwwww__w_w", "wwwwwww_w__w", "___wwww___w_", "____www__w__", "_____ww_____"];

function kanalText(t, y, px) {
    const kurz = [...t].length > 14 ? `${[...t].slice(0, 13).join("")}…` : t;
    return `<text x="72" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${Math.min(px, Math.floor(230 / [...kurz].length))}" fill="#fff" text-anchor="middle">${xml(kurz)}</text>`;
}

function kanalRahmen(farbe, inhalt) {
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">` +
        `<rect width="144" height="144" fill="${farbe}"/>${inhalt}</svg>`;
    return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}

const kanalBild = (farbe, oben, unten, blass) =>
    kanalRahmen(farbe, `<g opacity="${blass ? 0.5 : 1}" shape-rendering="crispEdges">${pixel(36, 14, 6, LAUTSPRECHER, { w: "#fff" })}</g>${kanalText(oben, 98, 23)}${kanalText(unten, 125, 18)}`);

// Profilbilder der Leute im Kanal, von Discords öffentlichem Bilderserver. Bleiben nur im Speicher.
const GESICHT_NEU_MS = 60 * 1000; // nach einem Fehlschlag erst dann wieder versuchen
const GESICHTER_MAX = 100;
const gesichter = new Map(); // Adresse -> { daten, ab }

function gesichtLaden(url) {
    const g = gesichter.get(url);
    if (g && (g.daten || Date.now() < g.ab)) return g.daten;
    if (new URL(url).hostname !== "cdn.discordapp.com") return null;
    if (gesichter.size >= GESICHTER_MAX) gesichter.delete(gesichter.keys().next().value);
    const neu = { daten: null, ab: Date.now() + GESICHT_NEU_MS };
    gesichter.set(url, neu);
    bildHolen(url)
        .then((daten) => {
            neu.daten = daten;
            for (const context of kanaltasten.keys()) kanalZeigen(context);
        })
        .catch((e) => log(`Bild im Stammkanal: ${e.message}`)); // ohne Adresse, darin steht die Kennung
    return null;
}

// Statt der Anzahl: ein rundes Bild je Person, bei mehr als acht sieben Bilder und "+3".
function gesichterBild(farbe, name, { leute, gesichter: adressen }) {
    const gezeigt = leute > 8 ? adressen.slice(0, 7) : adressen;
    const felder = gezeigt.length + (leute > gezeigt.length ? 1 : 0);
    // [bis zu, je Reihe, Durchmesser]
    const [, spalten, d] = [[1, 1, 72], [2, 2, 64], [3, 3, 43], [4, 2, 36], [6, 3, 36], [8, 4, 33]].find(([bis]) => felder <= bis);
    const reihen = Math.ceil(felder / spalten);
    const lueckeX = Math.min(8, (140 - spalten * d) / Math.max(1, spalten - 1));
    let inhalt = "";
    for (let i = 0; i < felder; i++) {
        const reihe = Math.floor(i / spalten);
        const inReihe = Math.min(spalten, felder - reihe * spalten);
        const x = 72 - (inReihe * d + (inReihe - 1) * lueckeX) / 2 + (i % spalten) * (d + lueckeX);
        const y = 103 - (reihen * d + (reihen - 1) * 3) / 2 + reihe * (d + 3);
        const [mx, my, r] = [x + d / 2, y + d / 2, d / 2];
        if (i >= gezeigt.length) {
            const mehr = `+${leute - gezeigt.length}`;
            inhalt += `<circle cx="${mx}" cy="${my}" r="${r}" fill="#1E1F22"/><text x="${mx}" y="${my + 6}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${[0, 0, 18, 15, 12][mehr.length] ?? 10}" fill="#fff" text-anchor="middle">${mehr}</text>`;
            continue;
        }
        const daten = gezeigt[i] && gesichtLaden(gezeigt[i]);
        inhalt += daten
            ? `<image x="${x}" y="${y}" width="${d}" height="${d}" xlink:href="${daten}"/>`
            : `<rect x="${x}" y="${y}" width="${d}" height="${d}" fill="#4E5058"/><circle cx="${mx}" cy="${y + d * 0.38}" r="${d * 0.18}" fill="#DBDEE1"/><path d="M${x + d * 0.16} ${y + d}A${d * 0.34} ${d * 0.36} 0 0 1 ${x + d * 0.84} ${y + d}Z" fill="#DBDEE1"/>`;
        // Rund wird es wie bei "Mein Status" durch eine Maske mit Loch in der Farbe der Taste.
        inhalt += `<path d="M${x - 1} ${y - 1}h${d + 2}v${d + 2}h${-d - 2}ZM${mx} ${y}A${r} ${r} 0 0 0 ${mx} ${y + d}A${r} ${r} 0 0 0 ${mx} ${y}Z" fill="${farbe}" fill-rule="evenodd"/><circle cx="${mx}" cy="${my}" r="${r - 1}" fill="none" stroke="#fff" stroke-width="2"/>`;
    }
    return kanalRahmen(farbe, `<g shape-rendering="crispEdges">${pixel(54, 6, 3, LAUTSPRECHER, { w: "#fff" })}</g>${kanalText(name, 58, 22)}${inhalt}`);
}

function kanalZeigen(context) {
    const t = kanaltasten.get(context);
    if (!t) return;
    const name = schlicht(t.info?.name ?? t.name ?? "Stammkanal");
    let neu;
    if (t.meldung) neu = kanalBild(GRAU, ...t.meldung, true);
    else if (!t.kanal) neu = kanalBild(GRAU, "Stammkanal", "lange halten", true);
    else if (!t.info) neu = kanalBild(GRAU, name, legcordDa ? "nicht da" : "Legcord aus", true);
    // Läuft in Legcord noch die alte Fassung, fehlen die Bilder. Dann bleibt es bei der Anzahl.
    else if (t.info.leute && t.info.gesichter) neu = gesichterBild(t.info.drin ? "#2B8A3E" : "#5865F2", name, t.info);
    else if (t.info.drin) neu = kanalBild("#2B8A3E", name, t.info.leute > 1 ? `du + ${t.info.leute - 1}` : "nur du");
    else neu = kanalBild("#5865F2", name, t.info.leute ? `${t.info.leute} drin` : "leer");
    if (neu === t.bild) return;
    t.bild = neu;
    an({ event: "setImage", context, payload: { image: neu, target: 0 } });
}

function kanalMelden(context, antwort) {
    const t = kanaltasten.get(context);
    if (!t) return;
    log(`Stammkanal: ${antwort.code}: ${antwort.text}`);
    // Läuft in Legcord noch die alte Fassung des Plugins, kennt sie die neuen Befehle nicht.
    t.meldung = MELDUNG[antwort.text === "Unbekannter Befehl" ? "alt" : antwort.code] ?? ["Hat nicht", "geklappt"];
    kanalZeigen(context);
    setTimeout(() => {
        t.meldung = null;
        kanalZeigen(context);
    }, FEHLER_ANZEIGE_MS);
}

async function kanalAbfragen() {
    for (const [context, t] of kanaltasten) {
        if (!t.kanal) continue;
        const antwort = await fragen("kanalStatus", t.kanal);
        t.info = antwort.ok && antwort.code === "kanal" ? antwort : null;
        kanalZeigen(context);
    }
}

function kanalUnten(context) {
    const t = kanaltasten.get(context);
    if (!t || t.uhr) return;
    t.uhr = setTimeout(async () => {
        t.uhr = "lang";
        const antwort = await fragen("kanalMerken");
        if (!antwort.ok) return kanalMelden(context, antwort);
        Object.assign(t, { kanal: antwort.kanal, name: antwort.name, info: antwort });
        an({ event: "setSettings", context, payload: { kanal: t.kanal, name: t.name } });
        an({ event: "showOk", context });
        kanalZeigen(context);
    }, HALTEN_MS);
}

async function kanalOben(context) {
    const t = kanaltasten.get(context);
    if (!t?.uhr) return;
    const lang = t.uhr === "lang";
    clearTimeout(t.uhr);
    t.uhr = null;
    if (lang) return;
    if (!t.kanal) return kanalMelden(context, { code: "nicht-drin", text: "Noch kein Kanal gemerkt" });
    const antwort = await fragen("kanalDruck", t.kanal);
    if (!antwort.ok) return kanalMelden(context, antwort);
    t.info = antwort;
    kanalZeigen(context);
}

function kanalEreignis(event, context, payload) {
    if (event === "willAppear") {
        kanaltasten.set(context, { kanal: payload?.settings?.kanal, name: payload?.settings?.name });
        kanalZeigen(context);
        kanalAbfragen();
    } else if (event === "willDisappear") {
        clearTimeout(kanaltasten.get(context)?.uhr);
        kanaltasten.delete(context);
    } else if (event === "keyDown") kanalUnten(context);
    else if (event === "keyUp") kanalOben(context);
}
setInterval(kanalAbfragen, ABFRAGE_MS);

// ---- Eigener Status: Profilbild mit farbigem Ring. Kurz = abwesend an/aus, halten = unsichtbar an/aus ----

const ICH_HALTEN_MS = 800;
const STATUSFARBE = { online: "#23A55A", idle: "#F0B232", dnd: "#F23F43", invisible: "#80848E", offline: "#80848E" };
const ichtasten = new Map(); // context -> { info, meldung, bild, uhr }
let letztesIch = null; // damit beim Seitenwechsel nicht kurz "offline" aufblitzt
// Das letzte Profilbild bleibt gespeichert, damit es auch vor dem Start von Legcord zu sehen ist.
const PROFILDATEI = path.join(ZUSTAND, "profilbild.txt");
const profil = { url: null, daten: null };
try {
    const daten = fs.readFileSync(PROFILDATEI, "utf8");
    if (/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(daten)) profil.daten = daten;
} catch {}

// Das Bild kommt direkt von Discords öffentlichem Bilderserver, ohne Anmeldung.
async function bildHolen(url) {
    const adresse = new URL(url);
    adresse.pathname = adresse.pathname.replace(/\.\w+$/, ".png");
    const antwort = await fetch(adresse, { signal: AbortSignal.timeout(10000) });
    if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
    return `data:image/png;base64,${Buffer.from(await antwort.arrayBuffer()).toString("base64")}`;
}

async function profilbildLaden(url) {
    if (profil.url === url || new URL(url).hostname !== "cdn.discordapp.com") return;
    profil.url = url;
    try {
        profil.daten = await bildHolen(url);
        try {
            fs.mkdirSync(ZUSTAND, { recursive: true });
            fs.writeFileSync(PROFILDATEI, profil.daten);
        } catch {}
    } catch (e) {
        profil.url = null;
        log(`Profilbild: ${e.message}`);
    }
    for (const context of ichtasten.keys()) ichZeigen(context);
}

function ichZeigen(context) {
    const t = ichtasten.get(context);
    if (!t) return;
    // Legcord aus = offline, wie Discord es zeigt: grauer Ring, hohler Punkt
    const status = t.info?.status ?? "offline";
    const farbe = STATUSFARBE[status] ?? GRAU;
    const person = `<circle cx="72" cy="56" r="22" fill="#949BA4"/><path d="M28 128A44 40 0 0 1 116 128Z" fill="#949BA4"/>`;
    const balken = status === "dnd" ? `<rect x="105" y="112" width="20" height="7" rx="3.5" fill="#fff"/>` : "";
    const loch = status === "invisible" || status === "offline" ? `<circle cx="115" cy="115" r="7" fill="#1E1F22"/>` : "";
    const text = (inhalt, y) => `<text x="72" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="20" fill="#fff" text-anchor="middle">${inhalt}</text>`;
    // Rund wird das Bild durch eine Maske mit Loch, die über dem Quadrat liegt.
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="#313338"/>` +
        (profil.daten ? `<image x="10" y="10" width="124" height="124" xlink:href="${profil.daten}"/>` : person) +
        (t.meldung || status === "offline" ? `<rect width="144" height="144" fill="#1E1F22" opacity="${t.meldung ? 0.65 : 0.45}"/>` : "") +
        `<path d="M0 0H144V144H0ZM72 12A60 60 0 0 0 72 132A60 60 0 0 0 72 12Z" fill="#1E1F22" fill-rule="evenodd"/>` +
        `<circle cx="72" cy="72" r="62" fill="none" stroke="${farbe}" stroke-width="9"/>` +
        `<circle cx="115" cy="115" r="22" fill="#1E1F22"/><circle cx="115" cy="115" r="16" fill="${farbe}"/>${balken}${loch}` +
        `${t.meldung ? text(t.meldung[0], 70) + text(t.meldung[1], 94) : ""}</svg>`;
    if (svg === t.bild) return;
    t.bild = svg;
    an({ event: "setImage", context, payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`, target: 0 } });
}

async function ichAbfragen() {
    if (!ichtasten.size) return;
    const antwort = await fragen("ichStatus");
    letztesIch = antwort.ok ? antwort : null;
    for (const [context, t] of ichtasten) {
        t.info = antwort.ok ? antwort : null;
        ichZeigen(context);
    }
    if (antwort.ok) profilbildLaden(antwort.bild);
}
setInterval(ichAbfragen, ABFRAGE_MS);

async function ichSchalten(context, befehl) {
    const t = ichtasten.get(context);
    const antwort = await fragen(befehl);
    if (antwort.ok) t.info = antwort;
    else {
        log(`Status: ${antwort.code}: ${antwort.text}`);
        t.meldung = MELDUNG[antwort.text === "Unbekannter Befehl" ? "alt" : antwort.code] ?? ["Hat nicht", "geklappt"];
        setTimeout(() => {
            t.meldung = null;
            ichZeigen(context);
        }, FEHLER_ANZEIGE_MS);
    }
    ichZeigen(context);
}

function ichEreignis(event, context) {
    if (event === "willAppear") {
        ichtasten.set(context, { info: letztesIch });
        ichZeigen(context);
        ichAbfragen();
        return;
    }
    const t = ichtasten.get(context);
    if (!t) return;
    clearTimeout(t.uhr);
    if (event === "willDisappear") ichtasten.delete(context);
    else if (event === "keyDown") {
        t.gedrueckt = true;
        t.uhr = setTimeout(() => {
            t.gedrueckt = false;
            ichSchalten(context, "ichUnsichtbar");
        }, ICH_HALTEN_MS);
    } else if (event === "keyUp" && t.gedrueckt) {
        t.gedrueckt = false;
        ichSchalten(context, "ichDruck");
    }
}

// ---- Freunde: ein kleiner Pinguin je Freund, der online ist. Drücken = Namen, nochmal = weiter oder zurück ----

const HUEPFEN_MS = 600;
const NAMEN_MS = 10 * 1000; // danach wieder die Figuren
const JE_SEITE = 4;
const FIGUREN = 24; // mehr passen nicht, die Zahl darunter stimmt trotzdem
const freundetasten = new Map(); // context -> { info, fehler, seite, bis, bild }
let huepfer = 0;

// Der Schal hat die Statusfarbe, wer abwesend ist, hat die Augen zu.
const FIGUR = ["_ooooo_", "ooooooo", "owewewo", "owwnwwo", "_sssss_", "oowwwoo", "_owwwo_", "_n___n_"];
const IGLU = ["____wwwww____", "__wwwbwwwww__", "_wwwwbwwwbww_", "_bbbbbbbbbbb_", "wwwbwwkkkwwbw", "wwwbwkkkkkwbw", "bbbbbkkkkkbbb", "wbwwwkkkkkwww"];
const KLEIDER = ["#2F7FC1", "#7048E8", "#D6336C", "#2B8A3E", "#E8590C", "#0B7285", "#495057", "#A61E4D"];

function pixel(x, y, p, zeilen, farben) {
    return zeilen
        .flatMap((z, j) => [...z.matchAll(/([a-z])\1*/g)].map((m) => `<path fill="${farben[m[1]]}" d="M${x + m.index * p} ${y + j * p}h${m[0].length * p}v${p}h-${m[0].length * p}z"/>`))
        .join("");
}

function figurenBild(da) {
    const gezeigt = da.slice(0, FIGUREN);
    // Je mehr Freunde, desto kleiner: [bis zu, je Reihe, Pixel je Punkt]
    const [, spalten, p] = [[1, 1, 12], [2, 2, 9], [4, 2, 6], [6, 3, 6], [12, 4, 4], [20, 5, 3], [24, 6, 3]].find(([bis]) => gezeigt.length <= bis);
    const reihen = Math.ceil(gezeigt.length / spalten);
    const [schrittX, schrittY] = [Math.min(144 / spalten, 9 * p), Math.min(110 / reihen, 9 * p)];
    const oben = 114 - reihen * schrittY;
    return gezeigt
        .map((f, i) => {
            const reihe = Math.floor(i / spalten);
            const inReihe = Math.min(spalten, gezeigt.length - reihe * spalten);
            const x = Math.round(72 + ((i % spalten) - inReihe / 2) * schrittX + (schrittX - 7 * p) / 2);
            const y = Math.round(oben + (reihe + 1) * schrittY - 8 * p - (huepfer % (gezeigt.length + 3) === i ? p / 2 : 0));
            const o = KLEIDER[f.farbe % KLEIDER.length];
            return pixel(x, y, p, FIGUR, { o, w: "#FFFFFF", n: "#FFC928", s: STATUSFARBE[f.status] ?? STATUSFARBE.online, e: f.status === "idle" ? "#CED4DA" : "#1B2145" });
        })
        .join("");
}

function freundeBild(t) {
    const text = (inhalt, x, y, px, breite, anker = "middle") => {
        const zeichen = [...inhalt];
        const kurz = zeichen.length > 14 ? `${zeichen.slice(0, 13).join("")}…` : inhalt;
        return `<text x="${x}" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${Math.min(px, Math.floor(breite / (0.6 * [...kurz].length)))}" fill="#fff" text-anchor="${anker}">${xml(kurz)}</text>`;
    };
    const rahmen = (farbe, inhalt) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${farbe}"/>${inhalt}</svg>`;
    const scharf = (inhalt) => `<g shape-rendering="crispEdges">${inhalt}</g>`;
    const iglu = scharf(pixel(20, 28, 8, IGLU, { w: "#F1F6FB", b: "#B9D3E8", k: "#1B2145" }));
    if (!t.info) {
        const [a, b] = t.fehler ?? ["Freunde", "lädt …"];
        return rahmen(GRAU, `<g opacity="0.45">${iglu}</g>${text(a, 72, 114, 20, 134)}${text(b, 72, 136, 18, 134)}`);
    }
    const { da } = t.info;
    if (!da.length) return rahmen("#1B2244", iglu + text("Keiner online", 72, 126, 20, 134));
    if (t.seite) {
        const ab = (t.seite - 1) * JE_SEITE;
        return rahmen(
            "#2B2D31",
            da
                .slice(ab, ab + JE_SEITE)
                .map((f, i) => `<rect x="8" y="${15 + i * 34}" width="12" height="12" fill="${STATUSFARBE[f.status] ?? STATUSFARBE.online}"/>${text(schlicht(f.name, schlicht(f.benutzer, "?")), 28, 28 + i * 34, 20, 112, "start")}`)
                .join(""),
        );
    }
    return rahmen("#FDE3BC", scharf(`<rect y="112" width="144" height="32" fill="#5865F2"/>${figurenBild(da)}`) + text(`${da.length} online`, 72, 136, 21, 134));
}

function freundeZeigen(context) {
    const t = freundetasten.get(context);
    if (!t) return;
    // Freunde können gehen, während die Namen zu sehen sind.
    if (t.seite && (Date.now() > t.bis || (t.seite - 1) * JE_SEITE >= (t.info?.da.length ?? 0))) t.seite = 0;
    const neu = freundeBild(t);
    if (neu === t.bild) return;
    t.bild = neu;
    an({ event: "setImage", context, payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(neu)}`, target: 0 } });
}

// Kommt ein Freund online, läuft beim Haustier kurz ein zweiter Pinguin vorbei. Gemeldet wird nur der Zeitpunkt.
const WIEDER_MS = 5 * 60 * 1000; // kurze Verbindungsabbrüche zählen nicht als Kommen
const LUECKE_MS = 10 * 1000; // nach einem Seitenwechsel ist erst einmal jeder schon da
const zuletztDa = new Map(); // Benutzername -> Zeitpunkt
let freundeZeit = 0;
function besuchPruefen(da) {
    const jetzt = Date.now();
    const bekannt = jetzt - freundeZeit < LUECKE_MS;
    if (bekannt && da.some((f) => jetzt - (zuletztDa.get(f.benutzer) ?? 0) > WIEDER_MS)) zustandMelden("freund", String(jetzt));
    for (const f of da) zuletztDa.set(f.benutzer, jetzt);
    freundeZeit = jetzt;
}

// ---- Mikro und Alles stumm: Symbol nur durchgestrichen, solange es wirklich stumm ist ----

const LAGE_MS = 1000;
const schalttasten = new Map(); // context -> { art: "mikro" | "taub", bild }
let lageBekannt = false;
let legcordDa = true; // bis zur ersten Antwort
// r ist der Strich, er wird nur bei "stumm" gezeichnet. Die Zeilen darunter sind das Symbol ohne Strich.
const STRICH = Array.from({ length: 13 }, (_, i) => `${"_".repeat(i)}rr`);
const SYMBOL = {
    halten: { text: "Sprachnotiz", px: 20, x: 12, y: 14, zeilen: ["________wwww________", "_______wwwwww_______", "_______wwggww_______", "_______wwwwww_______", "w____w_wwggww_w____w", "w_w__w_wwwwww_w__w_w", "w_w__w_wwwwww_w__w_w", "w_w__w__wwww__w__w_w", "w_____w______w_____w", "_______wwwwww_______", "_________ww_________", "_________ww_________", "_______wwwwww_______"] },
    mikro: { text: "Mikro", px: 28, x: 36, y: 14, zeilen: ["____wwww____", "___wwwwww___", "___wwggww___", "___wwwwww___", "_w_wwggww_w_", "_w_wwwwww_w_", "_w_wwwwww_w_", "_w__wwww__w_", "__w______w__", "___wwwwww___", "_____ww_____", "_____ww_____", "___wwwwww___"] },
    taub: { text: "Alles stumm", px: 20, x: 30, y: 16, zeilen: ["____wwwwww____", "__wwwwwwwwww__", "_www______www_", "_ww________ww_", "ww__________ww", "ww__________ww", "wwgg______ggww", "wwwgg____ggwww", "wwwgg____ggwww", "wwwgg____ggwww", "wwwgg____ggwww", "_wwg______gww_"] },
};

function symbolBild(s, an, strich = "") {
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${an ? "#5865F2" : GRAU}"/>` +
        `<g opacity="${an ? 1 : 0.5}" shape-rendering="crispEdges">${pixel(s.x, s.y, 6, s.zeilen, { w: "#FFFFFF", g: "#CED4DA" })}${strich}</g>` +
        `<text x="72" y="124" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${s.px}" fill="#fff" text-anchor="middle">${s.text}</text></svg>`;
    return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}

function schaltZeigen(context) {
    const t = schalttasten.get(context);
    if (!t) return;
    const s = SYMBOL[t.art];
    // Wer nichts hört, ist in Discord auch immer stumm.
    const aus = lage.includes("taub") || (t.art === "mikro" && lage.includes("stumm"));
    const strich = aus ? pixel(s.x, s.y, 6, STRICH.slice(0, s.zeilen.length), { r: "#FF4D4D" }) : "";
    const neu = symbolBild(s, lageBekannt, strich);
    if (neu === t.bild) return;
    t.bild = neu;
    an({ event: "setImage", context, payload: { image: neu, target: 0 } });
}

// Linux: Legcords eigenes Tastenkürzel über KDE. Windows und Tests: über den Legcord-Teil.
function umschalten(art) {
    if (process.platform === "win32" || process.env.STREAMDECK_PIPE) return fragen(art === "mikro" ? "mikroDruck" : "taubDruck");
    const args = ["org.kde.kglobalaccel", "/component/app_legcord_Legcord", "invokeShortcut", art === "mikro" ? "mute" : "deafen"];
    return new Promise((ja) => execFile("qdbus6", args, { timeout: 5000 }, (e) => ja(e ? { ok: false, code: "fehler", text: e.message } : { ok: true })));
}

async function schaltDruck(context) {
    const antwort = await umschalten(schalttasten.get(context).art);
    if (!antwort.ok) {
        log(`Stummschalten: ${antwort.code}: ${antwort.text}`);
        an({ event: "showAlert", context });
    }
    // Discord braucht einen Augenblick. Gezeigt wird immer nur, was es wirklich meldet.
    for (const ms of [80, 200, 400]) {
        await new Promise((r) => setTimeout(r, ms));
        await lageAbfragen();
    }
}

function schaltEreignis(event, context, art) {
    if (event === "willAppear") {
        schalttasten.set(context, { art });
        schaltZeigen(context);
        lageAbfragen();
    } else if (event === "willDisappear") schalttasten.delete(context);
    else if (event === "keyDown" && schalttasten.has(context)) schaltDruck(context);
}

// Sprachkanal und Mikro für diese Tasten und fürs Haustier, solange eine der Discord-Tasten zu sehen ist
let lageAb = 0;
async function lageAbfragen() {
    if (Date.now() < lageAb || !(haltetasten.size || schalttasten.size || freundetasten.size || ichtasten.size || kanaltasten.size || tierDa())) return;
    const a = await fragen("lage");
    // Läuft in Legcord noch die alte Fassung, nur ab und zu nachfragen.
    if (a.text === "Unbekannter Befehl") lageAb = Date.now() + 60 * 1000;
    lageBekannt = a.ok;
    const da = a.code !== "legcord-aus" && a.code !== "nicht-bereit";
    if (da !== legcordDa) {
        legcordDa = da;
        for (const context of haltetasten) if (!gehalten.has(context)) bereitZeigen(context);
        for (const context of kanaltasten.keys()) kanalZeigen(context);
    }
    lage = a.ok ? ["kanal", "stumm", "taub"].filter((k) => a[k]) : [];
    discordMelden();
    for (const context of schalttasten.keys()) schaltZeigen(context);
}
setInterval(lageAbfragen, LAGE_MS);

// Namen nie ins Protokoll schreiben.
async function freundeAbfragen() {
    if (!freundetasten.size && !tierDa()) return;
    const antwort = await fragen("freunde");
    if (antwort.ok) besuchPruefen(antwort.da);
    for (const [context, t] of freundetasten) {
        t.info = antwort.ok ? antwort : null;
        t.fehler = antwort.ok ? null : (MELDUNG[antwort.text === "Unbekannter Befehl" ? "alt" : antwort.code] ?? ["Freunde", "nicht lesbar"]);
        freundeZeigen(context);
    }
}
setInterval(freundeAbfragen, ABFRAGE_MS);
setInterval(() => {
    if (!freundetasten.size) return;
    huepfer++;
    for (const context of freundetasten.keys()) freundeZeigen(context);
}, HUEPFEN_MS);

function freundeEreignis(event, context) {
    if (event === "willAppear") {
        freundetasten.set(context, { seite: 0 });
        freundeZeigen(context);
        freundeAbfragen();
    } else if (event === "willDisappear") freundetasten.delete(context);
    else if (event === "keyDown") {
        const t = freundetasten.get(context);
        if (!t?.info?.da.length) return;
        t.seite++; // hinter der letzten Seite springt freundeZeigen zurück zu den Figuren
        t.bis = Date.now() + NAMEN_MS;
        freundeZeigen(context);
    }
}

ws.addEventListener("open", () => an({ event: argumente.registerEvent, uuid: argumente.pluginUUID }));
ws.addEventListener("message", ({ data }) => {
    const { event, context, action, payload } = JSON.parse(data);
    if (action?.endsWith(".stammkanal")) return kanalEreignis(event, context, payload);
    if (action?.endsWith(".ich")) return ichEreignis(event, context);
    if (action?.endsWith(".mikro") || action?.endsWith(".taub")) return schaltEreignis(event, context, action.split(".").pop());
    if (action?.endsWith(".freunde")) return freundeEreignis(event, context);
    if (event === "willAppear") {
        haltetasten.add(context);
        bereitZeigen(context);
        lageAbfragen();
    } else if (event === "keyDown") gedrueckt(context);
    else if (event === "keyUp") losgelassen(context, "stop");
    else if (event === "willDisappear") {
        haltetasten.delete(context);
        losgelassen(context, "abbruch");
    }
});
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("error", () => process.exit(1));
