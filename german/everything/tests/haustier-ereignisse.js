// Haustier: neue Ereignisse mit erfundenen Zuständen, alle gleichzeitig. Aufruf: node haustier-ereignisse.js <plugin.js> <ausgabe.html>
process.env.STREAMDECK_AUFTRITT = "aus"; // keine Feiertage und Überraschungen, die prüft haustier-besonderes.js
const fs = require("node:fs"), http = require("node:http"), crypto = require("node:crypto"), assert = require("node:assert"), path = require("node:path"), os = require("node:os");
const { spawn } = require("node:child_process");
const [plugin, ausgabe] = process.argv.slice(2), warte = (ms) => new Promise((r) => setTimeout(r, ms));
// Name: [Zustände, Stunde, Tag, Farben die vorkommen müssen, Farben die fehlen müssen, Sonstiges]
const HUT = "#D6293E", SCHIRM = "#E64980", KAKAO = "#D9480F", ROD = "#8D5A2B", AKKU = "#CED4DB", PFLASTER = "#F2C9A0", KOPFHOERER = "#5865F2", SCHUETZER = "#FF8FAB", HERZ = "#FF6B81", FISCH = "#66D9E8", BESUCH = "#7048E8", SCHAL = "#C92A2A";
const M = require("./miu-attrappe.js"), gemalt = M.gemalte("", true, M.zwoelf.PIXELTIERE), { karte } = gemalt; // Gemalte werden mit nachgebauten Bildern geprüft: teile müssen vorkommen, ohne darf nicht, paket sind Outfit oder Szene und Bewegung. Die sechs Tiere sind gepixelt, außer der Fall sagt gemalt: true
const GEPIXELT = M.zwoelf.ohne(path.join(os.tmpdir(), "haustier-ereignisse"), M.zwoelf.PIXELTIERE);
const FAELLE = {
    Ruhe: [{}, 12, "06-15", [], [HUT, SCHIRM, KAKAO, ROD, AKKU, PFLASTER, KOPFHOERER, FISCH, BESUCH, SCHAL]],
    Fertig: [{ claude: "fertig" }, 12, "06-15", ["#2F9E44", "#FF8787"], []],
    Leer: [{ verbrauch: "leer" }, 12, "06-15", [AKKU], []],
    LeerNachts: [{ verbrauch: "leer" }, 2, "06-15", [AKKU, "#1B2244"], []],
    Kanal: [{ discord: "kanal" }, 12, "06-15", [KOPFHOERER], [PFLASTER]],
    KanalStumm: [{ discord: "kanal stumm" }, 12, "06-15", [KOPFHOERER, PFLASTER], []],
    KanalTaub: [{ discord: "kanal stumm taub" }, 12, "06-15", [SCHUETZER, PFLASTER], [KOPFHOERER]],
    StummDraussen: [{ discord: "stumm" }, 12, "06-15", [], [PFLASTER]],
    Aufnahme: [{ discord: "aufnahme" }, 12, "06-15", ["#495066"], []],
    Besuch: [{ freund: "JETZT" }, 12, "06-15", [BESUCH], []],
    Regen: [{ wetter: "regen" }, 12, "06-15", [SCHIRM], [HUT]],
    RegenMusik: [{ wetter: "regen", medien: "spielt" }, 12, "06-15", ["#FFE066"], [SCHIRM]],
    Schnee: [{ wetter: "schnee" }, 12, "01-15", [SCHAL], []],
    Sommer: [{ wetter: "sommer" }, 14, "06-15", ["#212121", "#FF99C8"], []],
    Morgens: [{}, 8, "06-15", [], [ROD], { lange: KAKAO }],
    Weg: [{ ruhe: "weg" }, 12, "06-15", [ROD], []],
    WegNachts: [{ ruhe: "weg" }, 2, "06-15", ["#1B2244"], [ROD]],
    Advent: [{}, 12, "12-10", [HUT], []],
    AdventKanal: [{ discord: "kanal" }, 12, "12-10", [HUT, KOPFHOERER], []],
    Silvester: [{}, 23, "12-31", ["#CC5DE8", "#10163A"], []],
    Neujahr: [{}, 1, "01-01", ["#CC5DE8", "#10163A"], []],
    Rutschen: [{}, 12, "06-15", [], [], { streich: "rutschen", lange: "#C3E4F5" }],
    Niesen: [{}, 12, "06-15", [], [], { streich: "niesen", lange: "#D0EBFF" }],
    Fisch: [{}, 12, "06-15", [], [], { streich: "fisch", lange: FISCH }],
    MimigmaRegen: [{ wetter: "regen" }, 12, "06-15", ["#7B5EA7", "#A89878"], [], { fell: 1 }],
    PanflamAngelt: [{ ruhe: "weg" }, 12, "06-15", [ROD, "#DE7A2C"], [], { fell: 2 }],
    EvoliAdvent: [{ discord: "kanal stumm" }, 12, "12-10", [HUT, PFLASTER, "#C98B4C"], [], { fell: 3 }],
    PikachuBlitz: [{}, 12, "06-15", ["#FFD42E"], [], { fell: 4, streich: "eigen", lange: "#FFF6A8" }],
    MiuTag: [{}, 12, "06-15", [], [HERZ, BESUCH], { fell: 6, paket: "tag-ruhe", teile: [], ohne: ["kopfhoerer", "headset", "laptop", "partyhut", "weihnachtsmuetze", "pflaster"] }],
    MiuRegen: [{ wetter: "regen" }, 12, "06-15", [], [], { fell: 6, paket: "regen-ruhe", teile: ["schirm"], ohne: ["schal", "eis"] }],
    MiuSchlaeft: [{}, 2, "06-15", [], [], { fell: 6, paket: "nacht-schlaf", teile: ["augen_zu"], ohne: ["mund_offen"] }],
    MiuFertig: [{ claude: "fertig" }, 12, "06-15", [], [], { fell: 6, paket: "tag-jubel", teile: ["hand_peace", "augen_zu"], ohne: ["laptop"] }],
    MiuWartet: [{ claude: "wartet" }, 12, "06-15", ["#F0601C"], [], { fell: 6, paket: "tag-ruhe", teile: ["hand_winkt"], ohne: ["laptop"] }],
    MiuLeer: [{ verbrauch: "leer" }, 12, "06-15", [], [], { fell: 6, paket: "tag-ruhe", teile: ["augen_halb"], ohne: [] }],
    MiuMusikAdvent: [{ medien: "spielt", discord: "kanal stumm" }, 12, "12-10", [], [], { fell: 6, paket: "tag-tanz", teile: ["headset", "weihnachtsmuetze", "pflaster"], ohne: ["headset_mikro", "kopfhoerer"] }],
    MiuTaub: [{ discord: "kanal stumm taub" }, 12, "06-15", [], [], { fell: 6, paket: "tag-ruhe", teile: ["schuetzer", "pflaster"], ohne: ["headset"] }],
    MiuAufnahme: [{ discord: "aufnahme" }, 12, "06-15", [], [], { fell: 6, paket: "tag-ruhe", teile: ["mikrofon"], ohne: ["pflaster"] }],
    MiuBesuch: [{ freund: "JETZT" }, 12, "06-15", [BESUCH], [], { fell: 6, paket: "tag-ruhe", teile: [], ohne: [] }],
    MiuRegenMusik: [{ wetter: "regen", medien: "spielt", discord: "kanal" }, 12, "12-15", [], [], { fell: 6, paket: "regen-tanz", teile: ["schirm", "headset", "weihnachtsmuetze"], ohne: ["schal", "kopfhoerer"] }],
    MiuSchnee: [{ wetter: "schnee" }, 12, "01-15", [], [], { fell: 6, paket: "tag-ruhe", teile: ["schal"], ohne: ["schirm", "eis"] }],
    MiuSommerHitze: [{ wetter: "sommer", auslastung: "heiss" }, 14, "06-15", [], [], { fell: 6, paket: "tag-ruhe", teile: ["backen_rot", "faecher"], ohne: ["eis", "schal"] }],
    MiuWeg: [{ ruhe: "weg" }, 12, "06-15", [], [ROD], { fell: 6, paket: "tag-ruhe", teile: ["buch"], ohne: [] }],
    MiuSilvester: [{}, 23, "12-31", [], [], { fell: 6, paket: "nacht-ruhe", teile: ["partyhut"], ohne: ["weihnachtsmuetze"] }],
    // Yoru: Die Szene hängt am Datum, hier also durch das ganze Plugin geprüft. Alle Fälle samt Nahaufnahme prüft yoru.js. Hält sie etwas in der Hand, kommen die Bilder der zweiten Pose (_auf)
    YoruWinter: [{}, 12, "01-15", [], [HERZ, BESUCH], { fell: 7, paket: "fenster-ruhe", teile: [], ohne: ["kopfhoerer", "headset", "laptop", "partyhut", "weihnachtsmuetze", "schneefall"] }],
    YoruFruehling: [{}, 12, "03-01", [], [], { fell: 7, paket: "wiese-ruhe", teile: [], ohne: ["schal"] }],
    YoruSommer: [{ wetter: "sommer" }, 14, "08-31", [], [], { fell: 7, paket: "wiese_auf-ruhe", teile: ["sonnenbrille", "eis"], ohne: ["schal"] }],
    YoruHerbst: [{}, 12, "09-01", [], [], { fell: 7, paket: "herbst-ruhe", teile: [], ohne: ["laptop"] }],
    YoruNovember: [{ claude: "arbeitet" }, 12, "11-30", [], [], { fell: 7, paket: "herbst-ruhe", teile: ["laptop"], ohne: [] }],
    YoruAdvent: [{ discord: "kanal" }, 12, "12-10", [], [], { fell: 7, paket: "fenster-ruhe", teile: ["weihnachtsmuetze", "headset"], ohne: ["partyhut"] }],
    YoruSchneeApril: [{ wetter: "schnee" }, 12, "04-10", [], [], { fell: 7, paket: "fenster-ruhe", teile: ["schal", "schneefall"], ohne: ["regenfall"] }],
    YoruRegenNachts: [{ wetter: "regen" }, 2, "06-15", [], [], { fell: 7, paket: "regen-schlaf", teile: ["regenfall", "augen_zu"], ohne: ["schneefall", "mund_offen"] }],
    YoruSchlaeft: [{}, 2, "06-15", [], [], { fell: 7, paket: "sterne-schlaf", teile: ["augen_zu"], ohne: ["mund_offen"] }],
    YoruRegenMusik: [{ wetter: "regen", medien: "spielt" }, 12, "12-15", [], [], { fell: 7, paket: "regen-tanz", teile: ["regenfall", "kopfhoerer", "weihnachtsmuetze"], ohne: ["schal"] }],
    YoruFertig: [{ claude: "fertig" }, 12, "06-15", [], [], { fell: 7, paket: "wiese_auf-jubel", teile: ["hand_peace", "augen_zu"], ohne: ["laptop"] }],
    YoruSilvester: [{}, 23, "12-31", [], [], { fell: 7, paket: "sterne-ruhe", teile: ["partyhut"], ohne: ["weihnachtsmuetze"] }],
    // Ai und Suisei: zwölf Szenen nach Jahreszeit, Regen und Nacht
    AiSommer: [{ wetter: "sommer" }, 14, "06-15", [], [HERZ, BESUCH], { fell: 8, paket: "sommer-ruhe", teile: ["sonnenbrille", "eis"], ohne: ["schal", "schirm", "laptop"] }],
    AiHerbst: [{ claude: "arbeitet" }, 12, "11-30", [], [], { fell: 8, paket: "herbst-ruhe", teile: ["laptop"], ohne: ["popcorn"] }],
    AiRegenMusik: [{ wetter: "regen", medien: "spielt", discord: "kanal" }, 12, "04-10", [], [], { fell: 8, paket: "fruehling_regen-tanz", teile: ["schirm", "headset"], ohne: ["schal", "kopfhoerer"] }],
    AiFertig: [{ claude: "fertig" }, 12, "03-01", [], [], { fell: 8, paket: "fruehling-jubel", teile: ["hand_peace", "augen_zu"], ohne: ["laptop"] }],
    AiSchnee: [{ wetter: "schnee" }, 12, "04-10", [], [], { fell: 8, paket: "winter-ruhe", teile: ["schal"], ohne: ["schirm", "eis"] }],
    AiSchlaeft: [{}, 2, "08-31", [], [], { fell: 8, paket: "sommer_nacht-schlaf", teile: ["augen_zu"], ohne: ["mund_offen"] }],
    SuiseiAdvent: [{ discord: "kanal stumm" }, 12, "12-10", [], [], { fell: 9, paket: "winter-ruhe", teile: ["weihnachtsmuetze", "headset", "pflaster"], ohne: ["headset_mikro", "partyhut"] }],
    SuiseiWartet: [{ claude: "wartet" }, 12, "06-15", ["#F0601C"], [], { fell: 9, paket: "sommer-ruhe", teile: ["hand_winkt"], ohne: ["laptop"] }],
    SuiseiWeg: [{ ruhe: "weg" }, 12, "09-01", [], [ROD], { fell: 9, paket: "herbst-ruhe", teile: ["buch"], ohne: [] }],
    SuiseiSilvester: [{}, 23, "12-31", [], [], { fell: 9, paket: "winter_nacht-ruhe", teile: ["partyhut"], ohne: ["weihnachtsmuetze"] }],
    SuiseiHitze: [{ auslastung: "heiss" }, 12, "06-15", [], [], { fell: 9, paket: "sommer-ruhe", teile: ["backen_rot", "faecher"], ohne: ["eis"] }],
    // Lucia und Nagi genauso
    LuciaFruehling: [{}, 12, "04-10", [], [HERZ, BESUCH], { fell: 10, paket: "fruehling-ruhe", teile: [], ohne: ["schal", "schirm", "laptop", "popcorn", "partyhut", "weihnachtsmuetze"] }],
    LuciaAdvent: [{ discord: "kanal" }, 12, "12-10", [], [], { fell: 10, paket: "winter-ruhe", teile: ["weihnachtsmuetze", "headset", "headset_mikro"], ohne: ["pflaster", "partyhut"] }],
    LuciaRegenRedet: [{ wetter: "regen", discord: "kanal aufnahme" }, 12, "10-15", [], [], { fell: 10, paket: "herbst_regen-ruhe", teile: ["schirm", "headset", "mikrofon"], ohne: ["pflaster", "schal"] }],
    LuciaLeer: [{ verbrauch: "leer" }, 12, "06-15", [], [], { fell: 10, paket: "sommer-ruhe", teile: ["augen_halb"], ohne: ["laptop"] }],
    LuciaSchlaeft: [{}, 2, "01-15", [], [], { fell: 10, paket: "winter_nacht-schlaf", teile: ["augen_zu"], ohne: ["mund_offen"] }],
    NagiVideo: [{ medien: "video" }, 12, "09-01", [], [], { fell: 11, paket: "herbst-ruhe", teile: ["popcorn"], ohne: ["kopfhoerer", "laptop"] }],
    NagiMusikNachts: [{ medien: "spielt" }, 2, "04-10", [], [], { fell: 11, paket: "fruehling_nacht-tanz", teile: ["kopfhoerer"], ohne: ["sonnenbrille"] }],
    NagiFertig: [{ claude: "fertig" }, 12, "06-15", [], [], { fell: 11, paket: "sommer-jubel", teile: ["hand_peace", "augen_zu"], ohne: ["laptop"] }],
    NagiTaub: [{ discord: "kanal stumm taub" }, 12, "06-15", [], [], { fell: 11, paket: "sommer-ruhe", teile: ["schuetzer", "pflaster"], ohne: ["headset"] }],
    NagiBesuch: [{ freund: "JETZT" }, 12, "01-15", [BESUCH], [], { fell: 11, paket: "winter-ruhe", teile: [], ohne: ["schal"] }],
    NagiSilvester: [{}, 23, "12-31", [], [], { fell: 11, paket: "winter_nacht-ruhe", teile: ["partyhut"], ohne: ["weihnachtsmuetze"] }],
    // Die sechs Tiere in gemalter Fassung: kein Punkt des gepixelten Tiers mehr, auch nicht bei ihren eigenen Überraschungen
    PinguinGemalt: [{ medien: "spielt" }, 12, "01-15", [], ["#2F7FC1"], { gemalt: true, fell: 0, paket: "winter-tanz", teile: ["kopfhoerer"], ohne: ["laptop", "schal"] }],
    PinguinGemaltBesuch: [{ freund: "JETZT" }, 12, "06-15", [BESUCH], ["#2F7FC1"], { gemalt: true, fell: 0, paket: "sommer-ruhe", teile: [], ohne: [] }],
    MimigmaGemalt: [{ wetter: "regen" }, 12, "10-15", [], ["#A89878"], { gemalt: true, fell: 1, paket: "herbst_regen-ruhe", teile: ["schirm"], ohne: ["schal"] }],
    PanflamGemalt: [{ medien: "video" }, 12, "04-10", [], ["#DE7A2C"], { gemalt: true, fell: 2, paket: "fruehling-ruhe", teile: ["popcorn"], ohne: ["kopfhoerer"] }],
    EvoliGemalt: [{ claude: "arbeitet", medien: "spielt" }, 2, "06-15", [], ["#C98B4C"], { gemalt: true, fell: 3, paket: "sommer_nacht-tanz", teile: ["laptop", "kopfhoerer"], ohne: ["popcorn", "sonnenbrille"] }],
    PikachuGemaltEigen: [{}, 12, "06-15", [], ["#8A4B22", "#F0331E"] /* gelb sind auch ihre Funken */, { gemalt: true, fell: 4, streich: "eigen", lang: 8000, paket: "sommer-ruhe", teile: ["augen_zu"], ohne: [] }],
    MampfaxoGemaltRutscht: [{}, 12, "06-15", [], ["#5B869E"], { gemalt: true, fell: 5, streich: "rutschen", lang: 8000, paket: ["sommer-ruhe", "sommer-jubel"], teile: ["augen_zu"], ohne: [] }],
    MampfaxoGemaltAdvent: [{ discord: "aufnahme" }, 12, "12-10", [], ["#5B869E"], { gemalt: true, fell: 5, paket: "winter-ruhe", teile: ["weihnachtsmuetze", "mikrofon"], ohne: ["pflaster"] }],
};
async function lauf(name, zustaende, stunde, tag, tue) {
    const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "haustier-")), ev = [], setze = (n, wert) => fs.writeFileSync(path.join(ordner, `${n}.json`), JSON.stringify({ pid: process.pid, wert }));
    for (const [n, w] of Object.entries(zustaende)) setze(n, w === "JETZT" ? String(Date.now()) : w);
    let sende;
    const srv = http.createServer().on("upgrade", (q, s) => {
        s.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
        sende = (o) => { const d = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([Buffer.from([0x81, d.length]), d])); };
        let b = Buffer.alloc(0); s.on("error", () => {});
        s.on("data", (d) => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let l = b[1] & 127, o = 2; if (l === 126) { l = b.readUInt16BE(2); o = 4; } else if (l === 127) { l = Number(b.readBigUInt64BE(2)); o = 10; } if (b.length < o + 4 + l) return; const m = b.subarray(o, o + 4), p = Buffer.from(b.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i & 3]); if ((b[0] & 15) === 1) ev.push(JSON.parse(p)); b = b.subarray(o + 4 + l); } });
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    /* Gepixelte und gemalte gemischt gibt es nur mit auswahl.json */ fs.writeFileSync(path.join(ordner, "auswahl.json"), JSON.stringify(M.zwoelf.REIHE));
    const kind = spawn(process.execPath, [plugin, "-port", srv.address().port, "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"], { stdio: "inherit", env: { ...process.env, STREAMDECK_TIERE: ordner, STREAMDECK_ZUSTAND: ordner, STREAMDECK_STUNDE: stunde, STREAMDECK_TAG: tag, ...gemalt.env, ...(tue.gemalt ? {} : GEPIXELT), ...(tue.streich && { STREAMDECK_STREICH: tue.streich }) } });
    for (let i = 0; !sende && i < 100; i++) await warte(100);
    await warte(300);
    const taste = (event) => sende({ event, context: "K", action: "local.haustier.katze", payload: { settings: { fell: tue.fell } } }), bilder = () => ev.filter((e) => e.event === "setImage").map((e) => decodeURIComponent(e.payload.image).replace(/^data:.*?,/, ""));
    taste("willAppear");
    const ergebnis = await tue.mach({ taste, bilder, setze });
    kind.kill(); srv.close(); fs.rmSync(ordner, { recursive: true });
    return ergebnis;
}
(async () => {
    const galerie = [];
    const alle = Object.entries(FAELLE).map(([name, [z, stunde, tag, da, weg, sonst = {}]]) =>
        lauf(name, z, stunde, tag, { ...sonst, mach: async ({ bilder }) => {
            await warte(sonst.lange ? 8000 : (sonst.lang ?? 3500));
            const b = bilder(), x = b.join("");
            assert.ok(b.length > 1 && !/undefined|NaN/.test(x.replace(/base64,[A-Za-z0-9+/=]+/g, "")) /* in Bilddaten steht zufällig auch mal NaN */, `${name}: Bild kaputt`);
            for (const f of [...da, ...(sonst.lange ? [sonst.lange] : [])]) assert.ok(x.includes(f), `${name}: ${f} fehlt`);
            for (const f of weg) assert.ok(!x.includes(f), `${name}: ${f} zu viel`);
            if (sonst.fell >= 6 || sonst.gemalt) {
                const alles = M.teileIn(x, karte), pakete = new Set([...x.matchAll(M.BILD)].flatMap(([, , d]) => (karte.get(d) ?? []).map((e) => `${e.outfit}-${e.bewegung}`)));
                assert.ok(b.every((s) => M.teileIn(s, karte).has("grund")) && !alles.has("unbekannt"), `${name}: Bild ohne ihr Grundbild`); assert.deepEqual([...pakete].sort(), [sonst.paket].flat().sort(), name);
                for (const f of sonst.teile) assert.ok(alles.has(f), `${name}: ${f} fehlt, da ist ${[...alles]}`); for (const f of sonst.ohne) assert.ok(!alles.has(f), `${name}: ${f} zu viel`);
            } else assert.ok(!x.includes("data:image"), `${name}: Pixeltier mit gemaltem Bild`);
            const mit = sonst.lange ? b.filter((s) => s.includes(sonst.lange)) : b;
            return [name, [mit[Math.floor(mit.length / 3)], mit[Math.floor((mit.length * 2) / 3)]]];
        } }));
    // Kitzeln, Winken nach der Rückkehr, Pflaster kurz nach dem Umschalten
    alle.push(lauf("Kitzeln", {}, 12, "06-15", { mach: async ({ taste, bilder }) => { await warte(500); for (let i = 0; i < 3; i++) { taste("keyDown"); await warte(80); taste("keyUp"); await warte(150); } const ab = bilder().length; await warte(1500); const b = bilder().slice(ab); assert.ok(new Set(b).size >= 4 && !b.at(-1).includes(HERZ), "Kitzeln"); await warte(2500); assert.ok(!bilder().at(-1).includes(HERZ)); return ["Kitzeln", [b[1], b[2]]]; } }));
    alle.push(lauf("Winken", { ruhe: "weg" }, 12, "06-15", { mach: async ({ bilder, setze }) => { await warte(1500); assert.ok(bilder().at(-1).includes(ROD)); setze("ruhe", "da"); await warte(2000); const b = bilder(); assert.ok(!b.at(-1).includes(ROD), "Winken"); return ["Winken", b.slice(-2)]; } }));
    alle.push(lauf("Umschalten", { discord: "ruhig" }, 12, "06-15", { mach: async ({ bilder, setze }) => { await warte(1500); setze("discord", "stumm"); await warte(2000); const b = bilder(); assert.ok(b.at(-1).includes(PFLASTER), "Umschalten"); await warte(10000); assert.ok(!bilder().at(-1).includes(PFLASTER), "Pflaster bleibt"); return ["Umschalten", b.slice(-2)]; } }));
    for (const [name, b] of await Promise.all(alle)) { console.log(name.padEnd(14), "ok"); galerie.push(...b.map((s) => `<figure style="margin:0;color:#fff;font:14px sans-serif">${s}<figcaption>${name}</figcaption></figure>`)); }
    fs.writeFileSync(ausgabe, `<meta charset="utf-8"><body style="margin:0;display:flex;flex-wrap:wrap;gap:8px;background:#000">${galerie.join("")}</body>`); gemalt.weg(); console.log("ALLES OK"); process.exit(0);
})().catch((e) => { gemalt.weg(); console.error(e); process.exit(1); });
