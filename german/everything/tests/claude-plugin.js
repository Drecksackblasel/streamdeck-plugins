// Nachgebaute Stream-Deck-Software + echte eigene Claude-Sitzungen: Anzeige, zweistufiges Erlauben, Ablehnen, Verbrauch.
// Diktat: nur geprüft, dass bei wartender Sitzung nichts passiert (kein Mikrofon im Test).
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), crypto = require("node:crypto"), os = require("node:os"), assert = require("node:assert");
process.env.STREAMDECK_ZUSTAND ??= require("node:path").join(require("node:os").tmpdir(), "streamdeck-zustand-test-claude-plugin"); // nicht das echte Haustier
const { spawn, execFileSync } = require("node:child_process");
// Projektordner aus der eigenen Lage, damit der Ordner umbenannt werden darf. Claude Code macht aus dem Pfad den Namen des Verlaufsordners.
const projektOrdner = path.resolve(__dirname, "..", ".."), verlaufName = projektOrdner.replace(/[^A-Za-z0-9]/g, "-");
const [plugin, claude] = process.argv.slice(2), warte = (ms) => new Promise((r) => setTimeout(r, ms));
// Eigener Sitzungsordner mit Kopien nur der Testsitzungen, damit keine Sitzung des Nutzers getroffen werden kann.
const echt = path.join(os.homedir(), ".claude"), cfg = path.join(__dirname, "cfg2"), so = path.join(cfg, "sessions"); fs.rmSync(cfg, { recursive: true, force: true }); fs.mkdirSync(so, { recursive: true }); const pd = path.join(cfg, "projects", verlaufName); fs.mkdirSync(pd, { recursive: true });
const ev = [], kinder = []; let sende;
const srv = http.createServer().on("upgrade", (q, s) => { s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
  sende = (o) => { const d = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([Buffer.from([0x81, d.length]), d])); };
  let b = Buffer.alloc(0); s.on("error", () => {}); s.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ev.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } }); });
const arten = ["anzeige", "erlauben", "ablehnen", "diktat", "verbrauch"], gesammelt = [];
const svg = (a) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === a).at(-1)?.payload.image ?? "").replace(/^data:.*?,/, "");
const text = (a) => [...svg(a).matchAll(/<text[^>]*>([^<]*)/g)].map((m) => m[1]).join(" | ");
const taste = (a, event = "keyDown") => sende({ event, context: a, action: "local.claude-status." + a });
const foto = () => gesammelt.push(...arten.map(svg));
(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  kinder.push(spawn(process.execPath, [plugin, "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit", env: { ...process.env, CLAUDE_CONFIG_DIR: cfg } }));
  await warte(500); arten.forEach((a) => taste(a, "willAppear")); await warte(300); foto();
  const zeit = Date.now(), pids = [];
  const env = { ...process.env }; delete env.CLAUDE_CONFIG_DIR;
  for (const n of ["ja", "nein"]) { fs.rmSync(path.join(__dirname, `seite-${n}.txt`), { force: true });
    const id = Number(execFileSync("powershell.exe", ["-NoProfile", "-Command", `(Start-Process -FilePath '${claude}' -WorkingDirectory '${projektOrdner}' -WindowStyle Minimized -PassThru -ArgumentList '--model','haiku','--permission-mode','default','--strict-mcp-config','"Use the PowerShell tool to run exactly this one command and nothing else: New-Item -ItemType File -Path ''${path.join(__dirname, `seite-${n}.txt`)}''"').Id`], { env }).toString()); pids.push(id); kinder.push({ kill: () => process.kill(id) }); }
  const kopie = setInterval(() => { for (const p of pids) try { fs.copyFileSync(path.join(echt, "sessions", p + ".json"), path.join(so, p + ".json")); const v = JSON.parse(fs.readFileSync(path.join(so, p + ".json"))).sessionId + ".jsonl"; fs.copyFileSync(path.join(echt, "projects", verlaufName, v), path.join(pd, v)); } catch {} }, 150);
  for (let i = 0; i < 100 && !/^2 warten/.test(text("anzeige")); i++) await warte(200);
  console.log("sofort:", text("erlauben")); await warte(1500); console.log(`nach ${Date.now() - zeit} ms:`, arten.map((a) => `${a}=[${text(a)}]`).join("  ")); foto();
  const da = (n) => fs.existsSync(path.join(__dirname, `seite-${n}.txt`)), alarme = () => ev.filter((e) => e.event === "showAlert").map((e) => e.context).join(",");
  taste("diktat"); await warte(300); taste("diktat", "keyUp"); console.log("Diktat bei wartender Sitzung abgewiesen:", alarme() === "diktat");
  const erste = text("ablehnen"); taste("erlauben"); await warte(2500); console.log("1. Druck:", text("erlauben"), "| schon ausgeführt:", da("ja") || da("nein")); foto();
  assert.ok(!da("ja") && !da("nein")); taste("erlauben"); await warte(3500); console.log("2. Druck: ausgeführt ja/nein:", da("ja"), da("nein"), "| Anzeige", text("anzeige")); assert.equal(Number(da("ja")) + Number(da("nein")), 1);
  taste("ablehnen"); await warte(2500); console.log("Ablehnen: ausgeführt ja/nein:", da("ja"), da("nein"), "| Anzeige", text("anzeige"), "| erlauben:", text("erlauben")); assert.equal(Number(da("ja")) + Number(da("nein")), 1);
  taste("ablehnen"); await warte(300); console.log("Ablehnen ohne Anfrage -> Alarm:", alarme().endsWith("ablehnen"));
  console.log("Verbrauch:", text("verbrauch")); taste("verbrauch"); await warte(700); console.log("Verbrauch gedrückt:", text("verbrauch")); foto(); clearInterval(kopie);
  fs.writeFileSync(path.join(__dirname, "seite.html"), `<meta charset="utf-8"><body style="margin:0;display:grid;grid-template-columns:repeat(5,144px);gap:8px;background:#111">${gesammelt.join("")}</body>`); console.log("OK");
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { for (const k of kinder) try { k.kill(); } catch {} setTimeout(() => process.exit(), 300); });
