// Nachgebaute Stream-Deck-Software: Anzeige, Umschalten, Halten, Ausblenden, Absturz. Aufruf: node auslastung.js <plugin.js> <ausgabe.html>
const fs = require("node:fs"), http = require("node:http"), crypto = require("node:crypto"), assert = require("node:assert"), path = require("node:path");
process.env.STREAMDECK_ZUSTAND ??= require("node:path").join(require("node:os").tmpdir(), "streamdeck-zustand-test-auslastung"); // nicht das echte Haustier
const { spawn, execFileSync } = require("node:child_process");
const [plugin, ausgabe] = process.argv.slice(2), warte = (ms) => new Promise((r) => setTimeout(r, ms));
const marke = path.join(path.dirname(ausgabe), "gehalten.txt"); fs.rmSync(marke, { force: true });
const ev = []; let sende;
const srv = http.createServer().on("upgrade", (q, s) => {
    s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    sende = (o) => { const d = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([Buffer.from([0x81, d.length]), d])); };
    let b = Buffer.alloc(0); s.on("error", () => {});
    s.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ev.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } });
});
const svg = () => decodeURIComponent(ev.filter((e) => e.event === "setImage").at(-1)?.payload.image ?? "").replace(/^data:.*?,/, "");
const text = () => [...svg().matchAll(/<text[^>]*>([^<]*)/g)].map((m) => m[1]).join(" | ");
const taste = (event) => sende({ event, context: "A", action: "local.auslastung.anzeige" });
const start = (env = {}) => spawn(process.execPath, [plugin, "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"],
    { stdio: "inherit", env: { ...process.env, STREAMDECK_MONITOR: `${process.execPath}|-e|require('fs').appendFileSync(process.argv[1],'x')|${marke}`, ...env } });
// Nur nvidia-smi und typeperf, die von unserem Plugin gestartet wurden: "1 1", wenn beide einmal laufen.
const smis = (pid) => execFileSync("powershell.exe", ["-NoProfile", "-Command", `$k = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid}" | ForEach-Object Name); "$(@($k -eq 'nvidia-smi.exe').Count) $(@($k -eq 'typeperf.exe').Count)"`], { encoding: "utf8" }).trim();
let kind;
// Nachgebautes Hilfsprogramm für die CPU-Temperatur, nie das echte. "verbunden" zählt, ob nur bei Seite 2 gemessen wird.
const net = require("node:net"), PIPE = process.platform === "win32" ? `\\\\.\\pipe\\streamdeck-test-cputemp-${process.pid}` : `${require("node:os").tmpdir()}/cputemp-${process.pid}.sock`; process.env.STREAMDECK_CPUTEMP = PIPE;
let verbunden = 0, zeile = "61.4\n"; const helfer = net.createServer((s) => { verbunden++; s.write(zeile); const u = setInterval(() => s.write(zeile), 500); s.on("error", () => {}); s.on("close", () => { verbunden--; clearInterval(u); }); });
(async () => {
    await new Promise((r) => srv.listen(0, "127.0.0.1", r)); await new Promise((r) => helfer.listen(PIPE, r));
    const bilder = [];
    kind = start(); await warte(600); taste("willAppear"); await warte(3000);
    console.log("Übersicht:", text()); assert.match(text(), /^GPU \| \d+% \| CPU \| \d+%$/); bilder.push(svg()); assert.equal(verbunden, 0, "auf Seite 1 nicht messen");
    taste("keyDown"); await warte(100); taste("keyUp"); await warte(150);
    console.log("Details  :", text()); assert.match(text(), /^GPU \| \d+° \| VRAM \| \d+,\d GB \| CPU \| 61°$/); bilder.push(svg()); assert.equal(verbunden, 1);
    zeile = "95.0\n"; await warte(800); assert.match(text(), /CPU \| 95°$/); assert.ok(svg().includes("#FA5252"), "heiß ist rot"); bilder.push(svg()); zeile = "fehler Treiber\n"; await warte(1700); assert.equal(ev.filter((e) => e.event === "logMessage" && /fehler Treiber/.test(e.payload.message)).length, 1, "Fehler nur einmal melden");
    taste("keyDown"); await warte(900); taste("keyUp"); await warte(400);
    assert.match(text(), /^GPU \| \d+°/, "Halten darf nicht umschalten"); assert.equal(fs.readFileSync(marke, "utf8"), "x"); console.log("Halten   : Monitor genau einmal geöffnet");
    taste("keyDown"); await warte(100); taste("keyUp"); await warte(150);
    console.log("Speicher :", text()); assert.match(text(), /^RAM \| \d+(,\d)? GB \| SSD frei \| \d+(,\d)? [GT]B \| Strom \| \d+ W$/); bilder.push(svg()); assert.equal(verbunden, 0, "auf Seite 3 nicht messen");
    const watt = +text().match(/(\d+) W/)[1], karte = +execFileSync("nvidia-smi", ["--query-gpu=power.draw", "--format=csv,noheader,nounits"], { encoding: "utf8" }); console.log(`Strom    : ${watt} W zusammen, Grafikkarte allein ${karte} W`); assert.ok(watt > karte + 5 && watt < karte + 300, "Prozessor muss dazugezählt sein");
    taste("keyDown"); await warte(100); taste("keyUp"); await warte(150); assert.match(text(), /^GPU/);
    assert.equal(smis(kind.pid), "1 1"); taste("willDisappear"); await warte(2500); /* nvidia-smi endet erst nach seiner Pause */ assert.equal(smis(kind.pid), "0 0");
    const n = ev.length; await warte(2500); assert.equal(ev.length, n); console.log("Andere Seite: keine Abfrage mehr");
    taste("willAppear"); await warte(2500); assert.match(text(), /^GPU \| \d+%/); assert.equal(smis(kind.pid), "1 1");
    // Hart beendet: das verwaiste nvidia-smi muss von selbst aufhören.
    const pid = kind.pid; kind.kill("SIGKILL"); await warte(5000); console.log("Reste nach Absturz:", smis(pid));
    assert.equal(smis(pid), "0 0");
    // Ohne nvidia-smi: Strich statt Zahl, CPU läuft weiter.
    helfer.close(); kind = start({ PATH: "", Path: "" }); await warte(600); taste("willAppear"); await warte(2600);
    console.log("Ohne NVIDIA:", text()); assert.match(text(), /^GPU \| – \| CPU \| \d+%$/); bilder.push(svg());
    taste("keyDown"); await warte(100); taste("keyUp"); await warte(150); assert.equal(text(), "GPU | – | VRAM | – | CPU | –"); taste("keyDown"); await warte(100); taste("keyUp"); await warte(150); assert.match(text(), /\| GPU \| –$/); bilder.push(svg());
    // Farbstufen nur fürs Ansehen
    const voll = bilder[0].replace(/font-size="34"([^>]*)>\d+%</, 'font-size="29"$1>100%<');
    fs.writeFileSync(ausgabe, `<meta charset="utf-8"><body style="margin:0;display:flex;gap:8px;background:#555">${[...bilder, voll].join("")}</body>`);
    console.log("ALLES OK");
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { kind?.kill(); setTimeout(() => process.exit(), 300); });
