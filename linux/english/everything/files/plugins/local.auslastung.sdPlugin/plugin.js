// Button "System Load": GPU and CPU at a glance.
// Press = next page (overview, graphics card, memory and disk), hold = Task Manager.
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const TAKT_S = 2;
const HALTEN_MS = 600;
const NEUSTART_MS = 10 * 1000;
// Stop showing old values in case nvidia-smi hangs.
const VERALTET_MS = 8 * 1000;
const FELDER = "utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw";

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));
const log = (message) => an({ event: "logMessage", payload: { message: `System Load: ${message}` } });

const tasten = new Map(); // context -> { seite, uhr, lang, bild }

// For the pet: state as a small file, only written on change. Never write titles or names into it.
const ZUSTAND =
    process.env.STREAMDECK_ZUSTAND ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "zustand") : path.join(os.homedir(), ".local/share/streamdeck-claude/zustand"));
let gemeldet = null;
function zustandMelden(wert) {
    if (wert === gemeldet) return;
    gemeldet = wert;
    try {
        fs.mkdirSync(ZUSTAND, { recursive: true });
        fs.writeFileSync(path.join(ZUSTAND, "auslastung.json"), JSON.stringify({ pid: process.pid, wert }));
    } catch {}
}

// The big pet is visible on the cover page right now: keep reporting then, even without a visible button. Written by the media plugin.
function tierDa() {
    try {
        const { pid, wert } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "grosstier.json"), "utf8"));
        process.kill(pid, 0); // throws if the media plugin is no longer running
        return wert === "ja";
    } catch {
        return false;
    }
}

// ---- Graphics card: one nvidia-smi keeps running while the button is visible ----

let smi = null;
let gpu = null; // { last, temp, belegt, gesamt, watt, zeit }
let naechsterStart = 0;
// Smoothed, with a gap between on and off, so that short spikes don't count.
let mittel = 0;

function smiStarten() {
    if (smi || Date.now() < naechsterStart) return;
    naechsterStart = Date.now() + NEUSTART_MS;
    const prozess = spawn("nvidia-smi", [`--query-gpu=${FELDER}`, "--format=csv,noheader,nounits", "-l", String(TAKT_S)], {
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
    });
    smi = prozess;
    let puffer = "";
    prozess.stdout.setEncoding("utf8");
    prozess.stdout.on("data", (daten) => {
        puffer += daten;
        const zeilen = puffer.split("\n");
        puffer = zeilen.pop();
        const zeile = zeilen.filter((z) => z.trim()).at(-1);
        if (!zeile || smi !== prozess) return;
        const [last, temp, belegt, gesamt, watt] = zeile.split(",").map(parseFloat);
        gpu = { last, temp, belegt, gesamt, watt, zeit: Date.now() };
        mittel = 0.7 * mittel + 0.3 * (last || 0);
        zustandMelden(mittel >= (gemeldet === "heiss" ? 60 : 80) ? "heiss" : "ruhig");
        alleZeigen();
    });
    const weg = (grund) => {
        if (smi !== prozess) return;
        smi = null;
        log(`nvidia-smi exited (${grund})`);
    };
    prozess.on("error", (e) => weg(e.message));
    prozess.on("exit", (code) => weg(`code ${code}`));
}

function smiBeenden() {
    const prozess = smi;
    smi = null;
    gpu = null;
    mittel = 0;
    zustandMelden("ruhig");
    naechsterStart = 0;
    prozess?.kill();
}

// ---- Processor power: Windows measures it itself (RAPL), readable without admin rights. typeperf keeps running like nvidia-smi ----

// typeperf only knows the names in the language Windows is set to. The first one is German, the second one English.
const ZAEHLER = ["\\Energiemessung(RAPL_Package0_PKG)\\Leistung", "\\Energy Meter(RAPL_Package0_PKG)\\Power"];
let messer = null;
let sprache = 0;
let cpuStrom = null; // { watt, zeit }
let naechsterMesser = 0;

// Linux: counter in microjoules (also works for AMD). Usually only root may read it, then only the value of the graphics card is shown.
const RAPL = process.env.STREAMDECK_RAPL || (process.platform === "linux" ? "/sys/class/powercap/intel-rapl:0" : null);
let energie = null; // { stand, zeit } of the last measurement

function energieMessen() {
    const lies = (name) => Number(fs.readFileSync(path.join(RAPL, name), "utf8"));
    try {
        const neu = { stand: lies("energy_uj"), zeit: performance.now() };
        const alt = energie;
        energie = neu;
        if (!alt || neu.zeit - alt.zeit < 500) return;
        let mikrojoule = neu.stand - alt.stand;
        if (mikrojoule < 0) mikrojoule += lies("max_energy_range_uj"); // the counter overflows and starts at 0 again
        const watt = mikrojoule / 1000 / (neu.zeit - alt.zeit);
        // After a pause (standby) the calculation is no longer right.
        if (Number.isFinite(watt) && watt >= 0 && watt < 2000) cpuStrom = { watt, zeit: Date.now() };
    } catch {
        energie = null;
    }
}

function messerStarten() {
    if (RAPL) return energieMessen();
    if (process.platform !== "win32" || messer || Date.now() < naechsterMesser) return;
    naechsterMesser = Date.now() + NEUSTART_MS;
    const prozess = spawn("typeperf", [ZAEHLER[sprache], "-si", String(TAKT_S)], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    messer = prozess;
    let puffer = "";
    let geliefert = false;
    prozess.stdout.setEncoding("utf8");
    prozess.stdout.on("data", (daten) => {
        if (messer !== prozess) return;
        // The line break comes before each reading, not after it. So look for the pattern "time","milliwatts".
        puffer = (puffer + daten).slice(-500);
        const wert = [...puffer.matchAll(/"[^"\n]*","([\d.]+)"/g)].at(-1);
        if (!wert) return;
        puffer = "";
        geliefert = true;
        cpuStrom = { watt: Number(wert[1]) / 1000, zeit: Date.now() };
    });
    const weg = (grund) => {
        if (messer !== prozess) return;
        messer = null;
        if (!geliefert) sprache = (sprache + 1) % ZAEHLER.length;
        log(`typeperf exited (${grund})`);
    };
    prozess.on("error", (e) => weg(e.message));
    prozess.on("exit", (code) => weg(`code ${code}`));
}

function messerBeenden() {
    const prozess = messer;
    messer = null;
    energie = null;
    cpuStrom = null;
    naechsterMesser = 0;
    prozess?.kill();
}

// ---- Processor: share of the time it was not idle ----

let cpu = null;
let vorher = null;

function cpuMessen() {
    let leer = 0;
    let gesamt = 0;
    for (const { times } of os.cpus()) {
        leer += times.idle;
        gesamt += times.user + times.nice + times.sys + times.idle + times.irq;
    }
    if (vorher && gesamt > vorher.gesamt) cpu = 100 * (1 - (leer - vorher.leer) / (gesamt - vorher.gesamt));
    vorher = { leer, gesamt };
}

// ---- Processor temperature (page 2), memory and disk (page 3): only read while that page is visible ----

// Linux: sensor inside the processor (AMD: k10temp, Intel: coretemp).
const FUEHLER = (() => {
    try {
        const h = "/sys/class/hwmon";
        const ordner = fs.readdirSync(h).find((d) => /^(k10temp|coretemp)$/.test(fs.readFileSync(path.join(h, d, "name"), "utf8").trim()));
        return ordner && path.join(h, ordner, "temp1_input");
    } catch {
        return null;
    }
})();

// Windows: the helper CpuTemperatur.exe runs with admin rights and sends a line every 2 s ("54.3" or "fehler ...", German for error).
// It only measures while someone is connected, so only connect while page 2 is visible.
const HELFER = process.env.STREAMDECK_CPUTEMP || (process.platform === "win32" ? "\\\\.\\pipe\\streamdeck-cpu-temperatur" : null);
const TEMP_SEITE = 1;
let leitung = null;
let helferTemp = null; // { grad, zeit }
let naechsteLeitung = 0;
let letzterFehler = null;

function helferAnpassen() {
    const gebraucht = HELFER && [...tasten.values()].some((t) => t.seite === TEMP_SEITE);
    if (!gebraucht) {
        leitung?.destroy();
        leitung = null;
        naechsteLeitung = 0;
        return;
    }
    if (leitung || Date.now() < naechsteLeitung) return;
    naechsteLeitung = Date.now() + NEUSTART_MS;
    const socket = net.connect(HELFER);
    leitung = socket;
    let puffer = "";
    const fehler = (grund) => {
        // Log each reason only once, otherwise the same line would show up every 10 s.
        if (grund !== letzterFehler) log(`CPU temperature: ${grund}`);
        letzterFehler = grund;
    };
    socket.setEncoding("utf8");
    socket.on("data", (daten) => {
        puffer += daten;
        const zeilen = puffer.split("\n");
        puffer = zeilen.pop();
        const zeile = zeilen.at(-1)?.trim();
        if (!zeile || leitung !== socket) return;
        const grad = Number(zeile);
        if (!Number.isFinite(grad)) return fehler(zeile.replace(/^fehler /, "error: "));
        letzterFehler = null;
        helferTemp = { grad, zeit: Date.now() };
        alleZeigen();
    });
    socket.on("error", (e) => leitung === socket && fehler(`helper not reachable (${e.code})`));
    socket.on("close", () => leitung === socket && (leitung = null));
}

function cpuTemperatur() {
    if (HELFER) return helferTemp && Date.now() - helferTemp.zeit < VERALTET_MS ? helferTemp.grad : NaN;
    try {
        return FUEHLER ? Number(fs.readFileSync(FUEHLER, "utf8")) / 1000 : NaN;
    } catch {
        return NaN;
    }
}

function rechner() {
    const r = { ram: os.totalmem() - os.freemem(), ramGesamt: os.totalmem() };
    try {
        const p = fs.statfsSync(os.homedir());
        Object.assign(r, { frei: p.bavail * p.bsize, platte: p.blocks * p.bsize });
    } catch {}
    return r;
}

// ---- Display ----

const GRUEN = "#40C057";
const GELB = "#FAB005";
const ROT = "#FA5252";
const farbe = (wert, gelb, rot) => (wert >= rot ? ROT : wert >= gelb ? GELB : GRUEN);
const zahl = (wert, einheit) => (Number.isFinite(wert) ? `${Math.round(wert)}${einheit}` : "–");

const text = (x, y, px, inhalt, anker, fuellung = "#fff") =>
    `<text x="${x}" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${px}" fill="${fuellung}" text-anchor="${anker}">${inhalt}</text>`;

// Ten blocks in pixel style, the exact number is above them.
function balken(y, hoehe, anteil, fuellung) {
    const voll = anteil > 0 ? Math.max(1, Math.round(Math.min(1, anteil) * 10)) : 0;
    return Array.from({ length: 10 }, (_, i) => `<rect x="${12 + i * 12}" y="${y}" width="10" height="${hoehe}" fill="${i < voll ? fuellung : "#55565E"}" shape-rendering="crispEdges"/>`).join("");
}

const block = (y, name, wert) =>
    text(10, y, 21, name, "start", "#ADB5BD") + text(134, y, wert >= 99.5 ? 29 : 34, zahl(wert, "%"), "end") + balken(y + 10, 12, wert / 100, farbe(wert, 60, 85));

const uebersicht = (g) => block(42, "GPU", g.last) + block(108, "CPU", cpu ?? NaN);

function details(g) {
    const gb = (mib) => (mib / 1024).toFixed(1);
    const speicher = Number.isFinite(g.belegt) && g.gesamt ? `${gb(g.belegt)} GB` : "–";
    const anteil = g.belegt / g.gesamt;
    const cpuTemp = cpuTemperatur();
    return (
        text(10, 37, 18, "GPU", "start", "#ADB5BD") +
        text(134, 38, 27, zahl(g.temp, "°"), "end", Number.isFinite(g.temp) ? farbe(g.temp, 70, 83) : "#fff") +
        text(10, 78, 16, "VRAM", "start", "#ADB5BD") +
        text(134, 78, 21, speicher, "end") +
        balken(86, 8, anteil, farbe(anteil * 100, 75, 92)) +
        text(10, 126, 18, "CPU", "start", "#ADB5BD") +
        text(134, 127, 27, zahl(cpuTemp, "°"), "end", Number.isFinite(cpuTemp) ? farbe(cpuTemp, 75, 90) : "#fff")
    );
}

const GIB = 1024 ** 3;
const groesse = (b) => (b >= 1000 * GIB ? `${(b / 1024 / GIB).toFixed(1)} TB` : `${b < 100 * GIB ? (b / GIB).toFixed(1) : Math.round(b / GIB)} GB`);

function speicherSeite(g) {
    const r = rechner();
    const [ram, voll] = [r.ram / r.ramGesamt, 1 - r.frei / r.platte];
    // Graphics card and processor combined. Nothing measures the rest of the PC. Without a processor value, the label says "GPU".
    const cpuWatt = cpuStrom && Date.now() - cpuStrom.zeit < VERALTET_MS ? cpuStrom.watt : null;
    return (
        text(10, 32, 18, "RAM", "start", "#ADB5BD") +
        text(134, 32, 21, groesse(r.ram), "end") +
        balken(40, 8, ram, farbe(ram * 100, 75, 90)) +
        text(10, 78, 13, "SSD free", "start", "#ADB5BD") +
        text(134, 78, 19, r.platte ? groesse(r.frei) : "–", "end") +
        balken(86, 8, voll, farbe(voll * 100, 80, 93)) +
        text(10, 126, 18, cpuWatt === null ? "GPU" : "Power", "start", "#ADB5BD") +
        text(134, 126, 21, zahl(g.watt + (cpuWatt ?? 0), " W"), "end")
    );
}

const SEITEN = [uebersicht, details, speicherSeite];

function zeigen(context) {
    const t = tasten.get(context);
    if (!t) return;
    const g = gpu && Date.now() - gpu.zeit < VERALTET_MS ? gpu : {};
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="#36373D"/>` +
        `${SEITEN[t.seite](g)}</svg>`;
    if (svg === t.bild) return;
    t.bild = svg;
    an({ event: "setImage", context, payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`, target: 0 } });
}

const alleZeigen = () => [...tasten.keys()].forEach(zeigen);

// ---- Controls ----

// Through "kstart", so that the window is not closed together with OpenDeck.
function monitorOeffnen(context) {
    const [befehl, ...rest] = process.env.STREAMDECK_MONITOR?.split("|") ?? ["kstart", "--application", "org.kde.plasma-systemmonitor"];
    spawn(befehl, rest, { windowsHide: true, stdio: "ignore" })
        .on("error", (e) => {
            log(`System Monitor: ${e.message}`);
            an({ event: "showAlert", context });
        })
        .unref();
}

let takt = null;

function taktAnpassen() {
    const noetig = tasten.size > 0 || tierDa(); // the graphics card is enough for the pet
    if (noetig && !takt) {
        vorher = null;
        cpu = null;
        cpuMessen();
        smiStarten();
        if (tasten.size) messerStarten();
        // Show the first CPU value shortly after the button appears.
        setTimeout(() => takt && (cpuMessen(), alleZeigen()), 500);
        takt = setInterval(() => {
            cpuMessen();
            smiStarten();
            if (tasten.size) messerStarten();
            helferAnpassen();
            alleZeigen();
        }, TAKT_S * 1000);
    } else if (!noetig && takt) {
        clearInterval(takt);
        takt = null;
        smiBeenden();
    }
    if (!tasten.size) messerBeenden();
}
setInterval(taktAnpassen, TAKT_S * 1000);

function ereignis(event, context) {
    if (event === "willAppear") {
        tasten.set(context, { seite: 0 });
        taktAnpassen();
        zeigen(context);
        return;
    }
    const t = tasten.get(context);
    if (!t) return;
    if (event === "willDisappear") {
        clearTimeout(t.uhr);
        tasten.delete(context);
        taktAnpassen();
        helferAnpassen();
    } else if (event === "keyDown") {
        clearTimeout(t.uhr);
        t.lang = false;
        t.uhr = setTimeout(() => {
            t.lang = true;
            monitorOeffnen(context);
        }, HALTEN_MS);
    } else if (event === "keyUp") {
        clearTimeout(t.uhr);
        if (t.lang) return;
        t.seite = (t.seite + 1) % SEITEN.length;
        helferAnpassen();
        zeigen(context);
    }
}

process.on("exit", () => (smi?.kill(), messer?.kill()));
ws.addEventListener("open", () => an({ event: argumente.registerEvent, uuid: argumente.pluginUUID }));
ws.addEventListener("message", ({ data }) => {
    const { event, context } = JSON.parse(data);
    ereignis(event, context);
});
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("error", () => process.exit(1));
