// Alle freigegebenen Szenen von Miu und Yoru mit den echten Maßen (neue-orte.json) und nachgebauten Bildern: richtige Szene, immer nur eine Tätigkeit gleich über dem Grundbild,
// Augen und Mund frei, und auf der näheren kleinen Taste ist trotzdem jeder Effekt zu sehen. Aufruf: node szenen.js <Ordner dateien> [1|2|3|4]
// Mit STREAMDECK_MIU und STREAMDECK_YORU auf einen Ordner mit fertigen Paketen gelten die Plätze aus dessen orte.json statt der ausgemessenen. Die Bilder bleiben nachgebaut.
// Zu einem Teil von Yorus Szenen gibt es die zweite Pose <szene>_auf: Hält sie etwas anderes als den Laptop, muss sie aufgestützt sein, sonst nie. Zu den anderen fehlt sie absichtlich.
// 1 = Miu klein, 2 = Miu groß, 3 = Yoru klein, 4 = Yoru groß, ohne Zahl alle gleichzeitig, rund 25 s. Berührt nichts Echtes.
// Statt der Zahl geht <figur>-klein oder <figur>-gross für Ai, Suisei, Lucia, Nagi und die sechs Tiere in gemalter Fassung (ai-klein, pinguin-gross ...), so ruft es gemalt.js auf.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), { spawn } = require("node:child_process");
const [dateien, teil] = process.argv.slice(2);
if (!teil) {
    Promise.all([1, 2, 3, 4].map((n) => new Promise((r) => { const k = spawn(process.execPath, [__filename, dateien, String(n)]); let s = ""; k.stdout.on("data", (d) => (s += d)); k.stderr.on("data", (d) => (s += d)); k.on("close", (code) => { console.log(`---- Teil ${n} ----\n${s.trimEnd()}`); r(code); }); })))
        .then((codes) => { const gut = codes.every((c) => c === 0); console.log(gut ? "ALLES OK" : "FEHLER"); process.exit(gut ? 0 : 1); });
    return;
}
const M = require("./miu-attrappe.js"), { darueber } = require("./gezeichnet.js"), P = path.resolve(dateien, "haustier", "local.haustier.sdPlugin"), T = 1e12;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "szenen-")); process.on("exit", () => fs.rmSync(temp, { recursive: true, force: true }));
const [figur, groesse] = teil.split("-"), zwoelf = groesse ? M.zwoelf : null, wer = zwoelf ? figur : teil < 3 ? "miu" : "yoru", gross = zwoelf ? groesse === "gross" : teil % 2 === 0, fell = zwoelf ? zwoelf.FELL[figur] : teil < 3 ? 6 : 7, fehler = new Map(), melde = (gut, was) => { if (!gut) fehler.set(was, (fehler.get(was) ?? 0) + 1); return gut; };
Object.assign(process.env, { STREAMDECK_AUFTRITT: "aus", STREAMDECK_ZUSTAND: temp }); delete process.env.STREAMDECK_STREICH;

// Nachgebaute Pakete nur für das, was dieser Teil braucht
const GEBAUT = process.env[`STREAMDECK_${wer.toUpperCase()}`], ORTE = { ...(zwoelf ? zwoelf.orte(wer) : M.NEUE_ORTE[wer]), ...(GEBAUT ? JSON.parse(fs.readFileSync(path.join(GEBAUT, "orte.json"), "utf8")) : {}) }, ansichten = gross ? (wer === "yoru" ? ["gross", "nah"] : ["gross"]) : ["klein"], ordner = path.join(temp, wer), namen = [];
const AUF_DA = new Set(Object.keys(ORTE).filter((s) => s.endsWith(M.yoru.AUF))), GRUND = Object.keys(ORTE).filter((s) => !AUF_DA.has(s));
for (const s of AUF_DA) namen.push(...M.yoru.aufPakete(M.yoru.grundszene(s)).filter((p) => p.includes("-ruhe-") || ansichten.includes(p.split("-")[2])));
for (const s of GRUND) { namen.push(`${s}-ruhe-klein`, `${s}-ruhe-gross`); for (const b of Object.keys(M.BEWEGUNGEN)) for (const a of ansichten) if (a !== "nah" || ["ruhe", "kitzel"].includes(b)) namen.push(`${s}-${b}-${a}`); }
(zwoelf ? (o, p) => zwoelf.bauen(o, wer, p) : wer === "miu" ? M.bauen : M.yoru.bauen)(ordner, [...new Set(namen)]); fs.writeFileSync(path.join(ordner, "orte.json"), JSON.stringify(ORTE));
process.env[`STREAMDECK_${wer.toUpperCase()}`] = ordner; const karte = M.verzeichnis(ordner), Z = require(path.join(P, "zeichnung.js")), B = require(path.join(P, "besonderes.js"));

const LOS = { musik: false, video: false, heiss: false, claude: "", leer: false, weg: false, besuch: 0, kanal: false, stumm: false, taub: false, aufnahme: false, regen: false, schnee: false, sommer: false, gewitter: false, nebel: false, wolken: false, wind: false };
const LAGE = { stunde: 12, nacht: false, silvester: false, hut: "", winktBis: 0, stummBis: 0, monat: 5, kalendertag: 15 }, NACHT = { nacht: true, stunde: 2 }, AB = 40, uhr = (n) => T + n * 250;
// Wann kommt welche Szene? [los, lage]
const R = { regen: true }, WANN = zwoelf ? Object.fromEntries(zwoelf.SZENEN.map((s) => { const [z, art] = s.split("_"); return [s, [art === "regen" ? R : {}, { monat: { fruehling: 5, sommer: 7, herbst: 10, winter: 1 }[z], ...(art === "nacht" && NACHT) }]]; })) : wer === "miu"
    ? { fruehling: [{}, {}], tag: [{}, { monat: 7 }], herbst: [{}, { monat: 10 }], winter: [{}, { monat: 1 }], fruehling_regen: [R, {}], sommer_regen: [R, { monat: 7 }], herbst_regen: [R, { monat: 10 }], regen: [R, { monat: 1 }], nacht: [{}, NACHT], herbst_nacht: [{}, { monat: 10, ...NACHT }], winter_nacht: [{}, { monat: 1, ...NACHT }] }
    : { wiese: [{}, {}], sommer: [{}, { monat: 7 }], herbst: [{}, { monat: 10 }], winter: [{}, { monat: 1 }], fenster: [{}, { monat: 1, kalendertag: 16 }], fruehling_regen: [R, {}], sommer_regen: [R, { monat: 7 }], herbst_regen: [R, { monat: 10 }], regen: [R, { monat: 1 }], sterne: [{}, NACHT], sommer_nacht: [{}, { monat: 7, ...NACHT }], herbst_nacht: [{}, { monat: 10, ...NACHT }], winter_nacht: [{}, { monat: 1, ...NACHT }] };
const zeichnen = (n, l, g, t = {}) => [].concat(Z.bild({ fell, gestreichelt: -Infinity, streichAb: Infinity, ...t }, n, { ...LOS, ...l }, { ...LAGE, ...g, jetzt: uhr(n) }, gross));
const szeneIn = (b) => { const e = karte.get(/data:image\/jpeg;base64,([^"]*)/.exec(b[0])?.[1])?.[0]; return { szene: e && M.yoru.grundszene(e.outfit), voll: e?.outfit, auf: AUF_DA.has(e?.outfit), ansicht: e?.groesse }; };

// ---- Welche Szene wann, und Yorus Wintertage ----
melde(Object.keys(WANN).sort().join() === GRUND.sort().join(), "im Test fehlt eine Szene");
for (const [szene, [l, g]] of Object.entries(WANN)) { const ist = szeneIn(zeichnen(AB, l, { ...g, hut: "" })).szene; melde(ist === szene, `Szene ${ist} statt ${szene}`); }
melde(szeneIn(zeichnen(AB, { schnee: true }, { monat: 4, kalendertag: 16 })).szene === "winter", "bei Schnee muss es immer winter sein"); melde(szeneIn(zeichnen(AB, { schnee: true }, NACHT)).szene === "winter_nacht", "Schnee nachts");
if (wer === "yoru") {
    for (const monat of [12, 1, 2]) for (let kalendertag = 1; kalendertag <= 31; kalendertag++) for (let stunde = 7; stunde < 23; stunde += 3) { const ist = szeneIn(zeichnen(AB, {}, { monat, kalendertag, stunde })).szene; melde(ist === (kalendertag % 2 ? "winter" : "fenster"), `${kalendertag}.${monat}., ${stunde} Uhr: ${ist}`); melde(szeneIn(zeichnen(AB, { schnee: true }, { monat, kalendertag, stunde })).szene === "winter", `${kalendertag}.${monat}. bei Schnee`); }
    // Datum aus umsehen.js, wie im Plugin
    const U = require(path.join(P, "umsehen.js")); for (const [tag, soll] of [["01-08", 8], ["02-29", 29], ["12-31", 31]]) { process.env.STREAMDECK_TAG = tag; melde(U.lage().kalendertag === soll, `Kalendertag am ${tag}: ${U.lage().kalendertag}`); } delete process.env.STREAMDECK_TAG;
}

if (zwoelf) { melde(Z.TIERE[fell].gemalt === true, `${wer} ist trotz Paketen nicht gemalt`); for (const art of ["keks", "niesen", "schmetterling"]) if (!Z.TIERE[fell].streiche?.[art]) console.log(`Hinweis: ${wer} kennt die Überraschung „${art}“ nicht, dort nicht geprüft`); }

// ---- Alle Lagen in allen Szenen ----
const jetztAb = uhr(AB), wach = { kanal: true };
// Name: [los, lage, taste, Tätigkeit, was zu sehen sein muss: Farbe -> [kleinster Durchmesser klein, Anteil der Bilder]]
const LAGEN = {
    Ruhig: [{}, {}, {}, ""], Musik: [{ musik: true }, {}, {}, "", { "#FFE59A": [15, 0.8], "#FFB8DA": [15, 0.8] }], Video: [{ video: true }, {}, {}, "popcorn"], Heiss: [{ heiss: true }, {}, {}, "faecher", { "#6FC3FF": [9, 0.9] }],
    Tippt: [{ claude: "arbeitet" }, {}, {}, "laptop", { "#12152E": [26, 1] }], TipptUndVideo: [{ claude: "arbeitet", video: true }, {}, {}, "laptop"], Ruft: [{ claude: "wartet" }, {}, {}, "hand_winkt", { "#F0601C": [28, 1] }], RuftBeiVideo: [{ claude: "wartet", video: true, musik: false }, {}, {}, "hand_winkt", { "#F0601C": [28, 1] }],
    Jubelt: [{ claude: "fertig" }, {}, {}, "hand_peace"], Leer: [{ leer: true }, {}, {}, "", { "#14172B": [26, 1] }], Aufnahme: [{ aufnahme: true, ...wach }, {}, {}, "mikrofon", { "#FF2D4A": [18, 0.4] }],
    AufnahmeUndAlles: [{ aufnahme: true, video: true, heiss: true, claude: "arbeitet", ...wach }, {}, {}, "mikrofon"], AufnahmeRuft: [{ aufnahme: true, claude: "wartet" }, {}, {}, "mikrofon", { "#F0601C": [28, 1], "#FF2D4A": [18, 0.4] }], AufnahmeFertig: [{ aufnahme: true, claude: "fertig" }, {}, {}, "mikrofon"],
    Winkt: [wach, { winktBis: Infinity }, {}, "hand_winkt"], Morgens: [{}, { stunde: 8 }, {}, "tasse"], Weg: [{ weg: true, ...wach }, {}, {}, "buch"], Sommer: [{ sommer: true }, {}, {}, "eis"],
    Streicheln: [{}, {}, { gestreichelt: Infinity }, "", { "#FF6F9C": [16, 1], "#FF9CC0": [12, 1] }], StreichelnTippt: [{ claude: "arbeitet" }, {}, { gestreichelt: Infinity }, "laptop"], Kitzeln: [{ claude: "arbeitet" }, {}, { gestreichelt: Infinity, gekitzelt: Infinity }, ""],
    Besuch: [{ besuch: jetztAb, ...wach }, {}, {}, "", { "#7048E8": [0, 0.75] }, 28], Party: [wach, { hut: "party" }, {}, ""], Weihnacht: [wach, { hut: "weihnacht" }, {}, ""], Silvester: [{}, { silvester: true, hut: "party" }, {}, "", { "#C9B3FF": [20, 0.2] }],
    Keks: [{}, {}, { streich: { art: "keks", ab: AB } }, "keks", {}, 13], Niesen: [{}, {}, { streich: { art: "niesen", ab: AB } }, "", { "#D3EEFF": [0, 0.1] }, 13], Schmetterling: [{}, {}, { streich: { art: "schmetterling", ab: AB } }, "", {}, 20],
    Nebel: [{ nebel: true, wolken: true }, {}, {}, ""], Gewitter: [{ regen: true, gewitter: true }, {}, {}, ""], Wind: [{ wind: true }, {}, {}, ""],
};
// Mitte und Durchmesser der Figuren, in denen eine Farbe vorkommt. Figuren aus Punkten haben keinen Maßstab, sie zählen als 1
function groessen(b, farbe) { const r = []; for (const s of b) { const kurz = s.replace(M.BILD, ""), teile = kurz.split(/(?=<g transform="translate\([^)]*\)(?: rotate\([^)]*\))? scale\()/); for (const [i, x] of teile.entries()) if (x.includes(farbe)) r.push(i ? Number(/scale\(([\d.]+)/.exec(x)[1]) * 100 : 1); } return r; }
let bilder = 0; const kleinste = {};
function sehen(b, was) {
    const { ansicht, voll } = szeneIn(b), o = ORTE[voll][ansicht], r = o.augenabstand * 0.2;
    // Augen und Mund als Kreise. In der Nahaufnahme liegt der Mund manchmal in einer Lücke
    const stellen = [o.auge_links, o.auge_rechts, o.mund].map(([x, y]) => ({ x, y, r })); for (const [k, s] of b.entries()) { const [ox, oy] = [184 * (k % 5), 184 * Math.floor(k / 5)], hier = stellen.filter((a) => a.x + a.r > ox && a.x - a.r < ox + 144 && a.y + a.r > oy && a.y - a.r < oy + 144); if (hier.length) { const f = darueber(s, ox, oy, hier); melde(!f, `${was}: über Augen oder Mund: ${f}`); } }
}
for (const [szene, [l0, g0]] of Object.entries(WANN)) for (const [name, [l, g, taste, ding, zeichen = {}, laenge = 48]] of Object.entries(LAGEN)) {
    const auf = AUF_DA.has(szene + M.yoru.AUF) && ding !== "laptop" ? szene + M.yoru.AUF : "", paketHat = (d) => (zwoelf ?? (wer === "miu" ? M : M.yoru)).lagenFuer("ruhe", auf || szene, "gross").includes(d), haelt = !!ding && (paketHat(ding) || ding === "hand_peace");
    const was = `${name} in ${szene}`; if ((name === "Silvester" && !g0.nacht) || (g0.nacht && ["Morgens", "Sommer", "Keks", "Niesen", "Schmetterling"].includes(name)) || (l0.regen && ["Morgens", "Sommer"].includes(name)) || (name === "Gewitter" && !l0.regen) || (zwoelf && taste.streich && !Z.TIERE[fell].streiche?.[taste.streich.art])) continue;
    const t = { fell, gestreichelt: -Infinity, streichAb: Infinity, ...structuredClone(taste) }, los = { ...LOS, ...l0, ...l }, lage = { ...LAGE, ...g0, ...g }, gibt = new Set(), da = Object.fromEntries(Object.keys(zeichen).map((f) => [f, 0])); let nahe = 0;
    for (let i = 0; i < laenge; i++) {
        const n = AB + i; let b; try { b = [].concat(Z.bild(t, n, los, { ...lage, jetzt: uhr(n) }, gross)); } catch (e) { melde(false, `${was}: ${e.stack.split("\n").slice(0, 3).join(" ")}`); break; }
        bilder++; const { szene: ist, ansicht, auf: auf1 } = szeneIn(b); if (!melde(ist === szene, `${was}: zeigt ${ist}`)) break; melde(auf1 === (!!auf && haelt && ansicht !== "nah"), `${was}: ${auf1 ? "aufgestützt" : "liegt"}`); if (ansicht === "nah") nahe++;
        if (i % 8 === 0) for (const s of b) M.svgPruefen(s, was, !gross, melde); if (i % 2 === 0 || laenge < 30) sehen(b, was, szene);
        const falsch = M.reihenfolge(b, karte); melde(!falsch, `${was}: ${falsch}`); for (const teil of M.teileIn(b.join(""), karte)) if (M.TAETIGKEITEN.includes(teil)) gibt.add(teil);
        for (const [f, [mind]] of Object.entries(zeichen)) { const g = groessen(b, f); if (!g.length) continue; da[f]++; if (!gross && mind) { const k = Math.min(...g); if (!(k >= (kleinste[`${name} ${f}`]?.[0] ?? Infinity))) kleinste[`${name} ${f}`] = [k, szene]; melde(k >= mind, `${was}: ${f} nur ${k.toFixed(0)} groß`); } }
    }
    const soll = haelt && nahe !== laenge ? [ding] : [];
    melde([...gibt].join() === soll.join(), `${was}: tut ${[...gibt].join(" und ") || "nichts"} statt ${soll[0] ?? "nichts"}`); for (const [f, [, anteil]] of Object.entries(zeichen)) if (!(nahe && !["#FF6F9C", "#FF9CC0"].includes(f))) melde(da[f] >= laenge * anteil, `${was}: ${f} nur in ${da[f]} von ${laenge} Bildern`);
}
// Klein füllt Yorus Kopf fast das Bild, deshalb fällt auch vor ihr etwas: in jedem Bild, auf beiden Seiten, egal was los ist, und nie über dem Gesicht
if (wer === "yoru" && !gross) for (const [szene, [l0, g0]] of Object.entries(WANN)) for (const [art, wetter, zeichen] of [["Regen", { regen: true }, /stroke="#DCEBFF"[^>]*d="M([\d.-]+) /g], ["Schnee", { schnee: true }, /translate\(([\d.-]+) [\d.-]+\) scale\([\d.]+\)"><circle cx="0" cy="0" r="47" fill="#3F5FA8"/g]]) for (const [name, l] of Object.entries({ Ruhig: {}, Musik: { musik: true, ...wach }, Tippt: { claude: "arbeitet" }, Hitze: { heiss: true } })) for (let n = AB; n < AB + 34; n++) {
    const b = zeichnen(n, { ...l0, regen: false, ...wetter, ...l }, g0), da = szeneIn(b).szene, was = `${art} davor, ${name} in ${da}`; bilder++; sehen(b, was, da);
    const x = [...b.join("").matchAll(zeichen)].map((m) => Number(m[1])); melde(x.length >= 4, `${was}: nur ${x.length} zu sehen`); melde(x.some((v) => v < 60) && x.some((v) => v > 84), `${was}: nicht auf beiden Seiten`);
}
// Sonne am Tag, wo sie hingehört, und Schmuck samt Auftritten: heil, Gesicht frei, nicht dauernd weg. Welche es gibt, soll niemand verraten, deshalb nur Nummern
for (const [szene, [l0, g0]] of Object.entries(WANN)) {
    if (!l0.regen && !g0.nacht) { let k = Infinity; for (let n = AB; n < AB + 12; n++) { const b = zeichnen(n, { ...l0, sommer: true }, g0); sehen(b, `Sonne in ${szene}`, szene); const g = groessen(b, "#FFFBEA"); melde(g.length, `${szene}: Sonne fehlt`); melde(b.join("").includes("#FFF3C4"), `${szene}: Sonnenstrahlen fehlen`); k = Math.min(k, ...g); } melde(gross || k >= 30, `${szene}: Sonne nur ${k} groß`); }
    const eins = (n, mehr) => zeichnen(n, { ...l0, kanal: true }, { ...g0, ...mehr }), ohneBilder = (b) => b.join("").replace(M.BILD, "");
    for (const [nr, [art, a]] of Object.entries(B.AUFTRITTE).entries()) { if (!a.bild) continue; let da = 0; for (let bei = 0; bei < a.dauer; bei++) { const b = eins(AB + bei, { auftritt: { art, bei } }); bilder++; sehen(b, `Auftritt Nr. ${nr} in ${szene}`, szene); if (ohneBilder(b).length > ohneBilder(eins(AB + bei, { auftritt: { art: "gibt es nicht", bei } })).length + 200) da++; } melde(da >= a.dauer * 0.6, `Auftritt Nr. ${nr} in ${szene}: nur in ${da} von ${a.dauer} Bildern zu sehen`); }
    for (const [nr, mehr] of [...["valentin", "ostern", "halloween", "nikolaus", "weihnachten"].map((fest) => ({ fest })), { regenbogen: true }].entries()) { let anders = 0; for (let n = AB; n < AB + 40; n++) { const b = eins(n, mehr); bilder++; sehen(b, `Schmuck Nr. ${nr} in ${szene}`, szene); if (ohneBilder(b) !== ohneBilder(eins(n, {}))) anders++; } melde(anders > 30, `Schmuck Nr. ${nr} in ${szene}: nur in ${anders} von 40 Bildern`); }
}
for (const [was, n] of [...fehler].slice(0, 50)) console.log("FEHLER", was, n > 1 ? `(${n}-mal)` : ""); if (fehler.size > 50) console.log(`... und ${fehler.size - 50} weitere`);
if (!gross) console.log("Kleinste Durchmesser:", Object.entries(kleinste).map(([k, [g, szene]]) => `${k.replace(/ #\w+/, "")} ${g.toFixed(0)} (${szene})`).join(", "));
console.log(`${wer} ${gross ? "groß" : "klein"}: ${Object.keys(WANN).length} Szenen, davon ${AUF_DA.size} mit zweiter Pose, ${bilder} Bilder`); if (!fehler.size) console.log("OK"); process.exit(fehler.size ? 1 : 0);