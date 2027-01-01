process.env.STREAMDECK_PIPE = `\\\\.\\pipe\\streamdeck-test-${process.pid}`; // nie das echte Legcord
process.env.STREAMDECK_ZUSTAND ??= require("node:path").join(require("node:os").tmpdir(), "streamdeck-zustand-test-sprachnachricht"); // nicht das echte Haustier
// Prüft: (1) Ogg-Umpacker, (2) Befehle mit nachgebautem Discord, (3) beide Plugins zusammen über die echte Pipe.
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path"), http = require("node:http"), crypto = require("node:crypto");
const { spawn } = require("node:child_process"), assert = require("node:assert"), { pathToFileURL } = require("node:url");
// Aufruf: node sprachnachricht.js <Ordner sprachnachricht> <aufnahme.webm> <ausgabe.ogg> [1|2]. 1 = alles außer den Profilbildern im Stammkanal, 2 = nur diese. Laufen gleichzeitig.
const [quelle, webm, oggZiel, teil] = process.argv.slice(2);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

const webmDaten = fs.readFileSync(webm);
const welt = { kanal: { id: "1", type: 1 }, darf: true, ton: 0.5, posts: [], mikroVerzoegerung: 20, postFehler: false, spurenGestoppt: 0 };
class Rekorder extends EventTarget {
  state = "inactive"; start() { this.state = "recording"; }
  stop() { this.state = "inactive"; setTimeout(() => { const e = new Event("dataavailable"); e.data = new Blob([webmDaten]); this.dispatchEvent(e); this.dispatchEvent(new Event("stop")); }, 5); }
}
class Uploader { constructor(o, k) { this.o = o; this.k = k; this.h = {}; this.filename = "voice-message.ogg"; this.uploadedFilename = "x/voice-message.ogg"; } on(e, f) { this.h[e] = f; } upload() { setTimeout(() => this.h.complete(), 5); } }
const personen = {}; const proto = { customStatus: { text: "bleibt" } }; let statusFest = false; let sprach = null, tot = false; const leute = { "111111": { a: 1, b: 1 } }; const kanaele = { "111111": { id: "111111", type: 2, name: "🔊│𝖲𝗍𝖺𝗆𝗆 <1>" }, "222222": { id: "222222", type: 1, name: "DM" } };
const fenster = { Vencord: { Webpack: { findByProps: () => ({ toggleSelfMute() {}, toggleSelfDeaf() {}, selectVoiceChannel: (id) => { if (tot) return; setTimeout(() => { if (sprach) delete leute[sprach]?.ich; sprach = id; if (id) (leute[id] ??= {}).ich = 1; }, 150); } }), Common: { RelationshipStore: { getFriendIDs: () => [] }, UserStore: { getCurrentUser: () => ({ id: "5" }), getUser: (id) => personen[id] ?? null }, PresenceStore: { getStatus: () => "online" }, IconUtils: { getUserAvatarURL: (p) => (p.avatar ? `https://cdn.discordapp.com/${p.avatar}.webp?size=64` : "https://cdn.discordapp.com/embed/avatars/0.png?size=128") },
  UserSettingsActionCreators: { PreloadedUserSettingsActionCreators: { getCurrentValue: () => ({ status: proto }), updateAsync: async (n, f) => { assert.equal(n, "status"); if (!statusFest) f(proto); } } }, VoiceStateStore: { getVoiceStatesForChannel: (id) => leute[id] },
  SelectedChannelStore: { getChannelId: () => welt.kanal?.id, getVoiceChannelId: () => sprach }, ChannelStore: { getChannel: (id) => kanaele[id] ?? welt.kanal },
  PermissionsBits: { SEND_MESSAGES: 1n, SEND_VOICE_MESSAGES: 2n, SEND_MESSAGES_IN_THREADS: 4n, CONNECT: 8n }, PermissionStore: { can: () => welt.darf },
  MediaEngineStore: { isSelfMute: () => false, isSelfDeaf: () => false, getInputDeviceId: () => "default", getMediaEngine() {}, getNoiseCancellation() {}, getNoiseSuppression() {}, getEchoCancellation() {}, getAutomaticGainControl() {}, getMode() {}, getModeOptions() {} }, CloudUploader: Uploader,
  RestAPI: { post: async (p) => { if (welt.postFehler) throw { status: 403, body: { message: "Cannot send" } }; welt.posts.push(p); } },
  Constants: { Endpoints: { MESSAGES: (i) => `/channels/${i}/messages` } }, SnowflakeUtils: { fromTimestamp: String },
  PendingReplyStore: { getPendingReply: () => null }, MessageActions: { getSendMessageOptionsForReply: () => ({}) }, FluxDispatcher: { dispatch() {} },
} } } };
const ctx = vm.createContext({ window: fenster, navigator: { mediaDevices: { getUserMedia: async () => { await warte(welt.mikroVerzoegerung); return { getTracks: () => [{ stop: () => welt.spurenGestoppt++ }] }; } } },
  MediaRecorder: Rekorder, AudioContext: class { async decodeAudioData() { return { duration: 3, getChannelData: () => new Float32Array(144000).fill(welt.ton) }; } close() {} },
  Blob, File, TextEncoder, performance, setTimeout, clearTimeout, btoa, URL, console });
const seite = fs.readFileSync(path.join(quelle, "legcord/seite.js"), "utf8");
vm.runInContext(seite, ctx);
const sd = fenster.__sdSprachnachricht;

(async () => {
  if (teil !== "2") {
  fs.writeFileSync(oggZiel, Buffer.from(await sd._test.webmZuOgg(new Uint8Array(webmDaten)).arrayBuffer()));
  assert.equal((await sd.pruefen()).code, "bereit");
  const druck = async (ms) => { const s = await sd.start(); await warte(ms); return [s, await sd.stop()]; };
  assert.equal((await druck(100))[1].code, "zu-kurz"); assert.equal(welt.posts.length, 0);
  assert.equal((await druck(1100))[1].code, "gesendet"); assert.equal(welt.posts.length, 1);
  assert.equal(welt.posts[0].body.flags, 8192); assert.equal(Buffer.from(welt.posts[0].body.attachments[0].waveform, "base64").length, 32);
  // Chatwechsel während der Aufnahme: geht an den Chat vom Tastendruck
  await sd.start(); welt.kanal = { id: "2", type: 1 }; await warte(1050); await sd.stop(); assert.equal(welt.posts[1].body.channel_id, "1");
  // Loslassen, bevor das Mikro bereit ist
  welt.mikroVerzoegerung = 300; const s = sd.start(); const e = await sd.stop(); await s; assert.equal(e.code, "zu-kurz"); welt.mikroVerzoegerung = 20;
  await sd.start(); await sd.abbruch(); assert.equal((await sd.stop()).code, "nichts");
  welt.ton = 0; assert.equal((await druck(1050))[1].code, "kein-ton"); welt.ton = 0.5;
  welt.kanal = { id: "3", type: 0, guild_id: "9" }; welt.darf = false; assert.equal((await sd.start()).code, "kein-recht"); welt.darf = true;
  welt.kanal = { id: "3", type: 15, guild_id: "9" }; assert.equal((await sd.start()).code, "kein-chat");
  welt.kanal = undefined; assert.equal((await sd.start()).code, "kein-chat"); welt.kanal = { id: "1", type: 1 };
  welt.postFehler = true; const pf = (await druck(1050))[1]; assert.deepEqual([pf.ok, pf.text], [false, "Cannot send"]); welt.postFehler = false;
  assert.equal(welt.posts.length, 2); console.log("Seite: ok"); }

  // Ende zu Ende: nachgebaute Stream-Deck-Software (WebSocket) -> plugin.js -> Pipe -> main.mjs -> seite.js
  const ereignisse = []; let sende;
  const srv = http.createServer(); srv.on("upgrade", (req, so) => {
    so.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    sende = (o) => { const d = Buffer.from(JSON.stringify(o)); so.write(Buffer.concat([d.length < 126 ? Buffer.from([0x81, d.length]) : Buffer.from([0x81, 126, d.length >> 8, d.length & 255]), d])); };
    let b = Buffer.alloc(0); so.on("error", () => {}); so.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } else if (l === 127) { l = Number(b.readBigUInt64BE(2)); o = 10; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ereignisse.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } });
  }); await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const pdir = path.join(quelle, "local.sprachnachricht.sdPlugin");
  const kind = spawn(process.execPath, [path.join(pdir, "plugin.js"), "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit" });
  const bildname = (e) => { for (const f of fs.readdirSync(path.join(pdir, "bilder"))) if (e.payload?.image?.endsWith(fs.readFileSync(path.join(pdir, "bilder", f)).toString("base64"))) return f.replace(".png", ""); };
  const kurz = () => ereignisse.splice(0).map((e) => e.event === "setImage" ? bildname(e) : e.event);
  await warte(500); assert.deepEqual(kurz(), ["registerPlugin"]);
  const taste = (event) => sende({ event, context: "K" });
  if (teil !== "2") { taste("keyDown"); await warte(200); taste("keyUp"); await warte(200); console.log("ohne Legcord:", kurz().join(" > ")); }
  const cleanups = []; const { activate } = await import(pathToFileURL(path.join(quelle, "legcord/main.mjs")).href);
  activate({ electron: { BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { getURL: () => "https://discord.com/channels/@me/1", executeJavaScript: (c) => vm.runInContext(c, ctx) } }] } }, logger: console, onCleanup: (f) => cleanups.push(f) });
  await warte(200); const n = welt.posts.length;
  if (teil !== "2") { taste("keyDown"); await warte(1400); taste("keyUp"); await warte(400); console.log("normal:", kurz().join(" > ")); assert.equal(welt.posts.length, n + 1);
  taste("keyDown"); await warte(100); taste("keyUp"); await warte(300); console.log("kurz getippt:", kurz().join(" > ")); assert.equal(welt.posts.length, n + 1);
  taste("keyDown"); await warte(1300); taste("willDisappear"); await warte(300); console.log("Seite gewechselt:", kurz().join(" > ")); assert.equal(welt.posts.length, n + 1); }
  // Stammkanal
  const svgs = [], gesichter = () => svgs.at(-1).split("evenodd").length - 1; const bildtext = () => { const e = ereignisse.filter((x) => x.event === "setImage" && x.context === "S").at(-1); svgs.push(decodeURIComponent(e.payload.image).replace(/^data:.*?,/, "")); return [...decodeURIComponent(e.payload.image).matchAll(/<text[^>]*>([^<]*)/g)].map((m) => m[1]).concat(gesichter() ? `${gesichter()} Bilder ${svgs.at(-1).includes("#2B8A3E") ? "grün" : "blau"}` : []).join(" | "); };
  const st = (event, payload) => sende({ event, context: "S", action: "local.sprachnachricht.stammkanal", payload }), tipp = async (ms, danach) => { st("keyDown"); await warte(ms); st("keyUp"); await warte(danach); };
  if (teil !== "2") { st("willAppear", { settings: {} }); await warte(200); assert.equal(bildtext(), "Stammkanal | lange halten");
  await tipp(1400, 200); assert.equal(bildtext(), "Erst in den | Kanal gehen"); sprach = "222222"; await tipp(1400, 200); assert.equal(bildtext(), "Erst in den | Kanal gehen");
  sprach = "111111"; leute["111111"].ich = 1; await warte(2600); await tipp(1400, 200); assert.deepEqual(ereignisse.filter((e) => e.event === "setSettings").at(-1).payload.kanal, "111111"); assert.equal(bildtext(), "Stamm 1 | 3 Bilder grün"); assert.equal(sprach, "111111");
  await tipp(100, 600); assert.equal(sprach, null); assert.equal(bildtext(), "Stamm 1 | 2 Bilder blau"); await tipp(100, 600); assert.equal(sprach, "111111"); assert.equal(bildtext(), "Stamm 1 | 3 Bilder grün");
  await tipp(100, 600); leute["111111"] = {}; await warte(2300); assert.equal(bildtext(), "Stamm 1 | leer"); } else st("willAppear", { settings: { kanal: "111111", name: "x" } });
  // Profilbilder: echte Standardbilder von Discord, eine unbekannte Person, ein kaputtes Bild, viele Leute
  if (teil !== "1") { const kennung = (i) => String((BigInt(i) << 22n) + 700000000000000000n), voll = async (n) => { leute["111111"] = Object.fromEntries(Array.from({ length: n }, (_, i) => [kennung(i), 1])); await warte(2600); return bildtext(); }, fotos = () => svgs.at(-1).split("<image").length - 1;
  for (let i = 0; i < 150; i++) personen[kennung(i)] = { discriminator: i === 1 ? "0007" : "0", avatar: i === 2 ? "embed/avatars/3" : null };
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) { assert.equal(await voll(n), `Stamm 1 | ${n} Bilder blau`); assert.equal(fotos(), n); }
  assert.equal(await voll(9), "Stamm 1 | +2 | 7 Bilder blau"); assert.equal(await voll(120), "Stamm 1 | +113 | 7 Bilder blau"); assert.equal(fotos(), 7);
  delete personen[kennung(0)]; personen[kennung(1)].avatar = "avatars/1/kaputt"; assert.equal(await voll(3), "Stamm 1 | 3 Bilder blau"); assert.equal(fotos(), 1);
  const klagen = () => ereignisse.filter((e) => e.event === "logMessage" && e.payload.message.startsWith("Bild im Stammkanal")).map((e) => e.payload.message); await warte(4200); assert.equal(klagen().length, 1, "nicht dauernd neu versuchen"); assert.doesNotMatch(klagen()[0], /kaputt|https?:|avatars/i);
  // Alte Fassung in Legcord meldet keine Bilder: dann die Anzahl
  const neuesSd = fenster.__sdSprachnachricht; fenster.__sdSprachnachricht = { ...neuesSd, kanalStatus: async (id) => ({ ...(await neuesSd.kanalStatus(id)), gesichter: undefined }) }; await warte(2300); assert.equal(bildtext(), "Stamm 1 | 3 drin"); fenster.__sdSprachnachricht = neuesSd;
  leute["111111"] = {}; await warte(2300); assert.equal(bildtext(), "Stamm 1 | leer"); console.log("Profilbilder: ok"); }
  welt.darf = false; await tipp(100, 400); assert.equal(bildtext(), "Kein Recht | beizutreten"); assert.equal(sprach, null); welt.darf = true;
  st("willDisappear"); st("willAppear", { settings: { kanal: "999999\");alert(1);(\"", name: "Weg" } }); welt.kanal = undefined; await warte(400); assert.equal(bildtext(), "Weg | nicht da"); welt.kanal = { id: "1", type: 1 }; st("willDisappear"); await warte(100); ereignisse.length = 0; fs.writeFileSync(oggZiel + ".html", `<meta charset="utf-8"><body style="margin:0;display:flex;flex-wrap:wrap;gap:8px;background:#111">${[...new Set(svgs)].join("")}</body>`); console.log("Stammkanal: ok");
  if (teil === "2") { kind.kill(); console.log("ALLES OK"); process.exit(0); }
  // Eigener Status
  const ich = (event) => sende({ event, context: "I", action: "local.sprachnachricht.ich" }), ichBild = () => decodeURIComponent(ereignisse.filter((x) => x.event === "setImage" && x.context === "I").at(-1).payload.image).replace(/^data:.*?,/, ""), bilder = [];
  ich("willAppear"); await warte(2500); assert.match(ichBild(), /<image/); assert.match(ichBild(), /#23A55A/); bilder.push(ichBild());
  ich("keyDown"); await warte(100); ich("keyUp"); await warte(300); assert.equal(proto.status.value, "idle"); assert.match(ichBild(), /#F0B232/); bilder.push(ichBild());
  ich("keyDown"); await warte(1100); ich("keyUp"); await warte(300); assert.equal(proto.status.value, "invisible"); assert.match(ichBild(), /#80848E/); bilder.push(ichBild());
  ich("keyDown"); await warte(1100); ich("keyUp"); await warte(300); assert.equal(proto.status.value, "online"); assert.equal(proto.customStatus.text, "bleibt");
  statusFest = true; ich("keyDown"); ich("keyUp"); await warte(2500); assert.match(ichBild(), /Hat nicht/); bilder.push(ichBild()); statusFest = false; ich("willDisappear"); await warte(100);
  ich("keyDown"); ich("keyUp"); await warte(200); assert.equal(proto.status.value, "online"); ereignisse.length = 0; fs.writeFileSync(oggZiel + ".status.html", `<meta charset="utf-8"><body style="margin:0;display:flex;gap:8px;background:#000">${bilder.join("")}</body>`); console.log("Status: ok");
  taste("keyDown"); await warte(1300); kind.kill(); await warte(300); assert.equal((await sd.stop()).code, "nichts"); assert.equal(welt.posts.length, n + 1); console.log("Absturz beim Halten: verworfen");
  cleanups.forEach((f) => f()); srv.close(); srv.closeAllConnections(); console.log("ALLES OK"); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
