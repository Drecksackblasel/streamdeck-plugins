// Nachgebaute Stream-Deck-Software. Modus "falsch": erfundene Sitzungsdateien. Modus "echt": zwei echte Claude-Fenster nach vorne holen.
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), crypto = require("node:crypto"), assert = require("node:assert"), os = require("node:os");
process.env.STREAMDECK_ZUSTAND ??= require("node:path").join(require("node:os").tmpdir(), "streamdeck-zustand-test-claude-status"); // nicht das echte Haustier
const { spawn, execFileSync } = require("node:child_process");
// Projektordner aus der eigenen Lage, damit der Ordner umbenannt werden darf.
const projektOrdner = path.resolve(__dirname, "..", "..");
// Nachgebauter Fensterhelfer: antwortet auf jede Zeile mit dem Inhalt der Datei.
if (process.argv[2] === "--helfer") { require("node:readline").createInterface({ input: process.stdin }).on("line", () => { const a = global.haengt ? "haengt" : fs.readFileSync(process.argv[3], "utf8"); if (a === "haengt") global.haengt = true; else console.log(a); }).on("close", () => process.exit()); return; }
const helferAntwort = path.join(os.tmpdir(), `claude-status-helfer-${process.pid}.txt`); fs.writeFileSync(helferAntwort, "nein");
const [plugin, modus, claude] = process.argv.slice(2), warte = (ms) => new Promise((r) => setTimeout(r, ms));
const cfg = modus === "falsch" ? path.join(__dirname, "cfg") : path.join(os.homedir(), ".claude"), ordner = path.join(cfg, "sessions");
const ereignisse = []; let sende; const kinder = [];
const srv = http.createServer().on("upgrade", (q, so) => {
  so.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
  sende = (o) => { const d = Buffer.from(JSON.stringify(o)); so.write(Buffer.concat([Buffer.from([0x81, d.length]), d])); };
  let b = Buffer.alloc(0); so.on("error", () => {}); so.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ereignisse.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } });
});
const svg = () => decodeURIComponent(ereignisse.filter((e) => e.event === "setImage").at(-1).payload.image);
const text = () => [...svg().matchAll(/<text[^>]*>([^<]*)/g)].map((m) => m[1]).join(" | ");
const taste = (event) => sende({ event, context: "K", action: "local.claude-status.anzeige" });
(async () => {
  if (modus === "falsch") { fs.rmSync(cfg, { recursive: true, force: true }); fs.mkdirSync(ordner, { recursive: true }); }
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const p = spawn(process.execPath, [plugin, "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit", env: { ...process.env, CLAUDE_CONFIG_DIR: cfg, ...(modus === "falsch" && { STREAMDECK_HELFER: [process.execPath, __filename, "--helfer", helferAntwort].join("||"), STREAMDECK_ZEITRAFFER: 15 }) } }); kinder.push(p);
  await warte(600); taste("willAppear"); await warte(300);
  if (modus === "falsch") {
    const schlaf = () => { const k = spawn(process.execPath, ["-e", "setTimeout(()=>{},60000)"], { windowsHide: true }); kinder.push(k); return k.pid; };
    const s = (pid, status, projekt, kind = "interactive") => fs.writeFileSync(path.join(ordner, `${pid}.json`), JSON.stringify({ pid, status, cwd: `C:\\Projekte\\${projekt}`, kind, name: projekt, updatedAt: Date.now(), statusUpdatedAt: Date.now() }));
    const [a, b, c] = [schlaf(), schlaf(), schlaf()], bilder = [], pruefe = async (soll) => { await warte(900); assert.equal(text(), soll); bilder.push(svg()); };
    await pruefe("Claude | nicht offen");
    s(999999, "waiting", "Tot"); s(a, "idle", "Stream Deck"); await pruefe("Bereit | Stream Deck");
    s(a, "busy", "Stream Deck"); await pruefe("Arbeitet | Stream Deck");
    s(b, "busy", "Webseite <Test> & sehr lang"); await pruefe("2 arbeiten | Stream Deck");
    s(a, "idle", "Stream Deck"); await pruefe("Fertig | Stream Deck");
    s(b, "waiting", "Webseite <Test> & sehr lang"); await pruefe("Wartet | Webseite &#60;Test&#62;…");
    s(c, "waiting", "Bot"); await pruefe("2 warten | Webseite &#60;Test&#62;…");
    s(c, "waiting", "Bot", "sdk"); await pruefe("Wartet | Webseite &#60;Test&#62;…");
    fs.writeFileSync(path.join(ordner, `${b}.json`), "{halb"); await warte(700); assert.match(text(), /^Wartet/);
    s(b, "busy", "B"); await pruefe("Fertig | Stream Deck");
    // Fertig: jubelt, steht nach einer Minute (hier 4 s) still, wird erst durch Tippen im Fenster zu "Bereit"
    s(b, "idle", "B"); s(a, "busy", "Stream Deck"); await warte(700); s(a, "idle", "Stream Deck"); await pruefe("2 fertig | B"); assert.ok(svg().includes("#FFE066"), "jubelt");
    fs.writeFileSync(helferAntwort, "ja 999999"); await warte(4500); assert.equal(text(), "2 fertig | B", "vorne, aber niemand tippt"); assert.ok(!svg().includes("#FFE066"), "steht still");
    fs.writeFileSync(helferAntwort, "ja 0"); await warte(1200); assert.match(text(), /^2 bereit/); fs.writeFileSync(helferAntwort, "nein");
    s(a, "busy", "Stream Deck"); await pruefe("Arbeitet | Stream Deck"); s(a, "idle", "Stream Deck"); await pruefe("Fertig | Stream Deck");
    // Ein hängender Helfer wird beendet, der nächste antwortet wieder
    fs.writeFileSync(helferAntwort, "haengt"); await warte(1000); fs.writeFileSync(helferAntwort, "ja 0"); await warte(4500); assert.match(text(), /^2 bereit/, "hängender Helfer blockiert"); fs.rmSync(helferAntwort);
    fs.writeFileSync(path.join(__dirname, "status.html"), `<body style="margin:0;display:flex;gap:8px;background:#111">${bilder.slice(0, 7).join("")}</body>`);
    console.log("FALSCH OK");
  } else {
    // Zwei echte Sitzungen, minimiert: eine stellt eine Frage, eine ist fertig.
    const start = (f) => Number(execFileSync("powershell.exe", ["-NoProfile", "-Command", `(Start-Process -FilePath '${claude}' -WorkingDirectory '${projektOrdner}' -WindowStyle Minimized -PassThru -ArgumentList '--model','haiku','--permission-mode','default','--strict-mcp-config','"${f}"').Id`]).toString());
    const frage = start("Use the AskUserQuestion tool right now to ask me: A or B? Do nothing else."), ok = start("Answer with one word: ok"); kinder.push({ kill: () => process.kill(frage) }, { kill: () => process.kill(ok) });
    for (let i = 0; i < 40 && !/^Wartet/.test(text()); i++) await warte(250);
    console.log("Anzeige:", text(), "| Test-PIDs:", frage, ok);
    const vorne = () => execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "vorne.ps1"), frage, ok]).toString().trim();
    console.log("vorher  :", vorne());
    for (const n of [1, 2]) { ereignisse.length = 0; const t = Date.now(); taste("keyDown"); await warte(n === 1 ? 2500 : 800); console.log(`Druck ${n} :`, vorne(), "| Meldungen:", ereignisse.filter((e) => e.event !== "setImage").map((e) => e.payload?.message ?? e.event).join("; ") || "keine"); if (n === 1) await warte(0); }
  }
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { for (const k of kinder) try { k.kill(); } catch {} setTimeout(() => process.exit(), 300); });
