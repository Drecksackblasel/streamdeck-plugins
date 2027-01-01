// Nachgebaute Stream-Deck-Software + echte eigene Claude-Sitzungen: Anzeige, zweistufiges Erlauben, Ablehnen, Verbrauch.
// Diktat: nur geprüft, dass bei wartender Sitzung nichts passiert (kein Mikrofon im Test).
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), crypto = require("node:crypto"), os = require("node:os"), assert = require("node:assert");
process.env.STREAMDECK_ZUSTAND ??= require("node:path").join(require("node:os").tmpdir(), "streamdeck-zustand-test-verbrauch"); // nicht das echte Haustier
const { spawn, execFileSync } = require("node:child_process");
// Projektordner aus der eigenen Lage, damit der Ordner umbenannt werden darf. Claude Code macht aus dem Pfad den Namen des Verlaufsordners.
const projektOrdner = path.resolve(__dirname, "..", ".."), verlaufName = projektOrdner.replace(/[^A-Za-z0-9]/g, "-");
const [plugin, claude] = process.argv.slice(2), warte = (ms) => new Promise((r) => setTimeout(r, ms));
// Eigener Sitzungsordner mit Kopien nur der Testsitzungen, damit keine Sitzung des Nutzers getroffen werden kann.
const echt = path.join(os.homedir(), ".claude"), cfg = path.join(__dirname, "cfg3"), so = path.join(cfg, "sessions"); fs.rmSync(cfg, { recursive: true, force: true }); fs.mkdirSync(so, { recursive: true }); const pd = path.join(cfg, "projects", verlaufName); fs.mkdirSync(pd, { recursive: true });
const ev = [], kinder = []; let sende;
const srv = http.createServer().on("upgrade", (q, s) => { s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
  sende = (o) => { const d = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([Buffer.from([0x81, d.length]), d])); };
  let b = Buffer.alloc(0); s.on("error", () => {}); s.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ev.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } }); });
const arten = ["anzeige", "erlauben", "ablehnen", "diktat", "verbrauch"], gesammelt = [];
const svg = (a) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === a).at(-1)?.payload.image ?? "").replace(/^data:.*?,/, "");
const text = (a) => [...svg(a).matchAll(/<text[^>]*>([^<]*)/g)].map((m) => m[1]).join(" | ");
const taste = (a, event = "keyDown") => sende({ event, context: a, action: "local.claude-status." + a });
const foto = () => gesammelt.push(...arten.map(svg));
(async () => { await new Promise((r) => srv.listen(0, "127.0.0.1", r)); kinder.push(spawn(process.execPath, [plugin, "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit" }));
await warte(500); taste("verbrauch", "willAppear"); await warte(5000); console.log("Verbrauch:", text("verbrauch")); const a = svg("verbrauch"); taste("verbrauch"); await warte(700); console.log("Gedrückt :", text("verbrauch")); fs.writeFileSync(path.join(__dirname, "verbrauch.html"), a + svg("verbrauch")); console.log(ev.filter((e) => e.event === "logMessage").map((e) => e.payload.message).join("\n")); })().finally(() => { for (const k of kinder) k.kill(); setTimeout(() => process.exit(), 200); });