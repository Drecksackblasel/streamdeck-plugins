// Claude Status drücken oder halten (Diktat). Alles nachgebaut: Stream-Deck-Software, Sitzungen und Fensterhelfer. Kein Mikrofon.
// Aufruf: node status-halten.js <plugin.js> [ausgabe.html|-] [1|2]. 1 = Claude Status, 2 = Verbrauch, beide können gleichzeitig laufen, ohne Angabe nacheinander. Grün, wenn am Ende ALLES OK steht.
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), crypto = require("node:crypto"), assert = require("node:assert"), os = require("node:os");
const { spawn } = require("node:child_process");
// Fensterhelfer: schreibt jede Zeile mit. In "vorne" steht die PID, deren Fenster vorne ist, in "huelle" ja oder nein.
if (process.argv[2] === "--helfer") {
    const o = process.argv[3], lies = (n) => fs.readFileSync(path.join(o, n), "utf8");
    require("node:readline").createInterface({ input: process.stdin }).on("line", (z) => {
        const [art, pid] = z.split(" ");
        fs.appendFileSync(path.join(o, "protokoll"), `${art} ${pid}\n`);
        if (art === "holen") fs.writeFileSync(path.join(o, "vorne"), pid);
        const ja = lies("vorne") === pid;
        console.log({ aktiv: ja ? "ja" : "nein", vorne: ja ? "ja 999999" : "nein", ruhe: "0", halten: lies("huelle") === "ja" ? "huelle" : "ok" }[art] ?? "ok");
    }).on("close", () => process.exit());
    return;
}
const [plugin, ausgabe, teil] = process.argv.slice(2), warte = (ms) => new Promise((r) => setTimeout(r, ms));
const o = fs.mkdtempSync(path.join(os.tmpdir(), "status-halten-")), cfg = path.join(o, "cfg"), ordner = path.join(cfg, "sessions");
fs.mkdirSync(ordner, { recursive: true });
const setze = (n, wert) => fs.writeFileSync(path.join(o, n), String(wert));
setze("vorne", 0); setze("huelle", "ja"); setze("protokoll", "");
const ereignisse = [], kinder = [], bilder = []; let sende;
const srv = http.createServer().on("upgrade", (q, so) => {
  so.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
  sende = (x) => { const d = Buffer.from(JSON.stringify(x)); so.write(Buffer.concat([Buffer.from(d.length < 126 ? [0x81, d.length] : [0x81, 126, d.length >> 8, d.length & 255]), d])); };
  let b = Buffer.alloc(0); so.on("error", () => {}); so.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, p = 2; if (l === 126) { l = b.readUInt16BE(2); p = 4; } if (b.length < p + 4 + l) return; const m = b.subarray(p, p + 4), t = Buffer.from(b.subarray(p + 4, p + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ereignisse.push(JSON.parse(t)); b = b.subarray(p + 4 + l); } });
});
const svg = () => decodeURIComponent(ereignisse.filter((e) => e.event === "setImage").at(-1).payload.image).replace(/^data:.*?,/, "");
const text = () => [...svg().matchAll(/<text[^>]*>([^<]*)/g)].map((m) => m[1]).join(" | ");
const taste = (event) => sende({ event, context: "K", action: "local.claude-status.anzeige" });
const befehle = () => fs.readFileSync(path.join(o, "protokoll"), "utf8").trim().split("\n").filter((z) => /^(holen|halten|taste|los)/.test(z));
const alarme = () => ereignisse.filter((e) => e.event === "showAlert").length;
const neu = () => { setze("protokoll", ""); ereignisse.splice(0, ereignisse.length - 1); };
const RUHE = 4200; // länger als WEITER_MS, damit der letzte Druck nicht mehr zählt
(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  kinder.push(spawn(process.execPath, [plugin, "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit",
    env: { ...process.env, CLAUDE_CONFIG_DIR: cfg, STREAMDECK_ZUSTAND: path.join(o, "zustand"), STREAMDECK_ZEITRAFFER: "1.01", STREAMDECK_HELFER: [process.execPath, __filename, "--helfer", o].join("||") } }));
  const schlaf = () => { const k = spawn(process.execPath, ["-e", "setTimeout(()=>{},90000)"], { windowsHide: true }); kinder.push(k); return k.pid; };
  const s = (pid, status, name, promptedAt) => fs.writeFileSync(path.join(ordner, `${pid}.json`), JSON.stringify({ pid, status, cwd: path.join(o, name), kind: "interactive", name, promptedAt, updatedAt: Date.now(), statusUpdatedAt: Date.now() }));
  const [a, b] = [schlaf(), schlaf()];
  await warte(500);
  if (teil !== "2") {
  taste("willAppear");

  // Nichts offen: Halten warnt nur
  await warte(300); taste("keyDown"); await warte(600); taste("keyUp"); await warte(200);
  assert.equal(alarme(), 1, "nichts offen: Warnung"); assert.deepEqual(befehle().filter((z) => !z.startsWith("los")), []);

  // Kurz drücken: Fenster kommt, keine Taste geht an Claude
  s(a, "idle", "A", 2); s(b, "busy", "B", 1); await warte(800); s(b, "idle", "B", 1); await warte(800);
  assert.equal(text(), "Fertig | B"); neu(); taste("keyDown"); await warte(120); taste("keyUp"); await warte(500);
  assert.deepEqual(befehle(), [`holen ${b}`], "kurz: nur Fenster holen"); assert.equal(alarme(), 0);

  // Gerade geholt, dann halten: bleibt bei B, obwohl A inzwischen auch fertig ist
  s(a, "busy", "A", 2); await warte(700); s(a, "idle", "A", 2); await warte(700);
  neu(); taste("keyDown"); await warte(900); assert.equal(text(), "Sprich ... | B"); bilder.push(svg()); taste("keyUp"); await warte(300);
  assert.equal(befehle()[0], `holen ${b}`); 
  // "halten" gibt es nur unter Linux, sonst kommt die Leertaste einzeln
  if (!befehle().some((z) => z.startsWith("halten"))) assert.ok(befehle().filter((z) => z === `taste ${b}`).length > 5, "Leertaste wiederholt sich");
  const stand = befehle().length; await warte(300); assert.equal(befehle().length, stand, "nach dem Loslassen kommt nichts mehr"); assert.equal(text(), "Fertig | A"); bilder.push(svg());

  // Vorne ist B, fertig ist A: Halten geht zu dem, was die Taste zeigt
  await warte(RUHE); setze("vorne", b); neu(); taste("keyDown"); await warte(900); assert.equal(text(), "Sprich ... | A"); taste("keyUp"); await warte(300);
  assert.equal(befehle()[0], `holen ${a}`); assert.match(text(), /^2 bereit/);

  // Nichts fertig: Fenster, das vorne ist, auch wenn A zuletzt benutzt wurde. Ohne Hülle hält der Helfer die Leertaste.
  await warte(RUHE); setze("vorne", b); setze("huelle", "nein"); neu(); taste("keyDown"); await warte(900); assert.equal(text(), "Sprich ... | B"); taste("keyUp"); await warte(300);
  assert.equal(befehle()[0], `holen ${b}`); if (befehle().some((z) => z.startsWith("halten"))) assert.equal(befehle().at(-1), "los 0", "Linux: Leertaste losgelassen");

  // Offene Frage: keine Leertaste hineinschicken
  setze("vorne", b); s(b, "waiting", "B", 1); await warte(700); neu(); taste("keyDown"); await warte(900); taste("keyUp"); await warte(300);
  assert.equal(alarme(), 1, "wartet: Warnung"); assert.ok(!befehle().some((z) => /^(halten|taste)/.test(z)));

  // Seite gewechselt, bevor klar ist, ob gehalten wird: nichts tun
  neu(); taste("keyDown"); await warte(100); taste("willDisappear"); await warte(600); assert.deepEqual(befehle(), []);
  }
  if (teil !== "1") {
  // Verbrauch: kurz startet nichts, halten startet den Befehl aus der Einstellung einmal, ein Fehlschlag warnt
  const marke = path.join(o, "bericht"), da = () => (fs.existsSync(marke) ? fs.readFileSync(marke, "utf8") : "");
  const v = (event, context, halten) => sende({ event, context, action: "local.claude-status.verbrauch", payload: { settings: { halten } } });
  setze("bericht.js", `require("node:fs").appendFileSync(${JSON.stringify(marke)}, "x"); setTimeout(() => process.exit(Number(process.argv[2])), 1200)`);
  const befehl = (code) => `"${process.execPath}" "${path.join(o, "bericht.js")}" ${code}`;
  v("willAppear", "V", befehl(0)); v("willAppear", "F", befehl(3)); ereignisse.length = 0;
  v("keyDown", "V"); await warte(200); v("keyUp", "V"); await warte(700); assert.equal(da(), "", "kurz: kein Bericht");
  v("keyDown", "V"); await warte(800); v("keyUp", "V"); v("keyDown", "V"); await warte(800); v("keyUp", "V"); assert.equal(da(), "x", "läuft noch: nicht doppelt");
  await warte(700); assert.equal(alarme(), 0); v("keyDown", "F"); await warte(2200); v("keyUp", "F"); assert.equal(da(), "xx"); assert.equal(alarme(), 1, "Fehlschlag warnt");
  }
  if (bilder.length && ausgabe && ausgabe !== "-") fs.writeFileSync(ausgabe, `<meta charset="utf-8"><body style="margin:0;display:flex;gap:8px;background:#111">${bilder.join("")}</body>`);
  console.log("ALLES OK");
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { for (const k of kinder) try { k.kill(); } catch {} setTimeout(() => { fs.rmSync(o, { recursive: true, force: true }); process.exit(); }, 400); });
