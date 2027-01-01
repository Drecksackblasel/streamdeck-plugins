// Taste "Freunde online" mit nachgebautem Discord, über die echte Pipe. Aufruf: node freunde.js <Ordner sprachnachricht> <ausgabe.html> [1|2]. 1 = alles außer vielen Freunden, 2 = nur viele Freunde. Laufen gleichzeitig.
process.env.STREAMDECK_PIPE = `\\\\.\\pipe\\streamdeck-test-freunde-${process.pid}`; // nie das echte Legcord
const zustand = (process.env.STREAMDECK_ZUSTAND = require("node:fs").mkdtempSync(`${require("node:os").tmpdir()}/freunde-zustand-`)); // nicht das echte Haustier
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path"), http = require("node:http"), crypto = require("node:crypto"), assert = require("node:assert");
const { spawn } = require("node:child_process"), { pathToFileURL } = require("node:url");
const [, , quelle, ausgabe, teil] = process.argv, warte = (ms) => new Promise((r) => setTimeout(r, ms));
let freunde = [], angemeldet = true, sprache = { kanal: null, stumm: false, taub: false };
const gemeldet = (n) => JSON.parse(fs.readFileSync(path.join(zustand, `${n}.json`), "utf8")).wert;
const kennung = (i) => String((BigInt(i + 1) << 22n) + 5n);
const setze = (...liste) => (freunde = liste.map(([status, globalName, username = "nutzer", nick], i) => ({ id: kennung(i), status, nick, person: { globalName, username } })));
const finde = (id) => freunde.find((f) => f.id === id);
const fenster = { Vencord: { Webpack: { findByProps: () => ({ toggleSelfMute: () => (sprache.stumm = !sprache.stumm), toggleSelfDeaf: () => (sprache.taub = !sprache.taub) }), Common: { SelectedChannelStore: { getChannelId() {}, getVoiceChannelId: () => sprache.kanal }, MediaEngineStore: { isSelfMute: () => sprache.stumm, isSelfDeaf: () => sprache.taub }, RelationshipStore: { getFriendIDs: () => freunde.map((f) => f.id), getNickname: (id) => finde(id)?.nick }, PresenceStore: { getStatus: (id) => finde(id)?.status }, UserStore: { getCurrentUser: () => (angemeldet ? { id: "5" } : null), getUser: (id) => finde(id)?.person } } } } };
const ctx = vm.createContext({ window: fenster, setTimeout, clearTimeout, URL, console, TextEncoder });
const ev = []; let sende;
const srv = http.createServer().on("upgrade", (q, s) => {
    s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    sende = (o) => { const d = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([d.length < 126 ? Buffer.from([0x81, d.length]) : Buffer.from([0x81, 126, d.length >> 8, d.length & 255]), d])); };
    let b = Buffer.alloc(0); s.on("error", () => {});
    s.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } else if (l === 127) { l = Number(b.readBigUInt64BE(2)); o = 10; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ev.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } });
});
const svg = () => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === "F").at(-1).payload.image).replace(/^data:.*?,/, ""), text = () => [...svg().matchAll(/<text[^>]*>([^<]*)/g)].map((m) => m[1]).join(" | ");
const taste = (event) => sende({ event, context: "F", action: "local.sprachnachricht.freunde" }), druck = async () => { taste("keyDown"); taste("keyUp"); await warte(150); };
(async () => {
    await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const bilder = [], pruefe = (soll) => { assert.equal(text(), soll); assert.ok(!svg().includes("undefined") && !svg().includes("NaN")); bilder.push(svg()); };
    const kind = spawn(process.execPath, [path.join(quelle, "local.sprachnachricht.sdPlugin/plugin.js"), "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit" });
    await warte(500); taste("willAppear"); await warte(300); pruefe("Legcord | ist aus"); assert.ok(svg().includes("#36373D"));
    // Ohne Legcord: alles im selben Grau, das eigene Profilbild offline. Danach wieder normal.
    const ANDERE = ["halten", "stammkanal", "ich", "mikro", "taub"], bildVon = (art) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === art).at(-1).payload.image).replace(/^data:.*?,/, "");
    for (const art of ANDERE) sende({ event: "willAppear", context: art, action: `local.sprachnachricht.${art}`, payload: { settings: { kanal: "123456", name: "Stamm" } } });
    await warte(500); for (const art of ANDERE) { assert.ok(bildVon(art).includes(art === "ich" ? "#80848E" : "#36373D"), `${art} grau`); bilder.push(bildVon(art)); } assert.ok(bildVon("stammkanal").includes("Legcord aus"));
    const cleanups = [], { activate } = await import(pathToFileURL(path.join(quelle, "legcord/main.mjs")).href);
    let alt = false; const meldungen = [], logger = { warn: (...a) => meldungen.push(a), error: console.error };
    activate({ electron: { BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { getURL: () => "https://discord.com/channels/@me", executeJavaScript: async (c) => (alt ? { ok: false, code: "fehler", text: "Unbekannter Befehl" } : vm.runInContext(c, ctx)) } }] } }, logger, onCleanup: (f) => cleanups.push(f) });
    await warte(2300); assert.ok(!bildVon("halten").includes("#36373D"), "Sprachnotiz wieder normal"); for (const art of ANDERE) sende({ event: "willDisappear", context: art, action: `local.sprachnachricht.${art}` });
    if (teil !== "2") { await warte(200); pruefe("Keiner online"); await druck(); assert.equal(text(), "Keiner online");
    setze(["offline", "Weg"], ["invisible", "Unsichtbar"], [undefined, "Unbekannt"], ["dnd", "Zoe"], ["idle", "✨", "stern"], ["online", "Ben <1>", "b", "Benni & Co"], ["streaming", "Anna"], ["online", "Ein sehr langer Name"]);
    await warte(2300); pruefe("5 online"); assert.ok(Date.now() - Number(gemeldet("freund")) < 5000, "Besuch"); const besuch = gemeldet("freund"); assert.equal(gemeldet("discord"), "ruhig");
    sprache = { kanal: "7", stumm: true, taub: false }; await warte(2300); assert.equal(gemeldet("discord"), "kanal stumm"); assert.equal(gemeldet("freund"), besuch, "niemand Neues"); sprache = { kanal: null, stumm: false, taub: false };
    for (const f of ["#23A55A", "#F0B232", "#F23F43"]) assert.ok(svg().includes(f), f);
    await druck(); pruefe("Anna | Benni &#38; Co | Ein sehr lang… | stern"); await druck(); pruefe("Zoe"); await druck(); assert.equal(text(), "5 online");
    // Zurück zu den Figuren, wenn die gezeigte Seite leer wird
    await druck(); await druck(); assert.equal(text(), "Zoe"); setze(["online", "A"]); await warte(2300); pruefe("1 online"); }
    if (teil !== "1") { for (const n of [2, 3, 4, 6, 9, 12, 17, 24, 31]) { setze(...Array.from({ length: n }, (_, i) => [["online", "online", "idle", "dnd"][i % 4], `N${i}`])); await warte(2300); pruefe(`${n} online`); }
    const vorher = ev.length; await warte(2000); const rate = (ev.length - vorher) / 2; assert.ok(rate <= 2.5, `Bilder je Sekunde ${rate}`);
    await druck(); assert.match(text(), /^N/); await warte(10800); assert.equal(text(), "31 online"); }
    // Mikro und Alles stumm: Strich nur, solange stumm
    if (teil !== "2") { const schalt = (art, event) => sende({ event, context: art, action: `local.sprachnachricht.${art}` }), strich = (art) => { const x = decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === art).at(-1).payload.image).replace(/^data:.*?,/, ""); bilder.push(x); return x.includes("#FF4D4D"); };
    for (const art of ["mikro", "taub"]) schalt(art, "willAppear"); await warte(300); assert.deepEqual([strich("mikro"), strich("taub")], [false, false]);
    for (const [art, soll] of [["mikro", [true, false]], ["mikro", [false, false]], ["taub", [true, true]], ["taub", [false, false]]]) { schalt(art, "keyDown"); schalt(art, "keyUp"); await warte(900); assert.deepEqual([strich("mikro"), strich("taub")], soll, art); }
    sprache.stumm = true; await warte(1200); assert.deepEqual([strich("mikro"), strich("taub")], [true, false], "in Discord selbst umgeschaltet"); sprache.stumm = false;
    for (const art of ["mikro", "taub"]) schalt(art, "willDisappear"); }
    angemeldet = false; await warte(2300); pruefe("Legcord | lädt noch"); angemeldet = true; alt = true; await warte(2300); pruefe("Legcord | neu starten");
    assert.ok(!ev.some((e) => e.event === "logMessage") && !JSON.stringify(meldungen).includes("Zoe"), "Namen im Protokoll");
    taste("willDisappear"); await warte(300); const n = ev.length; await warte(1500); assert.equal(ev.length, n);
    assert.ok(!fs.readdirSync(zustand).filter((d) => d.endsWith(".json")).some((d) => /Zoe|stern|Anna/.test(fs.readFileSync(path.join(zustand, d), "utf8"))), "Namen in Zustandsdatei"); fs.rmSync(zustand, { recursive: true });
    kind.kill(); cleanups.forEach((f) => f()); fs.writeFileSync(ausgabe, `<meta charset="utf-8"><body style="margin:0;display:flex;flex-wrap:wrap;gap:8px;background:#000">${bilder.join("")}</body>`); console.log("ALLES OK"); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
