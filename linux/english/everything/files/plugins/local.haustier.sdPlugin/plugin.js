// "Pet" button: a little penguin, five other pets and the painted characters Miu, Yoru, Ai, Suisei, Dawn and Nagi. It notices what is going on on the computer.
// Music = dances, video in the browser = eats popcorn, graphics card busy = sweats, Claude working = types, Claude waiting = calls, at night = sleeps.
// Also: Claude done = cheers, usage almost gone = empty battery, Discord (headset, band-aid, earmuffs, microphone, visitor),
// weather (umbrella, scarf, ice cream), cocoa in the morning, nobody there = goes fishing, holidays and a little surprise now and then.
// "Big Pet" button: the same pet, big across 5 x 3 buttons, each one shows its part. Needs no other plugin.
// Press = pet it, three quick presses = tickle it, hold = next available pet, also for the big picture on the cover page.
// Media, System Load, Claude Status, Everyday and Voice Message store their state as small files, they are only read here.
const { TIERE, bild, vorhandenes } = require("./zeichnung.js"); // looks and movement
const { umsehen, los, lage, wahl, waehlen, grossMelden } = require("./umsehen.js");

const TAKT_MS = 250;
const HALTEN_MS = 800;

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));

// ---- Display and controls ----

const tasten = new Map(); // context -> { fell, gestreichelt, uhr, gedrueckt, bild }
let takt = 0;
let uhr = null;

function zeigen(context) {
    const t = tasten.get(context);
    const neu = bild(t, takt, los(), lage());
    if (neu === t.bild) return;
    t.bild = neu;
    bildSenden(context, neu);
}
const bildSenden = (context, svg) => an({ event: "setImage", context, payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`, target: 0 } });

// If another pet was chosen on the cover page, it counts here too. If the chosen one is gone, the next available one is used.
function abgleichen(context) {
    const t = tasten.get(context);
    const gewaehlt = wahl()?.fell;
    if (gewaehlt === undefined || gewaehlt >= TIERE.length) return;
    const fell = vorhandenes(gewaehlt);
    if (fell === t.fell) return;
    t.fell = fell;
    an({ event: "setSettings", context, payload: { fell } });
}

// ---- Big Pet ----

const SPALTEN = 5;
const ZEILEN = 3;
const grosse = new Map(); // context -> { spalte, zeile, geraet, uhr, gedrueckt, bild }
const geraete = new Map(); // device -> { columns, rows }
let gross = null; // { fell, gestreichelt, gekitzelt, drucke }, one for all big buttons
let grossBild = null; // 15 images

try {
    for (const g of JSON.parse(argumente.info ?? "{}").devices ?? []) geraete.set(g.id, g.size);
} catch {}

// The column or row where the picture starts. On 5 x 3 buttons always at 0, even if some spots are used by something else.
// Larger decks: where the first big button is. Smaller ones show the middle, that is where the face is.
const anfang = (erste, vorhanden, gebraucht) => (vorhanden < gebraucht ? -Math.floor((gebraucht - vorhanden) / 2) : Math.min(erste, vorhanden - gebraucht));

function grossZeigen() {
    for (const [context, t] of grosse) {
        const nachbarn = [...grosse.values()].filter((o) => o.geraet === t.geraet);
        const { columns = SPALTEN, rows = ZEILEN } = geraete.get(t.geraet) ?? {};
        const spalte = t.spalte - anfang(Math.min(...nachbarn.map((o) => o.spalte)), columns, SPALTEN);
        const zeile = t.zeile - anfang(Math.min(...nachbarn.map((o) => o.zeile)), rows, ZEILEN);
        const neu = spalte < SPALTEN && zeile < ZEILEN ? grossBild[zeile * SPALTEN + spalte] : '<rect width="144" height="144" fill="#000"/>';
        if (neu === t.bild) continue;
        t.bild = neu;
        bildSenden(context, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">${neu}</svg>`);
    }
}
function grossZeichnen() {
    grossBild = bild(gross, takt, los(), lage(), true);
    grossZeigen();
}
// Always the same pet as on the small button
function grossAbgleichen() {
    const gewaehlt = wahl()?.fell ?? gross?.fell ?? [...tasten.values()][0]?.fell ?? 0;
    const fell = vorhandenes(gewaehlt);
    if (fell !== gross?.fell) gross = { fell, gestreichelt: -Infinity };
}

// ---- Shared ----

function weiter() {
    if (takt++ % 4 === 0) {
        umsehen();
        for (const context of tasten.keys()) abgleichen(context);
        if (grosse.size) grossAbgleichen();
        grossMelden(true);
    }
    for (const context of tasten.keys()) zeigen(context);
    if (grosse.size) grossZeichnen();
}

// Only runs while a pet is visible, small or big. The other plugins then keep measuring, their buttons do not have to be next to it.
function uhrAnpassen() {
    const da = tasten.size + grosse.size > 0;
    grossMelden(da);
    if (da) uhr ??= setInterval(weiter, TAKT_MS);
    else {
        clearInterval(uhr);
        uhr = null;
    }
}

function streicheln(tier) {
    tier.gestreichelt = Date.now();
    // Three times in two seconds is no longer petting
    tier.drucke = [...(tier.drucke ?? []), tier.gestreichelt].filter((z) => tier.gestreichelt - z < 2000);
    if (tier.drucke.length >= 3) tier.gekitzelt = tier.gestreichelt;
}

// Press or hold? t is the pressed button.
function druck(event, t, kurz, lang) {
    if (event === "keyDown") {
        clearTimeout(t.uhr);
        t.gedrueckt = true;
        t.uhr = setTimeout(() => {
            t.gedrueckt = false;
            lang();
        }, HALTEN_MS);
    } else if (event === "keyUp" && t.gedrueckt) {
        clearTimeout(t.uhr);
        t.gedrueckt = false;
        kurz();
    }
}

function grossEreignis({ event, context, payload, device }) {
    if (event === "willAppear") {
        const { column = 0, row = 0 } = payload?.coordinates ?? {};
        const erste = !grosse.size;
        grosse.set(context, { spalte: column, zeile: row, geraet: device });
        if (erste) {
            grossAbgleichen();
            umsehen();
            grossZeichnen();
        } else grossZeigen();
        return uhrAnpassen();
    }
    const t = grosse.get(context);
    if (!t) return;
    if (event === "willDisappear") {
        clearTimeout(t.uhr);
        grosse.delete(context);
        return uhrAnpassen();
    }
    druck(
        event,
        t,
        () => streicheln(gross),
        () => {
            waehlen(vorhandenes(gross.fell + 1)); // also counts for the small button and the cover page
            grossAbgleichen();
            grossZeichnen();
        },
    );
}

function ereignis(nachricht) {
    const { event, context, action, payload } = nachricht;
    if (event === "deviceDidConnect") return void geraete.set(nachricht.device, nachricht.deviceInfo?.size);
    if (action === "local.haustier.gross") return grossEreignis(nachricht);
    if (event === "willAppear") {
        tasten.set(context, { fell: vorhandenes(Number(payload?.settings?.fell) || 0), gestreichelt: -Infinity });
        abgleichen(context);
        umsehen();
        zeigen(context);
        return uhrAnpassen();
    }
    const t = tasten.get(context);
    if (!t) return;
    if (event === "willDisappear") {
        clearTimeout(t.uhr);
        tasten.delete(context);
        return uhrAnpassen();
    }
    druck(
        event,
        t,
        () => {
            streicheln(t);
            zeigen(context);
        },
        () => {
            t.fell = vorhandenes(t.fell + 1);
            waehlen(t.fell); // also counts for the big picture
            an({ event: "setSettings", context, payload: { fell: t.fell } });
            zeigen(context);
        },
    );
}

ws.addEventListener("open", () => an({ event: argumente.registerEvent, uuid: argumente.pluginUUID }));
ws.addEventListener("message", ({ data }) => ereignis(JSON.parse(data)));
// Otherwise the "ja" would stay behind, and after a restart the process ID could belong to another program
process.on("exit", () => grossMelden(false));
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("error", () => process.exit(1));
