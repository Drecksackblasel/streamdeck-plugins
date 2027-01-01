// Feiertage und seltene Überraschungen des Haustiers (besonderes.js). Aufruf: node haustier-besonderes.js <Ordner local.haustier.sdPlugin> <ausgabe.html> [1|...|6], ohne Nummer laufen alle sechs Teile, drei gleichzeitig: 1 Pixeltiere, 2 Miu und Bilder zum Ansehen, 3 Kalender und Zeitplan, 4 Yoru, 5 Ai, Suisei, Lucia und Nagi, 6 die sechs Tiere in gemalter Fassung.
// Prüft Kalender, Zeitplan und jedes Bild für alle zwölf Tiere, klein und groß. Es läuft kein Plugin, Uhr und Zufall sind nachgemacht. Dauert wenige Sekunden.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), assert = require("node:assert");
const [ordner, ausgabe, teil] = process.argv.slice(2), O = path.resolve(ordner), M = require("./miu-attrappe.js");
if (!teil) return M.nebeneinander(__filename, ["1", "2", "3", "4", "5", "6"], ausgabe, (n, a) => [ordner, a, n]);
const gemalt = M.gemalte(O, false, teil === "6" ? M.zwoelf.PIXELTIERE : []);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "besonderes-")); process.on("exit", () => { fs.rmSync(temp, { recursive: true, force: true }); gemalt.weg(); });
process.env.STREAMDECK_ZUSTAND = temp; Object.assign(process.env, gemalt.env); for (const n of ["AUFTRITT", "STREICH", "TAG", "STUNDE"]) delete process.env[`STREAMDECK_${n}`];
const { AUFTRITTE, ZUM_FEST, festAm, passende } = require(path.join(O, "besonderes.js")), { TIERE, bild } = require(path.join(O, "zeichnung.js"));

// ---- Kalender ----
const tagVon = (d) => `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
for (const [jahr, sonntag] of [[2024, "03-31"], [2025, "04-20"], [2026, "04-05"], [2027, "03-28"], [2028, "04-16"], [2029, "04-01"], [2030, "04-21"], [2035, "03-25"], [2038, "04-25"]]) {
    const [m, t] = sonntag.split("-").map(Number);
    for (const [weg, soll] of [[-3, false], [-2, true], [-1, true], [0, true], [1, true], [2, false]]) assert.equal(festAm(tagVon(new Date(jahr, m - 1, t + weg, 12)), jahr) === "ostern", soll, `Ostern ${jahr}, ${weg}`);
}
assert.equal(festAm("02-13", 2026), "freitag13"); assert.equal(festAm("02-13", 2027), ""); assert.equal(festAm("06-15", 2027), ""); assert.equal(festAm("12-23", 2026), ""); assert.equal(festAm("12-27", 2026), ""); assert.equal(festAm("02-29", 2028), "");
for (const tag of ["12-24", "12-25", "12-26"]) assert.equal(festAm(tag, 2027), "weihnachten");
for (const arten of Object.values(ZUM_FEST)) for (const a of arten) assert.ok(AUFTRITTE[a], a);
let feste = 0; for (let t = 1; t <= 365; t++) if (festAm(tagVon(new Date(2027, 0, t, 12)), 2027)) feste++; assert.ok(feste >= 10 && feste <= 18, `${feste} besondere Tage im Jahr`);

// ---- Figuren ----
for (const [name, a] of Object.entries(AUFTRITTE)) if (a.bild) for (const b of a.bild) {
    assert.ok(b.length <= 8, `${name}: zu hoch`); for (const z of b) { assert.equal(z.length, a.bild[0][0].length, `${name}: „${z}“ ist ${z.length} breit`); for (const c of z) assert.ok(c === "_" || a.farben[c], `${name}: Farbe ${c}`); }
    if (a.nachts) assert.deepEqual(Object.keys(a.nachts).sort(), Object.keys(a.farben).sort());
}

// ---- Bilder ----
const T = 1e12, LOS = { musik: false, video: false, heiss: false, claude: "", leer: false, weg: false, besuch: 0, kanal: false, stumm: false, taub: false, aufnahme: false, regen: false, schnee: false, sommer: false };
const LAGE = { jetzt: T, stunde: 12, nacht: false, silvester: false, hut: "", winktBis: 0, stummBis: 0 }, NACHT = { stunde: 2, nacht: true }, echt = Date.now; let uhr = T; Date.now = () => uhr;
const einsRoh = (fell, n, los, lage, gross, aufCover) => bild({ fell, gestreichelt: -Infinity, streichAb: Infinity }, n, { ...LOS, ...los }, { ...LAGE, ...lage }, gross, aufCover), text = (b) => [].concat(b).join(""), eins = einsRoh;
const heil = (b, gross, was) => { assert.ok(gross ? b.length === 15 : b.startsWith("<svg") && b.endsWith("</svg>"), was); const s = text(b).replace(/base64,[A-Za-z0-9+/=]+/g, ""); assert.ok(!/undefined|NaN|null|Infinity/.test(s), `${was}: kaputt`); for (const [, f] of s.matchAll(/(?:fill|stroke)="([^"]+)"/g)) assert.match(f, /^(#[0-9A-F]{6}|#[0-9A-F]{3}|none)$/i, was); assert.equal((s.match(/<g\b/g) ?? []).length, (s.match(/<\/g>/g) ?? []).length, `${was}: <g>`); };
let zahl = 0; assert.deepEqual(TIERE.map((t) => t.name).slice(6), M.zwoelf.REIHE.slice(6).map(M.zwoelf.anzeige)); assert.equal(TIERE.length, 12); TIERE.forEach((t, i) => assert.equal(!!t.gemalt, i > 5 || teil === "6", `${t.name}: gemalt`));
// Bei allen gemalten außer Miu liegt das Gesicht je Szene woanders, deshalb alles einmal je Jahreszeit und bei Regen
const RUNDEN = teil === "4" ? [["fenster", { monat: 1 }, {}], ["wiese", { monat: 5 }, {}], ["herbst", { monat: 10 }, {}], ["regen", { monat: 7 }, { regen: true }]] : ["5", "6"].includes(teil) ? [["winter", { monat: 1 }, {}], ["fruehling", { monat: 5 }, {}], ["herbst", { monat: 10 }, {}], ["sommer_regen", { monat: 7 }, { regen: true }]] : [["", {}, {}]], GRUPPE = { 1: [0, 1, 2, 3, 4, 5], 2: [6], 3: [], 4: [7], 5: M.zwoelf.FIGUREN.map((f) => M.zwoelf.FELL[f]), 6: [0, 1, 2, 3, 4, 5] }[teil];
for (const fell of GRUPPE) for (const [runde, IMMER, WETTER] of RUNDEN) for (const gross of [false, true]) {
    const tier = TIERE[fell], wo = `${tier.name} ${runde} ${gross ? "groß" : "klein"}`, eins = (f, n, los, lage, g) => einsRoh(f, n, { ...WETTER, ...los }, { ...IMMER, ...lage }, g);
    for (const [art, a] of Object.entries(AUFTRITTE)) for (const lage of [{}, NACHT]) {
        let anders = 0; const kacheln = new Set();
        for (let bei = 0; bei < a.dauer; bei++) { const ohne = eins(fell, bei + 1, {}, lage, gross), mit = eins(fell, bei + 1, {}, { ...lage, auftritt: { art, bei } }, gross); heil(mit, gross, `${wo} ${art}`); if (text(mit) !== text(ohne)) anders++; if (gross) mit.forEach((k, i) => k !== ohne[i] && kacheln.add(i)); zahl++; }
        assert.ok(anders >= a.dauer * 0.6, `${wo}: ${art} nur in ${anders} von ${a.dauer} Bildern zu sehen`); if (gross && art !== "kopfstand" && art !== "schnuppe") assert.ok(kacheln.size >= 4, `${wo}: ${art} zieht nicht durchs Bild`);
    }
    for (const fest of ["valentin", "ostern", "halloween", "nikolaus", "weihnachten"]) for (const lage of [{}, NACHT]) { let da = 0; for (let n = 1; n < 60; n++) { const mit = eins(fell, n, {}, { ...lage, fest }, gross); heil(mit, gross, `${wo} ${fest}`); if (text(mit) !== text(eins(fell, n, {}, lage, gross))) da++; zahl++; } assert.ok(da > 40, `${wo}: Schmuck ${fest} nur in ${da} von 59 Bildern`); }
    for (const [name, los, soll] of [["ruhig", {}, true], ["Musik", { musik: true }, false], ["Claude wartet", { claude: "wartet" }, false]]) { const mit = eins(fell, 5, los, { regenbogen: true, fest: "halloween" }, gross); heil(mit, gross, wo); assert.equal(text(mit) !== text(eins(fell, 5, los, {}, gross)), soll, `${wo}: Schmuck bei ${name}`); }
    // Neue Felder ohne Inhalt ändern nichts
    for (let n = 1; n < 40; n++) assert.equal(text(eins(fell, n, {}, { fest: "", regenbogen: false, auftritt: undefined }, gross)), text(eins(fell, n, {}, {}, gross)));
    // Zweimal auf den Kopf gestellt sind die Tasten wieder an ihrem Platz
    const kopf = eins(fell, 3, {}, { auftritt: { art: "kopfstand", bei: 0 } }, gross), normal = eins(fell, 3, {}, {}, gross); if (gross) kopf.forEach((k, i) => assert.ok(k.includes(normal[14 - i]), `${wo}: Kopfstand`)); else assert.ok(kopf.includes("rotate(180 72 72)"));
}
// Die gemalten: Nichts kommt über die Augen. Dafür sorgt gemalt.js, aber dann wäre die Figur dort plötzlich weg
for (const fell of GRUPPE.filter((f) => TIERE[f].gemalt)) for (const [, IMMER] of RUNDEN) for (const gross of [false, true]) for (const [art, a] of Object.entries(AUFTRITTE)) if (a.bild) for (const los of [{}, { regen: true }]) for (const lage of [IMMER, { ...IMMER, ...NACHT }]) for (let bei = Math.ceil(a.dauer * 0.35); bei < a.dauer * 0.6; bei++) assert.notEqual(text(eins(fell, 1, los, { ...lage, auftritt: { art, bei } }, gross)), text(eins(fell, 1, los, lage, gross)), `${TIERE[fell].name} ${JSON.stringify([los, lage.monat, !!lage.nacht])} ${gross ? "groß" : "klein"}: ${art} verschwindet in Bild ${bei}`);

if (teil === "2") ansehen(); // vor dem Zeitplan, solange die Uhr nachgemacht ist
if (teil !== "3") { console.log(`${zahl} Bilder`); process.exit(0); }

// ---- Zeitplan ----
const setze = (name, wert) => fs.writeFileSync(path.join(temp, `${name}.json`), JSON.stringify({ pid: process.pid, wert }));
const laden = (umgebung) => { delete require.cache[require.resolve(path.join(O, "umsehen.js"))]; for (const n of ["AUFTRITT", "TAG", "STUNDE"]) delete process.env[`STREAMDECK_${n}`]; Object.assign(process.env, umgebung); for (const f of fs.readdirSync(temp)) fs.rmSync(path.join(temp, f)); return require(path.join(O, "umsehen.js")); };
const STUNDE = 3600e3;
// Spielt Zeit ab und sammelt die Auftritte [art, Beginn, Bilder]
function spielen(U, dauer, takt = 250) { const da = []; let vorher; for (const ende = uhr + dauer; uhr < ende; uhr += takt) { if (uhr % (dauer > 60e3 ? 60e3 : 1000) === 0) U.umsehen(); const { auftritt: a } = U.lage(); if (a) { assert.ok(a.bei >= 0 && a.bei < AUFTRITTE[a.art].dauer, "bei"); if (!vorher || a.bei < vorher.bei) da.push([a.art, uhr, 0]); da.at(-1)[2]++; } vorher = a; } return da; }
uhr = T; let U = laden({ STREAMDECK_TAG: "06-15", STREAMDECK_STUNDE: "12" }); let da = spielen(U, 12 * STUNDE);
assert.ok(da.length >= 22 && da.length <= 62, `${da.length} Auftritte in 12 Stunden`); for (const [i, [art, ab, n]] of da.entries()) { assert.ok(passende(LOS, { ...LAGE }).includes(art), `${art} am Tag`); if (ab + AUFTRITTE[art].dauer * 250 <= uhr) assert.equal(n, AUFTRITTE[art].dauer); /* sonst läuft er am Ende der zwölf Stunden noch */ if (i) assert.ok(ab - da[i - 1][1] >= 12 * 60e3, "zu dicht hintereinander"); } const normal = da.length;
U = laden({ STREAMDECK_TAG: "06-15", STREAMDECK_STUNDE: "2" }); for (const [art] of spielen(U, 6 * STUNDE)) assert.ok(["ufo", "schnuppe"].includes(art), `${art} in der Nacht`);
const jeFest = Object.fromEntries([["02-14", "valentin"], ["04-01", "april"], ["10-31", "halloween"], ["12-06", "nikolaus"], ["12-24", "weihnachten"], ["08-08", "katzentag"], ["05-04", "sternentag"]].map(([tag, fest]) => {
    U = laden({ STREAMDECK_TAG: tag, STREAMDECK_STUNDE: "12" }); U.umsehen(); assert.equal(U.lage().fest, fest); da = spielen(U, 6 * STUNDE); const eigene = da.filter(([a]) => ZUM_FEST[fest].includes(a)).length;
    assert.ok(da.length >= 38 && da.length <= 100 && eigene > da.length / 2, `${fest}: ${da.length} Auftritte, ${eigene} eigene`); return [fest, da.length];
}));
// Wichtigeres geht vor, danach holt er es nach. Mittendrin hört er auf
for (const [name, wert, danach] of [["claude", "wartet", "ruhig"], ["medien", "spielt", "ruhig"], ["medien", "video", "ruhig"], ["discord", "aufnahme", "ruhig"], ["auslastung", "heiss", "ruhig"]]) {
    U = laden({ STREAMDECK_TAG: "06-15", STREAMDECK_STUNDE: "12" }); setze(name, wert); U.umsehen(); assert.equal(spielen(U, 2 * STUNDE, 1000).length, 0, `${name} ${wert}: Auftritt trotzdem`);
    setze(name, danach); da = spielen(U, 5000); assert.ok(da.length === 1, `${name}: danach ${da.length}`); setze(name, wert); spielen(U, 1000); assert.equal(U.lage().auftritt, undefined, `${name}: hört nicht auf`);
}
// Regenbogen nur gleich nach dem Regen und nur am Tag
for (const [stunde, tag, vorher, nachher, soll] of [["12", "12-10", "regen", "ruhig", true], ["18", "06-15", "regen", "sommer", true], ["18", "12-10", "regen", "ruhig", false], ["2", "06-15", "regen", "ruhig", false], ["12", "06-15", "schnee", "ruhig", false], ["12", "06-15", "regen", "schnee", false], ["12", "06-15", "ruhig", "ruhig", false]]) {
    U = laden({ STREAMDECK_TAG: tag, STREAMDECK_STUNDE: stunde }); setze("wetter", vorher); U.umsehen(); assert.equal(U.lage().regenbogen, false); setze("wetter", nachher); U.umsehen(); assert.equal(U.lage().regenbogen, soll, `Regenbogen ${stunde} Uhr, ${tag}, ${vorher} -> ${nachher}`);
    if (soll) { uhr += 3 * 60e3; assert.equal(U.lage().regenbogen, true); setze("wetter", "regen"); U.umsehen(); assert.equal(U.lage().regenbogen, false); setze("wetter", nachher); U.umsehen(); uhr += 5 * 60e3; assert.equal(U.lage().regenbogen, false); }
}
U = laden({ STREAMDECK_AUFTRITT: "aus", STREAMDECK_TAG: "10-31", STREAMDECK_STUNDE: "12" }); assert.equal(spielen(U, 2 * STUNDE).length, 0); assert.equal(U.lage().fest, "");
U = laden({ STREAMDECK_AUFTRITT: "ufo", STREAMDECK_TAG: "06-15", STREAMDECK_STUNDE: "12" }); da = spielen(U, 60e3); assert.ok(da.length >= 5 && da.every(([a]) => a === "ufo"), "Wunsch");
// Auch ohne nachgemachtes Datum
U = laden({}); uhr = echt(); U.umsehen(); assert.equal(typeof U.lage().fest, "string"); Date.now = echt; uhr = T;

console.log(`${normal} Auftritte in 12 Stunden, an Feiertagen in 6 Stunden ${JSON.stringify(jeFest)}, ${feste} besondere Tage im Jahr`);

// ---- Zum Ansehen ----
function ansehen() {
const zeile = (titel, fell, los, lage, n = 5) => { const g = eins(fell, n, los, lage, true); return `<section><b>${titel}</b><div>${eins(fell, n, los, lage, false)}<p>${g.map((b) => `<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 144 144">${b}</svg>`).join("")}</p></div></section>`; };
const alles = []; let k = 0;
for (const [art, a] of Object.entries(AUFTRITTE)) for (const fell of [k++ % 6, 6, 7, 8 + (k % 4)]) alles.push(zeile(`${art}, ${TIERE[fell].name}`, fell, {}, { ...(["schnuppe", "ufo"].includes(art) ? NACHT : {}), auftritt: { art, bei: Math.floor(a.dauer * (fell > 5 ? 0.45 : 0.55)) } }));
for (const fest of ["valentin", "ostern", "halloween", "nikolaus", "weihnachten", "Regenbogen"]) for (const fell of [k++ % 6, 6, 7, 8 + (k % 4)]) alles.push(zeile(`${fest}, ${TIERE[fell].name}`, fell, {}, fest === "Regenbogen" ? { regenbogen: true } : { fest, hut: fest === "nikolaus" || fest === "weihnachten" ? "weihnacht" : "" }));
fs.writeFileSync(ausgabe, `<meta charset="utf-8"><style>body{margin:8px;background:#111;color:#fff;font:13px sans-serif;display:grid;grid-template-columns:repeat(4,max-content);gap:10px 20px}section div{display:flex;gap:10px;align-items:center}section div>svg{width:108px;height:108px;border-radius:8px}p{display:grid;grid-template-columns:repeat(5,54px);gap:15px;margin:4px 0}p svg{width:54px;height:54px;border-radius:5px}</style>${alles.join("")}`);
}
