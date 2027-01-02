// Taste "Haustier": ein kleiner Pinguin, fünf weitere Tiere und die gemalten Figuren Miu, Yoru, Ai, Suisei, Lucia und Nagi. Es bekommt mit, was am Rechner los ist.
// Musik = tanzt, Video im Browser = isst Popcorn, Grafikkarte ackert = schwitzt, Claude arbeitet = tippt, Claude wartet = ruft, nachts = schläft.
// Dazu: Claude fertig = jubelt, Verbrauch fast weg = leere Batterie, Discord (Headset, Pflaster, Ohrenschützer, Mikrofon, Besuch),
// Wetter (Schirm, Schal, Eis), morgens Kakao, niemand da = angelt, Feiertage und ab und zu eine kleine Überraschung.
// Taste "Großes Haustier": dasselbe Tier groß über 5 x 3 Tasten, jede zeigt ihren Teil. Braucht kein anderes Plugin.
// Kurz drücken = streicheln, dreimal schnell = kitzeln, lange halten = nächstes vorhandenes Tier, auch für das große Bild auf der Cover-Seite.
// Medien, Auslastung, Claude Status, Alltag und Sprachnachricht legen ihren Zustand als kleine Datei ab, hier wird nur gelesen.
const { TIERE, bild, vorhandenes } = require("./zeichnung.js"); // Aussehen und Bewegung
const { umsehen, los, lage, wahl, waehlen, grossMelden } = require("./umsehen.js");

const TAKT_MS = 250;
const HALTEN_MS = 800;

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));

// ---- Anzeige und Bedienung ----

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

// Wurde auf der Cover-Seite ein anderes Tier gewählt, gilt es auch hier. Gibt es das gewählte nicht mehr, das nächste vorhandene.
function abgleichen(context) {
    const t = tasten.get(context);
    const gewaehlt = wahl()?.fell;
    if (gewaehlt === undefined || gewaehlt >= TIERE.length) return;
    const fell = vorhandenes(gewaehlt);
    if (fell === t.fell) return;
    t.fell = fell;
    an({ event: "setSettings", context, payload: { fell } });
}

// ---- Großes Haustier ----

const SPALTEN = 5;
const ZEILEN = 3;
const grosse = new Map(); // context -> { spalte, zeile, geraet, uhr, gedrueckt, bild }
const geraete = new Map(); // device -> { columns, rows }
let gross = null; // { fell, gestreichelt, gekitzelt, drucke }, eins für alle großen Tasten
let grossBild = null; // 15 Bilder

try {
    for (const g of JSON.parse(argumente.info ?? "{}").devices ?? []) geraete.set(g.id, g.size);
} catch {}

// Ab welcher Spalte oder Zeile das Bild beginnt. Auf 5 x 3 Tasten immer bei 0, auch wenn einzelne Plätze anders belegt sind.
// Größere Decks: dort, wo die erste große Taste liegt. Kleinere zeigen die Mitte, dort ist das Gesicht.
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
// Immer dasselbe Tier wie auf der kleinen Taste
function grossAbgleichen() {
    const gewaehlt = wahl()?.fell ?? gross?.fell ?? [...tasten.values()][0]?.fell ?? 0;
    const fell = vorhandenes(gewaehlt);
    if (fell !== gross?.fell) gross = { fell, gestreichelt: -Infinity };
}

// ---- Gemeinsam ----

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

// Läuft nur, solange ein Tier zu sehen ist, klein oder groß. Die anderen Plugins messen dann weiter, ihre Tasten müssen nicht danebenliegen.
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
    // Dreimal in zwei Sekunden ist kein Streicheln mehr
    tier.drucke = [...(tier.drucke ?? []), tier.gestreichelt].filter((z) => tier.gestreichelt - z < 2000);
    if (tier.drucke.length >= 3) tier.gekitzelt = tier.gestreichelt;
}

// Kurz oder lange? t ist die gedrückte Taste.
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
            waehlen(vorhandenes(gross.fell + 1)); // gilt auch für die kleine Taste und die Cover-Seite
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
            waehlen(t.fell); // gilt auch für das große Bild
            an({ event: "setSettings", context, payload: { fell: t.fell } });
            zeigen(context);
        },
    );
}

ws.addEventListener("open", () => an({ event: argumente.registerEvent, uuid: argumente.pluginUUID }));
ws.addEventListener("message", ({ data }) => ereignis(JSON.parse(data)));
// Sonst bliebe das "ja" liegen, und nach einem Neustart könnte die Prozessnummer einem anderen Programm gehören
process.on("exit", () => grossMelden(false));
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("error", () => process.exit(1));
