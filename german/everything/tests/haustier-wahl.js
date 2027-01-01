// Zeigen die kleine Haustier-Taste (Seite 1) und das große Bild (Seite 4) immer dasselbe Tier, egal wo gewechselt wird?
// Aufruf: node haustier-wahl.js <Ordner dateien>. Haustier- und Medien-Plugin laufen echt und zugleich, der Rest ist nachgebaut. Rund 15 s.
process.env.STREAMDECK_AUFTRITT = "aus";
const fs = require("node:fs"), http = require("node:http"), crypto = require("node:crypto"), assert = require("node:assert"), path = require("node:path"), os = require("node:os");
const { spawn } = require("node:child_process");
// Nachgebauter Medienhelfer: nichts läuft
if (process.argv[2] === "--helfer") { process.stdin.resume().on("end", () => process.exit(0)); return; }

const dateien = process.argv[2], ordner = fs.mkdtempSync(path.join(os.tmpdir(), "haustier-wahl-")), datei = path.join(ordner, "haustierwahl.json");
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const { TIERE } = require(path.join(dateien, "haustier", "local.haustier.sdPlugin", "zeichnung.js"));
const ANZAHL = TIERE.length;
const wahl = () => JSON.parse(fs.readFileSync(datei, "utf8"));
const plugins = {}; // uuid -> { kind, socket, ereignisse }

const srv = http.createServer().on("upgrade", (q, s) => {
    s.on("error", () => {});
    s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    let rest = Buffer.alloc(0), teile = [], wer = null;
    s.on("data", (d) => {
        rest = Buffer.concat([rest, d]);
        while (rest.length >= 2) {
            let l = rest[1] & 127, o = 2;
            if (l === 126) { if (rest.length < 4) return; l = rest.readUInt16BE(2); o = 4; } else if (l === 127) { if (rest.length < 10) return; l = Number(rest.readBigUInt64BE(2)); o = 10; }
            if (rest.length < o + 4 + l) return;
            const maske = rest.subarray(o, o + 4), daten = Buffer.from(rest.subarray(o + 4, o + 4 + l)), ende = rest[0] & 128, art = rest[0] & 15;
            rest = rest.subarray(o + 4 + l);
            if (art > 2) continue;
            for (let i = 0; i < daten.length; i++) daten[i] ^= maske[i & 3];
            teile.push(daten);
            if (!ende) continue;
            const x = JSON.parse(Buffer.concat(teile).toString("utf8")); teile = [];
            if (x.event === "registerPlugin") { wer = plugins[x.uuid]; wer.socket = s; } else wer?.ereignisse.push(x);
        }
    });
});
function sende(wer, x) {
    const b = Buffer.from(JSON.stringify(x)), k = b.length < 126 ? Buffer.from([129, b.length]) : Buffer.from([129, 126, b.length >> 8, b.length & 255]);
    plugins[wer].socket.write(Buffer.concat([k, b]));
}
async function starte(wer) {
    const p = (plugins[wer] = { ereignisse: [] });
    p.kind = spawn(process.execPath, [path.join(dateien, wer, `local.${wer}.sdPlugin`, "plugin.js"), "-port", srv.address().port, "-pluginUUID", wer, "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit", env: { ...process.env, STREAMDECK_TIERE: "gibt-es-nicht", STREAMDECK_ZUSTAND: ordner, STREAMDECK_MEDIEN: `${process.execPath}||${__filename}||--helfer`, STREAMDECK_STUNDE: "12", STREAMDECK_TAG: "06-15" } });
    for (let i = 0; !p.socket; i++) { assert.ok(i < 100, `${wer} meldet sich nicht`); await warte(50); }
}
async function beende(wer) { const { kind } = plugins[wer]; const weg = new Promise((r) => kind.on("exit", r)); kind.kill(); await weg; }

// Seite 1 mit der kleinen Taste, Seite 4 mit der Kachel oben links und einer zweiten
let gespeichert = { fell: 3 }; // was das Profil über die kleine Taste weiß
const klein = (event) => sende("haustier", { event, context: "K", action: "local.haustier.katze", payload: { settings: gespeichert, coordinates: { column: 2, row: 0 } } });
const gross = (event, i = 0) => sende("medien", { event, context: `G${i}`, action: "local.medien.kachel", device: "D", payload: { settings: i ? {} : { ansicht: true }, coordinates: { column: i, row: 0 } } });
async function seite1() { gross("willDisappear", 0); gross("willDisappear", 1); klein("willAppear"); await warte(500); merken(); }
async function seite4() { klein("willDisappear"); gross("willAppear", 0); gross("willAppear", 1); await warte(500); }
const merken = () => { const s = plugins.haustier.ereignisse.filter((e) => e.event === "setSettings").at(-1); if (s) gespeichert = s.payload; };
const halten = async () => { klein("keyDown"); await warte(1000); klein("keyUp"); await warte(150); merken(); };
const druck = async () => { gross("keyDown"); gross("keyUp"); await warte(150); };
const grosstier = () => JSON.parse(fs.readFileSync(path.join(ordner, "grosstier.json"), "utf8")).wert;
// Beim Seitenwechsel kann das "nein" der kleinen Taste nach dem "ja" der Cover-Seite ankommen. Das Medien-Plugin berichtigt es binnen 1 s, danach muss es stimmen und so bleiben.
async function dasTierIstDa() {
    const ab = Date.now();
    while (grosstier() !== "ja" && Date.now() - ab < 1500) await warte(20);
    if (Date.now() - ab > 20) console.log(`   (berichtigt nach ${Date.now() - ab} ms)`);
    assert.equal(grosstier(), "ja"); await warte(300); assert.equal(grosstier(), "ja");
}
const ok = (was) => console.log(was.padEnd(58), "ok");

(async () => {
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    await Promise.all([starte("haustier"), starte("medien")]);

    klein("willAppear"); await warte(500);
    assert.equal(fs.existsSync(datei), false); assert.equal(gespeichert.fell, 3); ok("Noch nie gewählt: die kleine Taste behält ihr Tier");

    await halten(); assert.equal(gespeichert.fell, 4); assert.deepEqual([wahl().fell, wahl().cover], [4, false]);
    await seite4(); await dasTierIstDa(); assert.equal(wahl().fell, 4); ok("Klein auf Pikachu gewechselt: groß ist Pikachu da");

    await druck(); assert.deepEqual([wahl().fell, wahl().cover], [5, false]);
    await seite1(); assert.equal(gespeichert.fell, 5); ok("Groß gewechselt: klein zieht mit, auch im Profil");

    // Einmal ganz herum: jedes Tier kommt auch klein an
    await seite4();
    for (let n = 6; n < ANZAHL; n++) { await druck(); assert.equal(wahl().fell, n); await seite1(); assert.equal(gespeichert.fell, n); await seite4(); }
    ok("Alle weiteren Tiere kommen klein an");

    await druck(); assert.deepEqual([wahl().fell, wahl().cover], [ANZAHL - 1, true]); assert.equal(grosstier(), "nein");
    await seite1(); assert.equal(gespeichert.fell, ANZAHL - 1); await seite4(); assert.equal(grosstier(), "nein"); ok("Nur Cover: klein behält sein Tier, groß bleibt beim Cover");

    await seite1(); await halten(); assert.equal(gespeichert.fell, 0); await seite4(); await dasTierIstDa(); assert.equal(wahl().fell, 0); ok("Beim Cover klein gewechselt: groß zeigt das neue Tier");

    await Promise.all([beende("haustier"), beende("medien")]); await Promise.all([starte("haustier"), starte("medien")]);
    gross("willAppear", 0); gross("willAppear", 1); await warte(500); await dasTierIstDa(); await druck(); assert.equal(wahl().fell, 1); await seite1(); assert.equal(gespeichert.fell, 1); ok("Nach einem Neustart gilt die letzte Wahl weiter");

    for (const unsinn of ["", "{", '{"fell":"x"}', '{"fell":-1}', '{"fell":99}', "null"]) {
        fs.writeFileSync(datei, unsinn); await seite4(); await seite1(); assert.equal(gespeichert.fell, 1, unsinn);
    }
    assert.ok(Object.values(plugins).every((p) => p.kind.exitCode === null)); ok("Kaputte Datei: nichts ändert sich, nichts stürzt ab");
    console.log("ALLES OK");
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { for (const p of Object.values(plugins)) p.kind?.kill(); setTimeout(() => { fs.rmSync(ordner, { recursive: true, force: true }); process.exit(); }, 500); });
