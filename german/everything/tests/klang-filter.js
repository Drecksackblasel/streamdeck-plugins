// Soundboard schaltet Discords Tonfilter aus, solange ein Sound läuft. Aufruf: node klang-filter.js <Ordner dateien>
// Alles nachgebaut (Stream Deck, Soundboard.exe, Discord), nichts ist zu hören. Das Mikrofon benimmt sich wie "AudioInput" in Discords Web-Fassung:
// Jede Änderung öffnet es neu, solange es gerade neu öffnet, wird nichts weiter ausgelöst, und der alte Krisp-Filter bleibt liegen.
const pipe = process.platform === "win32" ? `\\\\.\\pipe\\streamdeck-test-klang-${process.pid}` : require("node:path").join(require("node:os").tmpdir(), `streamdeck-test-klang-${process.pid}.sock`);
process.env.STREAMDECK_PIPE = pipe; // nie das echte Legcord
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path"), http = require("node:http"), crypto = require("node:crypto"), os = require("node:os"), assert = require("node:assert");
const { spawn } = require("node:child_process"), { pathToFileURL } = require("node:url");
const mit = process.env.KF_MITSCHRIFT;
if (mit && process.argv[2] === "programm") {
    const laeufe = new Map(), aus = (t) => process.stdout.write(`${t}\n`), ende = (nr) => { clearTimeout(laeufe.get(nr)); laeufe.delete(nr); aus(`ende ${nr}`); };
    require("node:readline").createInterface({ input: process.stdin }).on("line", (z) => { fs.appendFileSync(mit, `${Date.now()} ${z}\n`); const nr = z.split(" ")[1]; if (z === "stopp") return [...laeufe.keys()].forEach(ende); laeufe.set(nr, setTimeout(ende, 700, nr)); aus(`start ${nr} 700`); }).on("close", () => process.exit(0));
    return;
}
const dateien = path.resolve(process.argv[2]), warte = (ms) => new Promise((r) => setTimeout(r, ms)), ordner = fs.mkdtempSync(path.join(os.tmpdir(), "klang-filter-")), mitschrift = path.join(ordner, "mitschrift.txt");

const nutzer = { krisp: true, unterdrueckung: false, echo: true, verstaerkung: true, mode: "VOICE_ACTIVITY", threshold: -60, stumm: false };
let geoeffnet = 0, krispOffen = 0, oeffnenMs = 150, fehlschlag = false;
class Mikrofon {
    stream = null; _audioFilter; modus = null; wirkt = null;
    #w = {};
    constructor() { for (const n of ["noiseCancellation", "noiseSuppression", "echoCancellation", "automaticGainControl"]) Object.defineProperty(this, n, { get: () => this.#w[n], set: (v) => { if (this.#w[n] === v) return; this.#w[n] = v; if (this.stream) this.enable(); } }); }
    setMode(mode, o) { this.modus = { mode, ...o }; if (this.stream) this.enable(); }
    async enable() { this.stream = null; geoeffnet++; await null; const w = { ...this.#w }, kaputt = fehlschlag; await warte(oeffnenMs); if (kaputt) { fehlschlag = false; throw new Error("belegt"); } if (w.noiseCancellation) { krispOffen++; this._audioFilter = { weg: false, dispose() { assert.ok(!this.weg, "doppelt weggeräumt"); this.weg = true; krispOffen--; } }; } this.stream = {}; this.wirkt = { ...w, ...this.modus }; }
}
const verbindung = () => { const audio = new Mikrofon(); const v = { context: "default", input: { audio }, setNoiseCancellation: (x) => (audio.noiseCancellation = x), setNoiseSuppression: (x) => (audio.noiseSuppression = x), setEchoCancellation: (x) => (audio.echoCancellation = x), setAutomaticGainControl: (x) => (audio.automaticGainControl = x.enabled), setInputMode: (m, o) => audio.setMode(m, { threshold: o.vadThreshold, delay: o.pttReleaseDelay }) };
    v.setNoiseCancellation(nutzer.krisp); v.setNoiseSuppression(nutzer.unterdrueckung); v.setEchoCancellation(nutzer.echo); v.setAutomaticGainControl({ enabled: nutzer.verstaerkung }); v.setInputMode(nutzer.mode, { vadThreshold: nutzer.threshold, pttReleaseDelay: 20 }); return v; };
let gespraeche = [];
const fenster = { Vencord: { Webpack: { Common: { SelectedChannelStore: { getChannelId: () => "1" }, MediaEngineStore: { getMediaEngine: () => ({ eachConnection: (f, k) => gespraeche.filter((v) => v.context === k).forEach(f) }), isSelfMute: () => nutzer.stumm, getNoiseCancellation: () => nutzer.krisp, getNoiseSuppression: () => nutzer.unterdrueckung, getEchoCancellation: () => nutzer.echo, getAutomaticGainControl: () => nutzer.verstaerkung, getMode: () => nutzer.mode, getModeOptions: () => ({ threshold: nutzer.threshold, delay: 20 }) } } } } };
const ctx = vm.createContext({ window: fenster, performance, setTimeout, clearTimeout, URL, console });
const rohr = (v) => { const w = v.input.audio.wirkt; return [w.noiseCancellation, w.noiseSuppression, w.echoCancellation, w.automaticGainControl, w.mode, w.threshold].join(" "); };
const AN = "true false true true VOICE_ACTIVITY -60", AUS = "false false false false VOICE_ACTIVITY -200";

const ev = []; let sende, kind;
const srv = http.createServer().on("upgrade", (q, s) => {
    s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    sende = (o) => { const d = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([d.length < 126 ? Buffer.from([0x81, d.length]) : Buffer.from([0x81, 126, d.length >> 8, d.length & 255]), d])); };
    let b = Buffer.alloc(0); s.on("error", () => {});
    s.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } else if (l === 127) { l = Number(b.readBigUInt64BE(2)); o = 10; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ev.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } });
});
const spiele = () => (fs.existsSync(mitschrift) ? fs.readFileSync(mitschrift, "utf8").trim().split("\n").filter((z) => z.includes(" spiel ")) : []);
const taste = (event, platz) => { const [column, row] = platz.split(",").map(Number); sende({ event, context: platz, action: `local.soundboard.${platz === "2,2" ? "stopp" : "klang"}`, payload: { settings: { sound: platz }, coordinates: { column, row } } }); };
const druck = (platz) => { taste("keyDown", platz); taste("keyUp", platz); return Date.now(); };
const gruen = (platz) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === platz).at(-1).payload.image).includes('stroke="#51CF66"');
const bis = async (f, was, ms = 5000) => { for (const e = Date.now() + ms; Date.now() < e; await warte(10)) if (f()) return; assert.fail(was); };
const starten = async () => { kind = spawn(process.execPath, [path.join(dateien, "soundboard", "local.soundboard.sdPlugin", "plugin.js"), "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit", env: { ...process.env, STREAMDECK_SOUNDBOARD: ordner, STREAMDECK_SOUNDPROGRAMM: `${process.execPath}||${__filename}||programm`, KF_MITSCHRIFT: mitschrift } }); await warte(500); for (const p of ["0,0", "1,0", "2,2"]) taste("willAppear", p); await warte(300); };

(async () => {
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    fs.writeFileSync(path.join(ordner, "a.wav"), "x"); fs.writeFileSync(path.join(ordner, "sounds.json"), JSON.stringify({ "0,0": { name: "Geheim", datei: "a.wav" }, "1,0": { name: "Zwei", datei: "a.wav" } }));
    await starten();
    // Legcord aus: Sound kommt sofort
    let ab = druck("0,0"); await bis(() => spiele().length === 1, "ohne Legcord"); assert.ok(Number(spiele()[0].split(" ")[0]) - ab < 400, "ohne Legcord nicht warten"); await warte(900); console.log("ohne Legcord: ok");
    // Alte Fassung in Legcord
    const { createServer } = require("node:net"); const alt = createServer((s) => { s.on("error", () => {}); s.on("data", (d) => { for (const z of String(d).trim().split("\n")) s.write(`${JSON.stringify({ id: JSON.parse(z).id, ok: false, code: "fehler", text: "Unbekannter Befehl" })}\n`); }); alt.s = s; });
    await new Promise((r) => alt.listen(pipe, r)); druck("0,0"); await bis(() => spiele().length === 2, "alte Fassung"); await warte(900); druck("0,0"); await warte(900);
    assert.equal(ev.filter((e) => e.event === "logMessage" && /Legcord neu starten/.test(e.payload.message)).length, 1, "einmal melden"); alt.s.destroy(); await new Promise((r) => alt.close(r)); await warte(100); console.log("alte Fassung: ok");

    const { activate } = await import(pathToFileURL(path.join(dateien, "sprachnachricht", "legcord", "main.mjs")).href), enden = [];
    activate({ electron: { BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { getURL: () => "https://discord.com/channels/@me/1", executeJavaScript: (c) => vm.runInContext(c, ctx) } }] } }, logger: { warn: (...a) => console.log("Legcord:", ...a), error: console.error }, onCleanup: (f) => enden.push(f) }); await warte(200);
    // In keinem Gespräch
    let n = spiele().length; ab = druck("0,0"); await bis(() => spiele().length === n + 1, "kein Gespräch"); assert.ok(Date.now() - ab < 400); await warte(2500);
    // Im Gespräch: erst umstellen, dann spielen, danach zurück
    const v = verbindung(), ton = v.input.audio; await ton.enable(); gespraeche = [v]; geoeffnet = 0; assert.equal(rohr(v), AN); assert.equal(krispOffen, 1);
    n = spiele().length; ab = druck("0,0"); await warte(60); assert.ok(gruen("0,0"), "Taste leuchtet sofort"); assert.equal(spiele().length, n, "erst umstellen"); await bis(() => spiele().length === n + 1, "spielt"); console.log(`Verzögerung bei 150 ms Mikrofon: ${Date.now() - ab} ms`); assert.equal(rohr(v), AUS); assert.equal(geoeffnet, 1, "Mikrofon nur einmal neu"); assert.equal(krispOffen, 0, "alter Krisp-Filter weg");
    await warte(750); assert.equal(rohr(v), AUS, "Nachlauf"); await bis(() => rohr(v) === AN, "zurück", 900); console.log(`Filter wieder an ${Date.now() - Number(spiele().at(-1).split(" ")[0]) - 700} ms nach dem Ende`); assert.equal(geoeffnet, 2); assert.equal(krispOffen, 1); console.log("Umstellen und zurück: ok");
    // Mehrere Sounds hintereinander: nur einmal umstellen
    geoeffnet = 0; for (let i = 0; i < 4; i++) { druck(i % 2 ? "1,0" : "0,0"); await warte(500); } assert.equal(geoeffnet, 1); await warte(3200); assert.equal(rohr(v), AN); assert.equal(geoeffnet, 2); assert.equal(krispOffen, 1); console.log("Mehrere hintereinander: ok");
    // Stopp, während Discord noch umstellt: nichts spielt, alles geht zurück
    n = spiele().length; druck("0,0"); await warte(60); druck("2,2"); await warte(100); assert.ok(!gruen("0,0")); await warte(2600); assert.equal(spiele().length, n); assert.equal(rohr(v), AN); assert.equal(krispOffen, 1); console.log("Stopp beim Umstellen: ok");
    // Mehrere Drücke, während noch umgestellt wird: alle spielen, im selben Abstand wie gedrückt. Danach nur einmal zurück.
    geoeffnet = 0; const ab1 = druck("0,0"); await warte(80); const ab2 = druck("0,0"); await warte(80); const ab3 = druck("1,0"); await warte(500); assert.equal(spiele().length, n + 3); assert.ok(gruen("1,0") && gruen("0,0")); const [s1, s2, s3] = spiele().slice(-3).map((z) => Number(z.split(" ")[0])); assert.ok(Math.abs(s2 - s1 - (ab2 - ab1)) < 45 && Math.abs(s3 - s2 - (ab3 - ab2)) < 45, `Abstand ${s2 - s1} ${s3 - s2}`); console.log(`Abstand gedrückt ${ab2 - ab1} und ${ab3 - ab2} ms, gespielt ${s2 - s1} und ${s3 - s2} ms`); await warte(3000); assert.equal(rohr(v), AN); assert.equal(geoeffnet, 2, "einmal aus, einmal an");
    // Push-to-Talk bleibt Push-to-Talk
    nutzer.mode = "PUSH_TO_TALK"; v.setInputMode("PUSH_TO_TALK", { pttReleaseDelay: 20 }); await warte(300); druck("0,0"); await warte(600); assert.match(rohr(v), /^false false false false PUSH_TO_TALK/); await warte(2700); assert.match(rohr(v), /^true false true true PUSH_TO_TALK/); nutzer.mode = "VOICE_ACTIVITY"; v.setInputMode("VOICE_ACTIVITY", { vadThreshold: -60, pttReleaseDelay: 20 }); await warte(300); assert.equal(rohr(v), AN); console.log("Push-to-Talk: ok");
    // Einstellung während des Sounds geändert: danach gilt die neue
    druck("0,0"); await warte(500); nutzer.echo = false; await warte(2700); assert.equal(rohr(v), AN.replace("false true true", "false false true")); nutzer.echo = true; v.setEchoCancellation(true); await warte(300);
    // Stummgeschaltet: nichts anfassen
    geoeffnet = 0; nutzer.stumm = true; druck("0,0"); await warte(3000); assert.equal(geoeffnet, 0); nutzer.stumm = false; console.log("Stumm: ok");
    // Mikrofon ließ sich nicht öffnen: neuer Versuch, Sound kommt trotzdem
    process.once("unhandledRejection", () => {}); fehlschlag = true; n = spiele().length; druck("0,0"); await warte(1900); assert.equal(spiele().length, n + 1); await warte(5200); assert.ok(ton.stream, "Mikrofon ist wieder da"); assert.equal(rohr(v), AN); console.log("Mikrofon belegt: ok");
    // Aufgelegt, während ein Sound läuft, und Absturz des Soundboards
    druck("0,0"); await warte(500); gespraeche = []; await warte(2700); gespraeche = [v]; const v2 = verbindung(); await v2.input.audio.enable(); gespraeche = [v2]; druck("0,0"); await warte(500); assert.equal(rohr(v2), AUS); kind.kill(); await warte(600); assert.equal(rohr(v2), AN, "nach Absturz zurück"); console.log("Auflegen, Absturz: ok");
    assert.ok(!ev.some((e) => e.event === "logMessage" && /Geheim|Zwei/.test(e.payload.message))); enden.forEach((f) => f()); console.log("ALLES OK");
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { kind?.kill(); setTimeout(() => { fs.rmSync(ordner, { recursive: true, force: true }); process.exit(); }, 300); });
