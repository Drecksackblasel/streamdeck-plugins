// Buttons for Claude Code: Status, Allow, Deny, Dictation, Usage.
// For each running session, Claude Code writes a file ~/.claude/sessions/<pid>.json with
// status = busy | idle | waiting. The plugin only reads it.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");

const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
const ORDNER = path.join(CLAUDE, "sessions");
const TAKT_MS = 500;
const WEITER_MS = 4000; // pressed again this quickly: next window
const JA_MS = 10 * 1000; // how long the first press on "Allow" stays valid
const HALTEN_MS = 300; // Claude Status: from here on it counts as holding (dictation), anything shorter is a press
const LANG_MS = 600; // Usage: from here on the command from the "halten" (hold) setting is launched
const LEERTASTE_MS = 35; // Claude Code recognizes holding by the key repeat
const VERBRAUCH_MS = 5 * 60 * 1000;
const VERBRAUCH_TIER_MS = 15 * 60 * 1000; // without a visible "Usage" button, only for the pet
const FAST_LEER = 90; // percent
const HELFER_MS = 10 * 1000; // how long the window helper may stay silent, after that it is considered stuck and gets restarted
const WEG_MS = 10 * 60 * 1000; // no input for this long: nobody there, the pet goes fishing
// For tests: shorten the times.
const RAFFER = Number(process.env.STREAMDECK_ZEITRAFFER) || 1;
const JUBEL_MIN_MS = 4000 / RAFFER; // Clawd cheers for at least this long
const JUBEL_MS = 60 * 1000 / RAFFER; // after that he stands still, the button stays green
const FERTIG_MS = 10 * 60 * 1000 / RAFFER; // after that "Done" counts as handled even if nobody has seen it
const TASTE = { esc: 27, leer: 32, eins: 49 };

// Order = urgency
const ARTEN = {
    wartet: { farbe: "#E8590C", hell: "#FF922B", eins: "Waiting", viele: "waiting" },
    fertig: { farbe: "#2B8A3E", eins: "Done", viele: "done" },
    arbeitet: { farbe: "#1C6DD0", eins: "Working", viele: "working" },
    ruhig: { farbe: "#36373D", eins: "Ready", viele: "ready" },
};
const RANG = Object.keys(ARTEN);

// For the pet: state as a small file, only written when it changes. Never write titles or names into it.
const ZUSTAND =
    process.env.STREAMDECK_ZUSTAND ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "zustand") : path.join(os.homedir(), ".local/share/streamdeck-claude/zustand"));
const gemeldet = {};
function zustandMelden(wert, name = "claude") {
    if (wert === gemeldet[name]) return;
    gemeldet[name] = wert;
    try {
        fs.mkdirSync(ZUSTAND, { recursive: true });
        fs.writeFileSync(path.join(ZUSTAND, `${name}.json`), JSON.stringify({ pid: process.pid, wert }));
    } catch {}
}

// ---- Sessions -------------------------------------------------------------------

const gemerkt = new Map(); // pid -> { status, ungesehen, fertigSeit, wegSeit }

function lebt(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch (e) {
        return e.code === "EPERM";
    }
}

function lesen() {
    let dateien;
    try {
        dateien = fs.readdirSync(ORDNER).filter((f) => /^\d+\.json$/.test(f));
    } catch {
        dateien = [];
    }
    const liste = [];
    const da = new Set();
    for (const f of dateien) {
        const pid = Number.parseInt(f, 10);
        const m = gemerkt.get(pid);
        let s;
        try {
            s = JSON.parse(fs.readFileSync(path.join(ORDNER, f), "utf8"));
        } catch {
            // Being written right now: try again on the next tick, keep the old state until then.
            if (m?.letzte && lebt(pid)) {
                da.add(pid);
                liste.push(m.letzte);
            }
            continue;
        }
        // Files of crashed sessions are left behind. "sdk-..." are background runs such as "Ask Claude".
        if (s.kind !== "interactive" || s.entrypoint?.startsWith("sdk") || !lebt(pid)) continue;
        da.add(pid);
        const neu = m ?? { status: s.status, ungesehen: false };
        if (s.status !== neu.status) {
            neu.ungesehen = s.status === "idle";
            neu.fertigSeit = Date.now();
        }
        if (neu.ungesehen && Date.now() - neu.fertigSeit > FERTIG_MS) neu.ungesehen = false;
        neu.status = s.status;
        gemerkt.set(pid, neu);
        if (neu.wegSeit === s.updatedAt) continue;
        const art = s.status === "waiting" ? "wartet" : s.status === "busy" ? "arbeitet" : neu.ungesehen ? "fertig" : "ruhig";
        neu.letzte = {
            pid,
            art,
            ordner: s.cwd || "",
            projekt: path.basename(s.cwd || "?"),
            titel: s.name || "",
            sitzung: s.sessionId,
            seit: s.statusUpdatedAt || 0,
            fertigSeit: neu.fertigSeit ?? 0,
            stand: s.updatedAt,
            benutzt: s.promptedAt || s.startedAt || 0,
            erlaubnis: s.status === "waiting" && s.waitingFor === "permission prompt",
        };
        liste.push(neu.letzte);
    }
    for (const pid of gemerkt.keys()) if (!da.has(pid)) gemerkt.delete(pid);
    return liste.sort((a, b) => RANG.indexOf(a.art) - RANG.indexOf(b.art) || a.seit - b.seit);
}

// ---- Open request: what is it about? ------------------------------------------------

function verlaufsEnde(sitzung) {
    const datei = path.join(CLAUDE, "projects", sitzung.ordner.replace(/[^A-Za-z0-9]/g, "-"), `${sitzung.sitzung}.jsonl`);
    const fd = fs.openSync(datei, "r");
    try {
        const { size } = fs.fstatSync(fd);
        const menge = Math.min(size, 512 * 1024);
        const b = Buffer.alloc(menge);
        fs.readSync(fd, b, 0, menge, size - menge);
        return b.toString("utf8").split("\n");
    } finally {
        fs.closeSync(fd);
    }
}

// Tool calls without a result are the ones that may still be waiting for permission.
function offeneAufrufe(sitzung) {
    const offen = new Map();
    try {
        for (const zeile of verlaufsEnde(sitzung)) {
            if (!zeile.includes('"tool_')) continue;
            let inhalt;
            try {
                inhalt = JSON.parse(zeile).message?.content;
            } catch {
                continue; // the first line is usually cut off
            }
            if (!Array.isArray(inhalt)) continue;
            for (const t of inhalt) {
                if (t.type === "tool_use") offen.set(t.id, t);
                else if (t.type === "tool_result") offen.delete(t.tool_use_id);
            }
        }
    } catch {
        return [];
    }
    return [...offen.values()];
}

const WERKZEUG = { Edit: "Edit", Write: "Write", Read: "Read", WebFetch: "Web page", WebSearch: "Web search", PowerShell: "Run", Bash: "Run" };
let anfrage = null; // { schluessel, sitzung, name, text, plan }
let bejaht = { schluessel: null, bis: 0 };

function anfrageLesen(liste) {
    const sitzung = liste.find((s) => s.erlaubnis);
    if (!sitzung) return (anfrage = null);
    const schluessel = `${sitzung.pid}/${sitzung.seit}`;
    if (anfrage?.schluessel !== schluessel || !anfrage.name) {
        const aufrufe = offeneAufrufe(sitzung);
        const t = aufrufe.length === 1 ? aufrufe[0] : null;
        const e = t?.input ?? {};
        const datei = e.file_path ?? e.notebook_path;
        anfrage = {
            schluessel,
            // Plan approvals have different answers, there "1" is not simply "Yes".
            plan: aufrufe.some((a) => a.name === "ExitPlanMode" || a.name === "AskUserQuestion"),
            name: t && t.name !== "Agent" && t.name !== "Task" ? (WERKZEUG[t.name] ?? t.name.replace(/^mcp__.*__/, "")) : "",
            text: String(datei ? path.basename(datei) : (e.command ?? e.url ?? e.query ?? e.description ?? "")).replace(/\s+/g, " "),
        };
    }
    anfrage.sitzung = sitzung;
    return anfrage;
}

const istBejaht = () => anfrage && bejaht.schluessel === anfrage.schluessel && Date.now() < bejaht.bis;

// ---- Usage ------------------------------------------------------------------------------

const verbrauch = { zeit: 0, laeuft: false, sitzung: null, woche: null, fehler: false, zeitenBis: 0 };
const MONATE = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TAGE = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

// "8:10pm" or "Dec 28, 9pm" -> "20:10" or "Mo 21:00"
function erneuerung(text) {
    const m = /(?:([A-Z][a-z]{2}) (\d+), )?(\d+)(?::(\d+))?(am|pm)/.exec(text);
    if (!m) return "";
    const jetzt = new Date();
    const uhr = `${String((Number(m[3]) % 12) + (m[5] === "pm" ? 12 : 0)).padStart(2, "0")}:${m[4] ?? "00"}`;
    if (!m[1]) return uhr;
    const d = new Date(jetzt.getFullYear(), MONATE.indexOf(m[1]), Number(m[2]));
    if (d < jetzt && jetzt - d > 180 * 864e5) d.setFullYear(d.getFullYear() + 1);
    return d.toDateString() === jetzt.toDateString() ? uhr : `${TAGE[d.getDay()]} ${uhr}`;
}

function claudeDatei() {
    const name = process.platform === "win32" ? "claude.exe" : "claude";
    const orte = [...(process.env.PATH ?? "").split(path.delimiter), path.join(os.homedir(), ".local", "bin")];
    return orte.map((o) => path.join(o, name)).find((f) => fs.existsSync(f)) ?? name;
}

// "/usage" only asks for the numbers and uses up nothing itself.
function verbrauchHolen() {
    if (verbrauch.laeuft) return;
    verbrauch.laeuft = true;
    verbrauch.zeit = Date.now();
    const args = ["-p", "/usage", "--output-format", "json", "--strict-mcp-config", "--setting-sources", "project", "--no-session-persistence"];
    execFile(claudeDatei(), args, { cwd: os.tmpdir(), windowsHide: true, timeout: 30000 }, (fehler, aus) => {
        verbrauch.laeuft = false;
        try {
            const text = JSON.parse(aus).result;
            const wert = (name) => {
                const m = new RegExp(`^${name}: (\\d+)% used(?:.*resets ([^(\\n]+))?`, "m").exec(text);
                return m && { prozent: Number(m[1]), neu: erneuerung(m[2] ?? "") };
            };
            verbrauch.sitzung = wert("Current session");
            verbrauch.woche = wert("Current week \\(all models\\)");
            verbrauch.fehler = !verbrauch.sitzung && !verbrauch.woche;
        } catch {
            verbrauch.fehler = true;
        }
        zustandMelden([verbrauch.sitzung, verbrauch.woche].some((w) => w?.prozent >= FAST_LEER) ? "leer" : "ruhig", "verbrauch");
        if (verbrauch.fehler) log(`Usage not readable: ${fehler?.message ?? String(aus).slice(0, 200)}`);
        zeichnen();
    });
}

// ---- Button images ------------------------------------------------------------------

const xml = (t) => t.replace(/[<>&"']/g, (z) => `&#${z.charCodeAt(0)};`);
const kurz = (t, max) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

function zeile(text, y, gross, klein, max, extra = "") {
    const t = kurz(text, max);
    const px = Math.max(klein, Math.min(gross, Math.floor(220 / Math.max(1, t.length))));
    return `<text x="72" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="${px}" fill="#fff" text-anchor="middle" ${extra}>${xml(t)}</text>`;
}

function rahmen(farbe, inhalt) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${farbe}"/>${inhalt}</svg>`;
    return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}

// Pixel image from lines of text: corner x/y, size p per dot, farben = color or { letter: color }.
const pixel = (x, y, p, zeilen, farben) =>
    `<g shape-rendering="crispEdges">${zeilen
        .flatMap((z, j) => [...z.matchAll(/([a-z])\1*/g)].map((m) => `<path fill="${farben[m[1]] ?? farben}" d="M${x + m.index * p} ${y + j * p}h${m[0].length * p}v${p}h-${m[0].length * p}z"/>`))
        .join("")}</g>`;
const HAKEN = ["__________ww", "_________www", "________www_", "ww_____www__", "www___www___", "_www_www____", "__wwwww_____", "___www______"];
const KREUZ = ["ww____ww", "www__www", "_wwwwww_", "__wwww__", "__wwww__", "_wwwwww_", "www__www", "ww____ww"];
const MIKRO = ["____wwww____", "___wwwwww___", "___wwggww___", "___wwwwww___", "_w_wwggww_w_", "_w_wwwwww_w_", "_w_wwwwww_w_", "_w__wwww__w_", "__w______w__", "___wwwwww___", "_____ww_____", "___wwwwww___"];
const GRAU = "#36373D";

// Clawd, the Claude Code mascot, in the shape from its start screen: 18 columns of 5 pixels, 5 rows of 9 pixels.
// Working = walks back and forth, waiting = hops and waves, done = cheers, ready = blinks, not open = sleeps.
function clawd(art, n) {
    const farbe = { wartet: "#FFF1E6", schlaeft: "#A5786A" }[art] ?? "#E08A6B";
    const weg = n % 16;
    const x = 27 + (art === "arbeitet" ? (weg < 8 ? weg : 16 - weg) * 6 - 24 : 0);
    const y = 15 - (art === "wartet" || art === "fertig" ? (n % 2) * 6 : 0);
    const block = (spalte, zeile, breit, hoch = 1, f = farbe) =>
        `<rect x="${x + spalte * 5}" y="${y + zeile * 9}" width="${breit * 5}" height="${hoch * 9}" fill="${f}"/>`;
    const armLinks = art === "fertig" || (art === "wartet" && n % 4 < 2) ? 0.5 : 2;
    const armRechts = art === "fertig" || (art === "wartet" && n % 4 >= 2) ? 0.5 : 2;
    const beine = [4, 6, 11, 13].map((s, i) => block(s, 4, 1, art === "arbeitet" && (i + n) % 2 ? 0.45 : 1)).join("");
    const zu = art === "schlaeft" || (art === "ruhig" && n % 14 === 0);
    const augen = [5, 12].map((s) => (zu ? block(s - 0.5, 1.6, 2, 0.35, "#1F1E1D") : block(s, 1, 1, 1, "#1F1E1D"))).join("");
    const punkt = (px, py, f) => `<rect x="${px}" y="${py}" width="6" height="6" fill="${f}"/>`;
    const extra =
        art === "fertig"
            ? [[12, 14], [24, 40], [122, 12], [114, 42]].map(([px, py], i) => punkt(px, py + ((n + i) % 3) * 4, ["#FFE066", "#FFFFFF", "#FFA8A8", "#74C0FC"][i])).join("")
            : art === "schlaeft"
              ? `<path transform="translate(114 ${14 - (n % 4)})" d="M0 0H16V4L6 12H16V16H0V12L10 4H0Z" fill="#CED4DA"/>`
              : "";
    return `<g shape-rendering="crispEdges">${block(3, 0, 12, 4)}${block(1, armLinks, 2)}${block(15, armRechts, 2)}${beine}${augen}${extra}</g>`;
}

function statusBild(liste) {
    if (diktat) return diktatBild(liste);
    const erste = liste[0];
    const art = ARTEN[erste?.art ?? "ruhig"];
    const gleiche = liste.filter((s) => s.art === erste?.art).length;
    const oben = !erste ? "Claude" : gleiche > 1 ? `${gleiche} ${art.viele}` : art.eins;
    return rahmen(
        schritt % 8 >= 4 && art.hell ? art.hell : art.farbe,
        clawd(erste?.art === "fertig" && Date.now() - erste.fertigSeit > JUBEL_MS ? "ruhig" : (erste?.art ?? "schlaeft"), schritt) + zeile(oben, 94, 28, 20, 11) + zeile(erste ? erste.projekt : "not open", 124, 20, 15, 16),
    );
}

function erlaubenBild() {
    const haken = pixel(36, 18, 6, HAKEN, "#fff");
    if (!anfrage) return rahmen(GRAU, haken + zeile("Allow", 98, 24, 20, 11) + zeile("no requests", 124, 17, 15, 14, 'opacity="0.6"'));
    if (anfrage.plan) return rahmen("#1C6DD0", haken + zeile("View", 98, 26, 20, 11) + zeile("plan/question", 124, 18, 15, 14));
    if (istBejaht()) return rahmen("#37B24D", haken + zeile("Press again", 98, 28, 20, 11) + zeile("to allow", 124, 20, 15, 14));
    const t = anfrage.text;
    return rahmen(
        "#2B8A3E",
        zeile(anfrage.name ? `${anfrage.name}?` : "Allow?", 38, 26, 18, 13) +
            (anfrage.name ? zeile(t.slice(0, 15), 70, 18, 14, 15) + zeile(t.slice(15, 30), 94, 18, 14, 15) + zeile(t.slice(30), 118, 18, 14, 15) : zeile("Press to", 80, 19, 15, 14) + zeile("view", 106, 19, 15, 14)),
    );
}

function ablehnenBild() {
    const kreuz = pixel(48, 20, 6, KREUZ, "#fff");
    return rahmen(
        anfrage ? "#C92A2A" : GRAU,
        kreuz + zeile("Deny", 98, 24, 20, 11) + zeile(anfrage ? anfrage.sitzung.projekt : "no requests", 124, 17, 15, 15, anfrage ? "" : 'opacity="0.6"'),
    );
}

function diktatBild(liste) {
    const mikro = pixel(42, 14, 5, MIKRO, { w: "#fff", g: "#CED4DA" });
    const ziel = diktat ? diktat.sitzung : zuletztBenutzt(liste);
    // Red only once the space bar is really being held, before that anything spoken would be lost.
    const text = !diktat ? "Dictation" : diktat.laeuft ? "Speak ..." : "Wait ...";
    return rahmen(diktat?.laeuft ? "#DA373C" : "#C2603F", mikro + zeile(text, 100, 25, 20, 11) + zeile(ziel ? ziel.projekt : diktat ? "" : "not open", 126, 18, 15, 15));
}

function verbrauchBild() {
    if (!verbrauch.sitzung && !verbrauch.woche) return rahmen(GRAU, zeile("Usage", 66, 24, 20, 11) + zeile(verbrauch.fehler ? "unreadable" : "loading ...", 98, 18, 15, 14));
    const zeiten = Date.now() < verbrauch.zeitenBis;
    const balken = (name, w, y) => {
        if (!w) return "";
        const farbe = w.prozent >= 85 ? "#FF6B6B" : w.prozent >= 60 ? "#FFA94D" : "#69DB7C";
        const schrift = (x, anker, text) => `<text x="${x}" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-weight="bold" font-size="20" fill="#fff" text-anchor="${anker}">${xml(text)}</text>`;
        return (
            schrift(12, "start", zeiten && name === "Week" ? "7d" : name) +
            schrift(132, "end", zeiten ? w.neu || "?" : `${w.prozent}%`) +
            Array.from({ length: 10 }, (_, i) => `<rect x="${12 + i * 12}" y="${y + 10}" width="10" height="14" fill="${i < Math.max(1, Math.round(w.prozent / 10)) ? farbe : "#55565E"}" shape-rendering="crispEdges"/>`).join("")
        );
    };
    return rahmen(GRAU, balken("5 hrs", verbrauch.sitzung, 42) + balken("Week", verbrauch.woche, 102));
}

// ---- Helper for windows and keys -----------------------------------------------------------

// A Python helper (fenster.py) stays open, because starting it would take too long.
let helfer = null;
let antworten = [];
let wache = null;
// If an open question gets no answer for too long, the helper is stuck: stop it. Everything still open counts as failed, the next call starts a new one.
function helferBewachen(p, weg) {
    clearTimeout(wache);
    if (!antworten.length) return;
    wache = setTimeout(() => {
        if (helfer !== p) return;
        log("Window helper is not responding, restarting it");
        p.kill();
        weg();
    }, HELFER_MS / Math.min(RAFFER, 4));
}
function helferFragen(zeileText) {
    if (!helfer) {
        const [befehl, ...rest] = process.env.STREAMDECK_HELFER?.split("||") ?? ["python3", path.join(__dirname, "fenster.py")];
        const p = spawn(befehl, rest, {
            windowsHide: true,
            stdio: ["pipe", "pipe", "ignore"],
        });
        helfer = p;
        p.bewachen = () => helferBewachen(p, weg);
        let puffer = "";
        p.stdout.setEncoding("utf8");
        p.stdout.on("data", (d) => {
            if (helfer !== p) return; // late answer from a helper that was already stopped
            puffer += d;
            const zeilen = puffer.split(/\r?\n/);
            puffer = zeilen.pop();
            for (const z of zeilen) antworten.shift()?.(z.trim());
            p.bewachen();
        });
        const weg = () => {
            if (helfer !== p) return;
            helfer = null;
            for (const f of antworten.splice(0)) f("fehler");
        };
        p.on("error", weg);
        p.on("close", weg);
        p.stdin.on("error", () => {});
    }
    return new Promise((ja) => {
        antworten.push(ja);
        if (antworten.length === 1) helfer.bewachen();
        helfer.stdin.write(`${zeileText}\n`);
    });
}

async function holen(sitzung) {
    const antwort = await helferFragen(`holen ${sitzung.pid} ${Buffer.from(sitzung.titel || " ", "utf8").toString("base64")}`);
    const m = gemerkt.get(sitzung.pid);
    if (antwort === "ok") {
        if (m) m.ungesehen = false;
        return true;
    }
    // No window for this process: hide it until something happens there again.
    if (antwort === "weg" && m) m.wegSeit = sitzung.stand;
    log(`Window of ${sitzung.pid}: ${antwort}`); // without project names
    return false;
}

// "Done" counts as seen once the session's window is in front and someone has typed or moved the mouse since it finished.
// Being in front is not enough: maybe nobody is sitting there right now.
let schautNach = false;
async function gesehenPruefen() {
    if (schautNach) return;
    schautNach = true;
    for (const s of letzteListe.filter((x) => x.art === "fertig" && Date.now() - x.fertigSeit > JUBEL_MIN_MS)) {
        const [vorne, ruheMs] = (await helferFragen(`vorne ${s.pid} ${Buffer.from(s.titel || " ", "utf8").toString("base64")}`)).split(" ");
        const m = gemerkt.get(s.pid);
        if (vorne === "ja" && Number(ruheMs) < Date.now() - s.fertigSeit && m?.ungesehen && m.fertigSeit === s.fertigSeit) {
            m.ungesehen = false;
            zeichnen();
        }
    }
    schautNach = false;
}

const mitTitel = (befehl, s) => helferFragen(`${befehl} ${s.pid} ${Buffer.from(s.titel || " ", "utf8").toString("base64")}`);

async function vordere(liste) {
    for (const s of liste) if ((await mitTitel("aktiv", s)) === "ja") return s;
    return null;
}

// The session that is in front right now, otherwise the one used last.
const diktatZiel = async (liste) => (await vordere(liste)) ?? zuletztBenutzt(liste);

// Holding Claude Status: if something is done, talk to that one (it is what the button shows). Otherwise to the session in front, otherwise to the last one used.
// If a window was just brought up with a press, that exact window is meant.
async function sprechZiel(liste) {
    const vorne = await vordere(liste);
    if (vorne && (vorne.art === "fertig" || Date.now() - runde.zeit < WEITER_MS)) return vorne;
    return liste.find((s) => s.art === "fertig") ?? vorne ?? zuletztBenutzt(liste);
}

const tasteSchicken = async (sitzung, code) => (await helferFragen(`taste ${sitzung.pid} ${code}`)) === "ok";

// The big pet is showing on the cover page right now: keep reporting, even without a visible button. Comes from the media plugin.
function tierDa() {
    try {
        const { pid, wert } = JSON.parse(fs.readFileSync(path.join(ZUSTAND, "grosstier.json"), "utf8"));
        process.kill(pid, 0); // throws if the media plugin is no longer running
        return wert === "ja";
    } catch {
        return false;
    }
}

// For the pet: is someone at the computer right now? Only ask while a button or the big pet is visible.
let fragtRuhe = false;
async function ruhePruefen() {
    if (fragtRuhe || !(sichtbar.size || tierDa())) return;
    fragtRuhe = true;
    const ms = Number(await helferFragen("ruhe 0 -"));
    fragtRuhe = false;
    if (Number.isFinite(ms)) zustandMelden(ms >= WEG_MS ? "weg" : "da", "ruhe");
}

// ---- Stream Deck ------------------------------------------------------------------------

const argumente = {};
for (let i = 2; i < process.argv.length - 1; i += 2) argumente[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];
const ws = new WebSocket(`ws://127.0.0.1:${argumente.port}`);
const an = (daten) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(daten));
const log = (message) => an({ event: "logMessage", payload: { message } });

const sichtbar = new Map(); // context -> { art, bild, halten }
let runde = { zeit: 0, dran: new Set() };
let diktat = null; // { sitzung, context, laeuft, uhr }
let griff = null; // button is down, not yet clear whether it is a press or a hold: { context, uhr }

const zuletztBenutzt = (liste) => liste.reduce((a, b) => (!a || b.benutzt > a.benutzt ? b : a), null);

let letzteListe = [];
let schritt = 0;

// Only Clawd's movement, without reading the session files again.
function bewegen() {
    schritt++;
    for (const [context, s] of sichtbar) if (s.art === "anzeige") bildSetzen(context, s, statusBild(letzteListe));
}

function bildSetzen(context, s, neu) {
    if (!neu || s.bild === neu) return;
    s.bild = neu;
    an({ event: "setImage", context, payload: { image: neu, target: 0 } });
}

function zeichnen() {
    const liste = lesen();
    letzteListe = liste;
    anfrageLesen(liste);
    // "Done" only as long as Clawd is cheering too
    const jubelt = (s) => s.art !== "fertig" || Date.now() - s.fertigSeit < JUBEL_MS;
    zustandMelden(["wartet", "fertig", "arbeitet"].find((art) => liste.some((s) => s.art === art && jubelt(s))) ?? "ruhig");
    const arten = new Set([...sichtbar.values()].map((s) => s.art));
    const verbrauchAlter = Date.now() - verbrauch.zeit;
    if ((arten.has("verbrauch") && verbrauchAlter > VERBRAUCH_MS) || (RAFFER === 1 && verbrauchAlter > VERBRAUCH_TIER_MS && (arten.has("anzeige") || tierDa()))) verbrauchHolen();
    const bilder = {
        anzeige: () => statusBild(liste),
        erlauben: erlaubenBild,
        ablehnen: ablehnenBild,
        diktat: () => diktatBild(liste),
        verbrauch: verbrauchBild,
    };
    for (const [context, s] of sichtbar) bildSetzen(context, s, bilder[s.art]?.());
}

const druck = {
    async anzeige() {
        const liste = lesen();
        const jetzt = Date.now();
        if (jetzt - runde.zeit > WEITER_MS) runde.dran = new Set();
        runde.zeit = jetzt;
        let ziel = liste.find((s) => !runde.dran.has(s.pid));
        if (!ziel) {
            runde.dran = new Set();
            ziel = liste[0];
        }
        if (!ziel) return false;
        runde.dran.add(ziel.pid);
        return holen(ziel);
    },

    // The first press shows the window with the full request, only the second one allows exactly that request.
    async erlauben() {
        const a = anfrageLesen(lesen());
        if (!a) return false;
        if (!a.plan && istBejaht()) {
            bejaht = { schluessel: null, bis: 0 };
            return tasteSchicken(a.sitzung, TASTE.eins);
        }
        const da = await holen(a.sitzung);
        if (da && !a.plan) bejaht = { schluessel: a.schluessel, bis: Date.now() + JA_MS };
        return da;
    },

    async ablehnen() {
        const a = anfrageLesen(lesen());
        bejaht = { schluessel: null, bis: 0 };
        return a ? tasteSchicken(a.sitzung, TASTE.esc) : false;
    },

    // Holds down the space bar for Claude Code, whose own speech recognition does the rest.
    async diktat(context, zielSuche = diktatZiel) {
        if (diktat) return true;
        const d = { sitzung: null, context };
        diktat = d;
        const sitzung = await zielSuche(lesen());
        // In an open dialog the space bar would select something.
        if (!sitzung || sitzung.art === "wartet") {
            if (diktat === d) diktat = null;
            return false;
        }
        d.sitzung = sitzung;
        zeichnen();
        if (!(await holen(sitzung))) {
            if (diktat === d) diktat = null;
            return false;
        }
        if (diktat !== d) return true;
        // Sessions started by hand have no wrapper: there the helper holds a real space bar.
        const antwort = await mitTitel("halten", sitzung);
        if (antwort === "huelle") {
            if (diktat === d) {
                d.laeuft = true;
                d.uhr = setInterval(() => tasteSchicken(sitzung, TASTE.leer), LEERTASTE_MS);
            }
            return true;
        }
        if (antwort === "ok") return (d.laeuft = true);
        log(`Diktat: ${antwort}`);
        if (diktat === d) diktat = null;
        return false;
    },

    async verbrauch() {
        verbrauch.zeitenBis = Date.now() + 5000;
        verbrauchHolen();
        return true;
    },
};

async function druecken(context, tun) {
    if (!(await tun(context))) an({ event: "showAlert", context });
    zeichnen();
}

// Launch a command invisibly. If it is still running, it is not started twice. A failure shows the warning triangle.
const laufend = new Set();
function starten(context, befehl) {
    if (laufend.has(befehl)) return;
    laufend.add(befehl);
    const fertig = (grund) => {
        if (!laufend.delete(befehl) || !grund) return;
        log(`Launch: ${grund}`);
        an({ event: "showAlert", context });
    };
    const p = spawn(befehl, { shell: true, windowsHide: true, stdio: "ignore" });
    p.on("error", (e) => fertig(e.code ?? e.name));
    p.on("exit", (code, signal) => fertig(code === 0 ? null : `Code ${code ?? signal}`));
}

// Calls lang if the button is still down after ms.
function griffStart(context, ms, lang) {
    griffEnde(context);
    griff = {
        context,
        uhr: setTimeout(() => {
            griff = null;
            lang();
        }, ms),
    };
}

// true if the button was released before the time was up
function griffEnde(context) {
    if (griff?.context !== context) return false;
    clearTimeout(griff.uhr);
    griff = null;
    return true;
}

function diktatEnde(context) {
    if (diktat?.context !== context) return;
    clearInterval(diktat.uhr);
    helferFragen("los 0 -"); // the helper works in order, so this also covers a "halten" that is still running
    diktat = null;
    zeichnen();
}

ws.addEventListener("open", () => {
    an({ event: argumente.registerEvent, uuid: argumente.pluginUUID });
    lesen();
    // Always keep reading, even if no button is visible, otherwise "done" gets lost.
    setInterval(zeichnen, TAKT_MS);
    setInterval(bewegen, TAKT_MS / 2);
    setInterval(gesehenPruefen, 1000 / Math.min(RAFFER, 4));
    setInterval(ruhePruefen, 3000);
});
ws.addEventListener("message", ({ data }) => {
    const { event, context, action, payload } = JSON.parse(data);
    const art = action?.split(".").pop();
    if (event === "willAppear") {
        sichtbar.set(context, { art, bild: null, halten: payload?.settings?.halten });
        zeichnen();
    } else if (event === "willDisappear") {
        sichtbar.delete(context);
        griffEnde(context);
        diktatEnde(context);
    } else if (event === "keyUp") {
        const kurz = griffEnde(context);
        if (kurz && sichtbar.get(context)?.art === "anzeige") druecken(context, druck.anzeige);
        else diktatEnde(context);
    } else if (event === "keyDown" && art === "anzeige") {
        // Press = bring up the window, hold = talk to the session. This is only decided after HALTEN_MS or on release.
        griffStart(context, HALTEN_MS, () => druecken(context, (c) => druck.diktat(c, sprechZiel)));
    } else if (event === "keyDown" && druck[art]) {
        const { halten } = sichtbar.get(context) ?? {};
        if (art === "verbrauch" && halten) griffStart(context, LANG_MS, () => starten(context, halten));
        druecken(context, (c) => druck[art](c));
    }
});
const ende = (code) => {
    helfer?.kill();
    process.exit(code);
};
ws.addEventListener("close", () => ende(0));
ws.addEventListener("error", () => ende(1));
