// Soundboard-Tasten mit nachgebautem Programm, es ist nie etwas zu hören. Aufruf: node soundboard.js <plugin.js> <ausgabe.html> [1|2|3]
// 1 (alles andere), 2 (Verschieben und Tauschen) und 3 (Schriftgröße) laufen gleichzeitig, je mit eigener Ausgabedatei. Ohne Zahl alles nacheinander.
process.env.STREAMDECK_PIPE = process.platform === "win32" ? `\\\\.\\pipe\\streamdeck-test-soundboard-${process.pid}` : `/tmp/streamdeck-test-soundboard-${process.pid}.sock`; // nie das echte Legcord, die Umschaltung dort prüft klang-filter.js
const fs = require("node:fs"), http = require("node:http"), crypto = require("node:crypto"), assert = require("node:assert"), path = require("node:path"), os = require("node:os");
const { spawn } = require("node:child_process");
process.env.STREAMDECK_ZUSTAND = path.join(os.tmpdir(), `streamdeck-zustand-test-soundboard-${process.pid}`); // nicht die echte zuletzt benutzte Soundseite

// Als Programm aufgerufen: spielt nichts ab, schreibt alles mit.
if (process.env.SB_MITSCHRIFT && process.argv[2] === "programm") {
    const notiz = (t) => fs.appendFileSync(process.env.SB_MITSCHRIFT, `${t}\n`), rest = process.argv.slice(3);
    const wunsch = (w) => { const d = `${process.env.SB_MITSCHRIFT}.${w}`; if (!fs.existsSync(d)) return false; fs.rmSync(d); return true; };
    if (rest[0] === "--fenster") { notiz(`fenster ${rest.slice(1).join(" ")}`); if (wunsch("verschieben")) process.exitCode = 10; return; }
    if (rest[0] === "--tauschen") {
        const [, von, nach] = rest, d = path.join(process.env.STREAMDECK_SOUNDBOARD, "sounds.json"), s = JSON.parse(fs.readFileSync(d, "utf8")); notiz(`tauschen ${von} ${nach}`);
        if (wunsch("fehler")) { process.exitCode = 1; return; } const a = s[von]; if (s[nach]) s[von] = s[nach]; else delete s[von]; s[nach] = a; fs.writeFileSync(d, JSON.stringify(s)); return;
    }
    notiz("an"); const laeufe = new Map(), aus = (t) => process.stdout.write(`${t}\n`), ende = (nr) => { clearTimeout(laeufe.get(nr)); laeufe.delete(nr); aus(`ende ${nr}`); };
    require("node:readline").createInterface({ input: process.stdin }).on("line", (z) => {
        notiz(z); const [b, nr] = z.split(" "); if (b === "stopp") return [...laeufe.keys()].forEach(ende); if (z.endsWith("absturz.wav")) process.exit(3);
        if (z.endsWith("kaputt.wav")) return aus(`fehler ${nr} ${z.split(" ").slice(3).join(" ")} unlesbar`);
        laeufe.set(nr, setTimeout(ende, 1500, nr)); aus(`start ${nr} 1500`);
    }).on("close", () => { notiz("aus"); process.exit(0); });
    return;
}

const [plugin, ausgabe, teil] = process.argv.slice(2), warte = (ms) => new Promise((r) => setTimeout(r, ms));
const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), "soundboard-test-")), ordner = path.join(wurzel, "Klänge für alle"), mitschrift = path.join(wurzel, "mitschrift.txt");
// Wie installiert: Das Plugin erfährt den Ordner nur aus ordner.txt daneben.
fs.mkdirSync(ordner); fs.mkdirSync(path.join(wurzel, "plugin")); fs.writeFileSync(path.join(wurzel, "plugin", "plugin.js"), fs.readFileSync(plugin, "utf8").replace("UMZUG_MS = 60000", "UMZUG_MS = 2500")); fs.writeFileSync(path.join(wurzel, "plugin", "ordner.txt"), `\uFEFF${ordner}\r\n`);
const notizen = () => (fs.existsSync(mitschrift) ? fs.readFileSync(mitschrift, "utf8").trim().split("\n") : []);
const setze = (s) => fs.writeFileSync(path.join(ordner, "sounds.json"), JSON.stringify(s));
const ev = []; let sende;
const srv = http.createServer().on("upgrade", (q, s) => {
    s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    sende = (o) => { const d = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([d.length < 126 ? Buffer.from([0x81, d.length]) : Buffer.from([0x81, 126, d.length >> 8, d.length & 255]), d])); };
    let b = Buffer.alloc(0); s.on("error", () => {});
    s.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } else if (l === 127) { l = Number(b.readBigUInt64BE(2)); o = 10; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ev.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } });
});
const svg = (c) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === c).at(-1).payload.image).replace(/^data:.*?,/, "");
const text = (c) => [...svg(c).matchAll(/<text[^>]*fill="#fff"[^>]*>([^<]*)/g)].map((m) => m[1]).join(" | "), spielt = (c) => svg(c).includes('stroke="#51CF66"');
const taste = (event, platz) => { const [column, row] = platz.split(",").map(Number); sende({ event, context: platz, action: `local.soundboard.${platz === "2,2" ? "stopp" : "klang"}`, payload: { settings: { sound: platz }, coordinates: { column, row } } }); };
const druck = async (platz, ms = 60, danach = 250) => { taste("keyDown", platz); await warte(ms); taste("keyUp", platz); await warte(danach); };
const da = (context, column, row, settings) => sende({ event: "willAppear", context, action: "local.soundboard.klang", payload: { settings, coordinates: { column, row } } });
const tipp = async (c, ms) => { sende({ event: "keyDown", context: c, action: "local.soundboard.klang" }); await warte(ms); sende({ event: "keyUp", context: c, action: "local.soundboard.klang" }); await warte(250); };
const PLAETZE = ["0,0", "1,0", "2,0", "3,0", "4,0", "0,1", "1,1", "2,1", "1,2", "2,2"];
let kind;
(async () => {
    await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const bilder = [], merke = () => bilder.push(...PLAETZE.map(svg));
    kind = spawn(process.execPath, [path.join(wurzel, "plugin", "plugin.js"), "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit", env: { ...process.env, STREAMDECK_SOUNDBOARD: "", STREAMDECK_SOUNDPROGRAMM: `${process.execPath}||${__filename}||programm`, SB_MITSCHRIFT: mitschrift } });
    await warte(500); for (const p of PLAETZE) taste("willAppear", p); await warte(500);
    assert.equal(text("0,0"), "Sound dazu"); assert.equal(text("2,2"), "Stopp"); assert.deepEqual(notizen(), ["an"]);
    // Zuletzt benutzte Soundseite: Jede Stopp-Taste mit "seite" merkt sie sich beim Erscheinen, ohne die Einstellung passiert nichts.
    const gemerkteSeite = path.join(process.env.STREAMDECK_ZUSTAND, "soundseite.json"), stopp = async (seite) => { sende({ event: "willAppear", context: "S", action: "local.soundboard.stopp", payload: { settings: seite === undefined ? {} : { seite }, coordinates: { column: 2, row: 2 } } }); await warte(100); sende({ event: "willDisappear", context: "S", action: "local.soundboard.stopp" }); await warte(50); return JSON.parse(fs.readFileSync(gemerkteSeite, "utf8")).wert; };
    assert.ok(!fs.existsSync(gemerkteSeite)); assert.equal(await stopp(9), 9); assert.equal(await stopp(3), 3); assert.equal(await stopp(6), 6); assert.equal(await stopp(), 6); assert.equal(await stopp("x"), 6); console.log("Zuletzt benutzte Soundseite wird gemerkt");
    await druck("1,2"); assert.equal(notizen().at(-1), "fenster 1,2 1,2"); console.log("Leere Taste öffnet das Fenster");
    // Sounds erscheinen, sobald das Fenster gespeichert hat
    for (const d of ["a.wav", "b.wav", "kaputt.wav", "absturz.wav"]) fs.writeFileSync(path.join(ordner, d), "x");
    fs.writeFileSync(path.join(ordner, "a.jpg"), Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"));
    setze({ "0,0": { name: "Tusch & <Knall>", datei: "a.wav", bild: "a.jpg", laut: 60 }, "1,0": { name: "Das ist ein sehr langer Name", datei: "b.wav", bild: "", laut: 999 }, "2,0": { name: "Weg", datei: "fehlt.wav" }, "3,0": { name: "Kaputt", datei: "kaputt.wav" }, "4,0": { name: "Absturz", datei: "..\\..\\absturz.wav" }, "0,1": { name: "Donaudampfschifffahrt", datei: "b.wav" }, "1,1": { name: "Jubel", datei: "b.wav" }, "2,1": { name: "Oh nein", datei: "b.wav" } });
    await warte(1300); assert.equal(text("0,0"), "Tusch &#38; | &#60;Knall&#62;"); assert.match(svg("0,0"), /<image [^>]*\/><rect width="144" height="144" fill="#000" fill-opacity="0.45"\/>/); assert.equal(text("1,0"), "Das ist | ein sehr | langer | Name"); assert.equal(text("0,1"), "Donau- | dampf- | schifffahrt");
    if (!teil || teil === "3") {
    // Schrift so groß wie möglich: immer größer als die alten höchstens 20, gleich groß in allen Zeilen, ganz auf dem Knopf. Was nicht passt, endet mit „…“, kurze Wörter bleiben ganz.
    const namen = { "0,0": "Kiste", "1,0": "Drachenboot Brille", "2,0": "Tada fanfare", "3,0": "x".repeat(60), "4,0": "Dies ist ein wirklich sehr langer Name mit genau sechzig Zeic", "0,1": "ABGEFAHREN!!!🎉", "1,1": "  Oh   nein ", "2,1": "W" }, altListe = fs.readFileSync(path.join(ordner, "sounds.json"), "utf8");
    setze(Object.fromEntries(Object.entries(namen).map(([k, name]) => [k, { name, datei: "b.wav" }]))); await warte(1300);
    for (const p of Object.keys(namen)) { const z = [...svg(p).matchAll(/<text x="72" y="(\d+)"[^>]*font-size="(\d+)"[^>]*fill="#fff"/g)].map((m) => [Number(m[1]), Number(m[2])]); assert.ok(z.length >= 1 && z.length <= 4, p); for (const [y, px] of z) assert.ok(px >= 23 && px <= 46 && px === z[0][1] && y - px * 0.75 >= 4 && y <= 128, `${p}: ${y} ${px}`); assert.ok(Math.abs((z[0][0] - z[0][1] * 0.7 + z.at(-1)[0]) / 2 - 72) <= 1, `${p}: nicht in der Mitte`); }
    assert.equal(text("0,0"), "Kiste"); assert.equal(text("1,0"), "Drachen- | boot | Brille"); assert.equal(text("2,0"), "Tada | fanfare"); assert.match(text("3,0"), /^(x+ \| ){3}x+…$/); assert.match(text("4,0"), /…$/); assert.equal(text("0,1"), "ABGE- | FAHREN!!! | 🎉"); assert.equal(text("1,1"), "Oh | nein"); bilder.push(...Object.keys(namen).map(svg), svg("1,2"), svg("2,2"));
    // Dunkle Schicht nur über Bildern, der Rand der Schrift ist ganz schwarz.
    assert.ok(!svg("0,0").includes('fill-opacity="0.45"') && !svg("0,0").includes("stroke-opacity"));
    // Ungewöhnliche Namen: nur Leerzeichen (stürzte ab), riesig (fror ein), Bindestriche, Wort ohne Trennstelle, zusammengesetzte Emojis bleiben ganz.
    const schwer = { "0,0": ["   ", "Sound"], "1,0": ["a ".repeat(1000), /…$/], "2,0": ["Baden-Württemberg", /^Baden- \| Würt/], "3,0": ["HAHAHAHA", "HAHA | HAHA"], "4,0": ["👨‍👩‍👧‍👦 Familie", "👨‍👩‍👧‍👦 | Familie"], "0,1": ["Hintergrundmusik", /^Hinter- \| grund/], "1,1": ["banane".repeat(300), /…$/], "2,1": ["1234567890", "12345 | 67890"] };
    setze(Object.fromEntries(Object.entries(schwer).map(([k, [name]]) => [k, { name, datei: "b.wav" }]))); await warte(1500); for (const [p, [, soll]] of Object.entries(schwer)) soll instanceof RegExp ? assert.match(text(p), soll) : assert.equal(text(p), soll);
    fs.writeFileSync(path.join(ordner, "sounds.json"), altListe); await warte(1300); console.log("Große Schrift: ok");
    }
    if (!teil || teil === "1") {
    await druck("0,0"); assert.equal(notizen().at(-1), `spiel 1 60 ${path.join(ordner, "a.wav")}`); assert.ok(spielt("0,0") && !spielt("1,0") && svg("2,2").includes("#C92A2A")); await warte(500); merke();
    await druck("1,0"); assert.match(notizen().at(-1), /^spiel 2 150 /); assert.ok(spielt("0,0") && spielt("1,0"), "beide laufen zusammen"); await druck("1,0"); assert.match(notizen().at(-1), /^spiel 3 150 /, "nochmal drücken spielt nochmal"); assert.ok(!notizen().includes("stopp"));
    // Der erste der beiden gleichen ist zu Ende, der zweite noch nicht: Die Taste leuchtet weiter. Stopp hält alles an.
    await warte(1050); assert.ok(!spielt("0,0") && spielt("1,0"), "leuchtet, bis der letzte zu Ende ist"); await druck("0,0"); await druck("2,2"); assert.ok(!spielt("0,0") && !spielt("1,0") && !svg("2,2").includes("#C92A2A"), "Stopp hält alles an");
    await druck("0,0"); taste("keyDown", "2,2"); await warte(200); assert.ok(!spielt("0,0") && svg("2,2").includes("#36373D")); taste("keyUp", "2,2"); await druck("0,0"); await warte(1700); assert.ok(!spielt("0,0"), "von selbst zu Ende"); console.log("Abspielen, auch übereinander, Stoppen: ok");
    // Verschieben: Der Sound gehört zur Kennung in den Einstellungen, nicht zum Platz. Auch mitten im Abspielen.
    const gemerkt = (c) => ev.filter((e) => e.event === "setSettings" && e.context === c).map((e) => e.payload);
    assert.ok(!ev.some((e) => e.event === "setSettings"), "vorhandene Kennungen bleiben"); await druck("0,0"); taste("willDisappear", "0,0"); taste("willDisappear", "1,1"); da("X", 1, 1, { sound: "0,0" }); da("Y", 0, 0, { sound: "1,1" }); await warte(200); assert.equal(text("X"), "Tusch &#38; | &#60;Knall&#62;"); assert.equal(text("Y"), "Jubel"); assert.ok(spielt("X") && !spielt("Y"), "läuft beim Verschieben weiter");
    await tipp("X", 60); assert.ok(spielt("X")); await druck("2,2"); assert.ok(!spielt("X")); await tipp("X", 1000); assert.equal(notizen().at(-1), "fenster 0,0 1,1", "Fenster kennt Sound und Platz");
    // Frische Taste: leer, auch wenn unter ihrem Platz ein Sound gespeichert ist. Kaputte Einstellung ebenso. Kopie: derselbe Sound.
    da("N1", 0, 0, {}); da("N2", 0, 0, { sound: "kaputt", rest: 1 }); da("K", 3, 2, { sound: "0,0" }); await warte(200); assert.equal(text("N1"), "Sound dazu"); assert.equal(text("N2"), "Sound dazu"); assert.equal(text("K"), text("X")); assert.equal(gemerkt("K").length, 0);
    const [k1] = gemerkt("N1"), [k2] = gemerkt("N2"); assert.match(k1.sound, /^\d\d,\d{1,2}$/); assert.match(k2.sound, /^\d\d,\d{1,2}$/); assert.notEqual(k1.sound, k2.sound); assert.equal(k2.rest, 1); await tipp("N1", 60); assert.equal(notizen().at(-1), `fenster ${k1.sound} 0,0`);
    for (const c of ["X", "Y", "N1", "N2", "K"]) sende({ event: "willDisappear", context: c, action: "local.soundboard.klang" }); taste("willAppear", "0,0"); taste("willAppear", "1,1"); await warte(200); console.log("Verschieben, neue Taste, Kopie: ok");
    const n = notizen().length; await druck("0,0", 1000); assert.deepEqual(notizen().slice(n), ["fenster 0,0 0,0"], "Halten darf nichts abspielen"); console.log("Halten öffnet nur das Fenster");
    }
    if (!teil || teil === "2") {
    // Verschieben: Knopf im Fenster, dann ist die nächste Sound-Taste das Ziel, auch auf einer anderen Seite. Abgespielt wird dabei nichts.
    const alt = JSON.parse(fs.readFileSync(path.join(ordner, "sounds.json"), "utf8")), knopf = async (c) => { fs.writeFileSync(`${mitschrift}.verschieben`, ""); await tipp(c, 1000); await warte(250); }, TUSCH = "Tusch &#38; | &#60;Knall&#62;", gespielt = () => notizen().filter((z) => z.startsWith("spiel")).length, vorher = gespielt();
    await knopf("0,0"); assert.equal(text("0,0"), "Wohin?"); assert.equal(text("1,2"), "Hierher"); assert.equal(text("2,2"), "Abbrechen"); assert.ok(svg("1,1").includes("#D9730D")); merke();
    for (const p of ["0,0", "1,1"]) taste("willDisappear", p); da("Z", 3, 1, { sound: "1,1" }); await warte(100); assert.ok(svg("Z").includes("#D9730D"), "auch auf der anderen Seite"); await tipp("Z", 60); await warte(200); assert.equal(notizen().at(-1), "tauschen 0,0 1,1"); assert.equal(text("Z"), TUSCH); assert.ok(!svg("Z").includes("#D9730D")); taste("willAppear", "0,0"); await warte(100); assert.equal(text("0,0"), "Jubel", "getauscht"); assert.equal(gespielt(), vorher, "Ziel wird nicht abgespielt");
    await knopf("Z"); await druck("1,2", 60, 450); assert.equal(text("1,2"), TUSCH); assert.equal(text("Z"), "Sound dazu", "leeres Ziel: zieht um"); await tipp("Z", 1000); assert.equal(text("Z"), "Sound dazu"); // ohne Knopf bleibt alles
    // Läuft der Sound gerade (1,5 s), leuchtet danach seine neue Taste. Lange halten auf dem Ziel öffnet kein Fenster.
    await druck("1,2", 60, 20); fs.writeFileSync(`${mitschrift}.verschieben`, ""); await druck("1,2", 850, 150); assert.equal(text("1,2"), "Wohin?"); await druck("0,1", 60, 180); assert.ok(spielt("0,1") && !spielt("1,2"), "leuchtet am neuen Platz"); await warte(500);
    await knopf("0,1"); const offen = notizen().length; await tipp("0,0", 1000); assert.deepEqual(notizen().slice(offen), ["tauschen 0,1 0,0"], "langes Halten auf dem Ziel öffnet kein Fenster");
    // Eine Taste ist schon unten, wenn „Wohin?“ kommt: Sie tut nichts. Ziel doppelt getippt: nur ein Tausch.
    fs.writeFileSync(`${mitschrift}.verschieben`, ""); taste("keyDown", "0,0"); await warte(820); taste("keyUp", "0,0"); taste("keyDown", "2,1"); await warte(400); taste("keyUp", "2,1"); await warte(200); assert.equal(text("0,0"), "Wohin?"); assert.equal(notizen().at(-1), "fenster 0,0 0,0");
    const doppelt = notizen().length; await druck("1,2", 5, 5); await druck("1,2", 5, 400); assert.deepEqual(notizen().slice(doppelt), ["tauschen 0,0 1,2"]); assert.equal(text("1,2"), TUSCH); await knopf("1,2"); await druck("0,0", 60, 300); assert.equal(text("0,0"), TUSCH);
    // Doch nicht: dieselbe Taste, Stopp oder Warten. Fehler: Warndreieck auf dem Ziel.
    for (const weg of [() => druck("0,0"), () => druck("2,2"), () => warte(2700)]) { await knopf("0,0"); assert.equal(text("0,0"), "Wohin?"); const vor = notizen().length; await weg(); assert.equal(text("0,0"), TUSCH); assert.equal(text("2,2"), "Stopp"); assert.ok(!notizen().slice(vor).some((z) => /^(tauschen|spiel)/.test(z))); }
    await knopf("0,0"); fs.writeFileSync(`${mitschrift}.fehler`, ""); await tipp("Z", 60); await warte(300); assert.equal(notizen().at(-1), "tauschen 0,0 1,1"); assert.equal(ev.filter((e) => e.event === "showAlert").length, 1); assert.equal(text("0,0"), TUSCH);
    ev.splice(0, ev.length, ...ev.filter((e) => e.event !== "showAlert")); sende({ event: "willDisappear", context: "Z", action: "local.soundboard.klang" }); taste("willAppear", "1,1"); setze(alt); await warte(1300); assert.equal(text("0,0"), TUSCH); console.log("Verschieben und Tauschen: ok");
    }
    if (!teil || teil === "1") {
    const warnungen = (p) => ev.filter((e) => e.event === "showAlert" && e.context === p).length; await druck("2,0"); assert.equal(warnungen("2,0"), 1); await druck("3,0"); assert.equal(warnungen("3,0"), 1); assert.ok(!spielt("3,0")); await druck("0,0"); await druck("3,0"); assert.equal(warnungen("3,0"), 2); assert.ok(spielt("0,0") && !spielt("3,0"), "ein Fehler lässt die anderen laufen");
    await druck("4,0", 60, 400); assert.equal(warnungen("4,0"), 1); assert.match(notizen().findLast((z) => z.startsWith("spiel")), new RegExp(`${path.basename(ordner)}.absturz.wav$`), "nur Dateien im eigenen Ordner"); await warte(3200); await druck("0,0"); assert.ok(spielt("0,0"), "nach Absturz geht es weiter");
    // Seitenwechsel: Der Sound läuft zu Ende, danach beendet sich das Programm
    for (const p of PLAETZE) taste("willDisappear", p); await warte(400); assert.notEqual(notizen().at(-1), "aus"); await warte(3700); assert.equal(notizen().at(-1), "aus"); const m = ev.length; await warte(600); assert.equal(ev.length, m);
    for (const p of PLAETZE) taste("willAppear", p); await warte(500); assert.equal(notizen().at(-1), "an"); for (const k of ["{halb", "null", "[]", '{"1,1":null,"0,0":5}']) { fs.writeFileSync(path.join(ordner, "sounds.json"), k); await warte(1200); assert.equal(kind.exitCode, null, `Plugin abgestürzt bei ${k}`); assert.equal(text("1,1"), "Jubel", `kaputte Liste ändert nichts: ${k}`); } fs.rmSync(path.join(ordner, "sounds.json")); await warte(1200); assert.equal(text("1,1"), "Sound dazu"); console.log("Seitenwechsel und Dateien: ok");
    // Ordner weg (Platte fehlt, Projekt umbenannt): sagen statt leer aussehen, kein Fenster, nichts anlegen. Kommt er wieder, geht es weiter.
    setze({ "1,1": { name: "Jubel", datei: "b.wav" } }); await warte(1200); fs.renameSync(ordner, `${ordner}-weg`); await warte(1200); assert.equal(text("1,1"), "Ordner fehlt"); const v = notizen().length, a = warnungen("1,1"); await druck("1,1"); assert.equal(warnungen("1,1"), a + 1); assert.equal(notizen().length, v); assert.ok(!fs.existsSync(ordner));
    fs.renameSync(`${ordner}-weg`, ordner); await warte(1200); assert.equal(text("1,1"), "Jubel"); assert.equal(text("0,0"), "Sound dazu"); console.log("Ordner fehlt und kommt wieder: ok");
    }
    assert.ok(!ev.some((e) => e.event === "logMessage" && /Tusch|Kaputt|Jubel|soundboard-test/.test(e.payload.message)), "keine Namen im Protokoll");
    fs.writeFileSync(ausgabe, `<meta charset="utf-8"><body style="margin:0;display:grid;grid-template-columns:repeat(5,144px);gap:12px;background:#000">${bilder.join("")}</body>`); console.log("ALLES OK");
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { kind?.kill(); setTimeout(() => { for (const d of [wurzel, process.env.STREAMDECK_ZUSTAND]) fs.rmSync(d, { recursive: true, force: true }); process.exit(); }, 400); });
