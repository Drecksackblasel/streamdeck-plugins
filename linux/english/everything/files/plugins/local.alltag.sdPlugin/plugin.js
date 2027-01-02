// Buttons "Weather" and "Fuel Prices".
// Weather: Open-Meteo (CC BY 4.0, https://open-meteo.com), no key needed.
// Fuel prices: Tankerkönig (CC BY 4.0, https://www.tankerkoenig.de), Germany only, needs your own free key.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");

const WINDOWS = process.platform === "win32";
// Used until a location is chosen in the button's settings. Keep the format of this line, the tests read it.
const ORT = { name: "London", lat: 51.51, lon: -0.13 };
const HALTEN_MS = 700;
const MELDUNG_MS = 3000;
const MIN = 60 * 1000;

// Tests override these addresses and the folder.
const WETTER_URL = process.env.STREAMDECK_WETTER || "https://api.open-meteo.com/v1/forecast";
const TANK_URL = process.env.STREAMDECK_TANKEN || "https://creativecommons.tankerkoenig.de/json/list.php";
const TANK_ANMELDUNG = "https://onboarding.tankerkoenig.de";
// The key is deliberately not stored in the button settings: those are part of the profile, which may get copied or shared.
const ORDNER =
    process.env.STREAMDECK_ORDNER ||
    (WINDOWS ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude") : path.join(os.homedir(), ".local/share/streamdeck-claude"));
const SCHLUESSELDATEI = path.join(ORDNER, "tankerkoenig-schluessel.txt");

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));
const log = (message) => an({ event: "logMessage", payload: { message: `Everyday: ${message}` } });

const tasten = new Map(); // context -> { art, ort, seite, uhr, gedrueckt, meldung, bild }

async function holen(adresse) {
    const antwort = await fetch(adresse, { signal: AbortSignal.timeout(15000) });
    if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
    // Our own text, otherwise part of the response would end up in the log.
    return antwort.json().catch(() => {
        throw new Error("Unreadable response");
    });
}

function oeffnen(adresse) {
    const [befehl, ...rest] = process.env.STREAMDECK_OEFFNEN?.split("|") ?? (WINDOWS ? ["rundll32.exe", "url.dll,FileProtocolHandler"] : ["xdg-open"]);
    spawn(befehl, [...rest, adresse], { windowsHide: true, stdio: "ignore" })
        .on("error", (e) => log(`Open: ${e.message}`))
        .unref();
}

function zwischenablage() {
    const [befehl, ...rest] =
        process.env.STREAMDECK_ABLAGE?.split("|") ?? (WINDOWS ? ["powershell.exe", "-NoProfile", "-Command", "Get-Clipboard -Raw"] : ["wl-paste", "--no-newline"]);
    return new Promise((ja) => execFile(befehl, rest, { windowsHide: true, timeout: 8000 }, (e, aus) => ja(e ? "" : aus.trim())));
}

// ---- Location: one per weather button, taken from its settings ----

// The name is deliberately not read here, so it can never end up in the log.
function ortPruefen(ort) {
    const { lat, lon } = ort ?? {};
    return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

// Last chosen location for the pet, even when no button is visible. A file instead of global settings: it is available right at startup.
const ORTSDATEI = path.join(ORDNER, "wetter-ort.json");
let letzterOrt = null;
try {
    letzterOrt = ortPruefen(JSON.parse(fs.readFileSync(ORTSDATEI, "utf8")));
} catch {}
function ortMerken(ort) {
    letzterOrt = ort;
    try {
        if (!ort) return fs.rmSync(ORTSDATEI, { force: true });
        fs.mkdirSync(ORDNER, { recursive: true });
        fs.writeFileSync(ORTSDATEI, JSON.stringify(ort));
    } catch (e) {
        log(`Saving the location: ${e.code}`);
    }
}

const wetterTasten = () => [...tasten.values()].filter((t) => t.art === "wetter");
const gleicherOrt = (a, b) => a.lat === b.lat && a.lon === b.lon;

// If only a button with a different location is visible, the pet next to it should match that button.
function haustierOrt() {
    const letzter = letzterOrt ?? ORT;
    const sichtbar = wetterTasten().map((t) => t.ort ?? ORT);
    return !sichtbar.length || sichtbar.some((o) => gleicherOrt(o, letzter)) ? letzter : sichtbar[0];
}

// ---- Sources: data survives page changes, fetching only happens while a button is visible ----

function quelle(art, alleMs, veraltetMs, laden, gebraucht) {
    const q = { daten: null, zeit: 0, fehler: null, naechste: 0, laeuft: false };
    q.pruefen = async () => {
        if (q.laeuft || Date.now() < q.naechste || !gebraucht()) return;
        q.laeuft = true;
        // Random extra delay so that not all devices ask at the same time (requested by Tankerkönig).
        q.naechste = Date.now() + alleMs + Math.random() * MIN;
        try {
            const daten = await laden();
            if (daten) Object.assign(q, { daten, zeit: Date.now(), fehler: null });
        } catch (e) {
            q.fehler = e;
            log(`${art}: ${e.message}`);
        }
        q.laeuft = false;
        wetterMelden();
        alleZeigen();
    };
    q.gueltig = () => (q.daten && Date.now() - q.zeit < veraltetMs ? q.daten : null);
    return q;
}

const wetterLaden = async (ort) => {
    const felder =
        "current=temperature_2m,weather_code,is_day,precipitation,wind_speed_10m,wind_gusts_10m&hourly=precipitation_probability,precipitation&daily=temperature_2m_max,temperature_2m_min";
    const d = await holen(`${WETTER_URL}?latitude=${ort.lat}&longitude=${ort.lon}&${felder}&forecast_days=2&timezone=auto`);
    // All times, including current.time, are local time at the chosen location without a time zone, so compare them as text and never with the PC's clock. An hourly value covers the hour before it.
    const ab = d.hourly.time.findIndex((z) => z > d.current.time);
    const stunden = d.hourly.time.slice(ab, ab + 12).map((z, i) => ({
        von: (+z.slice(11, 13) + 23) % 24,
        chance: d.hourly.precipitation_probability[ab + i] ?? 0,
        menge: d.hourly.precipitation[ab + i] ?? 0,
    }));
    return {
        grad: d.current.temperature_2m,
        code: d.current.weather_code,
        tag: !!d.current.is_day,
        regnet: d.current.precipitation > 0,
        wind: d.current.wind_speed_10m ?? 0, // km/h
        boeen: d.current.wind_gusts_10m ?? 0,
        hoch: d.daily.temperature_2m_max[0],
        tief: d.daily.temperature_2m_min[0],
        stunden,
    };
};

// One source per location. Buttons with the same location and the pet share it.
const wetterQuellen = new Map();
function wetterFuer(ort) {
    const platz = `${ort.lat},${ort.lon}`;
    if (!wetterQuellen.has(platz)) {
        const gebraucht = () => wetterTasten().some((t) => gleicherOrt(t.ort ?? ORT, ort)) || (tierDa() && gleicherOrt(letzterOrt ?? ORT, ort));
        wetterQuellen.set(platz, quelle("weather", 10 * MIN, 120 * MIN, () => wetterLaden(ort), gebraucht));
    }
    return wetterQuellen.get(platz);
}
function wetterPruefen() {
    for (const ort of [letzterOrt ?? ORT, ...wetterTasten().map((t) => t.ort ?? ORT)]) wetterFuer(ort).pruefen();
}

// For the pet: state as a small file, only written on change. "wert" is always exactly one word as before, "dazu" holds words that can apply at the same time.
const ZUSTAND = process.env.STREAMDECK_ZUSTAND || path.join(ORDNER, "zustand");
let gemeldet = null;
function zustandMelden(wert, dazu) {
    if (`${wert} ${dazu}` === gemeldet) return;
    gemeldet = `${wert} ${dazu}`;
    try {
        fs.mkdirSync(ZUSTAND, { recursive: true });
        fs.writeFileSync(path.join(ZUSTAND, "wetter.json"), JSON.stringify({ pid: process.pid, wert, dazu }));
    } catch {}
}
// A pet is visible, small or big: keep reporting then, even without a visible button. Written by the pet or media plugin.
function tierDa() {
    try {
        const { pid, wert } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "grosstier.json"), "utf8"));
        process.kill(pid, 0); // throws if the plugin is no longer running
        return wert === "ja";
    } catch {
        return false;
    }
}
const SOMMER_GRAD = 28;
// Strong wind: Beaufort 5 and up (small trees sway) or gusts of Beaufort 7 and up, where the German weather service starts to issue warnings
const WIND_KMH = 30;
const BOEEN_KMH = 50;
function wetterMelden() {
    const d = wetterFuer(haustierOrt()).gueltig();
    if (!d) return zustandMelden("ruhig", "");
    const schnee = (d.code >= 71 && d.code <= 77) || d.code === 85 || d.code === 86;
    const dazu = [d.code >= 95 && "gewitter", (d.code === 45 || d.code === 48) && "nebel", d.code === 3 && "wolken", (d.wind >= WIND_KMH || d.boeen >= BOEEN_KMH) && "wind"].filter(Boolean).join(" ");
    zustandMelden(schnee ? "schnee" : d.code >= 51 || d.regnet ? "regen" : d.grad >= SOMMER_GRAD && d.tag ? "sommer" : "ruhig", dazu);
}

const schluessel = () => {
    try {
        return fs.readFileSync(SCHLUESSELDATEI, "utf8").trim();
    } catch {
        return "";
    }
};

const tanken = quelle("fuel prices", 10 * MIN, 60 * MIN, async () => {
    const key = schluessel();
    if (!key) return null;
    const d = await holen(`${TANK_URL}?lat=${ORT.lat}&lng=${ORT.lon}&rad=4&sort=price&type=e5&apikey=${key}`);
    if (!d.ok) throw new Error(String(d.message).replaceAll(key, "***"));
    return d.stations
        .filter((s) => s.isOpen && s.price > 0)
        .sort((a, b) => a.price - b.price || a.dist - b.dist)
        .slice(0, 5)
        .map((s) => ({ preis: s.price, marke: s.brand || s.name, strasse: s.street, km: s.dist, lat: +s.lat, lon: +s.lng }));
}, () => [...tasten.values()].some((t) => t.art === "tanken"));

// ---- Images ----

const xml = (t) => String(t).replace(/[<>&"']/g, (z) => `&#${z.charCodeAt(0)};`);
function text(x, y, px, inhalt, anker = "middle", farbe = "#fff", breite = 134) {
    // Make long words smaller instead of cutting them off.
    const passt = Math.min(px, Math.floor(breite / (0.58 * [...String(inhalt)].length)));
    return `<text x="${x}" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${passt}" fill="${farbe}" text-anchor="${anker}">${xml(inhalt)}</text>`;
}
const gradText = (g) => `${Math.round(g) || 0}°`;

// Weather icons as pixel art in the pet's grid: dots of 8 pixels each, at most 11 rows, with the temperature below.
const FARBEN = { y: "#FFD43B", o: "#FF9F43", m: "#FFE8A3", e: "#1B2145", p: "#F3B4BE", b: "#4DABF7", h: "#A5D8FF", s: "#FFFFFF" };
const WOLKEN = { hell: { c: "#FFFFFF", d: "#CBD5E1" }, mittel: { c: "#DEE2E6", d: "#ADB5BD" }, dunkel: { c: "#ADB5BD", d: "#7B8794" }, gewitter: { c: "#7B8794", d: "#56616D" } };
const SONNE = ["_____y_____", "_y_______y_", "___yyyyy___", "__yyyyyyy__", "__yeyyyey__", "y_yeyyyey_y", "__oyyyyyo__", "__yyyyyyy__", "___yyyyy___", "_y_______y_"];
const MOND = ["___mmmm___s", "_mmmm______", "mmmm____s__", "mmmm_______", "mmmm______s", "mmmmm______", "_mmmmmmmm__", "__mmmmmm___", "____mm_____"];
const KLEINE_SONNE = ["y__yyyy__y", "__yyyyyy__", "__yyyyyy__", "__yyyyyy_y"];
const KLEINER_MOND = ["_mmm___s", "mmm_____", "mmm__m__", "mmmmmm__"];
const WOLKE = ["____cccc______", "___cccccccc___", "_cccccccccccc_", "cccceccccecccc", "cccceccccecccc", "cccpccccccpccc", "_dddddddddddd_"];
const NIESEL = ["__h_____h___", "_____h______"];
const REGEN = ["__b___b___b_", "_b___b___b__"];
const SCHNEE = ["_s____s____s", "___s_____s__"];
const NEBEL = ["dddddddd_ddddd", "______________", "_ddddd_ddddddd"];
const BLITZ = ["___yyy", "__yyy_", "_yyyyy", "___yy_", "__yy__"];

function pixel(...teile) {
    const punkte = teile.flatMap(([x, y, zeilen, farben]) =>
        zeilen.flatMap((z, j) =>
            // Merge identical neighboring dots
            [...z.matchAll(/([a-z])\1*/g)].map((m) => `<path fill="${{ ...FARBEN, ...farben }[m[1]]}" d="M${(x + m.index) * 8} ${(y + j) * 8}h${m[0].length * 8}v8h-${m[0].length * 8}z"/>`),
        ),
    );
    return `<g shape-rendering="crispEdges">${punkte.join("")}</g>`;
}

function symbol(code, tag) {
    const wolke = (y, art) => [2, y, WOLKE, WOLKEN[art]];
    const halb = tag ? [8, 0, KLEINE_SONNE] : [10, 0, KLEINER_MOND];
    if (code <= 1) return pixel(tag ? [3.5, 0, SONNE] : [4, 1, MOND]);
    if (code === 2) return pixel(halb, [1, 3, WOLKE, WOLKEN.hell]);
    if (code === 3) return pixel(wolke(2, "mittel"));
    if (code <= 48) return pixel(wolke(0, "dunkel"), [2, 8, NEBEL, { d: "#ADB5BD" }]);
    if (code <= 57) return pixel(wolke(1, "mittel"), [3, 9, NIESEL]);
    if (code <= 67) return pixel(wolke(1, "dunkel"), [3, 9, REGEN]);
    if (code <= 77 || code === 85 || code === 86) return pixel(wolke(1, "mittel"), [3, 9, SCHNEE]);
    if (code <= 82) return pixel(halb, [1, 2, WOLKE, WOLKEN.dunkel], [2, 9, REGEN]);
    return pixel(wolke(0, "gewitter"), [6, 6, BLITZ], [3, 8, ["_b_________b", "b_________b_"]]);
}

const nass = (s) => s.chance >= 50 || (s.chance >= 30 && s.menge >= 0.2);

function regenText(d) {
    if (d.regnet) return "Raining now";
    const i = d.stunden.findIndex(nass);
    if (i < 0) return "stays dry";
    return i === 0 ? "Rain soon" : `Rain from ${String(d.stunden[i].von).padStart(2, "0")}:00`;
}

function wetterBild(t) {
    const wetter = wetterFuer(t.ort ?? ORT);
    const d = wetter.gueltig();
    if (!d) return { grund: "#1F3A5F", inhalt: text(72, 62, 24, "Weather") + text(72, 92, 18, wetter.fehler ? "no network" : "loading …", "middle", "#ADB5BD") };
    const grund = d.code >= 51 ? "#2B3E50" : !d.tag ? "#14213D" : d.code <= 2 ? "#1971C2" : "#3B5B7A";
    if (!t.seite)
        return { grund, inhalt: symbol(d.code, d.tag) + text(72, 116, 36, gradText(d.grad)) + text(72, 137, 16, `${gradText(d.hoch)} / ${gradText(d.tief)}`, "middle", "#CED4DA") };
    const saeulen = d.stunden
        .map((s, i) => {
            const h = Math.max(3, Math.round(s.chance * 0.6));
            return `<rect x="${12 + i * 10}" y="${108 - h}" width="8" height="${h}" fill="${nass(s) ? "#4DABF7" : "#5C6B7A"}"/>`;
        })
        .join("");
    const uhr = (i, x, anker) => text(x, 130, 16, `${String(d.stunden[i].von).padStart(2, "0")}:00`, anker, "#ADB5BD", 60);
    return { grund, inhalt: text(72, 32, 20, regenText(d)) + saeulen + uhr(0, 12, "start") + uhr(d.stunden.length - 1, 132, "end") };
}

function tankBild(t) {
    const grund = "#1A1B1E";
    const kopf = text(72, 28, 18, "Super E5", "middle", "#FAB005");
    const hinweis = (a, b) => ({ grund, inhalt: kopf + text(72, 74, 22, a) + text(72, 104, 17, b, "middle", "#ADB5BD") });
    const liste = tanken.gueltig();
    if (!schluessel()) return hinweis("Key needed", "press: get one");
    if (!liste) return tanken.fehler ? hinweis("Error", "will retry") : hinweis("loading …", "");
    if (!liste.length) return hinweis("All closed", "nearby");
    const s = liste[t.seite % liste.length];
    const [ganz, tausendstel] = [s.preis.toFixed(3).slice(0, -1), s.preis.toFixed(3).slice(-1)];
    return {
        grund,
        inhalt:
            (t.seite % liste.length ? text(72, 28, 18, `No. ${(t.seite % liste.length) + 1}`, "middle", "#FAB005") : kopf) +
            text(66, 76, 44, ganz) +
            text(124, 60, 24, tausendstel) +
            text(72, 106, 20, s.marke) +
            text(72, 130, 16, s.strasse, "middle", "#ADB5BD"),
    };
}

function zeigen(context) {
    const t = tasten.get(context);
    if (!t) return;
    const { grund, inhalt } = t.meldung
        ? { grund: "#1A1B1E", inhalt: text(72, 66, 22, t.meldung[0]) + text(72, 96, 18, t.meldung[1], "middle", "#ADB5BD") }
        : t.art === "wetter"
          ? wetterBild(t)
          : tankBild(t);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${grund}"/>${inhalt}</svg>`;
    if (svg === t.bild) return;
    t.bild = svg;
    an({ event: "setImage", context, payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`, target: 0 } });
}
function alleZeigen() {
    for (const context of tasten.keys()) zeigen(context);
}

function melden(context, ...zeilen) {
    const t = tasten.get(context);
    if (!t) return;
    t.meldung = zeilen;
    zeigen(context);
    setTimeout(() => {
        t.meldung = null;
        zeigen(context);
    }, MELDUNG_MS);
}

// ---- Controls ----

function kurz(context, t) {
    if (t.art === "wetter") t.seite = t.seite ? 0 : 1;
    else if (!schluessel()) return oeffnen(TANK_ANMELDUNG);
    else t.seite = (t.seite + 1) % (tanken.gueltig()?.length || 1);
    zeigen(context);
}

async function lang(context, t) {
    if (t.art === "wetter") return;
    if (schluessel()) {
        const liste = tanken.gueltig();
        const s = liste?.[t.seite % liste.length];
        if (s) oeffnen(`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lon}#map=17/${s.lat}/${s.lon}`);
        return;
    }
    // Only read on a long press and only accepted if it looks like a key.
    const inhalt = await zwischenablage();
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(inhalt)) return melden(context, "Copy the", "key first");
    fs.mkdirSync(ORDNER, { recursive: true });
    fs.writeFileSync(SCHLUESSELDATEI, inhalt, { mode: 0o600 });
    an({ event: "showOk", context });
    tanken.naechste = 0;
    zeigen(context);
    tanken.pruefen();
}

function ereignis({ event, context, action, payload }) {
    if (event === "willAppear") {
        const art = action?.split(".").at(-1);
        if (art !== "wetter" && art !== "tanken") return;
        const ort = art === "wetter" ? ortPruefen(payload?.settings?.ort) : null;
        if (ort && !letzterOrt) ortMerken(ort); // for example, it came with an imported profile
        tasten.set(context, { art, ort, seite: 0 });
        zeigen(context);
        (art === "wetter" ? wetterFuer(ort ?? ORT) : tanken).pruefen();
        return;
    }
    const t = tasten.get(context);
    if (!t) return;
    if (event === "didReceiveSettings" && t.art === "wetter") {
        const ort = ortPruefen(payload?.settings?.ort);
        if (ort || t.ort) ortMerken(ort); // no location: the choice was removed
        t.ort = ort;
        const q = wetterFuer(ort ?? ORT);
        q.naechste = 0;
        zeigen(context);
        q.pruefen();
        return;
    }
    if (event === "willDisappear") {
        clearTimeout(t.uhr);
        tasten.delete(context);
    } else if (event === "keyDown") {
        clearTimeout(t.uhr);
        t.gedrueckt = true;
        t.uhr = setTimeout(() => {
            t.gedrueckt = false;
            lang(context, t);
        }, HALTEN_MS);
    } else if (event === "keyUp" && t.gedrueckt) {
        clearTimeout(t.uhr);
        t.gedrueckt = false;
        kurz(context, t);
    }
}

setInterval(() => {
    wetterPruefen();
    tanken.pruefen();
    wetterMelden();
    alleZeigen();
}, 20 * 1000);

ws.addEventListener("open", () => an({ event: argumente.registerEvent, uuid: argumente.pluginUUID }));
ws.addEventListener("message", ({ data }) => ereignis(JSON.parse(data)));
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("error", () => process.exit(1));