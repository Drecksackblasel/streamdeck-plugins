// Melden Auslastung, Claude Status, Alltag und Sprachnachricht auch ohne sichtbare Taste, solange auf der Cover-Seite das große Tier zu sehen ist?
// Aufruf: node grosstier.js <Ordner dateien>. Discord, Wetter und Fensterhelfer sind nachgebaut, echt ist nur nvidia-smi. Dauert rund 35 s.
process.env.STREAMDECK_AUFTRITT = "aus"; // keine Feiertage und Überraschungen, die prüft haustier-besonderes.js
const fs = require("node:fs"), http = require("node:http"), net = require("node:net"), crypto = require("node:crypto"), assert = require("node:assert"), path = require("node:path"), os = require("node:os");
const { spawn } = require("node:child_process");
if (process.argv[2] === "--helfer") { require("node:readline").createInterface({ input: process.stdin }).on("line", () => console.log("700000")).on("close", () => process.exit(0)); return; }

const dateien = process.argv[2], warte = (ms) => new Promise((r) => setTimeout(r, ms)), ordner = fs.mkdtempSync(path.join(os.tmpdir(), "grosstier-")), kinder = [];
const setze = (wert, pid = process.pid) => fs.writeFileSync(path.join(ordner, "grosstier.json"), JSON.stringify({ pid, wert })), wert = (n) => { try { return JSON.parse(fs.readFileSync(path.join(ordner, `${n}.json`), "utf8")).wert; } catch { return null; } };
async function bis(pruefung, was, ms) { const ende = Date.now() + ms; while (!pruefung()) { if (Date.now() > ende) throw new Error(`Zeit abgelaufen: ${was}`); await warte(100); } console.log(was.padEnd(28), "ok"); }
const srv = http.createServer((q, r) => { // Wetter: es regnet
    wetterFragen++; const jetzt = new Date(), z = (h) => new Date(jetzt.getTime() + h * 3600e3).toISOString().slice(0, 13) + ":00";
    r.end(JSON.stringify({ current: { time: z(0), temperature_2m: 12, weather_code: 63, is_day: 1, precipitation: 1 }, hourly: { time: Array.from({ length: 24 }, (_, i) => z(i)), precipitation_probability: Array(24).fill(90), precipitation: Array(24).fill(1) }, daily: { temperature_2m_max: [14], temperature_2m_min: [8] } }));
}).on("upgrade", (q, s) => { s.on("error", () => {}); s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n"); });
let wetterFragen = 0, discordFragen = 0, da = [{ benutzer: "a", name: "A", status: "online" }];
const pipe = process.platform === "win32" ? `\\\\.\\pipe\\grosstier-test-${process.pid}` : path.join(ordner, "pipe.sock");
const legcord = net.createServer((s) => { s.on("error", () => {}); let p = ""; s.on("data", (d) => { p += d; const z = p.split("\n"); p = z.pop(); for (const x of z) { const { id, befehl } = JSON.parse(x); discordFragen++; assert.ok(["lage", "freunde"].includes(befehl), `darf nur lesen, nicht ${befehl}`); s.write(JSON.stringify(befehl === "lage" ? { id, ok: true, kanal: true, stumm: true, taub: false } : { id, ok: true, da }) + "\n"); } }); });
(async () => {
    await new Promise((r) => srv.listen(0, "127.0.0.1", r)); await new Promise((r) => legcord.listen(pipe, r)); const port = srv.address().port;
    const env = { ...process.env, STREAMDECK_TIERE: "gibt-es-nicht", STREAMDECK_ZUSTAND: ordner, STREAMDECK_ORDNER: ordner, STREAMDECK_PIPE: pipe, STREAMDECK_WETTER: `http://127.0.0.1:${port}/`, STREAMDECK_TANKEN: `http://127.0.0.1:${port}/`, STREAMDECK_HELFER: `${process.execPath}||${__filename}||--helfer`, STREAMDECK_ZEITRAFFER: "2", CLAUDE_CONFIG_DIR: path.join(ordner, "cfg"), STREAMDECK_CPUTEMP: `${pipe}-temp` };
    fs.mkdirSync(path.join(ordner, "cfg", "sessions"), { recursive: true });
    for (const n of ["auslastung", "claude-status", "alltag", "sprachnachricht"]) kinder.push(spawn(process.execPath, [path.join(dateien, n, `local.${n}.sdPlugin`, "plugin.js"), "-port", port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit", env }));
    await warte(4000); assert.deepEqual([wert("auslastung"), wert("ruhe"), wert("discord"), wetterFragen, discordFragen], [null, null, null, 0, 0], "ohne großes Tier und ohne Taste passiert nichts"); console.log("Ohne großes Tier: Ruhe".padEnd(28), "ok");
    setze("ja");
    await Promise.all([bis(() => wert("auslastung") !== null, "Grafikkarte", 12000), bis(() => wert("ruhe") === "weg", "Niemand da (angelt)", 8000), bis(() => wert("discord") === "kanal stumm", "Discord", 8000), bis(() => wert("wetter") === "regen", "Wetter", 45000),
        (async () => { await warte(5000); da = [...da, { benutzer: "b", name: "B", status: "online" }]; await bis(() => wert("freund") !== null, "Besuch eines Freundes", 8000); })()]);
    assert.equal(wetterFragen, 1, "Wetter nur einmal holen");
    // Tier weg, oder das Medien-Plugin ist abgestürzt: alles wird wieder ruhig
    setze("ja", 999999); await warte(3500); let n = discordFragen; await warte(2500); assert.equal(discordFragen, n); assert.equal(wert("auslastung"), "ruhig"); console.log("Danach wieder Ruhe".padEnd(28), "ok"); console.log("ALLES OK");
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { kinder.forEach((k) => k.kill()); setTimeout(() => { fs.rmSync(ordner, { recursive: true, force: true }); process.exit(); }, 500); });
