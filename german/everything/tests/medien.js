// Tasten "Medien". Vorher: einrichten.ps1 -Ziel <Ordner> (übersetzt Medien.exe). Aufruf: node medien.js <Ordner>\plugin.js <ausgabe.html> [falsch|echt|youtube|zen] [eigenes Browserprofil]
//   falsch  = nachgebauter Helfer: Anzeige, kurz und lang, Fehlschläge, Textumbruch (ohne jede echte Wiedergabe). Danach 1 (ohne große Tiere), 2 (gepixelte Tiere, Miu, Yoru) oder 3 (die sechs Tiere gemalt, Ai, Suisei, Lucia, Nagi) statt des Browserprofils, ohne Zahl laufen alle drei gleichzeitig, je mit eigener Ausgabedatei
//   echt    = echter Medien.exe mit eigenem, stummem Edge und lokaler Testseite
//   zen     = echter Medien.exe mit eigenem Zen/Firefox-Profil und lokaler Testseite
//   youtube = echter Medien.exe mit einem öffentlichen YouTube-Video im selben eigenen Edge, stumm und ohne Anmeldung
// Der Helfer läuft immer mit --nur <Titel der Testseite>. Er kann die Wiedergabe des Nutzers damit nicht ansprechen und keine Medientasten drücken.
process.env.STREAMDECK_AUFTRITT = "aus"; // keine Feiertage und Überraschungen, die prüft haustier-besonderes.js
const fs = require("node:fs"), http = require("node:http"), net = require("node:net"), crypto = require("node:crypto"), assert = require("node:assert"), path = require("node:path");
process.env.STREAMDECK_ZUSTAND ??= require("node:path").join(require("node:os").tmpdir(), "streamdeck-zustand-test-medien"); // nicht das echte Haustier
const { spawn, execFileSync } = require("node:child_process");
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const M = require("./miu-attrappe.js"); let gemalt, karte; // Bilder von Miu und Yoru: die echten Pakete, wenn alle da sind, sonst nachgebaute. Alle anderen immer nachgebaut

// Kindprozess des nachgebauten Helfers: reicht stdin und stdout an den Test durch.
if (process.argv[2] === "--helfer") {
    const s = net.connect(+process.argv[3], "127.0.0.1");
    process.stdin.pipe(s); s.pipe(process.stdout);
    process.stdin.on("end", () => process.exit(0)); s.on("error", () => process.exit(0)); s.on("close", () => process.exit(0));
    return;
}

const [plugin, ausgabe, was = "falsch", profil] = process.argv.slice(2);
if (was === "falsch" && !profil) return M.nebeneinander(__filename, ["1", "2", "3"], ausgabe, (n, a) => [plugin, a, "falsch", n]);
const haelfte = was === "falsch" ? profil : undefined; if (haelfte) process.env.STREAMDECK_ZUSTAND = path.join(process.env.STREAMDECK_ZUSTAND, `haelfte-${haelfte}`); fs.mkdirSync(process.env.STREAMDECK_ZUSTAND, { recursive: true }); /* Gepixelte und gemalte gemischt gibt es nur mit auswahl.json */ process.env.STREAMDECK_TIERE = process.env.STREAMDECK_ZUSTAND; fs.writeFileSync(path.join(process.env.STREAMDECK_ZUSTAND, "auswahl.json"), JSON.stringify(M.zwoelf.REIHE)); if (haelfte) fs.rmSync(path.join(process.env.STREAMDECK_ZUSTAND, "haustierwahl.json"), { force: true }); // sonst beginnt der nächste Lauf nach einem Abbruch mit dessen Tier
const ev = []; let sende, kind, edge;
const srv = http.createServer().on("upgrade", (q, s) => {
    s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    sende = (o) => { const d = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([d.length < 126 ? Buffer.from([0x81, d.length]) : Buffer.from([0x81, 126, d.length >> 8, d.length & 255]), d])); };
    let b = Buffer.alloc(0); s.on("error", () => {});
    s.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } else if (l === 127) { l = Number(b.readBigUInt64BE(2)); o = 10; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ev.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } });
});
const KONTEXT = { zurueck: "L", play: "M", weiter: "R" };
const svg = (art) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === KONTEXT[art]).at(-1)?.payload.image ?? "").replace(/^data:.*?,/, "");
// Der dunkle Rand unter der Schrift wiederholt denselben Text, er zählt nicht mit.
const text = (art) => [...svg(art).replace(/<g id="rand".*?<g id="oben">/gs, "").matchAll(/<text[^>]*>([^<]*)/g)].map((m) => m[1].replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c))).join(" | ");
const warnungen = (art) => ev.filter((e) => e.event === "showAlert" && e.context === KONTEXT[art]).length;
const protokoll = () => ev.filter((e) => e.event === "logMessage").map((e) => e.payload.message).join("\n");
const taste = (event, art) => sende({ event, context: KONTEXT[art], action: `local.medien.${art}` });
const druck = async (art, ms = 80) => { taste("keyDown", art); await warte(ms); taste("keyUp", art); };
const alle = (event) => Object.keys(KONTEXT).forEach((art) => taste(event, art));
const start = (helfer) => { kind = spawn(process.execPath, [plugin, "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit", env: { ...process.env, STREAMDECK_MEDIEN: helfer.join("||") } }); return kind; };
const stopp = async () => { const k = kind; if (k && k.exitCode === null && k.signalCode === null) { const weg = new Promise((r) => k.once("exit", r)); k.kill(); await weg; } };
async function bis(pruefung, was, ms = 6000) { const ende = Date.now() + ms; for (;;) { const w = await pruefung(); if (w) return w; if (Date.now() > ende) throw new Error(`Zeit abgelaufen: ${was}`); await warte(50); } }
const sek = (s) => s.split(":").reduce((n, t) => n * 60 + +t, 0);
const zeit = () => sek(text("play").split(" / ")[0]);
const reihen = [];
const merken = (name) => reihen.push(`<div style="color:#fff;font:16px Segoe UI">${name}<div style="display:flex;gap:10px;margin:4px 0 12px">${["zurueck", "play", "weiter"].map(svg).join("")}</div></div>`);

async function falsch() {
    gemalt = M.gemalte(path.join(path.dirname(path.resolve(plugin)), "..", "..", "haustier", "local.haustier.sdPlugin"), haelfte === "3", haelfte === "3" ? M.zwoelf.PIXELTIERE : []); Object.assign(process.env, gemalt.env); karte = gemalt.karte; process.on("exit", () => gemalt.weg());
    let leitung, puffer = "", befehle = [], antworte = () => true, verbindungen = 0;
    const kanal = net.createServer((s) => { leitung = s; verbindungen++; s.on("error", () => {}); s.on("data", (d) => { puffer += d; const z = puffer.split("\n"); puffer = z.pop(); for (const x of z) { const b = JSON.parse(x); befehle.push(b); const ok = antworte(b); s.write(JSON.stringify({ typ: "antwort", nr: b.nr, ok, grund: ok ? null : "Test" }) + "\n"); } }); });
    await new Promise((r) => kanal.listen(0, "127.0.0.1", r));
    const melde = async (o) => { leitung.write(JSON.stringify(o) + "\n"); await warte(120); };
    const nimm = () => befehle.splice(0).map((b) => `${b.cmd}${b.ms ? b.ms / 1000 : ""}@${b.id}`).join(" ");
    const musik = (o) => ({ typ: "stand", id: 1, app: "Spotify.exe", titel: "Kurzer Titel", interpret: "Band", spielt: true, pos: 83000, dauer: 225000, zeit: Date.now(), rate: 1, kannSpulen: true, kannVor: true, kannZurueck: true, bild: "", ...o });
    const video = (o) => musik({ id: 2, app: "MSEdge", titel: "Ein ziemlich langer Videotitel über Donaudampfschifffahrt und noch viel mehr", interpret: "Kanalname", ...o });

    start([process.execPath, __filename, "--helfer", kanal.address().port]); await bis(() => sende, "Verbindung"); await warte(200);
    alle("willAppear"); await bis(() => leitung, "Helfer"); await warte(200);
    assert.equal(ev.filter((e) => e.event === "setImage").length, 0, "vor der ersten Meldung nichts anzeigen");
    // Großes Tier geht auch, wenn der Helfer noch nichts gemeldet hat. Danach darf es nicht stehen bleiben.
    {
        const v = (event, i) => sende({ event, context: `V${i}`, action: "local.medien.kachel", payload: { settings: i ? {} : { ansicht: true }, coordinates: { column: i, row: 1 } } }), b = (i) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === `V${i}`).at(-1)?.payload.image ?? "");
        v("willAppear", 0); v("willAppear", 1); await warte(150); assert.equal(b(1), ""); v("keyDown", 0); v("keyUp", 0); await warte(200); assert.ok(haelfte === "3" ? M.teileIn(b(1), karte).has("grund") && !b(1).includes("#2F7FC1") : b(1).includes("#2F7FC1"), "Tier ohne Meldung"); assert.equal(ev.filter((e) => e.event === "showAlert").length, 0);
        for (let i = 0; i < M.zwoelf.REIHE.length; i++) { v("keyDown", 0); v("keyUp", 0); await warte(80); } assert.ok(b(1).includes('fill="#1A1B1E"') && !b(1).includes("crispEdges"), "Tier bleibt stehen"); v("willDisappear", 0); v("willDisappear", 1); await warte(100);
    }

    const cover = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#ff0"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="144" height="144" fill="url(#a)"/></svg>').toString("base64");
    const teile = Array.from({ length: 15 }, (_, i) => cover + "#" + i); let n;
    if (haelfte === "1") {
    await melde({ typ: "stand", id: 0 }); merken("Es läuft nichts"); assert.equal(text("play") + text("zurueck") + text("weiter"), "");
    await druck("play"); await druck("weiter"); await warte(100); assert.equal(nimm(), "play@0 vor@0"); console.log("Leer     : Medientasten gehen durch");

    // Hintergrund der Seitentasten: Farbe des Covers, immer dunkel genug für weiße Schrift, ohne Cover wieder grau.
    const grund = (a) => svg(a).match(/<rect width="144" height="144" fill="(#\w+)"/)[1], hell = (f) => { const l = [1, 3, 5].map((i) => (parseInt(f.slice(i, i + 2), 16) / 255) ** 2.2); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
    for (const [name, farbe] of [["Gelb", "#ffee00"], ["Weiß", "#ffffff"], ["Rot", "#e03131"], ["Blau", "#1c3faa"], ["Türkis", "#12b8a6"], ["Lila", "#9c36b5"]]) {
        await melde({ typ: "bild", id: "C" + name, daten: cover, farbe }); await melde(musik({ bild: "C" + name })); merken("Hauptfarbe " + name);
        assert.equal(grund("zurueck"), grund("weiter")); assert.notEqual(grund("weiter"), "#1A1B1E"); assert.ok(1.05 / (hell(grund("weiter")) + 0.05) >= 4.5, name); assert.equal(grund("play"), "#1A1B1E");
    }
    await melde(musik({ bild: "CLila", spielt: false })); merken("Lila, Pause"); await melde(video({ bild: "CLila", kannSpulen: false })); merken("Lila, spulen geht nicht");
    await melde(musik({ bild: "anderes" })); assert.equal(grund("weiter"), "#1A1B1E"); await melde({ typ: "bild", id: "CX", daten: cover, farbe: '"/><x' }); await melde(musik({ bild: "CX" })); assert.equal(grund("weiter"), "#1A1B1E");
    await melde({ typ: "bild", id: "C", daten: cover }); await melde(musik({ bild: "C" })); merken("Musik, helles Cover");
    assert.match(text("play"), /^1:23 \/ 3:45$/); assert.equal(text("weiter"), "Kurzer | Titel"); assert.match(svg("play"), /<image/);
    await warte(2100); assert.match(text("play"), /^1:25/); console.log("Zeit     : läuft selbst weiter");
    await druck("weiter"); await druck("zurueck"); await druck("play"); await warte(100); assert.equal(nimm(), "vor@1 zurueck@1 play@1");
    await druck("weiter", 1750); await warte(700); assert.equal(nimm(), "spulen10@1 spulen10@1 spulen10@1"); await druck("zurueck", 800); await warte(700); assert.equal(nimm(), "spulen-10@1");
    antworte = () => false; await druck("weiter", 1800); await warte(100); assert.equal(nimm(), "spulen10@1"); assert.equal(warnungen("weiter"), 1); antworte = () => true; console.log("Musik    : kurz = Song, halten = spulen, Fehlschlag warnt einmal");

    await melde(video()); merken("Browser, langer Titel"); assert.match(text("zurueck"), /^10 \| Kanalname$/); assert.match(text("weiter"), /^10 \| /);
    await druck("weiter"); await druck("zurueck"); await warte(100); assert.equal(nimm(), "spulen10@2 spulen-10@2");
    await druck("weiter", 1500); await druck("zurueck", 1500); await warte(100); assert.equal(nimm(), "vor@2 zurueck@2"); console.log("Browser  : kurz = 10 s, halten = Video, nur einmal");
    for (const app of ["Chrome", "firefox.exe", "0123456789ABCDEF", "FEDCBA9876543210", "Brave.ABCDEFGHIJKLMNOPQRSTUVWXYZ", "MSEdge.UserData.Profile1", "Chrome._crx_abc"]) { await melde(video({ app })); assert.match(text("weiter"), /^10/, app); }
    for (const app of ["SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "{6D809377-6AF0-444B-8957-A3773F02200E}\\VideoLAN\\VLC\\vlc.exe", "app.legcord.Legcord"]) { await melde(musik({ app })); assert.doesNotMatch(text("weiter"), /^10/, app); }

    // Halten darf nicht weiterlaufen, wenn die Seite wechselt.
    await melde(musik()); taste("keyDown", "weiter"); await warte(700); taste("willDisappear", "weiter"); await warte(1200); assert.equal(nimm(), "spulen10@1"); taste("willAppear", "weiter"); await warte(100);

    await melde(video({ dauer: 0, pos: 4000, kannSpulen: false })); merken("Livestream, spulen geht nicht"); assert.equal(text("play"), "0:04"); assert.match(svg("weiter"), /#5C5F66/);
    await melde(video({ pos: 5025000, dauer: 38445000, spielt: false, titel: "日本語のとても長いタイトルの動画です本当に長い", interpret: "Größe & <Maß> \"Ü\" \ud800 \u0007 😀👨‍👩‍👧 Fußballübertragung" })); merken("Pause, lange Laufzeit, Sonderzeichen"); assert.match(text("play"), /1:23:45/);
    await melde(musik({ titel: "Rechtsschutzversicherungsgesellschaften", interpret: "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW MMMMMMMMMMMMMM" })); merken("Überlange Wörter"); assert.match(text("zurueck"), /…$/);
    await melde(musik({ titel: "The Quick Brown Fox (feat. Jumping Dogs) - Remastered 2011 Deluxe Edition", interpret: "Künstlerin, Zweiter Künstler, Dritte Person" })); merken("Musik, viele Interpreten");
    await melde(musik({ titel: "ЖЖЖЩЩЩ ШШШШШШШШ ЮЮЮ", interpret: "ΩΩΩΩΩΩΩΩΩΩ ΜΜΜΜΜΜΜ" })); merken("Kyrillisch, Griechisch");
    for (const m of ev.filter((e) => e.event === "setImage")) assert.ok(m.payload.image.length > 100);

    await melde(video({ titel: "Jäger Übung ggqqpp", interpret: "Drei kurze Zeilen hier" })); merken("Drei Zeilen, Ober- und Unterlängen");
    for (const art of ["zurueck", "weiter"]) for (const [, y, px] of svg(art).matchAll(/<text x="72" y="([\d.]+)"[^>]*font-size="(\d+)"/g)) if (+y > 60) { assert.ok(y - px * 0.8 > 61, "Text im Symbol"); assert.ok(+y + px * 0.25 < 142, "Text unten abgeschnitten"); }
    // Gleiche Meldung noch einmal: kein neues Bild.
    await melde(musik({ spielt: false })); n = ev.length; await melde(musik({ spielt: false })); await warte(1500); assert.equal(ev.length, n); console.log("Ruhe     : ohne Änderung kein neues Bild");
    // Cover-Seite: 14 Tasten mit eigenem Bildteil. Beim Seitenwechsel bleibt der Helfer, und das Bild ist sofort da.
    const vb = verbindungen;
    await melde({ typ: "bild", id: "G", daten: cover, farbe: "#1c3faa", kacheln: teile }); await melde(musik({ bild: "G" })); alle("willDisappear"); await warte(100);
    const rolle = { 11: "zurueck", 12: "play", 13: "weiter" }, gross = (event) => { for (let i = 0; i < 14; i++) sende({ event, context: `G${i}`, action: `local.medien.${rolle[i] ?? "kachel"}`, payload: { settings: rolle[i] ? { gross: true } : {}, coordinates: { column: i % 5, row: Math.floor(i / 5) } } }); };
    const g = (i) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === `G${i}`).at(-1)?.payload.image ?? "");
    gross("willAppear"); await warte(300); assert.equal(verbindungen, vb, "Helfer bleibt beim Seitenwechsel");
    for (let i = 0; i < 14; i++) { assert.equal((g(i).match(/<image/g) ?? []).length, 1, `Taste ${i}`); assert.ok(g(i).includes(`${cover}#${i}"`), `Taste ${i}`); }
    assert.match(g(12), /1:2\d \/ 3:45/); assert.match(g(13), /Kurzer/); nimm(); for (const c of ["G0", "G13"]) { sende({ event: "keyDown", context: c, action: "x" }); await warte(60); sende({ event: "keyUp", context: c, action: "x" }); } await warte(100); assert.equal(nimm(), "vor@1");
    n = ev.length; await warte(1200); assert.ok(ev.slice(n).every((e) => e.context === "G12"), "Nur die Zeit darf neu gezeichnet werden");
    // Das Cover ist unten genauso hell wie oben: beim Abspielen nirgends abgedunkelt, bei Pause überall gleich.
    { const schleier = (i) => g(i).match(/<rect width="144" height="144" fill="#000" fill-opacity="([\d.]+)"/)?.[1] ?? "0", zeile = (name) => reihen.push(`<div style="color:#fff;font:16px Segoe UI">${name}<div style="display:flex;gap:10px;margin:4px 0 12px">${[4, 10, 11, 12, 13].map((i) => g(i).replace(/^data:.*?,/, "")).join("")}</div></div>`);
      for (let i = 0; i < 14; i++) assert.equal(schleier(i), "0", `Taste ${i}`); zeile("Seite 3 läuft");
      await melde(musik({ bild: "G", spielt: false })); for (let i = 0; i < 14; i++) assert.equal(schleier(i), "0.5", `Taste ${i}`); zeile("Seite 3 Pause"); }
    await melde({ typ: "stand", id: 0 }); assert.doesNotMatch(g(0), /<image/); gross("willDisappear"); alle("willAppear"); await warte(200);
    // Blättern mit Cover: erst beim Loslassen, Seite 1 heißt hier 0.
    const pfeil = (event) => sende({ event, context: "P", action: "local.medien.seite", device: "D", payload: { settings: { seite: 1 }, coordinates: { column: 4, row: 2 } } }), wechsel = () => ev.filter((e) => e.event === "switchToProfile");
    await melde(musik({ bild: "G" }));
    // Fürs Haustier: Browser zählt als Video, alles andere als Musik.
    const gemeldet = () => JSON.parse(fs.readFileSync(path.join(process.env.STREAMDECK_ZUSTAND, "medien.json"), "utf8")).wert;
    assert.equal(gemeldet(), "spielt"); await melde(musik({ bild: "G", app: "msedge.exe" })); assert.equal(gemeldet(), "video"); await melde(musik({ bild: "G" }));
    pfeil("willAppear"); await warte(100); assert.ok(decodeURIComponent(ev.filter((e) => e.context === "P").at(-1).payload.image).includes(`${cover}#14"`));
    pfeil("keyDown"); await warte(80); assert.equal(wechsel().length, 0); pfeil("keyUp"); await warte(80); assert.deepEqual(wechsel(), [{ event: "switchToProfile", context: "U", device: "D", payload: { profile: "Claude-Seiten", page: 0 } }]); pfeil("willDisappear");
    // Ganz links zeigt der Pfeil nach links und führt hier zu Seite 2.
    const links = (event) => sende({ event, context: "Q", action: "local.medien.seite", device: "D", payload: { settings: { seite: 2 }, coordinates: { column: 0, row: 2 } } }), form = (c) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === c).at(-1).payload.image).match(/id="(links|rechts)"/)[1];
    links("willAppear"); await warte(100); assert.equal(form("Q"), "links"); assert.equal(form("P"), "rechts"); links("keyDown"); links("keyUp"); await warte(80); assert.equal(wechsel().at(-1).payload.page, 1); links("willDisappear");
    // Pfeil mit "soundseite": zur zuletzt benutzten Soundseite, auch wenn das Soundboard gerade nicht läuft. Ohne brauchbare Datei zu Seite 3. Mit "farbe" ohne Cover.
    {
        const d = path.join(process.env.STREAMDECK_ZUSTAND, "soundseite.json"), z = (event, farbe) => sende({ event, context: "Z", action: "local.medien.seite", device: "D", payload: { settings: { seite: 3, soundseite: true, ...(farbe && { farbe }) }, coordinates: { column: 4, row: 2 } } }), bild = () => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === "Z").at(-1).payload.image);
        z("willAppear", "#C2603F"); await warte(100); assert.equal(form("Z"), "rechts"); assert.ok(bild().includes('fill="#C2603F"') && !bild().includes("<image"));
        for (const [inhalt, page] of [[null, 2], ['{"pid":1,"wert":9}', 8], ['{"pid":1,"wert":5}', 4], ['{"pid":1,"wert":3}', 2], ['{"pid":1,"wert":4}', 2], ['{"pid":1,"wert":"9"}', 2], ["{halb", 2], ["null", 2]]) {
            if (inhalt === null) fs.rmSync(d, { force: true }); else fs.writeFileSync(d, inhalt); const n = wechsel().length; z("keyDown"); await warte(30); assert.equal(wechsel().length, n); z("keyUp"); await warte(80); assert.equal(wechsel().length, n + 1); assert.equal(wechsel().at(-1).payload.page, page, String(inhalt));
        }
        // Mit gewähltem großem Tier bleibt der farbige Pfeil, wie er ist, und zählt nicht als Cover-Seite.
        sende({ event: "didReceiveDeepLink", payload: { url: "/ansicht/1" } }); await warte(200); assert.ok(bild().includes('fill="#C2603F"')); assert.equal(JSON.parse(fs.readFileSync(path.join(process.env.STREAMDECK_ZUSTAND, "grosstier.json"), "utf8")).wert, "nein"); sende({ event: "didReceiveDeepLink", payload: { url: "/ansicht/0" } });
        z("willDisappear"); fs.rmSync(d, { force: true }); await warte(100); console.log("Soundseite: Pfeil führt zur zuletzt benutzten");
    }
    // Kachel mit "starten": Befehl läuft einmal, auch bei doppeltem Druck, Bild bleibt gleich, nur ein Fehlschlag warnt.
    {
        const datei = path.join(require("node:os").tmpdir(), `streamdeck-test-starten-${process.pid}`), skript = `${datei}.js`;
        fs.writeFileSync(skript, `require("node:fs").appendFileSync(${JSON.stringify(datei)}, "x"); setTimeout(() => process.exit(Number(process.argv[2])), 400);`);
        const k = (event, context, code) => sende({ event, context, action: "local.medien.kachel", payload: { settings: code === undefined ? {} : { starten: `"${process.execPath}" "${skript}" ${code}` }, coordinates: { column: 4, row: 0 } } });
        const druck = (c) => { k("keyDown", c); k("keyUp", c); }, zahl = () => (fs.existsSync(datei) ? fs.readFileSync(datei, "utf8").length : 0), von = (c, art) => ev.filter((e) => e.context === c && e.event === art);
        try {
            k("willAppear", "K0"); k("willAppear", "K1", 0); k("willAppear", "K2", 3); await warte(150);
            const bilder = von("K1", "setImage").length; assert.equal(von("K1", "setImage").at(-1).payload.image, von("K0", "setImage").at(-1).payload.image);
            druck("K0"); druck("K1"); druck("K1"); await warte(1000); assert.equal(zahl(), 1); assert.equal(von("K1", "showAlert").length, 0); assert.equal(von("K1", "setImage").length, bilder);
            druck("K1"); await warte(1000); assert.equal(zahl(), 2);
            druck("K2"); await warte(1000); assert.equal(zahl(), 3); assert.equal(von("K2", "showAlert").length, 1);
        } finally { for (const c of ["K0", "K1", "K2"]) k("willDisappear", c); for (const d of [datei, skript]) fs.rmSync(d, { force: true }); }
        console.log("Starten  : Kachel führt Befehl aus, Bild bleibt, Fehlschlag warnt");
    }
    } else await melde({ typ: "bild", id: "G", daten: cover, farbe: "#1c3faa", kacheln: teile });
    // Kachel mit "ansicht": Cover, dann jedes Tier groß über alle 15 Tasten, dann wieder Cover.
    if (haelfte !== "1") {
        const rollen = { 10: "seite", 11: "zurueck", 12: "play", 13: "weiter", 14: "seite" }, FARBEN = ["#2F7FC1", "#A89878", "#DE7A2C", "#C98B4C", "#FFD42E", "#5B869E"], ordner = process.env.STREAMDECK_ZUSTAND;
        const s = (event, i) => sende({ event, context: `T${i}`, action: `local.medien.${rollen[i] ?? "kachel"}`, device: "D", payload: { settings: i === 0 ? { ansicht: true } : i === 10 ? { seite: 3 } : i === 14 ? { seite: 1 } : rollen[i] ? { gross: true } : {}, coordinates: { column: i % 5, row: Math.floor(i / 5) } } });
        const alleT = (event) => { for (let i = 0; i < 15; i++) s(event, i); }, t = (i) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === `T${i}`).at(-1)?.payload.image ?? ""), zusammen = () => Array.from({ length: 15 }, (_, i) => t(i)).join("");
        const tipp = async (i, ms = 250) => { s("keyDown", i); await warte(60); s("keyUp", i); await warte(ms); }, wert = (n) => JSON.parse(fs.readFileSync(path.join(ordner, `${n}.json`), "utf8")).wert, lege = (n, w) => fs.writeFileSync(path.join(ordner, `${n}.json`), JSON.stringify({ pid: process.pid, wert: w }));
        const reihe = (name) => reihen.push(`<div style="color:#fff;font:16px Segoe UI">${name}<div style="display:grid;grid-template-columns:repeat(5,144px);gap:40px;margin:4px 0 24px">${Array.from({ length: 15 }, (_, i) => t(i).replace(/^data:.*?,/, "")).join("")}</div></div>`);
        await melde(musik({ bild: "G" })); alleT("willAppear"); await warte(300); assert.equal((zusammen().match(/<image/g) ?? []).length, 15); assert.doesNotMatch(t(0), /<g id="rand"/, "kein Symbol oben links"); assert.equal(wert("grosstier"), "nein");
        await tipp(5); assert.ok(t(5).includes("<image"), "andere Kacheln tun auf dem Cover nichts");
        let rate = 0;
        if (haelfte === "2") {
        for (const [k, farbe] of FARBEN.entries()) {
            await tipp(0); for (let i = 0; i < 15; i++) assert.ok(t(i).includes(`${cover}#${i}"`) && !t(i).includes('<rect width="144"'), `Tier ${k}: Cover dahinter, Taste ${i}`); assert.ok(zusammen().includes(farbe), `Tier ${k}: Farbe`); for (const andere of FARBEN) if (andere !== farbe) assert.ok(!zusammen().includes(andere), `Tier ${k}: ${andere}`);
            assert.doesNotMatch(t(0), /<g id="rand"/); assert.match(t(10), /id="links"/); assert.match(t(14), /id="rechts"/); assert.match(t(12), /id="play"/); assert.equal(wert("grosstier"), "ja");
        }
        // Tanzt, schwitzt und tippt auch groß, obwohl die anderen Tasten nicht zu sehen sind
        lege("auslastung", "heiss"); lege("claude", "arbeitet"); await warte(1300); for (const f of ["#FFE066", "#74C0FC", "#CED4DA"]) assert.ok(zusammen().includes(f), `groß: ${f}`); reihe("Großes Tier: Musik, Hitze, Claude arbeitet");
        lege("auslastung", "ruhig"); lege("claude", "ruhig"); await tipp(7, 400); assert.ok(zusammen().includes("#FF6B81"), "Streicheln"); reihe("Großes Tier: gestreichelt");
        await tipp(7, 60); await tipp(7, 60); await tipp(7, 350); assert.ok(!zusammen().includes("#FF6B81"), "Kitzeln"); reihe("Großes Tier: gekitzelt");
        // Das Cover liegt nur bei laufender Musik hinter dem Tier: nicht bei Pause, bei Videos im Browser oder wenn Claude wartet. Boxen gibt es nur bei Musik ohne Cover.
        const bilder = () => (zusammen().match(/<image/g) ?? []).length, boxen = () => zusammen().includes("#16181D");
        const korb = () => /#C68A4E|#634527/i.test(zusammen()); /* nachts halb so hell */ assert.equal(bilder(), 15); assert.ok(!boxen() && !korb(), "keine Deko auf dem Cover");
        await melde(musik({ bild: "G", spielt: false })); await warte(400); assert.equal(bilder(), 0, "Pause"); assert.ok(!boxen() && korb(), "bei Pause ist die Umgebung da"); reihe("Großes Tier: Musik in Pause");
        await melde(video({ bild: "G" })); await warte(400); assert.equal(bilder(), 0, "Video"); reihe("Großes Tier: Video im Browser, ohne Cover");
        await melde(musik({ bild: "G" })); lege("claude", "wartet"); await warte(1300); assert.equal(bilder(), 0, "Claude wartet"); assert.match(zusammen(), /#E8590C|#B84508/); lege("claude", "ruhig"); await warte(1300); assert.equal(bilder(), 15, "danach wieder Cover"); reihe("Großes Tier: Musik auf dem Cover");
        await melde(musik({ bild: "" })); await warte(700); assert.equal(bilder(), 15, "Songwechsel: altes Cover bleibt kurz"); assert.ok(!boxen()); await warte(2400); assert.equal(bilder(), 0); assert.ok(boxen(), "Boxen bei Musik ohne Cover"); await melde({ typ: "stand", id: 0 }); await warte(400); assert.ok(!boxen(), "ohne Musik keine Boxen"); assert.match(t(12), /id="play"/); reihe("Großes Tier: es läuft nichts"); await melde(musik({ bild: "G" })); nimm(); await tipp(13); assert.equal(nimm(), "vor@1");
        const n0 = ev.length; await warte(3000); rate = (ev.length - n0) / 3; assert.ok(rate <= 15 * 4.5, `${rate} Bilder je Sekunde`);
        }
        // Nach dem letzten Pixeltier kommen Miu, Yoru, Ai, Suisei, Lucia und Nagi. In Teil 3 sind auch die sechs Tiere davor gemalt: in ihrer eigenen Umgebung, nie mit Albumcover. Unten liegen dieselben kleinen Zeichen, geprüft wird jede Taste.
        const namen = haelfte === "3" ? M.zwoelf.REIHE : ["miu", "yoru"]; let m;
        for (const wer of namen.map(M.zwoelf.anzeige)) {
            if (haelfte === "3" && ["Miu", "Yoru"].includes(wer)) { await tipp(0); continue; } // die prüft Teil 2
            const welche = gemalt[wer.toLowerCase()];
            const eigene = new Set(M.verzeichnis(welche.ordner).keys());
            const hat = (was, da, weg = []) => { for (let i = 0; i < 15; i++) { const x = t(i), da = M.teileIn(x, karte); assert.ok(da.has("grund") && !da.has("unbekannt") && !x.includes("<svg", 60), `${was}: Taste ${i} ohne ${wer}`); assert.ok([...x.matchAll(M.BILD)].every(([, , d]) => eigene.has(d)), `${was}: Taste ${i} zeigt nicht ${wer}`); assert.ok(!x.includes(cover) && !/undefined|NaN/.test(x.replace(/base64,[A-Za-z0-9+/=]+/g, "") /* in Bilddaten steht zufällig auch mal NaN */), `${was}: Taste ${i} mit Cover oder kaputt`); assert.match(x.slice(0, 260), /xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink"/); } const alles = M.teileIn(zusammen(), karte); for (const f of da) assert.ok(alles.has(f), `${was}: ${f} fehlt, da ist ${[...alles]}`); for (const f of weg) assert.ok(!alles.has(f), `${was}: ${f} zu viel`); for (const f of haelfte === "3" ? FARBEN : FARBEN.slice(0, 1)) assert.ok(!zusammen().includes(f), `${was}: gepixeltes Tier`); assert.match(t(10), /id="links"/); assert.match(t(12), /id="play"/); assert.match(t(14), /id="rechts"/); reihe(`${wer}: ${was}`); };
            // Nach dem Umschalten höchstens 1 s warten, bis ein Teil da ist
            const kommt = async (f) => { for (let i = 0; i < 12 && !M.teileIn(zusammen(), karte).has(f); i++) await warte(100); };
            await tipp(0, 400); assert.equal(wert("grosstier"), "ja"); hat("Musik mit Cover", ["kopfhoerer"]); const ab = ev.length; const s0 = welche.attrappe ? 2 : 4; await warte(s0 * 1000); const kb = ev.slice(ab).filter((e) => /^T/.test(e.context ?? "")).reduce((s, e) => s + JSON.stringify(e).length, 0) / s0 / 1024, zahl = ev.slice(ab).filter((e) => /^T/.test(e.context ?? "")).length / s0;
            assert.ok(zahl <= 15 * 4.5, `${wer}: ${zahl} Kacheln je Sekunde`); console.log(`${wer.padEnd(9)}: bei Musik ${zahl.toFixed(0)} Kacheln und ${kb.toFixed(0)} KB je Sekunde${welche.attrappe ? " (nur Attrappe, sagt nichts über die Menge)" : ""}`); if (!welche.attrappe) assert.ok(kb <= 440, `${wer}: zu viele Daten`);
            lege("claude", "wartet"); await warte(1300); await kommt("hand_winkt"); hat("Claude wartet", ["hand_winkt"]); lege("claude", "arbeitet"); await warte(1300); await kommt("laptop"); hat("Claude arbeitet zu Musik", ["laptop", "kopfhoerer"]); lege("claude", "ruhig"); await warte(1300);
            // Dinge kommen und gehen weich, das dauert bis zu 0,75 s
            await melde(video({ bild: "G" })); await warte(1000); hat("Video im Browser", ["popcorn"], ["kopfhoerer", "laptop"]); await melde(musik({ bild: "G", spielt: false })); await warte(wer === "Yoru" ? 3500 : 1000); /* aufgestützt behält sie es noch 2 s und legt sich dann hin */ hat("Musik in Pause", [], ["popcorn", "kopfhoerer"]);
            await tipp(7, 400); assert.ok(M.teileIn(zusammen(), karte).has("augen_zu"), `${wer}: Streicheln`); await tipp(7, 60); await tipp(7, 60); await tipp(7, 350); hat("gekitzelt", ["augen_zu", "mund_offen"]); await melde(musik({ bild: "G" })); nimm(); await tipp(13); assert.equal(nimm(), "vor@1", `${wer}: Weiter bleibt benutzbar`); assert.equal(ev.filter((e) => e.event === "showAlert" && /^T/.test(e.context ?? "")).length, 0);
        }
        if (haelfte === "2") for (const wer of M.zwoelf.FIGUREN) { await tipp(0, 400); assert.ok(M.teileIn(t(7), karte).has("grund") && !zusammen().includes(cover), `${wer}: kommt nach Yoru`); } // genauer in Teil 3
        await tipp(0); assert.equal((zusammen().match(/<image/g) ?? []).length, 15, "wieder Cover"); assert.ok(!t(5).includes("crispEdges"), "Tier weg"); assert.equal(wert("grosstier"), "nein"); m = ev.filter((e) => e.context !== "T12" && e.context !== "M").length; await warte(700); assert.equal(ev.filter((e) => e.context !== "T12" && e.context !== "M").length, m, "Cover steht still");
        // Seitenwechsel: das gewählte Tier bleibt gewählt, zeichnet aber nicht weiter
        const gehe = async (n) => { sende({ event: "didReceiveDeepLink", payload: { url: `/ansicht/${n}` } }); await warte(400); }, alleSind = (wer) => { const eigene = new Set(M.verzeichnis(gemalt[wer].ordner).keys()); return Array.from({ length: 15 }, (_, i) => t(i)).every((x) => M.teileIn(x, karte).has("grund") && [...x.matchAll(M.BILD)].every(([, , d]) => eigene.has(d))); };
        const panflam = () => (haelfte === "3" ? alleSind("panflam") : zusammen().includes(FARBEN[2]));
        for (const wer of [...M.zwoelf.FIGUREN].reverse()) { const nr = M.zwoelf.FELL[wer] + 1; await gehe(nr); assert.ok(alleSind(wer), `/ansicht/${nr} ist ${wer}`); } await gehe(0); assert.ok(zusammen().includes(cover) && !t(5).includes("crispEdges"), "/ansicht/0 ist nur das Cover"); await gehe(3); assert.ok(panflam()); alleT("willDisappear"); await warte(200); assert.equal(wert("grosstier"), "nein"); m = ev.filter((e) => /^T/.test(e.context ?? "")).length; await warte(700); assert.equal(ev.filter((e) => /^T/.test(e.context ?? "")).length, m);
        alleT("willAppear"); await warte(200); assert.ok(ev.filter((e) => /^T/.test(e.context ?? "")).length >= m + 15 && panflam()); for (let i = 3; i <= M.zwoelf.REIHE.length; i++) await tipp(0); assert.ok(t(0).includes("<image") && !t(0).includes("crispEdges")); alleT("willDisappear"); for (const n of ["auslastung", "claude"]) fs.rmSync(path.join(ordner, `${n}.json`), { force: true });
        console.log(`Tier     : groß, ${haelfte === "3" ? "alle zwölf gemalt, nie auf dem Cover" : `gepixelt auf dem Cover, mit Tanz, Hitze und Laptop, ${rate.toFixed(0)} Kacheln je Sekunde`}`);
    }
    if (haelfte === "1") {
    console.log("Cover    : Seite mit 14 Teilen, Wechsel ohne Neustart");
    // Andere Seite: Helfer weg, keine Bilder. Danach wieder da.
    const v = verbindungen; let zu = false; leitung.on("close", () => (zu = true)); await melde(musik()); alle("willDisappear"); await warte(2000); assert.ok(zu, "Helfer muss enden"); n = ev.length; await warte(1500); assert.equal(ev.length, n);
    alle("willAppear"); await bis(() => verbindungen === v + 1, "neuer Helfer"); await warte(200); await melde(musik()); assert.match(text("play"), /1:23/); console.log("Seite    : Helfer endet und kommt wieder");
    // Helfer stürzt ab: graue Symbole, Druck warnt, später Neustart.
    leitung.destroy(); await warte(500); assert.equal(text("play"), ""); await druck("play"); await warte(100); assert.equal(warnungen("play"), 1); await bis(() => verbindungen === v + 2, "Neustart nach Absturz", 12000); console.log("Absturz  : Helfer startet neu");
    }
    assert.doesNotMatch(protokoll(), /Titel|Band|Kanalname/);
    kanal.close();
}

const helferPids = (pid) => execFileSync("powershell.exe", ["-NoProfile", "-Command", `@(Get-CimInstance Win32_Process -Filter "Name='Medien.exe' and ParentProcessId=${pid}").ProcessId -join ','`], { encoding: "utf8" }).trim();
const prozess = (pid) => JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-Command", `$p=Get-Process -Id ${pid}; @{ws=[int]($p.WorkingSet64/1MB);privat=[int]($p.PrivateMemorySize64/1MB);cpu=$p.TotalProcessorTime.TotalMilliseconds}|ConvertTo-Json -Compress`], { encoding: "utf8" }));

function wav(sekunden) { // Leises Rauschen eines 220-Hz-Tons, 8 Bit, 8 kHz
    const n = sekunden * 8000, b = Buffer.alloc(44 + n); b.write("RIFF"); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
    for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(2 * Math.sin((i * 220 * 2 * Math.PI) / 8000)); return b;
}

async function echt() {
    const titel = `Testlauf ${crypto.randomBytes(4).toString("hex")} <&> "ä"`, ton = wav(300), bild = fs.readFileSync(process.env.STREAMDECK_COVER ?? path.join(path.dirname(plugin), "bilder", "plugin.png")); // STREAMDECK_COVER = eigenes Testbild (PNG)
    const seite = `<meta charset="utf-8"><title>Test</title><audio id="a" src="/ton.wav" loop></audio><script>
        window.vor=0;window.zurueck=0;const m=navigator.mediaSession;
        m.metadata=new MediaMetadata({title:${JSON.stringify(titel)},artist:"Testkanal",artwork:[{src:"/bild.png",sizes:"256x256",type:"image/png"}]});
        m.setActionHandler("nexttrack",()=>vor++);</script>`;
    const web = http.createServer((q, r) => {
        if (q.url === "/ton.wav") { const [, a, b] = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? "bytes=0-"), e = b ? +b : ton.length - 1; r.writeHead(206, { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Content-Range": `bytes ${a}-${e}/${ton.length}`, "Content-Length": e - a + 1 }); return r.end(ton.subarray(+a, e + 1)); }
        if (q.url === "/bild.png") { r.writeHead(200, { "Content-Type": "image/png" }); return r.end(bild); }
        r.writeHead(200, { "Content-Type": "text/html" }); r.end(seite);
    });
    await new Promise((r) => web.listen(0, "127.0.0.1", r));
    const seitenUrl = `http://127.0.0.1:${web.address().port}/`;

    // Eigenes Edge, stumm, außerhalb des Bildschirms.
    fs.rmSync(path.join(profil, "DevToolsActivePort"), { force: true });
    edge = spawn("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", [`--user-data-dir=${profil}`, "--remote-debugging-port=0", "--mute-audio", "--disable-features=CalculateNativeWinOcclusion", "--disable-backgrounding-occluded-windows", "--remote-allow-origins=*", "--autoplay-policy=no-user-gesture-required", "--no-first-run", "--no-default-browser-check", "--disable-sync", "--window-position=-3000,-3000", "--window-size=900,600", "about:blank"], { stdio: "ignore", windowsHide: true });
    const port = (await bis(() => { try { return fs.readFileSync(path.join(profil, "DevToolsActivePort"), "utf8").split("\n"); } catch { return null; } }, "Edge", 15000));
    const cdp = new WebSocket(`ws://127.0.0.1:${port[0].trim()}${port[1].trim()}`); await new Promise((r, f) => { cdp.onopen = r; cdp.onerror = () => f(new Error("Verbindung zu Edge abgelehnt")); });
    let nr = 0; const offen = new Map(); cdp.onmessage = ({ data }) => { const m = JSON.parse(data); offen.get(m.id)?.(m); offen.delete(m.id); };
    const ruf = (method, params = {}, sessionId) => new Promise((r, f) => { const uhr = setTimeout(() => f(new Error(`Edge antwortet nicht: ${method}`)), 10000); offen.set(++nr, (m) => { clearTimeout(uhr); r(m); }); cdp.send(JSON.stringify({ id: nr, method, params, sessionId })); });
    edge.zu = () => ruf("Browser.close");
    const ziel = (await ruf("Target.getTargets")).result.targetInfos.find((t) => t.type === "page").targetId;
    const sitzung = (await ruf("Target.attachToTarget", { targetId: ziel, flatten: true })).result.sessionId;
    const js = async (expression) => { const r = await ruf("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sitzung); return r.result?.result?.value; };
    const lage = async (s) => { const [soll, ist] = [await js(`(document.querySelector('.html5-main-video')||document.querySelector('audio,video')).currentTime`), zeit()]; console.log(`${s}: Seite ${soll.toFixed(1)} s, Taste ${ist} s`); return Math.abs(soll - ist); };
    if (was === "echt") {
    await ruf("Page.navigate", { url: seitenUrl }, sitzung); await bis(() => js("!!window.a"), "Testseite");
    await js("void a.play()"); await bis(() => js("a.currentTime>0.5"), "Wiedergabe in Edge", 10000); console.log("Edge     : Testton läuft");

    start([path.join(path.dirname(plugin), "Medien.exe"), "--nur", titel]); await bis(() => sende, "Verbindung"); await warte(200); alle("willAppear");
    await bis(() => /\d \/ 5:00/.test(text("play")), "Zeit von Edge", 10000); await bis(() => /<image/.test(svg("play")), "Cover", 6000);
    // Cover-Seite mit echtem Zuschnitt, zum Ansehen mit Stegen wie am Gerät.
    { const rolle = { 11: "zurueck", 12: "play", 13: "weiter" }, g = (i) => decodeURIComponent(ev.filter((e) => e.event === "setImage" && e.context === `G${i}`).at(-1)?.payload.image ?? "").replace(/^data:.*?,/, "");
        const gross = (event) => { for (let i = 0; i < 14; i++) sende({ event, context: `G${i}`, action: `local.medien.${rolle[i] ?? "kachel"}`, payload: { settings: rolle[i] ? { gross: true } : {}, coordinates: { column: i % 5, row: Math.floor(i / 5) } } }); };
        gross("willAppear"); await warte(400); for (let i = 0; i < 14; i++) assert.match(g(i), /<image/, `Taste ${i}`);
        fs.writeFileSync(ausgabe + ".seite.html", `<meta charset="utf-8"><body style="margin:20px;background:#000;display:grid;grid-template-columns:repeat(5,144px);gap:40px">${Array.from({ length: 14 }, (_, i) => g(i)).join("")}</body>`); gross("willDisappear"); await warte(100); console.log("Cover    : Seite mit echten Kacheln"); }
    assert.equal(text("zurueck"), "10 | Testkanal"); assert.match(text("weiter").replace(/ \| /g, " "), /^10 Testlauf/); console.log("Edge     : Titel, Kanal, Zeit, Länge und Cover kommen an"); merken("Echt: Edge mit Testseite");
    assert.ok((await lage("Zeit     ")) < 1.6);
    const vorher = await js("a.currentTime"); await druck("weiter"); await warte(900); const nach = await js("a.currentTime"); console.log(`Vor      : ${vorher.toFixed(1)} -> ${nach.toFixed(1)} s`); assert.ok(nach - vorher > 9 && nach - vorher < 13); assert.ok((await lage("danach   ")) < 1.6);
    const v2 = await js("a.currentTime"); await druck("weiter"); await druck("weiter"); await druck("weiter"); await warte(1200); const n2 = await js("a.currentTime"); console.log(`3x schnell: ${v2.toFixed(1)} -> ${n2.toFixed(1)} s`); assert.ok(n2 - v2 > 29 && n2 - v2 < 34);
    await druck("zurueck"); await warte(900); assert.ok((await js("a.currentTime")) < n2 - 7); assert.ok((await lage("Zurück   ")) < 1.6);
    await druck("weiter", 900); await warte(500); assert.equal(await js("vor"), 1); assert.equal(warnungen("weiter"), 0); console.log("Halten   : nächstes Video kommt genau einmal an");
    await druck("zurueck", 900); await warte(500); assert.equal(warnungen("zurueck"), 1); console.log("Halten   : ohne voriges Video Warnung");
    await druck("play"); await bis(() => js("a.paused"), "Pause"); await warte(600); const stehend = text("play"); assert.match(svg("play"), /id="play"/); await warte(1500); assert.equal(text("play"), stehend);
    const vp = await js("a.currentTime"); await druck("weiter"); await warte(900); assert.ok(Math.abs((await js("a.currentTime")) - vp - 10) < 1); assert.ok((await lage("In Pause ")) < 1.6); assert.equal(warnungen("weiter"), 0);
    await druck("play"); await bis(() => js("!a.paused"), "Weiterlaufen"); console.log("Play     : Pause, spulen in Pause und weiter");
    await js("a.playbackRate=2"); await warte(4000); assert.ok((await lage("2x schnell")) < 2.1); await js("a.playbackRate=1");

    const pid = +helferPids(kind.pid); const a = prozess(pid); await warte(15000); const b = prozess(pid); console.log(`Helfer   : ${b.ws} MB Arbeitsspeicher, ${b.privat} MB privat, ${(b.cpu - a.cpu).toFixed(0)} ms Rechenzeit in 15 s`); const pp = prozess(kind.pid); console.log(`Plugin   : ${pp.ws} MB, ${pp.cpu.toFixed(0)} ms Rechenzeit seit Start`);
    // Harter Abbruch des Plugins: Helfer muss sich selbst beenden.
    const alt = kind.pid; await stopp(); await warte(700); assert.equal(helferPids(alt), ""); console.log("Abbruch  : kein Helfer übrig");

    } else {
        const vergleich = "document.querySelector('.html5-main-video')";
        await ruf("Page.navigate", { url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ" }, sitzung);
        // Nur ablehnen, nie zustimmen oder anmelden.
        await bis(async () => { await js(`[...document.querySelectorAll('button')].find(b=>/^(Alle ablehnen|Reject all)$/i.test((b.innerText||'').trim()))?.click()`); await js(`void ${vergleich}?.play()?.catch(()=>{})`); await warte(500); return js(`!!navigator.mediaSession.metadata?.title && ${vergleich}?.currentTime>2 && !document.querySelector('.ad-showing')`); }, "YouTube-Wiedergabe", 45000);
        const yt = await js("navigator.mediaSession.metadata.title"), kanal = await js("navigator.mediaSession.metadata.artist");
        ev.length = 0; start([path.join(path.dirname(plugin), "Medien.exe"), "--nur", yt]); await warte(700); alle("willAppear");
        await bis(() => /\d \/ \d/.test(text("play")), "YouTube-Zeit", 10000); await warte(1500); merken("Echt: YouTube in Edge");
        console.log("YouTube  :", text("zurueck"), "||", text("play"), "||", text("weiter"), "|| Cover:", /<image/.test(svg("play")));
        assert.equal(text("zurueck").replace(/^10 \| /, "").replace(/ \| /g, " "), kanal); assert.ok((await lage("YouTube  ")) < 1.6);
        const y1 = await js(`${vergleich}.currentTime`); await druck("weiter"); await warte(1500); const y2 = await js(`${vergleich}.currentTime`); console.log(`YT vor   : ${y1.toFixed(1)} -> ${y2.toFixed(1)} s`); assert.ok(y2 - y1 > 9 && y2 - y1 < 13);
        await druck("zurueck"); await warte(1500); const y3 = await js(`${vergleich}.currentTime`); console.log(`YT zurück: ${y2.toFixed(1)} -> ${y3.toFixed(1)} s`); assert.ok(y3 < y2 - 6); assert.ok((await lage("YouTube  ")) < 1.6);
        await druck("play"); await bis(() => js(`${vergleich}.paused`), "YT Pause"); await druck("play"); await bis(() => js(`!${vergleich}.paused`), "YT weiter"); console.log("YT Play  : Pause und weiter");
        const adresse = await js("location.href"); await druck("zurueck", 900); await warte(1500); console.log("YT halten zurück: Warnungen", warnungen("zurueck"), "Video gewechselt:", (await js("location.href")) !== adresse);
        await druck("weiter", 900); await warte(4000); console.log("YT halten vor: Warnungen", warnungen("weiter"), "Video gewechselt:", (await js("location.href")) !== adresse);
    }
    web.close();
}

// Zen oder Firefox mit eigenem Profil. Die Testseite meldet ihre Lage selbst an den Test, eine Fernsteuerung ist nicht nötig.
async function zen() {
    const titel = `Testlauf ${crypto.randomBytes(4).toString("hex")}`, ton = wav(300), bild = fs.readFileSync(path.join(path.dirname(plugin), "bilder", "plugin.png")); let l = null;
    const web = http.createServer((q, r) => {
        if (q.url === "/ton.wav") { const [, a, b] = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? "bytes=0-"), e = b ? +b : ton.length - 1; r.writeHead(206, { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Content-Range": `bytes ${a}-${e}/${ton.length}`, "Content-Length": e - a + 1 }); return r.end(ton.subarray(+a, e + 1)); }
        if (q.url === "/bild.png") { r.writeHead(200, { "Content-Type": "image/png" }); return r.end(bild); }
        if (q.url.startsWith("/lage?")) { l = JSON.parse(decodeURIComponent(q.url.slice(6))); r.writeHead(204); return r.end(); }
        // STREAMDECK_SPAET=<ms>: Titel, Kanal und Bild erst später setzen, wie YouTube (zeigt Erweiterungen, die sie abfangen).
        // Wie YouTube: Position melden und "seekto" annehmen. Mit STREAMDECK_OHNE_SEEKTO=1 beides weglassen.
        r.writeHead(200, { "Content-Type": "text/html" }); r.end(`<meta charset="utf-8"><title>${process.env.STREAMDECK_SPAET ? titel : "Test"}</title><audio id="a" src="/ton.wav" loop autoplay></audio><script>window.vor=0;const m=navigator.mediaSession;
            setTimeout(()=>{m.metadata=new MediaMetadata({title:"${titel}",artist:"Testkanal",artwork:[{src:"/bild.png",sizes:"256x256",type:"image/png"}]});},${+(process.env.STREAMDECK_SPAET ?? 0)});m.setActionHandler("nexttrack",()=>vor++);
            if(${!process.env.STREAMDECK_OHNE_SEEKTO}){m.setActionHandler("seekto",(d)=>{a.currentTime=d.seekTime;});setInterval(()=>a.duration&&m.setPositionState({duration:a.duration,position:a.currentTime,playbackRate:a.playbackRate}),1000);}
            a.play().catch(()=>{});setInterval(()=>fetch("/lage?"+encodeURIComponent(JSON.stringify({t:a.currentTime,p:a.paused,vor}))),100);</script>`);
    });
    await new Promise((r) => web.listen(0, "127.0.0.1", r));
    fs.mkdirSync(profil, { recursive: true });
    fs.writeFileSync(path.join(profil, "user.js"), `user_pref("media.autoplay.default",0);user_pref("media.autoplay.blocking_policy",0);user_pref("media.volume_scale","0.01");user_pref("browser.shell.checkDefaultBrowser",false);user_pref("zen.welcome-screen.seen",true);user_pref("browser.aboutwelcome.enabled",false);user_pref("app.update.enabled",false);user_pref("datareporting.policy.dataSubmissionEnabled",false);`);
    const b = spawn(process.env.STREAMDECK_ZEN ?? "C:\\Program Files\\Zen Browser\\zen.exe", ["--profile", profil, "--no-remote", ...(process.env.STREAMDECK_SICHTBAR ? [] : ["--headless"]), `http://127.0.0.1:${web.address().port}/`], { stdio: "ignore" });
    edge = { zu: async () => b.kill() };
    await bis(() => l?.t > 1, "Wiedergabe in Zen", 25000); console.log("Zen      : Testton läuft");
    start([path.join(path.dirname(plugin), "Medien.exe"), "--nur", titel]); await bis(() => sende, "Verbindung"); await warte(200); alle("willAppear");
    await bis(() => text("weiter"), "Titel aus Zen", 10000); await warte(2500); merken("Echt: Zen mit Testseite"); console.log("Zen      :", text("zurueck"), "||", text("play"), "||", text("weiter"), "|| Cover:", /<image/.test(svg("play")), "|| Seite:", l.t.toFixed(1));
    const v = l.t; await druck("weiter"); await warte(3000); console.log(`Vor      : ${v.toFixed(1)} -> ${l.t.toFixed(1)} s in 3 s, Taste ${text("play")}, Warnungen ${warnungen("weiter")}`);
    const z = l.t; await druck("zurueck"); await warte(3000); console.log(`Zurück   : ${z.toFixed(1)} -> ${l.t.toFixed(1)} s in 3 s, Taste ${text("play")}, Warnungen ${warnungen("zurueck")}`);
    await druck("weiter", 900); await warte(500); console.log("Halten   : nächstes Video", l.vor);
    await druck("play"); await bis(() => l.p, "Pause"); await druck("play"); await bis(() => !l.p, "weiter"); console.log("Play     : Pause und weiter");
    web.close();
}

(async () => {
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    await (was === "falsch" ? falsch() : was === "zen" ? zen() : echt());
    console.log("ALLES OK");
})().catch((e) => { console.error(e); console.error(protokoll()); console.error(text("zurueck"), "||", text("play"), "||", text("weiter")); process.exitCode = 1; }).finally(async () => {
    assert.doesNotMatch(reihen.join(""), /fill="#[0-9a-f]{8}"/i, "achtstellige Farben zeichnet die Elgato-Software schwarz");
    fs.writeFileSync(ausgabe, `<meta charset="utf-8"><body style="margin:12px;background:#444;columns:2">${reihen.join("").replaceAll('<div style="color', '<div style="break-inside:avoid;color')}</body>`);
    await stopp(); if (edge?.zu) await Promise.race([edge.zu(), warte(3000)]); setTimeout(() => process.exit(), 500);
});
