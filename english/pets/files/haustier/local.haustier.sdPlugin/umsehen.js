// What is going on on the computer: reads the small state files of the other plugins, plus time and date. Used by the pet and,
// for the big pet on the cover page, by the Media plugin.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { AUFTRITTE, ZUM_FEST, festAm, passende } = require("./besonderes.js");

const WINKEN_MS = 5000;
const BESUCH_MS = 7000; // how long a friend walks by, as in zeichnung.js
const REGENBOGEN_MS = 4 * 60 * 1000;
const STUMM_MS = 10 * 1000; // outside a voice channel, only show it this long after switching
const GEBURTSTAG = ""; // "MM-DD", then the pet wears a party hat. Empty = no birthday
const ZUSTAND =
    process.env.STREAMDECK_ZUSTAND ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "zustand") : path.join(os.homedir(), ".local/share/streamdeck-claude/zustand"));

function lesen(name) {
    try {
        const datei = JSON.parse(fs.readFileSync(path.join(ZUSTAND, `${name}.json`), "utf8"));
        process.kill(datei.pid, 0); // throws if the plugin is no longer running and the file is just a leftover
        return datei;
    } catch {
        return { wert: "" };
    }
}
const zustand = (name) => lesen(name).wert;

// Which pet is chosen counts for both the small button and the big picture: { fell, cover }. cover = the big picture currently shows only the cover.
// Whether the process from the file is still running does not matter here: the choice should survive a restart. null = never chosen yet.
function wahl() {
    try {
        const { fell, cover } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "haustierwahl.json"), "utf8"));
        return Number.isInteger(fell) && fell >= 0 ? { fell, cover: cover === true } : null;
    } catch {
        return null;
    }
}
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
function waehlen(fell, cover = false) {
    try {
        ablegen("haustierwahl", { pid: process.pid, fell, cover });
    } catch {}
}

// Tells the other plugins that a pet is visible (the file is still called grosstier, but it also covers the small button). They then keep measuring even if none of their buttons is there.
// The Media plugin writes to the same file for the cover page. So "nein" only if the "ja" came from here, and "ja" again and again in case it was overwritten.
function grossMelden(da) {
    const { pid, wert } = lesen("grosstier");
    if (da ? wert === "ja" : pid !== process.pid || wert !== "ja") return;
    try {
        ablegen("grosstier", { pid: process.pid, wert: da ? "ja" : "nein" });
    } catch {}
}

let los = {};
let vorher = null; // last state, to notice changes
let winktBis = 0;
let stummBis = 0;
let regenbogenBis = 0;
function umsehen() {
    const discord = zustand("discord").split(" ");
    // wert is always exactly one of them (regen, schnee, sommer, ruhig), plus words that can apply at the same time: gewitter nebel wolken wind.
    // They exist since Everyday 1.4, an older version simply does not write them. Night is in lage(), so rain and night are both known.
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
        // Only painted characters and pets show these four
        gewitter: auch.includes("gewitter"),
        nebel: auch.includes("nebel"),
        wolken: auch.includes("wolken"),
        wind: auch.includes("wind"),
    };
    // It has just stopped raining, and the sun is still up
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

// Rare appearances (besonderes.js): someone drops by, normally every 12 to 30 min, on holidays every 4 to 9 min.
// The time keeps running while the pet is not visible, then it happens the next time you look. Never while something more important is going on.
// For the tests: STREAMDECK_AUFTRITT = "aus" (never, no decorations either) or the name of an appearance (right away and again and again)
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
    // A holiday starts or ends at midnight
    if (!auftritt && naechster?.fest !== l.fest) planen(true);
    if (!auftritt && !stoert && jetzt >= naechster.zeit) {
        const arten = WUNSCH ? [WUNSCH] : ZUM_FEST[l.fest] && Math.random() < 0.8 ? ZUM_FEST[l.fest] : passende(los, l);
        auftritt = { art: arten[Math.floor(Math.random() * arten.length)], ab: jetzt };
    }
    return auftritt ? { art: auftritt.art, bei: Math.floor((jetzt - auftritt.ab) / 250) } : undefined;
}

// monat (1 to 12) and kalendertag (1 to 31) are only needed by painted characters and pets for their scenes
function lage() {
    const jetzt = Date.now();
    const l = { jetzt, stunde: stunde(), monat: Number(tag().slice(0, 2)), kalendertag: Number(tag().slice(3)), nacht: nacht(), silvester: silvester(), hut: hut(), winktBis, stummBis, fest: WUNSCH === "aus" ? "" : festAm(tag(), new Date().getFullYear()), regenbogen: WUNSCH !== "aus" && jetzt < regenbogenBis };
    return { ...l, auftritt: auftreten(jetzt, l) };
}

module.exports = { umsehen, los: () => los, lage, wahl, waehlen, grossMelden };
