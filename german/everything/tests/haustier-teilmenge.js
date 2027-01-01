// Läuft das Haustier auch, wenn nur ein Teil der Bildpakete da ist? Wer keine Bilder hat, wird übersprungen, klein (Seite 1) und groß (Seite 4).
// Aufruf: node haustier-teilmenge.js <Ordner dateien>. Haustier- und Medien-Plugin laufen echt, aber als Kopie ohne Bilder im Temp-Ordner, mit winzigen nachgebauten Paketen. Rund 40 s.
const fs = require("node:fs"), http = require("node:http"), crypto = require("node:crypto"), assert = require("node:assert"), path = require("node:path"), os = require("node:os");
const { spawn } = require("node:child_process");
// Nachgebauter Medienhelfer: nichts läuft
if (process.argv[2] === "--helfer") { if (process.argv[3] === "spielt") console.log(JSON.stringify({ typ: "stand", id: 1, app: "Spotify.exe", titel: "T", interpret: "I", spielt: true, pos: 0, dauer: 100000, zeit: Date.now(), rate: 1, bild: "" })); process.stdin.resume().on("end", () => process.exit(0)); return; }

const dateien = path.resolve(process.argv[2]), temp = fs.mkdtempSync(path.join(os.tmpdir(), "haustier-teilmenge-"));
const TIERE = ["pinguin", "mimigma", "panflam", "evoli", "pikachu", "mampfaxo"], FIGUREN = ["miu", "yoru", "ai", "suisei", "lucia", "nagi"], ALLE = [...TIERE, ...FIGUREN], nr = (name) => ALLE.indexOf(name);
const FELD = Array.from({ length: 15 }, (_, i) => `${i % 5},${Math.floor(i / 5)}`);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const UMGEBUNG = Object.fromEntries(Object.entries(process.env).filter(([n]) => !n.startsWith("STREAMDECK_"))); // nichts vom echten Rechner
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

// Nur der Code, ohne die Bildpakete
function codeKopieren(ziel) {
    for (const [wer, unter] of [["haustier", ""], ["haustier", "tiere"], ["medien", ""]]) {
        const von = path.join(dateien, wer, `local.${wer}.sdPlugin`, unter), nach = path.join(ziel, wer, `local.${wer}.sdPlugin`, unter);
        fs.mkdirSync(nach, { recursive: true });
        for (const d of fs.readdirSync(von)) if (d.endsWith(".js")) fs.copyFileSync(path.join(von, d), path.join(nach, d));
    }
}
// Ein Paket je Ansicht. Statt Bildern steht darin, wem sie gehören und woher sie kommen
const marke = (name, ort, ansicht) => Buffer.from(`${name.padEnd(9)}${ort.padEnd(9)}${ansicht.padEnd(6)}`).toString("base64"); // 24 Zeichen, geht ohne Rest auf
function pakete(ordner, name, ort, ansichten = ["klein", "gross"]) {
    const ziel = path.join(ordner, name); fs.mkdirSync(ziel, { recursive: true });
    for (const a of ansichten) fs.writeFileSync(path.join(ziel, `sommer-ruhe-${a}.json`), JSON.stringify({ bilder: 1, grund: [Array.from({ length: a === "klein" ? 1 : 15 }, (_, i) => marke(name, ort, a === "klein" ? a : a + i.toString(16)))], lagen: {} }));
}

let zahl = 0;
// innen, aussen = Namen mit Paketen. auswahl, wahl = Inhalt der Datei (Text oder Daten). fell = Einstellung der kleinen Taste. alt = Haustier-Plugin ohne die neue Funktion
async function rechner({ innen = [], aussen = [], auswahl, wahl, fell, env = {}, alt = false, nur, info = {}, vorbereiten }) {
    const k = ++zahl, ordner = path.join(temp, String(k)), zustand = path.join(ordner, "zustand"), draussen = path.join(ordner, "tiere"), datei = path.join(zustand, "haustierwahl.json");
    codeKopieren(ordner); fs.mkdirSync(zustand); fs.mkdirSync(draussen);
    const plugin = path.join(ordner, "haustier", "local.haustier.sdPlugin"), text = (x) => (typeof x === "string" ? x : JSON.stringify(x));
    for (const n of innen) pakete(path.join(plugin, "tiere"), n, "innen");
    for (const n of aussen) pakete(draussen, n, "aussen");
    if (auswahl !== undefined) fs.writeFileSync(path.join(draussen, "auswahl.json"), text(auswahl));
    if (wahl !== undefined) fs.writeFileSync(datei, text(wahl));
    if (alt) fs.appendFileSync(path.join(plugin, "zeichnung.js"), "\ndelete module.exports.vorhandenes;\n");
    vorbereiten?.({ ordner, plugin, draussen });

    const wer = nur ? [nur] : alt ? ["medien"] : ["haustier", "medien"], id = (w) => `${w}${k}`;
    for (const w of wer) {
        const p = (plugins[id(w)] = { ereignisse: [] });
        p.kind = spawn(process.execPath, [path.join(ordner, w, `local.${w}.sdPlugin`, "plugin.js"), "-port", srv.address().port, "-pluginUUID", id(w), "-registerEvent", "registerPlugin", "-info", JSON.stringify(info)], { stdio: "inherit", env: { ...UMGEBUNG, STREAMDECK_AUFTRITT: "aus", STREAMDECK_STUNDE: "12", STREAMDECK_TAG: "06-15", STREAMDECK_ZUSTAND: zustand, STREAMDECK_TIERE: draussen, STREAMDECK_MEDIEN: `${process.execPath}||${__filename}||--helfer`, ...env } });
    }
    for (const w of wer) for (let i = 0; !plugins[id(w)].socket; i++) { assert.ok(i < 200, `${id(w)} meldet sich nicht`); await warte(50); }

    const sende = (w, x) => { const b = Buffer.from(JSON.stringify(x)), kopf = b.length < 126 ? Buffer.from([129, b.length]) : Buffer.from([129, 126, b.length >> 8, b.length & 255]); plugins[id(w)].socket.write(Buffer.concat([kopf, b])); };
    const klein = (event) => sende("haustier", { event, context: "K", action: "local.haustier.katze", payload: { settings: fell === undefined ? {} : { fell }, coordinates: { column: 2, row: 0 } } });
    const gross = (event, i = 0) => sende("medien", { event, context: `G${i}`, action: "local.medien.kachel", device: "D", payload: { settings: i ? {} : { ansicht: true }, coordinates: { column: i, row: 0 } } });
    const svg = (w, context) => decodeURIComponent(plugins[id(w)].ereignisse.filter((e) => e.event === "setImage" && e.context === context).at(-1)?.payload.image ?? "");
    // Was ist zu sehen? "miu innen", "gepixelt" oder "cover"
    const sieht = (w) => {
        const s = svg(w, w === "haustier" ? "K" : "G0"), ansicht = w === "haustier" ? "klein" : "gross", d = /base64,([^"]*)/.exec(s)?.[1];
        if (!d) return s.includes("crispEdges") ? "gepixelt" : "cover";
        const t = Buffer.from(d, "base64").toString(); assert.equal(t.slice(18, 23), ansicht); return `${t.slice(0, 9).trim()} ${t.slice(9, 18).trim()}`;
    };
    // Taste "Großes Haustier": taste ist "Spalte,Zeile". teil = Nummer des Teilbilds, "gepixelt" oder "schwarz"
    const riese = (event, taste) => sende("haustier", { event, context: `R${taste}`, action: "local.haustier.gross", device: "D", payload: { settings: {}, coordinates: { column: +taste.split(",")[0], row: +taste.split(",")[1] } } });
    const teil = (taste) => { const s = svg("haustier", `R${taste}`), m = /base64,([^"]*)/.exec(s)?.[1]; if (!m) return s.includes("crispEdges") ? "gepixelt" : s.includes('fill="#000"') ? "schwarz" : "nichts"; const t = Buffer.from(m, "base64").toString(); return `${t.slice(0, 9).trim()} ${parseInt(t.slice(23), 16)}`; };
    const meldung = (name) => { try { return JSON.parse(fs.readFileSync(path.join(zustand, `${name}.json`), "utf8")); } catch { return {}; } };
    const gewaehlt = () => JSON.parse(fs.readFileSync(datei, "utf8"));
    const r = {
        datei, gewaehlt, sieht, gross, trennen: () => plugins[id("haustier")].socket.destroy(), riese, teil, meldung, zustand, klein, bild: (taste) => svg("haustier", `R${taste}`), pid: (w) => plugins[id(w)].kind.pid,
        eingestellt: () => plugins[id("haustier")].ereignisse.filter((e) => e.event === "setSettings").at(-1)?.payload.fell,
        seite1: async () => { if (!alt) { gross("willDisappear", 0); gross("willDisappear", 1); klein("willAppear"); await warte(500); } },
        seite4: async () => { if (!alt) klein("willDisappear"); gross("willAppear", 0); gross("willAppear", 1); await warte(500); },
        halten: async () => { klein("keyDown"); await warte(1100); klein("keyUp"); await warte(200); return ALLE[gewaehlt().fell]; },
        druck: async () => { gross("keyDown"); gross("keyUp"); await warte(300); const w = gewaehlt(); return w.cover ? "cover" : ALLE[w.fell]; },
        ansicht: async (n) => { sende("medien", { event: "didReceiveDeepLink", payload: { url: `/ansicht/${n}` } }); await warte(300); const w = gewaehlt(); return w.cover ? "cover" : ALLE[w.fell]; },
        ende: async () => { for (const w of wer) { const { kind } = plugins[id(w)]; assert.equal(kind.exitCode, null, `${w} ist abgestürzt`); const weg = new Promise((f) => kind.on("exit", f)); kind.kill(); await weg; } },
    };
    return r;
}

// Einmal ganz herum, klein ab dem ersten und groß ab dem Cover: genau diese Namen in dieser Reihenfolge, mit dem richtigen Bild. bilder = { name: ort }
async function herum(r, namen, bilder = {}) {
    const bild = (n) => (bilder[n] ? `${n} ${bilder[n]}` : "gepixelt");
    await r.seite1(); assert.equal(r.sieht("haustier"), bild(namen[0]), "klein am Anfang");
    for (const n of [...namen.slice(1), namen[0]]) { assert.equal(await r.halten(), n, "klein weiter"); assert.equal(r.eingestellt(), nr(n)); assert.equal(r.sieht("haustier"), bild(n), `klein ${n}`); }
    await r.seite4(); assert.equal(r.sieht("medien"), bild(namen[0]), "groß am Anfang");
    for (const n of [...namen.slice(1), "cover", namen[0]]) { assert.equal(await r.druck(), n, "groß weiter"); assert.equal(r.sieht("medien"), n === "cover" ? "cover" : bild(n), `groß ${n}`); }
}

const FAELLE = {
    "Keine Pakete: nur die sechs Tiere, gepixelt": async () => {
        const r = await rechner({}); await herum(r, TIERE);
        for (const [n, soll] of [[0, "cover"], [3, "panflam"], [7, "pinguin"], [12, "pinguin"]]) assert.equal(await r.ansicht(n), soll, `ansicht/${n}`);
        await r.ende();
    },
    "Nur Miu im Plugin": async () => { const r = await rechner({ innen: ["miu"] }); await herum(r, ["miu"], { miu: "innen" }); await r.ende(); },
    "Nur Miu im äußeren Ordner": async () => { const r = await rechner({ aussen: ["miu"] }); await herum(r, ["miu"], { miu: "aussen" }); await r.ende(); },
    "Yoru, Nagi und ein gemaltes Tier außen": async () => { const r = await rechner({ aussen: ["yoru", "nagi", "evoli"] }); await herum(r, ["evoli", "yoru", "nagi"], { yoru: "aussen", nagi: "aussen", evoli: "aussen" }); await r.ende(); },
    "Ordner im Plugin geht vor, STREAMDECK_<FIGUR> geht allem vor": async () => {
        const eigen = path.join(temp, "eigen"); for (const n of ["yoru", "ai"]) pakete(eigen, n, "eigen");
        const r = await rechner({ innen: ["miu", "yoru"], aussen: ["miu", "yoru", "ai", "suisei"], auswahl: FIGUREN, env: { STREAMDECK_YORU: path.join(eigen, "yoru"), STREAMDECK_AI: path.join(eigen, "ai"), STREAMDECK_SUISEI: path.join(eigen, "gibt es nicht") } });
        await herum(r, ["miu", "yoru", "ai"], { miu: "innen", yoru: "eigen", ai: "eigen" }); await r.ende();
    },
    "Halb heruntergeladen zählt nicht": async () => {
        const r = await rechner({ vorbereiten: ({ plugin, draussen }) => { pakete(draussen, "miu", "aussen", ["klein"]); fs.mkdirSync(path.join(draussen, "ai")); pakete(path.join(plugin, "tiere"), "lucia", "innen", ["gross"]); pakete(draussen, "lucia", "aussen"); } });
        await r.seite4(); for (const n of ["lucia", "cover"]) assert.equal(await r.druck(), n); await r.ansicht(11); assert.equal(r.sieht("medien"), "lucia aussen"); await r.ende();
    },
    "auswahl.json: nur diese, in der festen Reihenfolge": async () => { const r = await rechner({ innen: ["miu", "ai"], auswahl: ["miu", "nagi", "pinguin", "gibt es nicht", 7] }); await herum(r, ["pinguin", "miu"], { miu: "innen" }); await r.ende(); },
    "auswahl.json ohne Pinguin, von PowerShell geschrieben": async () => { for (const auswahl of ['\uFEFF["Miu"]', '\uFEFF"miu"']) { const r = await rechner({ innen: ["miu", "ai"], auswahl }); await herum(r, ["miu"], { miu: "innen" }); await r.ende(); } },
    "auswahl.json kaputt, leer oder nur Fehlende: alle vorhandenen": async () => {
        for (const auswahl of ["", "{", "[]", "null", "7", '{"miu":true}', '["nagi"]', '["gibt es nicht",null,[]]']) {
            const r = await rechner({ innen: ["miu"], auswahl }); await r.seite4();
            for (const n of ["miu", "cover"]) assert.equal(await r.druck(), n, `auswahl ${auswahl}`); await r.ende();
        }
    },
    "Gespeicherte Wahl nicht da: das nächste, auch ohne neue Wahl": async () => {
        // Einstellung der Taste, noch nie gemeinsam gewählt
        let r = await rechner({ innen: ["ai"], fell: nr("miu") }); await r.seite1(); assert.equal(r.sieht("haustier"), "ai innen"); assert.equal(fs.existsSync(r.datei), false); assert.equal(await r.halten(), "ai"); await r.ende();
        // Gemeinsame Wahl, danach kommt noch eine
        r = await rechner({ innen: ["lucia"], wahl: { pid: 1, fell: nr("yoru"), cover: false } }); await r.seite1(); assert.equal(r.sieht("haustier"), "lucia innen"); await r.seite4(); assert.equal(r.sieht("medien"), "lucia innen");
        await warte(1500); assert.equal(r.gewaehlt().fell, nr("yoru"), "die Wahl selbst bleibt stehen, falls die Figur später dazukommt"); assert.equal(await r.druck(), "cover"); assert.equal(await r.druck(), "lucia"); await r.ende();
        // Danach kommt keine mehr: wieder der Pinguin
        r = await rechner({ wahl: { pid: 1, fell: nr("nagi"), cover: false } }); await r.seite1(); assert.equal(r.sieht("haustier"), "gepixelt"); assert.equal(await r.halten(), "mimigma"); await r.ende();
        // Nur Cover: groß bleibt dabei, klein zeigt das nächste
        r = await rechner({ innen: ["ai"], wahl: { pid: 1, fell: nr("miu"), cover: true } }); await r.seite1(); assert.equal(r.sieht("haustier"), "ai innen"); await r.seite4(); assert.equal(r.sieht("medien"), "cover"); assert.equal(await r.ansicht(nr("yoru") + 1), "ai"); await r.ende();
    },
    "Alles da: alle zwölf der Reihe nach": async () => {
        const r = await rechner({ innen: ALLE }); await herum(r, ALLE, Object.fromEntries(ALLE.map((n) => [n, "innen"])));
        for (let n = 0; n <= 12; n++) assert.equal(await r.ansicht(n), n ? ALLE[n - 1] : "cover", `ansicht/${n}`); assert.equal(await r.ansicht(13), "cover"); await r.ende();
    },
    "Älteres Haustier-Plugin: Medien schaltet wie bisher durch alle": async () => { const r = await rechner({ innen: ALLE, alt: true }); await r.seite4(); for (const n of [...ALLE, "cover", "pinguin"]) assert.equal(await r.druck(), n); await r.ende(); },
    "Großes Haustier allein, ohne Medien-Plugin: nur Miu, ohne Wechseln": async () => {
        const r = await rechner({ innen: ["miu"], nur: "haustier" }); for (const t of FELD) r.riese("willAppear", t); await warte(600);
        const pruefen = () => FELD.forEach((t, i) => assert.equal(r.teil(t), `miu ${i}`, t)); pruefen();
        assert.deepEqual(r.meldung("grosstier"), { pid: r.pid("haustier"), wert: "ja" }); assert.equal(fs.existsSync(r.datei), false, "ohne Druck keine Wahl");
        r.riese("keyDown", "2,1"); await warte(1100); r.riese("keyUp", "2,1"); await warte(200); pruefen(); assert.equal(ALLE[r.gewaehlt().fell], "miu");
        for (const t of FELD) r.riese("willDisappear", t); await warte(300); assert.equal(r.meldung("grosstier").wert, "nein"); await r.ende();
    },
    "Großes Haustier gepixelt: wechseln, streicheln, klein dasselbe": async () => {
        const r = await rechner({ nur: "haustier" }); for (const t of FELD) r.riese("willAppear", t); await warte(600); for (const t of FELD) assert.equal(r.teil(t), "gepixelt");
        const ganz = () => FELD.map(r.bild).join(""), HERZ = "#FF6B81"; assert.ok(!ganz().includes(HERZ));
        r.riese("keyDown", "0,2"); r.riese("keyUp", "0,2"); await warte(700); assert.ok(ganz().includes(HERZ), "Herzen nach dem Streicheln");
        r.riese("keyDown", "4,0"); await warte(1100); r.riese("keyUp", "4,0"); assert.equal(ALLE[r.gewaehlt().fell], "mimigma");
        r.klein("willAppear"); await warte(500); assert.equal(r.eingestellt(), nr("mimigma"), "klein übernimmt"); assert.equal(await r.halten(), "panflam"); await warte(1300); assert.ok(ganz().includes("#DE7A2C"), "groß übernimmt"); await r.ende();
    },
    "Großes Haustier auf anderen Decks und mit freien Plätzen": async () => {
        const deck = (columns, rows) => ({ devices: [{ id: "D", size: { columns, rows } }] }), lauf = async (info, soll) => { const r = await rechner({ innen: ["miu"], nur: "haustier", info }); for (const t in soll) r.riese("willAppear", t); await warte(600); for (const t in soll) assert.equal(r.teil(t), soll[t], `${JSON.stringify(info)} ${t}`); await r.ende(); };
        await lauf(deck(5, 3), { "3,1": "miu 8", "4,2": "miu 14" }); await lauf({}, { "1,1": "miu 6" });
        await lauf(deck(8, 4), { "2,1": "miu 0", "6,1": "miu 4", "2,3": "miu 10", "7,3": "schwarz" }); await lauf(deck(8, 4), { "7,3": "miu 14" });
        await lauf(deck(3, 2), { "0,0": "miu 1", "1,1": "miu 7", "2,1": "miu 8" }); await lauf(deck(4, 2), { "0,0": "miu 0", "3,1": "miu 8" });
    },
    "Großes Haustier: Medien hört mit, auch ohne eigene Taste": async () => {
        const r = await rechner({ innen: ["miu"], env: { STREAMDECK_MEDIEN: `${process.execPath}||${__filename}||--helfer||spielt` } }); await warte(1500); assert.notEqual(r.meldung("medien").wert, "spielt");
        r.riese("willAppear", "2,1"); await warte(2500); assert.equal(r.meldung("medien").wert, "spielt");
        r.riese("willDisappear", "2,1"); await warte(3500); assert.equal(r.meldung("medien").wert, "ruhig"); await r.ende();
    },
    "Kleines Haustier allein auf der Seite: Medien hört mit": async () => {
        const r = await rechner({ innen: ["miu"], env: { STREAMDECK_MEDIEN: `${process.execPath}||${__filename}||--helfer||spielt` } }); await warte(1300); assert.notEqual(r.meldung("medien").wert, "spielt");
        r.klein("willAppear"); await warte(2500); assert.deepEqual(r.meldung("grosstier"), { pid: r.pid("haustier"), wert: "ja" }); assert.equal(r.meldung("medien").wert, "spielt");
        // Großes Tier dazu und wieder weg: das kleine bleibt gemeldet
        r.riese("willAppear", "2,1"); await warte(200); r.riese("willDisappear", "2,1"); await warte(200); assert.equal(r.meldung("grosstier").wert, "ja");
        r.klein("willDisappear"); await warte(3500); assert.equal(r.meldung("grosstier").wert, "nein"); assert.equal(r.meldung("medien").wert, "ruhig"); await r.ende();
    },
    "Großes Haustier und Cover-Seite teilen sich die Meldung": async () => {
        const r = await rechner({ innen: ["miu"] }), datei = path.join(r.zustand, "grosstier.json"), fremd = JSON.stringify({ pid: process.pid, wert: "ja" });
        r.riese("willAppear", "2,1"); await warte(300); fs.writeFileSync(datei, JSON.stringify({ pid: process.pid, wert: "nein" })); await warte(1300); assert.deepEqual(r.meldung("grosstier"), { pid: r.pid("haustier"), wert: "ja" }, "wird erneuert");
        fs.writeFileSync(datei, fremd); r.riese("willDisappear", "2,1"); await warte(300); assert.equal(fs.readFileSync(datei, "utf8"), fremd, "fremdes ja bleibt"); await r.ende();
    },
    "Direkt zwischen Cover-Seite und großem Haustier hin und her": async () => {
        const r = await rechner({ innen: ["miu", "nagi"], wahl: { pid: 1, fell: nr("miu"), cover: false }, env: { STREAMDECK_MEDIEN: `${process.execPath}||${__filename}||--helfer||spielt` } });
        r.riese("willAppear", "2,1"); await warte(2500); assert.equal(r.meldung("medien").wert, "spielt"); let ruhig = 0; const wache = setInterval(() => { if (r.meldung("medien").wert === "ruhig") ruhig++; }, 50);
        for (let i = 0; i < 5; i++) {
            r.riese("willDisappear", "2,1"); r.gross("willAppear", 0); r.gross("willAppear", 1); await warte(1700); assert.deepEqual(r.meldung("grosstier"), { pid: r.pid("medien"), wert: "ja" }, `zur Cover-Seite, Runde ${i}`);
            r.riese("willAppear", "2,1"); r.gross("willDisappear", 0); r.gross("willDisappear", 1); await warte(1700); assert.deepEqual(r.meldung("grosstier"), { pid: r.pid("haustier"), wert: "ja" }, `zurück, Runde ${i}`);
        }
        clearInterval(wache); assert.equal(ruhig, 0, "Musik setzt beim Wechsel aus");
        // Zwei Decks: auf dem einen gewechselt, das andere zieht nach
        r.gross("willAppear", 0); r.gross("willAppear", 1); await warte(500); assert.equal(r.sieht("medien"), "miu innen"); r.riese("keyDown", "2,1"); await warte(1100); r.riese("keyUp", "2,1"); await warte(1500); assert.equal(r.sieht("medien"), "nagi innen"); await r.ende();
    },
    "Software beendet: nichts bleibt liegen": async () => { const r = await rechner({ innen: ["miu"], nur: "haustier" }); r.riese("willAppear", "2,1"); await warte(400); assert.equal(r.meldung("grosstier").wert, "ja"); r.trennen(); await warte(600); assert.equal(r.meldung("grosstier").wert, "nein"); },
};

(async () => {
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const offen = Object.entries(FAELLE); let schlecht = 0;
    const weiter = async () => { for (let f; (f = offen.shift()); ) try { await f[1](); console.log(f[0].padEnd(66), "ok"); } catch (e) { schlecht++; console.log(f[0].padEnd(66), "FEHLER\n", e); } };
    await Promise.all([weiter(), weiter(), weiter(), weiter()]);
    console.log(schlecht ? `${schlecht} FEHLER` : "ALLES OK"); process.exitCode = schlecht ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { for (const p of Object.values(plugins)) p.kind?.kill(); setTimeout(() => { fs.rmSync(temp, { recursive: true, force: true }); process.exit(); }, 500); });
