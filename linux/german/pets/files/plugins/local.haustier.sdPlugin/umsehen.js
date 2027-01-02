// Was am Rechner los ist: liest die kleinen Zustandsdateien der anderen Plugins, dazu Uhrzeit und Datum. Benutzt vom Haustier und,
// für das große Tier auf der Cover-Seite, vom Medien-Plugin.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { AUFTRITTE, ZUM_FEST, festAm, passende } = require("./besonderes.js");

const WINKEN_MS = 5000;
const BESUCH_MS = 7000; // so lange läuft ein Freund vorbei, wie in zeichnung.js
const REGENBOGEN_MS = 4 * 60 * 1000;
const STUMM_MS = 10 * 1000; // außerhalb eines Sprachkanals nur so lange nach dem Umschalten zeigen
const GEBURTSTAG = ""; // "MM-TT", dann trägt das Tier einen Partyhut. Leer = kein Geburtstag
const ZUSTAND =
    process.env.STREAMDECK_ZUSTAND ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "zustand") : path.join(os.homedir(), ".local/share/streamdeck-claude/zustand"));

function lesen(name) {
    try {
        const datei = JSON.parse(fs.readFileSync(path.join(ZUSTAND, `${name}.json`), "utf8"));
        process.kill(datei.pid, 0); // wirft, wenn das Plugin nicht mehr läuft und die Datei nur übrig ist
        return datei;
    } catch {
        return { wert: "" };
    }
}
const zustand = (name) => lesen(name).wert;

// Welches Tier gewählt ist, gilt für die kleine Taste und das große Bild gemeinsam: { fell, cover }. cover = das große Bild zeigt gerade nur das Cover.
// Ob der Prozess aus der Datei noch läuft, ist hier egal: Die Wahl soll auch nach einem Neustart stimmen. null = noch nie gewählt.
function wahl() {
    try {
        const { fell, cover } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "haustierwahl.json"), "utf8"));
        return Number.isInteger(fell) && fell >= 0 ? { fell, cover: cover === true } : null;
    } catch {
        return null;
    }
}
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
function waehlen(fell, cover = false) {
    try {
        ablegen("haustierwahl", { pid: process.pid, fell, cover });
    } catch {}
}

// Sagt den anderen Plugins, dass ein Tier zu sehen ist (die Datei heißt noch grosstier, gilt aber auch für die kleine Taste). Sie messen dann weiter, auch wenn keine ihrer Tasten da ist.
// In dieselbe Datei schreibt das Medien-Plugin für die Cover-Seite. "nein" deshalb nur, wenn das "ja" von hier war, und "ja" immer wieder, falls es überschrieben wurde.
function grossMelden(da) {
    const { pid, wert } = lesen("grosstier");
    if (da ? wert === "ja" : pid !== process.pid || wert !== "ja") return;
    try {
        ablegen("grosstier", { pid: process.pid, wert: da ? "ja" : "nein" });
    } catch {}
}

let los = {};
let vorher = null; // letzter Stand, um Wechsel zu bemerken
let winktBis = 0;
let stummBis = 0;
let regenbogenBis = 0;
function umsehen() {
    const discord = zustand("discord").split(" ");
    // wert ist immer genau eines (regen, schnee, sommer, ruhig), dazu kommen Wörter, die gleichzeitig gelten können: gewitter nebel wolken wind.
    // Die gibt es seit Alltag 1.4, eine ältere Fassung schreibt sie einfach nicht. Die Nacht steht in lage(), Regen und Nacht sind also beide bekannt.
    const { wert: wetter, dazu } = lesen("wetter");
    const auch = String(dazu ?? "").split(" ");
    los = {
        musik: zustand("medien") === "spielt",
        video: zustand("medien") === "video",
        heiss: zustand("auslastung") === "heiss",
        claude: zustand("claude"),
        leer: zustand("verbrauch") === "leer",
        weg: zustand("ruhe") === "weg",
        besuch: Number(zustand("freund")) || 0,
        kanal: discord.includes("kanal"),
        stumm: discord.includes("stumm"),
        taub: discord.includes("taub"),
        aufnahme: discord.includes("aufnahme"),
        regen: wetter === "regen" || auch.includes("gewitter"),
        schnee: wetter === "schnee",
        sommer: wetter === "sommer",
        // Nur gemalte Figuren und Tiere zeigen diese vier
        gewitter: auch.includes("gewitter"),
        nebel: auch.includes("nebel"),
        wolken: auch.includes("wolken"),
        wind: auch.includes("wind"),
    };
    // Gerade hat es aufgehört zu regnen, und die Sonne steht noch am Himmel
    if (vorher?.regen && !los.regen && !los.schnee && wetter && stunde() >= 9 && stunde() < (/^0[4-9]/.test(tag()) ? 20 : 16)) regenbogenBis = Date.now() + REGENBOGEN_MS;
    if (los.regen || los.schnee) regenbogenBis = 0;
    if (vorher?.weg && !los.weg) winktBis = Date.now() + WINKEN_MS;
    if (vorher && (vorher.stumm !== los.stumm || vorher.taub !== los.taub)) stummBis = Date.now() + STUMM_MS;
    vorher = los;
}
const stunde = () => Number(process.env.STREAMDECK_STUNDE ?? new Date().getHours());
const nacht = () => stunde() >= 23 || stunde() < 7;
function tag() {
    const d = new Date();
    return process.env.STREAMDECK_TAG ?? `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const silvester = () => (tag() === "12-31" && stunde() >= 18) || (tag() === "01-01" && stunde() < 3);
const hut = () => (tag() === GEBURTSTAG || tag() === "12-31" || tag() === "01-01" ? "party" : tag().startsWith("12-") ? "weihnacht" : "");

// Seltene Auftritte (besonderes.js): Jemand kommt vorbei, normalerweise alle 12 bis 30 min, an Feiertagen alle 4 bis 9 min.
// Die Zeit läuft auch weiter, wenn das Tier nicht zu sehen ist, dann kommt er beim nächsten Hinsehen. Nie, wenn gerade Wichtigeres los ist.
// Für die Tests: STREAMDECK_AUFTRITT = aus (nie, auch kein Schmuck) oder der Name eines Auftritts (sofort und immer wieder)
const WUNSCH = process.env.STREAMDECK_AUFTRITT ?? "";
const MINUTE = 60 * 1000;
const zwischen = (von, bis) => (von + Math.random() * (bis - von)) * MINUTE;
let auftritt = null; // { art, ab }
let naechster = null; // { zeit, fest }
function auftreten(jetzt, l) {
    if (WUNSCH === "aus") return undefined;
    const stoert = los.musik || los.video || los.heiss || los.aufnahme || los.claude === "wartet" || los.claude === "fertig" || jetzt - los.besuch < BESUCH_MS || jetzt < winktBis;
    const planen = (erster) => (naechster = { zeit: jetzt + (WUNSCH ? 1000 : l.fest ? (erster ? zwischen(0.3, 1) : zwischen(4, 9)) : erster ? zwischen(4, 12) : zwischen(12, 30)), fest: l.fest });
    if (auftritt && (stoert || jetzt - auftritt.ab >= AUFTRITTE[auftritt.art].dauer * 250)) {
        auftritt = null;
        planen(false);
    }
    // Um Mitternacht beginnt oder endet ein Fest
    if (!auftritt && naechster?.fest !== l.fest) planen(true);
    if (!auftritt && !stoert && jetzt >= naechster.zeit) {
        const arten = WUNSCH ? [WUNSCH] : ZUM_FEST[l.fest] && Math.random() < 0.8 ? ZUM_FEST[l.fest] : passende(los, l);
        auftritt = { art: arten[Math.floor(Math.random() * arten.length)], ab: jetzt };
    }
    return auftritt ? { art: auftritt.art, bei: Math.floor((jetzt - auftritt.ab) / 250) } : undefined;
}

// monat (1 bis 12) und kalendertag (1 bis 31) brauchen nur gemalte Figuren und Tiere für ihre Szenen
function lage() {
    const jetzt = Date.now();
    const l = { jetzt, stunde: stunde(), monat: Number(tag().slice(0, 2)), kalendertag: Number(tag().slice(3)), nacht: nacht(), silvester: silvester(), hut: hut(), winktBis, stummBis, fest: WUNSCH === "aus" ? "" : festAm(tag(), new Date().getFullYear()), regenbogen: WUNSCH !== "aus" && jetzt < regenbogenBis };
    return { ...l, auftritt: auftreten(jetzt, l) };
}

module.exports = { umsehen, los: () => los, lage, wahl, waehlen, grossMelden };
