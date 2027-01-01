// Yoru, das zweite gemalte Haustier: Szenen, Nahaufnahme, Zeichnung, Bildpakete und Datenmenge. Aufruf: node yoru.js <Ordner dateien> <ausgabe.html> [1 bis 7] [Monat], ohne Nummer laufen alle Teile gleichzeitig, Teil 7 dazu für jede Jahreszeit.
//   1 = alle Lagen in allen fünf Szenen klein, 2 = dasselbe groß samt Nahaufnahme. Mit nachgebauten Paketen (miu-attrappe.js), jede Kachel wird wiedererkannt
//       Drei der fünf Szenen haben dabei die zweite Pose (<szene>_auf, aufgestützt mit freien Händen), fenster und sterne absichtlich nicht
//   3 = Szene an jedem Tag des Jahres, Nahaufnahme kommt und geht, Auftritte und Feste, Wechsel zum nächsten Tier
//   4 = zufällige Mischungen, 5 = fehlende und kaputte Pakete und orte.json, Laden nach Bedarf, höchstens 4 Pakete im Speicher
//   6 = die echten Pakete: Aufbau, Maße, Größe, nichts über den Augen, 7 = Datenmenge je Sekunde mit den echten Paketen. Teil 7 schreibt die Ausgabe zum Ansehen, mit Monat (1 bis 12) gelten dort alle Szenen in diesem Monat
// Es läuft kein Plugin und nichts Echtes wird angesprochen, Uhr und Zufall sind nachgemacht. Jeder Teil dauert unter 1 min. Das Datum geht durch umsehen.js wie im Plugin.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), zlib = require("node:zlib"), { spawn } = require("node:child_process");
const M = require("./miu-attrappe.js"), Y = M.yoru, { deckkraft } = M, { darueber } = require("./gezeichnet.js");
const [dateien, ausgabe, teil, monat] = process.argv.slice(2), HAUSTIER = path.join(path.resolve(dateien), "haustier", "local.haustier.sdPlugin"), T = 1e12, KB = 1024;
if (!teil) {
    Promise.all(["1", "2", "3", "4", "5", "6", "7", "7 1", "7 4", "7 7", "7 10"].map((n) => new Promise((r) => { const k = spawn(process.execPath, [__filename, dateien, n.length > 1 ? ausgabe.replace(/(\.\w+)?$/, `-monat${n.slice(2)}$1`) : ausgabe, ...n.split(" ")]), ab = Date.now(); let s = ""; k.stdout.on("data", (d) => (s += d)); k.stderr.on("data", (d) => (s += d)); k.on("close", (code) => { console.log(`---- Teil ${n} (${((Date.now() - ab) / 1000).toFixed(0)} s) ----\n${s.trimEnd()}`); r(code); }); })))
        .then((codes) => { const gut = codes.every((c) => c === 0); console.log(gut ? "ALLES OK" : "FEHLER"); process.exit(gut ? 0 : 1); });
    return;
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), `yoru-test-${teil}-`)); process.on("exit", () => fs.rmSync(temp, { recursive: true, force: true }));
process.env.STREAMDECK_ZUSTAND = path.join(temp, "zustand"); process.env.STREAMDECK_PIPE = path.join(temp, "pipe"); process.env.STREAMDECK_AUFTRITT = "aus"; delete process.env.STREAMDECK_STREICH; fs.mkdirSync(process.env.STREAMDECK_ZUSTAND);

let uhr = T; Date.now = () => uhr;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const fehler = new Map(); // Meldung -> wie oft
const melde = (gut, was) => { if (!gut) fehler.set(was, (fehler.get(was) ?? 0) + 1); return !!gut; };
function schluss(gesagt) { for (const [was, n] of [...fehler].slice(0, 60)) console.log(`FEHLER ${was}${n > 1 ? ` (${n}-mal)` : ""}`); if (fehler.size > 60) console.log(`... und ${fehler.size - 60} weitere`); console.log(gesagt); if (!fehler.size) console.log("OK"); process.exit(fehler.size ? 1 : 0); }
process.on("uncaughtException", (e) => { melde(false, `Absturz: ${e.stack}`); schluss("abgebrochen"); });
process.on("unhandledRejection", (e) => { melde(false, `Absturz: ${e?.stack ?? e}`); schluss("abgebrochen"); });

// Lädt das Haustier frisch, mit eigenem Paketordner (leer = der echte)
function laden(pakete) {
    for (const k of Object.keys(require.cache)) if (k.startsWith(HAUSTIER)) delete require.cache[k];
    if (pakete) process.env.STREAMDECK_YORU = pakete; else delete process.env.STREAMDECK_YORU;
    const z = require(path.join(HAUSTIER, "zeichnung.js")), umsehen = require(path.join(HAUSTIER, "umsehen.js")), fell = z.TIERE.findIndex((t) => t.name === "Yoru");
    return { ...z, umsehen, fell };
}
// Uhrzeit und Datum so, wie umsehen.js sie dem Tier gibt
const lageAm = (H, tag, stunde, mehr = {}) => { process.env.STREAMDECK_TAG = tag; process.env.STREAMDECK_STUNDE = String(stunde); return { ...H.umsehen.lage(), ...mehr }; };

const LOS = { musik: false, video: false, heiss: false, claude: "", leer: false, weg: false, besuch: 0, kanal: false, stumm: false, taub: false, aufnahme: false, regen: false, schnee: false, sommer: false };
const FROH = { gestreichelt: T }, KITZEL = { gestreichelt: T, gekitzelt: T }, WEIHNACHT = { hut: "weihnacht" }, PARTY = { hut: "party" };
// Szene: [Tag, Stunde, los]. Welche Szene wann gilt, prüft Teil 3
const SZENEN = { fenster: ["01-15", 12, {}], wiese: ["05-15", 12, {}], herbst: ["10-15", 12, {}], sterne: ["05-15", 2, {}], regen: ["07-10", 12, { regen: true }] };
if (monat) for (const s of Object.values(SZENEN)) s[0] = `${monat.padStart(2, "0")}-15`;
const NACHTS = ["sterne"], AUF_DA = Y.aufIn(Y.MIT_AUF);
// Was sie in der zweiten Pose hält. Alles andere, auch der Laptop, geht im Liegen
const HAENDE = M.TAETIGKEITEN.filter((n) => n !== "laptop"), kann = (bewegung, szene, da = AUF_DA) => [...Y.lagenFuer(bewegung, szene, "gross", da), ...(da.has(szene + Y.AUF) ? Y.lagenFuer(Y.AUF_BEWEGT.includes(bewegung) ? bewegung : "ruhe", szene + Y.AUF, "gross") : [])];
// Name: [los, lage, taste, Bewegung, in jedem Bild, irgendwann, höchstens, Sonstiges]. Alles nicht Genannte darf nicht vorkommen, Blinzeln (augen_zu) ist immer erlaubt.
// Das Wetter kommt von selbst dazu, Teile, die es in einer Szene nicht gibt, fallen von selbst weg. Sonstiges: wach = auch nachts, nur = nur diese Szenen, bilder = so viele statt 240,
// nah (nur groß): Nahaufnahme "mal", "immer" oder "darf", sonst darf sie nicht kommen. Beim Streicheln und Kitzeln kommt sie laut Bauplan immer, auch wenn Regen, Laptop oder Eis dann kurz nicht zu sehen sind.
const wach = true, LAGEN = {
    Ruhig: [{}, {}, {}, "ruhe", [], ["augen_zu"], [], { nah: "mal" }],
    Schlaeft: [{}, {}, {}, "schlaf", ["augen_zu"], [], [], { nur: ["sterne"] }],
    SchlaeftMuetze: [{}, WEIHNACHT, {}, "schlaf", ["augen_zu", "weihnachtsmuetze"], [], [], { nur: ["sterne"] }],
    SchlaeftSchnee: [{ schnee: true }, {}, {}, "schlaf", ["augen_zu"], [], [], { nur: ["sterne"] }],
    SchlaeftRegen: [{}, { stunde: 2, nacht: true }, {}, "schlaf", ["augen_zu"], [], [], { nur: ["regen"] }],
    SchlaeftLeer: [{ leer: true }, {}, {}, "schlaf", ["augen_zu"], [], [], { nur: ["sterne"] }],
    Musik: [{ musik: true }, {}, {}, "tanz", ["kopfhoerer"], ["mund_offen", "augen_zu"], [], { wach }],
    Video: [{ video: true }, {}, {}, "ruhe", ["popcorn"], ["mund_offen"], [], { wach }],
    Heiss: [{ heiss: true }, {}, {}, "ruhe", ["backen_rot", "faecher"], [], [], { wach }],
    Tippt: [{ claude: "arbeitet" }, {}, {}, "ruhe", ["laptop"], [], [], { wach }],
    Ruft: [{ claude: "wartet" }, {}, {}, "ruhe", [], ["hand_winkt"], [], { wach }],
    Jubelt: [{ claude: "fertig" }, {}, {}, "jubel", ["hand_peace", "augen_zu"], [], ["mund_offen"], { wach }],
    Leer: [{ leer: true }, {}, {}, "ruhe", [], ["augen_halb"]],
    LeerKanal: [{ leer: true, kanal: true }, {}, {}, "ruhe", ["headset", "headset_mikro"], ["augen_halb"], [], { wach }],
    Streicheln: [{}, {}, FROH, "ruhe", ["augen_zu"], [], [], { wach, bilder: 10, nah: "immer" }],
    Kitzeln: [{}, {}, KITZEL, "kitzel", ["augen_zu", "mund_offen"], [], [], { wach, bilder: 10, nah: "immer" }],
    Winkt: [{}, { winktBis: T + 5000 }, {}, "ruhe", [], ["hand_winkt"], [], { wach, bilder: 19 }],
    Morgens: [{}, { stunde: 8 }, {}, "ruhe", [], ["tasse", "mund_offen"], [], { nur: ["fenster", "wiese", "herbst"] }],
    Weg: [{ weg: true }, {}, {}, "ruhe", ["buch"], [], ["augen_halb"]],
    Schnee: [{ schnee: true }, {}, {}, "ruhe", ["schal"], [], ["mund_offen"], { nur: ["fenster"] }],
    SchneeMusik: [{ schnee: true, musik: true, kanal: true }, WEIHNACHT, {}, "tanz", ["headset", "headset_mikro", "schal", "weihnachtsmuetze"], [], ["mund_offen"], { wach, nur: ["fenster", "sterne"] }],
    SchneeStreicheln: [{ schnee: true }, {}, FROH, "ruhe", ["augen_zu", "schal"], [], [], { wach, bilder: 10, nah: "immer", nur: ["fenster", "sterne"] }],
    SchneeKitzeln: [{ schnee: true }, {}, KITZEL, "kitzel", ["augen_zu", "mund_offen", "schal"], [], [], { wach, bilder: 10, nah: "immer", nur: ["fenster", "sterne"] }],
    SchneeAlles: [{ schnee: true, video: true, claude: "arbeitet", kanal: true, stumm: true }, PARTY, {}, "ruhe", ["headset", "pflaster", "schal", "partyhut", "laptop"], [], [], { wach, nur: ["fenster", "sterne"] }],
    Sommer: [{ sommer: true }, {}, {}, "ruhe", ["sonnenbrille"], ["eis"], ["mund_offen"], { nur: ["wiese", "herbst"] }],
    SommerMusik: [{ sommer: true, musik: true }, {}, {}, "tanz", ["kopfhoerer", "sonnenbrille"], [], ["mund_offen"], { nur: ["wiese", "herbst"] }],
    SommerImWinter: [{ sommer: true }, {}, {}, "ruhe", [], ["eis"], ["mund_offen"], { nur: ["fenster"] }],
    Kanal: [{ kanal: true }, {}, {}, "ruhe", ["headset", "headset_mikro"], [], [], { wach, nah: "darf" }],
    KanalStumm: [{ kanal: true, stumm: true }, {}, {}, "ruhe", ["headset", "pflaster"], [], [], { wach, nah: "darf" }],
    KanalTaub: [{ kanal: true, stumm: true, taub: true }, {}, {}, "ruhe", ["schuetzer", "pflaster"], [], [], { wach, nah: "darf" }],
    StummDraussen: [{ stumm: true }, {}, {}, "ruhe", [], [], [], { nah: "darf" }],
    StummUmgeschaltet: [{ stumm: true }, { stummBis: T + 10000 }, {}, "ruhe", ["pflaster"], [], [], { bilder: 39, nah: "darf" }],
    TaubUmgeschaltet: [{ taub: true }, { stummBis: T + 10000 }, {}, "ruhe", ["schuetzer"], [], [], { bilder: 39, nah: "darf" }],
    Aufnahme: [{ kanal: true, aufnahme: true }, {}, {}, "ruhe", ["headset", "mikrofon"], [], ["headset_mikro", "mund_offen"], { wach }],
    AufnahmeStumm: [{ stumm: true, kanal: true, aufnahme: true }, {}, {}, "ruhe", ["headset", "mikrofon"], [], ["mund_offen"], { wach }],
    Besuch: [{ besuch: T, kanal: true }, {}, {}, "ruhe", ["headset", "headset_mikro"], [], [], { wach, bilder: 27 }],
    Weihnacht: [{}, WEIHNACHT, {}, "ruhe", ["weihnachtsmuetze"], [], [], { nah: "darf" }],
    Party: [{}, PARTY, {}, "ruhe", ["partyhut"], [], [], { nah: "darf" }],
    Silvester: [{}, { ...PARTY, stunde: 23, nacht: true, silvester: true }, {}, "ruhe", ["partyhut"], [], [], { nur: ["sterne", "regen"], wach }],
    MusikHeadsetMuetze: [{ musik: true, kanal: true }, WEIHNACHT, {}, "tanz", ["headset", "headset_mikro", "weihnachtsmuetze"], [], ["mund_offen"], { wach }],
    MusikStummMuetze: [{ musik: true, kanal: true, stumm: true }, WEIHNACHT, {}, "tanz", ["headset", "pflaster", "weihnachtsmuetze"], [], [], { wach }],
    LaptopPopcorn: [{ video: true, claude: "arbeitet" }, {}, {}, "ruhe", ["laptop"], [], [], { wach }], // tippt sie, gibt es kein Popcorn dahinter
    MusikLaptop: [{ musik: true, claude: "arbeitet" }, {}, {}, "tanz", ["laptop", "kopfhoerer"], [], ["mund_offen"], { wach }],
    MusikHitzeLaptop: [{ musik: true, heiss: true, claude: "arbeitet" }, {}, {}, "tanz", ["laptop", "kopfhoerer", "backen_rot"], [], ["mund_offen"], { wach }],
    MusikRuft: [{ musik: true, claude: "wartet" }, {}, {}, null, [], ["hand_winkt"], ["kopfhoerer", "mund_offen"], { wach }],
    MusikAlles: [{ musik: true, kanal: true, claude: "arbeitet" }, PARTY, {}, "tanz", ["headset", "headset_mikro", "partyhut", "laptop"], [], ["mund_offen"], { wach }],
    JubelMuetze: [{ claude: "fertig", kanal: true }, WEIHNACHT, {}, "jubel", ["hand_peace", "augen_zu", "weihnachtsmuetze", "headset"], [], ["headset_mikro", "mund_offen"], { wach }],
    KitzelnMusik: [{ musik: true }, {}, KITZEL, "kitzel", ["augen_zu", "mund_offen"], [], ["kopfhoerer"], { wach, bilder: 10, nah: "immer" }],
    StreichelnMusik: [{ musik: true }, {}, FROH, "tanz", ["augen_zu", "kopfhoerer"], [], ["mund_offen"], { wach, bilder: 10, nah: "immer" }],
    StreichelnTippt: [{ claude: "arbeitet" }, {}, FROH, "ruhe", ["augen_zu", "laptop"], [], [], { wach, bilder: 10, nah: "immer" }],
    Keks: [{}, {}, { streich: { art: "keks", ab: 0 } }, "ruhe", [], ["keks"], ["mund_offen"], { bilder: 10, streich: "keks" }],
    Niesen: [{}, {}, { streich: { art: "niesen", ab: 0 } }, "ruhe", [], ["augen_zu"], ["mund_offen"], { bilder: 10, streich: "niesen" }],
    Schmetterling: [{}, {}, { streich: { art: "schmetterling", ab: 0 } }, "ruhe", [], ["schmetterling"], ["mund_offen"], { bilder: 10, streich: "schmetterling" }],
};
// Alle erlaubten Paare aus Lage und Szene
const PAARE = Object.entries(LAGEN).flatMap(([name, def]) => Object.keys(SZENEN).filter((s) => (def[7]?.nur ? def[7].nur.includes(s) : !NACHTS.includes(s) || def[7]?.wach)).map((szene) => [name, szene, def]));

const WETTERLAGEN = ["regenfall", "schneefall"], svgPruefen = (s, was, ganzes) => M.svgPruefen(s, was, ganzes, melde), ohneBilder = (s) => [].concat(s).join("").replace(M.BILD, "");

// Prüft ein Bild ganz und sagt, was darauf ist
function lesen(b, karte, was, gross) {
    const kacheln = gross ? b : [b]; if (!melde(Array.isArray(kacheln) && kacheln.length === (gross ? 15 : 1), `${was}: Zahl der Kacheln`)) return null;
    // Beim Wechsel der Ansicht liegt 2 Bilder lang die neue halb durchsichtig über der alten. Gelesen wird die untere
    const teile = new Set(), geklaert = kacheln.map(M.klaeren), weich = geklaert.some((x) => x.weich); let pakete = null, nr = null; melde(!weich || geklaert.every((x) => x.weich), `${was}: die neue Ansicht fehlt auf manchen Tasten`);
    for (const [k, { unten }] of geklaert.entries()) {
        svgPruefen(kacheln[k], was, !gross); const bilder = svgPruefen(unten, was, !gross); let wo = [];
        if (!melde(bilder.length && bilder[0][0] === "jpeg" && bilder.filter(([a]) => a === "jpeg").length === 1, `${was}: genau ein Grundbild, und zwar ganz unten`)) continue;
        for (const [i, [, d]] of bilder.entries()) {
            const e = karte.get(d)?.filter((x) => x.kachel === k && (x.groesse === "klein") === !gross); if (!melde(e?.length, `${was}: Kachel aus dem falschen Paket oder am falschen Platz`)) continue;
            if (i === 0) { wo = e.filter((x) => x.teil === "grund"); const n = new Set(wo.map((x) => x.nr)), p = new Set(wo.map((x) => x.paket)); nr = nr ? new Set([...nr].filter((x) => n.has(x))) : n; pakete = pakete ? new Set([...pakete].filter((x) => p.has(x))) : p; continue; }
            teile.add(e[0].teil); melde(e.some((x) => wo.some((g) => g.paket === x.paket)), `${was}: ${e[0].teil} aus einem anderen Paket als das Grundbild`);
            if (Y.KOERPER.includes(e[0].teil)) melde(e.some((x) => wo.some((g) => g.nr === x.nr)), `${was}: ${e[0].teil} gehört zu einem anderen Bild der Bewegung und verrutscht`);
        }
    }
    const falsch = M.reihenfolge(geklaert.map((x) => x.unten), karte); melde(!falsch, `${was}: ${falsch}`);
    melde(nr?.size, `${was}: die 15 Tasten zeigen verschiedene Bilder der Bewegung`); if (!melde(pakete?.size, `${was}: die 15 Tasten zeigen verschiedene Pakete`)) return null;
    const [voll, bewegung, ansicht] = [...pakete][0].split("-"), szene = Y.grundszene(voll); return { teile, weich, szene, voll, auf: voll !== szene, bewegung, ansicht, nr: nr?.size ? [...nr][0] : null };
}
function unvereinbar(t, was) {
    for (const gruppe of [["kopfhoerer", "headset", "schuetzer"], ["weihnachtsmuetze", "partyhut"], ["augen_zu", "augen_halb"], ["pflaster", "mund_offen"], ["sonnenbrille", "augen_halb"], ["sonnenbrille", "augen_zu"], ["regenfall", "schneefall"]]) { const da = gruppe.filter((n) => t.has(n)); melde(da.length < 2, `${was}: ${da.join(" und ")} zugleich`); }
}

// ---- Liegt etwas Gezeichnetes über den Augen? ----
const eigene = path.join(HAUSTIER, "tiere", "yoru", "orte.json"), ORTE = JSON.parse(fs.readFileSync(teil === "6" && fs.existsSync(eigene) ? eigene : Y.ORTE, "utf8")); if (teil !== "6") Object.assign(ORTE, Y.orte()); // zu den echten Paketen gehört ihre eigene
const augenIn = (szene, ansicht) => { const o = ORTE[szene][ansicht]; return ["auge_links", "auge_rechts"].map((k) => ({ x: o[k][0], y: o[k][1], r: o.augenabstand * 0.2 })); };
function augenFrei(b, g, was, gross) {
    const augen = augenIn(g.voll, g.ansicht);
    for (const [k, s] of (gross ? b : [b]).entries()) { const [ox, oy] = [184 * (k % 5), 184 * Math.floor(k / 5)], hier = augen.filter((a) => a.x + a.r > ox && a.x - a.r < ox + 144 && a.y + a.r > oy && a.y - a.r < oy + 144); if (hier.length) { const f = darueber(s, ox, oy, hier); melde(!f, `${was} (${g.ansicht}): Gezeichnetes über den Augen: ${f}`); } }
}
{ // Prüft die Rechnung selbst: ein Kreis auf dem Auge, einer daneben, eine Linie quer darüber, ein Ring darum herum
    const a = [{ x: 200, y: 100, r: 10 }], s = (x) => darueber(x, 184, 0, a); const soll = [['<circle cx="16" cy="100" r="3" fill="#fff"/>', true], ['<circle cx="60" cy="100" r="30" fill="#fff"/>', false], ['<g transform="translate(-184 0)"><path fill="none" stroke="#fff" stroke-width="4" d="M150 100L250 100"/></g>', true], ['<circle cx="16" cy="100" r="40" fill="none" stroke="#fff"/>', false], ['<circle cx="16" cy="100" r="40" fill="#fff"/>', true], ['<g transform="translate(16 40) scale(0.5)"><path fill="#fff" d="M-20 0h40v40h-40z"/></g>', false], ['<path fill="none" stroke="#fff" stroke-width="2" d="M-24 100A40 40 0 0 1 56 100"/>', false], ['<path fill="none" stroke="#fff" stroke-width="2" d="M-24 140A40 40 0 0 1 56 140"/>', true]];
    for (const [i, [x, da]] of soll.entries()) melde(!!s(x) === da, `Augenrechnung im Test, Fall ${i}`);
}

// Spielt eine Lage ab, vier Bilder je Sekunde
function abspielen(H, name, szene, gross, { bilder, aufCover = false, taste: mehr } = {}) {
    const [los, lage, taste, , , , , extra = {}] = LAGEN[name], [tag, stunde, wetter] = SZENEN[szene], t = { fell: H.fell, gestreichelt: -Infinity, ...structuredClone(taste), ...mehr }, folge = [];
    for (let i = 0; i < Math.min(extra.bilder ?? 240, bilder ?? 240); i++) { uhr = T + i * 250; const l = lageAm(H, tag, lage.stunde ?? stunde, lage); folge.push(H.bild(t, i, { ...LOS, ...wetter, ...los }, l, gross, aufCover)); }
    uhr = T; return folge;
}

const start = (ordner) => { const H = laden(ordner); if (!melde(H.fell === 7 && H.TIERE.map((t) => t.name).slice(7).join() === "Yoru,Ai,Suisei,Lucia,Nagi", "Yoru ist das achte Tier, danach kommen Ai, Suisei, Lucia und Nagi")) schluss("ohne Yoru geht es nicht weiter"); melde(H.TIERE[7].gemalt === true, "gemalt: true fehlt"); return H; };

function lagenPruefen(gross) {
    const ordner = Y.bauen(path.join(temp, "pakete")), karte = M.verzeichnis(ordner), H = start(ordner), gezeichnet = {}; let geprueft = 0, mitAuf = 0;
    for (const [name, szene, [los, lage, , bewegung, immer0, mal0, darf = [], extra = {}]] of PAARE) {
        if (extra.streich && !H.TIERE[7].streiche?.[extra.streich]) continue; // welche Überraschungen es gibt, entscheidet tiere\yoru.js
        const was = `${name} in ${szene}, ${gross ? "groß" : "klein"}`, wetter = SZENEN[szene][2].regen ? ["regenfall"] : los.schnee ? ["schneefall"] : [], schal = los.schnee ? ["schal"] : [], lauf = gross && extra.nah === "immer" && bewegung !== "kitzel" ? "ruhe" : bewegung; // nah gibt es nur Ruhe und Kitzeln
        const auf = AUF_DA.has(szene + Y.AUF) && [...immer0, ...mal0].some((x) => HAENDE.includes(x) && kann(bewegung ?? "ruhe", szene).includes(x)); if (auf) mitAuf++;
        let folge; try { folge = abspielen(H, name, szene, gross); } catch (e) { melde(false, `${was}: ${e.stack.split("\n").slice(0, 3).join(" ")}`); continue; }
        const gelesen = folge.map((b) => lesen(b, karte, was, gross)), zahl = {}, ansichten = { klein: 0, gross: 0, nah: 0 }; geprueft += folge.length; gezeichnet[`${name} ${szene}`] = folge.map(ohneBilder);
        for (const [i, g] of gelesen.entries()) {
            if (!g) continue; ansichten[g.ansicht]++; melde(g.szene === szene, `${was}: Szene ${g.szene}`); if (bewegung) melde(g.bewegung === lauf, `${was}: Bewegung ${g.bewegung} statt ${lauf}`);
            melde(g.auf === (auf && g.ansicht !== "nah"), `${was}: ${g.auf ? "aufgestützt" : "liegend"}, Bild ${i}`);
            const gibt = new Set(Y.lagenFuer(g.bewegung, g.voll, g.ansicht, AUF_DA)); for (const t of new Set([...immer0, ...wetter, ...schal])) if (gibt.has(t)) melde(g.teile.has(t), `${was}: ${t} fehlt${g.ansicht === "nah" ? " in der Nahaufnahme" : ""}`);
            unvereinbar(g.teile, was); for (const t of g.teile) zahl[t] = (zahl[t] ?? 0) + 1; if (i % 3 === 0 || folge.length < 60) augenFrei(folge[i], g, was, gross);
        }
        for (const t of mal0) if (kann(bewegung ?? "tanz", szene).includes(t)) melde(zahl[t] > 0, `${was}: ${t} kommt nie vor`);
        for (const t of Object.keys(zahl)) melde([...immer0, ...mal0, ...darf, ...wetter, ...schal, "augen_zu"].includes(t), `${was}: ${t} hat hier nichts zu suchen (${zahl[t]} von ${gelesen.length})`);
        if (!immer0.includes("augen_zu") && folge.length > 100) melde((zahl.augen_zu ?? 0) < gelesen.length * 0.6, `${was}: Augen meistens zu (${zahl.augen_zu} von ${gelesen.length})`);
        const nah = wetter.length && extra.nah !== "immer" ? undefined : extra.nah; if (gross) { if (nah === "mal") melde(ansichten.nah > 0, `${was}: in ${folge.length / 4} s keine Nahaufnahme`); if (!nah) melde(!ansichten.nah, `${was}: Nahaufnahme, obwohl etwas los ist (${ansichten.nah} Bilder)`); if (nah === "immer") melde(!ansichten.gross, `${was}: keine Nahaufnahme in ${ansichten.gross} Bildern`); }
        const wechsel = gelesen.map((g) => (g?.weich ? "w" : "-")).join(""); melde(!/w{3}/.test(wechsel) && (extra.nah === "mal" || extra.nah === "darf" || !wechsel.includes("w")), `${was}: Ansicht wechselt zu lange oder ohne Grund (${wechsel})`); if (gross && nah === "mal") melde(/-ww-/.test(wechsel), `${was}: Nahaufnahme kommt nicht weich`);
        // Die Bewegung läuft Bild für Bild im Kreis: ruhe und schlaf alle 500 ms eins weiter, sonst alle 250 ms
        const nrn = gelesen.map((g) => g?.nr), soll = ["ruhe", "schlaf"].includes(lauf) ? 2 : 1, n = Y.BEWEGUNGEN[lauf];
        if (n) { let steht = 1; for (let i = 1; i < nrn.length; i++) { const schritt = (nrn[i] - nrn[i - 1] + n) % n; if (schritt === 0) steht++; else { melde(schritt === 1, `${was}: Bild ${nrn[i]} folgt auf ${nrn[i - 1]}`); melde(steht === soll || i <= soll, `${was}: Bild wechselt nach ${steht * 250} statt ${soll * 250} ms`); steht = 1; } } if (folge.length > 40) melde(new Set(nrn).size === n, `${was}: nur ${new Set(nrn).size} von ${n} Bildern der Bewegung`); }
    }
    // Was als SVG dazukommt
    const HERZ = "#FF6F9C", RUF = "#F0601C", FREUND = "#7048E8", farbe = (name, f, da = true) => { for (const szene of Object.keys(SZENEN)) { const s = gezeichnet[`${name} ${szene}`]; if (s) melde(new RegExp(f, "i").test(s.join("")) === da, `${name} in ${szene}, ${gross ? "groß" : "klein"}: ${f} ${da ? "fehlt" : "zu viel"}`); } };
    for (const [was, f, da] of [["Streicheln", HERZ], ["Kitzeln", HERZ, false], ["Besuch", FREUND], ["Ruft", RUF], ["MusikRuft", RUF], ["Ruhig", `${HERZ}|${RUF}|${FREUND}`, false]]) farbe(was, f, da);
    for (const szene of ["fenster", "wiese", "herbst", "regen"]) {
        const ruhe = new Set(gezeichnet[`Ruhig ${szene}`]);
        for (const n of ["Musik", "Video", "Heiss", "Tippt", "Ruft", "Jubelt", "Leer", "Streicheln", "Morgens", "Aufnahme", "Besuch"]) { const s = gezeichnet[`${n} ${szene}`]; if (!s) continue; melde(s.some((x) => !ruhe.has(x)), `${n} in ${szene}: es wird nichts Eigenes gezeichnet`); melde(new Set(s).size > 1, `${n} in ${szene}: das Gezeichnete bewegt sich nicht`); }
        melde(gezeichnet[`Kanal ${szene}`]?.join("") !== gezeichnet[`Aufnahme ${szene}`]?.join(""), `Aufnahme in ${szene}: roter Punkt fehlt`);
    }
    for (const n of ["Schlaeft", "Silvester"]) melde(new Set(gezeichnet[`${n} sterne`]).size > 1, `${n}: es wird nichts gezeichnet, was sich bewegt`);
    if (gross) for (const [name, szene] of [["Musik", "wiese"], ["Ruhig", "fenster"]]) for (const b of abspielen(H, name, szene, true, { bilder: 60, aufCover: true })) lesen(b, karte, `${name} mit aufCover`, true); // verlangt niemand, darf aber nichts kaputt machen
    melde(mitAuf > 20, `nur ${mitAuf} Paare in der zweiten Pose`); schluss(`${PAARE.length} Paare aus Lage und Szene, davon ${mitAuf} aufgestützt, ${geprueft} Bilder`);
}

// ---- Teil 3 ----
const sollSzene = (los, tag, stunde) => { const m = Number(tag.slice(0, 2)), nacht = stunde >= 23 || stunde < 7, silvester = (tag === "12-31" && stunde >= 18) || (tag === "01-01" && stunde < 3); return los.regen ? "regen" : nacht || silvester ? "sterne" : los.schnee || m === 12 || m <= 2 ? "fenster" : m <= 8 ? "wiese" : "herbst"; };
function teil3() {
    const ordner = Y.bauen(path.join(temp, "pakete")), karte = M.verzeichnis(ordner), H = start(ordner); let bilder = 0;
    // Jeder Tag des Jahres samt 29. Februar, jede Stunde, jedes Wetter
    const gesehen = {}; for (const los of [{}, { regen: true }, { schnee: true }, { sommer: true }]) for (const gross of [false, true]) for (let i = 0; i < 366; i += gross ? 5 : 1) {
        const d = new Date(2028, 0, 1 + i, 12), tag = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        for (const stunde of gross ? [0, 12, 20] : [...Array(24).keys()]) { const soll = sollSzene(los, tag, stunde), b = H.bild({ fell: 7, gestreichelt: -Infinity, streichAb: Infinity }, 1, { ...LOS, ...los }, lageAm(H, tag, stunde), gross), s = [].concat(b)[0], e = karte.get([...s.matchAll(M.BILD)][0]?.[2]); bilder++; melde(e?.some((x) => Y.grundszene(x.outfit) === soll), `${tag}, ${stunde} Uhr, ${Object.keys(los)[0] ?? "trocken"}: Szene ${e?.[0].outfit} statt ${soll}`); gesehen[soll] = (gesehen[soll] ?? 0) + 1; }
    }
    // 20 min in Ruhe: Die Nahaufnahme kommt ab und zu für einige Sekunden und geht wieder. Klein nie.
    const zeiten = {}; for (const szene of ["fenster", "wiese", "herbst"]) {
        const [tag, stunde] = SZENEN[szene], t = { fell: 7, gestreichelt: -Infinity, streichAb: Infinity }, dauern = []; let lauf = 0, zahl = 0; const N = 4800;
        for (let i = 0; i < N; i++) { uhr = T + i * 250; const b = H.bild(t, i, LOS, lageAm(H, tag, stunde), true), nah = [...b[0].matchAll(M.BILD)].some(([, , d]) => karte.get(d)?.[0].groesse === "nah"); bilder++; if (nah) { lauf++; zahl++; } else if (lauf) { dauern.push(lauf / 4); lauf = 0; } }
        zeiten[szene] = `${dauern.length}-mal in 20 min, ${Math.min(...dauern)} bis ${Math.max(...dauern)} s, ${((zahl / N) * 100).toFixed(0)} % der Zeit`;
        melde(dauern.length >= 4, `${szene}: Nahaufnahme nur ${dauern.length}-mal in 20 min`); melde(dauern.every((d) => d >= 3 && d <= 30), `${szene}: Nahaufnahme dauert ${[...new Set(dauern)]} s`); melde(zahl < N * 0.4, `${szene}: Nahaufnahme in ${((zahl / N) * 100).toFixed(0)} % der Zeit, das ist nicht „ab und zu“`);
    } uhr = T;
    // Mitten in der Nahaufnahme passiert etwas: 0,5 s später ist sie weg. Bei Regen und Schnee ziehen erst die Wolken durch (3 s)
    for (const [name, los] of Object.entries({ Musik: { musik: true }, Video: { video: true }, Hitze: { heiss: true }, arbeitet: { claude: "arbeitet" }, wartet: { claude: "wartet" }, fertig: { claude: "fertig" }, Aufnahme: { aufnahme: true, kanal: true }, Besuch: { besuch: "jetzt" }, leer: { leer: true }, weg: { weg: true }, Regen: { regen: true }, Schnee: { schnee: true }, Auftritt: {} })) {
        const [tag, stunde] = SZENEN.wiese, t = { fell: 7, gestreichelt: -Infinity, streichAb: Infinity }, istNah = (b) => [...b[0].matchAll(M.BILD)].some(([, , d]) => karte.get(d)?.[0].groesse === "nah"); let i = 0, da = false;
        for (; i < 2400 && !da; i++) { uhr = T + i * 250; da = istNah(H.bild(t, i, LOS, lageAm(H, tag, stunde), true)); } if (!melde(da, "Nahaufnahme kommt in 10 min nicht")) break;
        const besuch = los.besuch ? T + i * 250 : 0; for (let k = 0; k < 24; k++, i++) { uhr = T + i * 250; const b = H.bild(t, i, { ...LOS, ...los, besuch }, lageAm(H, tag, stunde, name === "Auftritt" ? { auftritt: { art: "hase", bei: k } } : {}), true); if (k >= (los.regen || los.schnee ? 12 : 2) && !melde(!istNah(b), `Nahaufnahme bleibt bei ${name}`)) break; }
    } uhr = T;
    // Auftritte und Feste in jeder Szene: heil, nichts über den Augen, im größten Teil der Zeit zu sehen
    const B = require(path.join(HAUSTIER, "besonderes.js")); for (const gross of [false, true]) for (const [szene, [tag, stunde, wetter]] of Object.entries(SZENEN)) {
        const eins = (n, mehr) => { uhr = T + n * 250; return H.bild({ fell: 7, gestreichelt: -Infinity, streichAb: Infinity }, n, { ...LOS, ...wetter, kanal: true }, lageAm(H, tag, stunde, mehr), gross); };
        for (const [art, a] of Object.entries(B.AUFTRITTE)) { if (!a.bild) continue; let da = 0, luecken = 0, vor = true; for (let bei = 0; bei < a.dauer; bei++) { const was = `Auftritt Nr. ${Object.keys(B.AUFTRITTE).indexOf(art)} in ${szene}, ${gross ? "groß" : "klein"}`, b = eins(bei + 1, { auftritt: { art, bei } }), g = lesen(b, karte, was, gross); bilder++; if (g) { melde(g.ansicht !== "nah", `${was}: in der Nahaufnahme`); augenFrei(b, g, was, gross); } const sichtbar = ohneBilder(b).length > ohneBilder(eins(bei + 1, { auftritt: { art: "gibt es nicht", bei } })).length + 200; if (sichtbar) da++; if (vor && !sichtbar && bei > 3 && bei < a.dauer - 4) luecken++; vor = sichtbar; } melde(da >= a.dauer * 0.6, `Auftritt Nr. ${Object.keys(B.AUFTRITTE).indexOf(art)} in ${szene}, ${gross ? "groß" : "klein"}: nur in ${da} von ${a.dauer} Bildern zu sehen`); melde(!luecken, `Auftritt Nr. ${Object.keys(B.AUFTRITTE).indexOf(art)} in ${szene}, ${gross ? "groß" : "klein"}: verschwindet mittendrin`); }
        for (const mehr of [{ fest: "valentin" }, { fest: "ostern" }, { fest: "halloween" }, { fest: "nikolaus" }, { fest: "weihnachten" }, { regenbogen: true }]) { let anders = 0; for (let n = 1; n < 40; n++) { const was = `Schmuck in ${szene}, ${gross ? "groß" : "klein"}`, b = eins(n, mehr), g = lesen(b, karte, was, gross); bilder++; if (g) augenFrei(b, g, was, gross); if (ohneBilder(b) !== ohneBilder(eins(n, {}))) anders++; } melde(anders > 30, `Schmuck (${Object.values(mehr)[0]}) in ${szene}, ${gross ? "groß" : "klein"}: nur in ${anders} von 39 Bildern`); }
    } uhr = T;
    // Taste halten mitten in einer Überraschung: Das nächste Tier darf weder abstürzen noch für immer darin hängen bleiben. Nach Yoru kommen Ai und Suisei.
    const eigene = Object.keys(H.TIERE[7].streiche ?? {}); melde(eigene.length >= 2, "Yoru hat keine eigenen Überraschungen (streiche)");
    for (const [von, art] of [...Object.keys(H.TIERE[6].streiche).map((a) => [6, a]), ...eigene.map((a) => [7, a])]) for (const wechsel of [1, 2]) for (const gross of [false, true]) {
        const t = { fell: von, gestreichelt: -Infinity, streich: { art, ab: 0 } }, was = `${wechsel}-mal weiter bei „${art}“ von ${H.TIERE[von].name}, ${gross ? "groß" : "klein"}`, los = { ...LOS };
        try { for (let i = 0; i < 140; i++) { uhr = T + i * 250; if (i === 3 || (wechsel === 2 && i === 6)) t.fell = (t.fell + 1) % H.TIERE.length; H.bild(t, i, los, lageAm(H, "05-15", 12), gross); } melde(!t.streich, `${was}: Überraschung endet nie`); } catch (e) { melde(false, `${was}: stürzt ab, ${e.stack.split("\n").slice(0, 2).join(" ")}`); }
    }
    // Jede Überraschung zu Ende gespielt, in jeder Szene am Tag. In den Tests der anderen Tiere heißen sie anders (statt), auch das muss aufgehen.
    for (const art of eigene) for (const szene of ["fenster", "wiese", "herbst"]) for (const gross of [false, true]) { const t = { fell: 7, gestreichelt: -Infinity, streich: { art, ab: 0 } }, [tag, stunde] = SZENEN[szene]; for (let i = 0; i < H.TIERE[7].streiche[art]; i++) { uhr = T + i * 250; const b = H.bild(t, i, LOS, lageAm(H, tag, stunde), gross), was = `${art} in ${szene}, ${gross ? "groß" : "klein"}`, g = lesen(b, karte, was, gross); bilder++; if (g) { unvereinbar(g.teile, was); melde(g.ansicht !== "nah", `${was}: in der Nahaufnahme`); augenFrei(b, g, was, gross); } } }
    for (const art of ["fisch", "rutschen", "niesen", "eigen"]) melde(H.TIERE[7].streiche?.[H.TIERE[7].statt?.[art] ?? art], `statt: für „${art}“ fehlt der eigene Name`);
    schluss(`${bilder} Bilder. Szenen im Jahr ${JSON.stringify(gesehen)}. Nahaufnahme: ${Object.entries(zeiten).map(([s, z]) => `${s} ${z}`).join("; ")}`);
}

// ---- Teil 4: zufällig gemischt und mitten in der Bewegung umgeschaltet, wie im Alltag. Hier zählt nur: heil, zusammenpassend, richtige Szene, Wetter immer da, Augen frei ----
// Abwechselnd alle 5 und alle 40 Bilder. Ein Übergang dauert höchstens 12 Bilder, danach kann noch einer folgen: Ab dem 27. Bild muss alles stimmen, vorher nur heiles SVG mit bekannten Bildern (Einzelheiten prüft uebergang.js)
const RUHIG_AB = 27;
function teil4() {
    const ordner = Y.bauen(path.join(temp, "pakete")), karte = M.verzeichnis(ordner), H = start(ordner); let saat = 7, geprueft = 0, nahe = 0, streng = 0; const z = (n) => { saat = (saat * 48271) % 2147483647; return saat % n; }; Math.random = () => z(1e6) / 1e6;
    for (const gross of [false, true]) {
        const t = { fell: 7, gestreichelt: -Infinity }; let los = LOS, lage = {}, tag = "05-15", stunde = 12, zuletzt = 0;
        for (let i = 0; i < (gross ? 6000 : 12000); i++) {
            uhr = T + i * 250;
            if (i % (Math.floor(i / 1000) % 2 ? 40 : 5) === 0) {
                zuletzt = i;
                const medien = z(3); los = { ...LOS, musik: medien === 1, video: medien === 2, heiss: z(4) === 0, claude: ["", "", "ruhig", "arbeitet", "wartet", "fertig"][z(6)], leer: z(5) === 0, weg: z(5) === 0, besuch: z(5) ? 0 : uhr - z(8000), kanal: z(3) === 0, stumm: z(3) === 0, taub: z(5) === 0, aufnahme: z(6) === 0, ...[{}, { regen: true }, { schnee: true }, { sommer: true }][z(4)] };
                tag = `${String(1 + z(12)).padStart(2, "0")}-${String(1 + z(28)).padStart(2, "0")}`; stunde = z(24); lage = { hut: ["", "weihnacht", "party"][z(3)], winktBis: z(6) ? 0 : uhr + 3000, stummBis: z(5) ? 0 : uhr + 3000, ...(z(8) === 0 && { regenbogen: true }), ...(z(8) === 0 && { fest: ["valentin", "ostern", "halloween", "weihnachten"][z(4)] }) };
                if (z(6) === 0) t.gestreichelt = uhr; if (z(12) === 0) t.gekitzelt = uhr; if (z(6) === 0) t.streichAb = uhr; if (z(6) === 0) { los = { ...LOS }; lage = {}; stunde = 12; }
            }
            const was = `Mischung ${gross ? "groß" : "klein"}`, l = lageAm(H, tag, stunde, lage); let b, g; try { b = H.bild(t, i, los, l, gross); if (i - zuletzt >= RUHIG_AB) { streng++; g = lesen(b, karte, was, gross); } else for (const [k, s] of [].concat(b).entries()) for (const [, d] of svgPruefen(s, was, !gross)) melde(karte.get(d)?.some((e) => e.kachel === k), `${was}: Bild am falschen Platz`); } catch (e) { melde(false, `${was}: ${e.stack.split("\n").slice(0, 3).join(" ")} bei ${JSON.stringify([los, l])}`); } geprueft++; if (!g) continue;
            unvereinbar(g.teile, was); const soll = sollSzene(los, tag, stunde); melde(g.szene === soll, `${was}: Szene ${g.szene} statt ${soll}`); if (i % 4 === 0) augenFrei(b, g, was, gross);
            const nah = g.ansicht === "nah", kitzelt = uhr < (t.gekitzelt ?? 0) + 3000, froh = uhr < t.gestreichelt + 2500;
            for (const [w, da] of [["regenfall", los.regen], ["schneefall", los.schnee]]) if (!nah) melde(g.teile.has(w) === da, `${was}: ${w} ist ${g.teile.has(w)}, das Wetter ${da}, ${g.bewegung}`);
            melde(g.teile.has("schal") === los.schnee, `${was}: Schnee ${los.schnee}, Schal ${g.teile.has("schal")}`);
            if (nah && !g.weich) { nahe++; const immer = { wartet: los.claude === "wartet", besuch: uhr - los.besuch < 7000 }, sonst = { musik: los.musik, video: los.video, heiss: los.heiss, claude: ["arbeitet", "fertig"].includes(los.claude), aufnahme: los.aufnahme, leer: los.leer, weg: los.weg, wetter: los.regen || los.schnee || los.sommer, winkt: uhr < l.winktBis, streich: !!t.streich }, stoert = Object.entries(kitzelt || froh ? immer : { ...immer, ...sonst }).filter(([, x]) => x).map(([k]) => k); melde(!stoert.length, `${was}: Nahaufnahme trotz ${stoert}`); }
        }
    }
    melde(streng > 2000, `nur ${streng} Bilder streng geprüft`); schluss(`${geprueft} Bilder, davon ${streng} streng geprüft, ${nahe} Nahaufnahmen`);
}

// ---- Teil 5 ----
async function teil5() {
    const gelesen = [], merk = (d) => { const n = /((?:fenster|wiese|herbst|sterne|regen)(?:_auf)?-\w+-\w+)\.json$/.exec(String(d))?.[1]; if (n) gelesen.push(n); }; // Lesezugriffe mitzählen
    for (const [wo, name] of [[fs, "readFileSync"], [fs, "readFile"], [fs.promises, "readFile"], [fs, "openSync"]]) { const alt = wo[name]; wo[name] = function (d, ...r) { merk(d); return alt.call(this, d, ...r); }; }
    const ganz = Y.bauen(path.join(temp, "ganz"), Y.ALLE_PAKETE), karte = M.verzeichnis(ganz), jpegs = (b) => /data:image\/jpeg/.test([].concat(b).join("")); gelesen.length = 0;
    // Lage, die ein bestimmtes Paket braucht. Schlafen geht nur nachts, also nur bei sterne und regen, dafür gibt es bei sterne ohne Musik und Kanal keine Ruhe
    const weg = (paket) => { const [s, b, a] = paket.split("-"); if ((b === "schlaf" && !["sterne", "regen"].includes(s)) || (a === "nah" && (s === "regen" || b === "ruhe"))) return null; const [tag, stunde, wetter] = SZENEN[s]; return [{ ...LOS, ...wetter, musik: b === "tanz", claude: b === "jubel" ? "fertig" : a !== "gross" ? "" : b === "ruhe" ? "arbeitet" : b === "kitzel" ? "wartet" : "", kanal: s === "sterne" && b === "ruhe" }, tag, b === "schlaf" ? 2 : stunde, b === "kitzel" ? KITZEL : {}]; };
    const einmal = (H, paket) => { const [los, tag, stunde, taste] = weg(paket); return H.bild({ fell: 7, gestreichelt: -Infinity, streichAb: Infinity, ...taste }, 1, los, lageAm(H, tag, stunde), !paket.endsWith("klein")); }, pakete = Y.ALLE_PAKETE.filter(weg);
    let H = start(ganz); await warte(300); melde(!gelesen.length, `schon beim Laden des Plugins gelesen: ${gelesen}`);
    abspielen(H, "Ruhig", "wiese", false); await warte(50); const nur = new Set(gelesen); melde([...nur].every((n) => n === "wiese-ruhe-klein"), `für „Ruhig klein“ gelesen: ${[...nur]}`); melde(gelesen.length <= 1, `dasselbe Paket ${gelesen.length}-mal gelesen`);
    for (const p of pakete) { const b = einmal(H, p); melde(jpegs(b), `${p}: wird nicht gezeichnet`); const g = lesen(b, karte, p, !p.endsWith("klein")); melde(`${g?.szene}-${g?.bewegung}-${g?.ansicht}` === p, `${p}: gezeichnet wird ${g?.szene}-${g?.bewegung}-${g?.ansicht}`); }
    const n0 = gelesen.length; einmal(H, pakete.at(-1)); melde(gelesen.length === n0, "zuletzt benutztes Paket wird neu gelesen");
    // Den Ordner wegnehmen: Nur was noch im Speicher ist, hat noch ein eigenes Grundbild. Miu und Yoru teilen sich die Grenze
    fs.renameSync(ganz, `${ganz}-weg`); const da = new Set(); for (const p of [...pakete].reverse()) for (const [, , d] of [].concat(einmal(H, p)).join("").matchAll(M.BILD)) for (const e of karte.get(d) ?? []) da.add(e.paket); melde(da.size >= 1 && da.size <= 4, `${da.size} Pakete im Speicher, erlaubt sind 4`);
    fs.renameSync(`${ganz}-weg`, ganz); let zurueck = false; const t = { fell: 7, gestreichelt: -Infinity, streichAb: Infinity }; for (let i = 0; i < 480; i++) { uhr = T + i * 250; zurueck ||= jpegs(H.bild(t, i, LOS, lageAm(H, ...SZENEN.wiese), true)); } uhr = T; melde(zurueck, "nach einem Lesefehler bleibt das Bild weg bis zum Neustart"); console.log(`Speicher: ${da.size} Pakete`);
    H = laden(path.join(temp, "gibt es nicht")); gelesen.length = 0; for (const gross of [false, true]) { const leer = abspielen(H, "Ruhig", "wiese", gross); melde(leer.every((b) => (gross ? b.length === 15 : b.startsWith("<svg"))), "ohne Pakete kein Bild"); for (const b of leer) for (const s of [].concat(b)) svgPruefen(s, "ohne Pakete", !gross); } console.log(`Ohne Pakete: ${gelesen.length} Leseversuche in 2-mal 60 s`); melde(gelesen.length <= 140, "ohne Pakete wird ständig auf die Platte zugegriffen");
    // Fehlt nur die Nahaufnahme, zeigt sie die normale Ansicht. Fehlt nur eine Bewegung, die ruhige.
    const ohne = (muster) => { const d = path.join(temp, "ohne"); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(ganz, d, { recursive: true }); for (const f of fs.readdirSync(d)) if (muster.test(f)) fs.rmSync(path.join(d, f)); return laden(d); };
    H = ohne(/-nah\.json/); for (const [name, bilder] of [["Ruhig", 1200], ["Streicheln", 10], ["Kitzeln", 10]]) for (const b of (() => { const t = { fell: 7, gestreichelt: -Infinity, streichAb: Infinity, ...LAGEN[name][2] }, f = []; for (let i = 0; i < bilder; i++) { uhr = T + i * 250; f.push(H.bild(t, i, LOS, lageAm(H, ...SZENEN.wiese), true)); } uhr = T; return f; })()) melde(jpegs(b), `${name} ohne Paket für die Nahaufnahme: kein Bild von ihr`);
    H = ohne(/-(tanz|jubel|kitzel|schlaf)-/); for (const [name, szene] of [["Musik", "herbst"], ["Jubelt", "fenster"], ["Kitzeln", "wiese"], ["Schlaeft", "sterne"]]) for (const gross of [false, true]) for (const b of abspielen(H, name, szene, gross, { bilder: 10 })) melde(jpegs(b), `${name} ohne Paket für die Bewegung, ${gross ? "groß" : "klein"}: kein Bild von ihr`);

    const texte = Object.fromEntries(Y.ALLE_PAKETE.map((p) => [p, fs.readFileSync(path.join(ganz, `${p}.json`), "utf8")])), orte = fs.readFileSync(path.join(ganz, "orte.json"), "utf8"), alleTeile = (p, f) => ({ ...p, lagen: Object.fromEntries(Object.entries(p.lagen).map(([k, v]) => [k, f(v)])) });
    const KAPUTT = {
        "Datei leer": () => "", "kein JSON": () => "{kaputt", "null": () => "null", "Zahl": () => "7", "Liste": () => "[]", "leeres Objekt": () => "{}", "nur die Zahl": (p) => ({ bilder: p.bilder }), "null Bilder": (p) => ({ ...p, bilder: 0, grund: [] }), "Zahl als Text": (p) => ({ ...p, bilder: "zwölf" }), "Zahl zu groß": (p) => ({ ...p, bilder: p.bilder + 5 }),
        "ohne lagen": (p) => ({ ...p, lagen: undefined }), "lagen null": (p) => ({ ...p, lagen: null }), "Teil null": (p) => alleTeile(p, () => null), "Teile leer": (p) => alleTeile(p, () => []), "Teile zu kurz": (p) => alleTeile(p, (v) => v.slice(0, 2)), "Teilbild null": (p) => alleTeile(p, (v) => v.map(() => null)),
        "ohne ein einziges Teil": (p) => ({ ...p, lagen: {} }), "grund null": (p) => ({ ...p, grund: null }), "grund zu kurz": (p) => ({ ...p, grund: p.grund.slice(0, 2) }), "grund ohne Kacheln": (p) => ({ ...p, grund: p.grund.map(() => []) }), "grund mit Lücken": (p) => ({ ...p, grund: p.grund.map((g) => g.map((k, i) => (i % 2 ? null : k))) }), "Kacheln sind Zahlen": (p) => ({ ...p, grund: p.grund.map((g) => g.map(() => 5)) }),
    };
    const spielen = (was0) => { H = laden(path.join(temp, "kaputt")); for (const [name, szene] of PAARE) for (const gross of [false, true]) { const was = `${was0}, ${gross ? "groß" : "klein"}`; try { for (const b of abspielen(H, name, szene, gross, { bilder: 8 })) { if (gross) melde(Array.isArray(b) && b.length === 15, `${was}: Zahl der Kacheln`); for (const s of [].concat(b)) for (const [, d] of svgPruefen(s, was, !gross)) melde(karte.has(d), `${was}: ein Bild, das keines ist`); } } catch (e) { melde(false, `${was}: stürzt ab bei ${name} in ${szene}: ${e.stack.split("\n").slice(0, 2).join(" ")}`); } } };
    const neu = () => { const d = path.join(temp, "kaputt"); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); return d; }, auswahl = Y.ALLE_PAKETE.filter((p) => !/^(herbst|fenster)/.test(p)); // drei Szenen genügen, die anderen fehlen dabei ganz
    for (const [name, mach] of Object.entries(KAPUTT)) { const d = neu(); fs.writeFileSync(path.join(d, "orte.json"), orte); for (const p of auswahl) { const x = mach(JSON.parse(texte[p])); fs.writeFileSync(path.join(d, `${p}.json`), typeof x === "string" ? x : JSON.stringify(x)); } spielen(`Paket „${name}“`); }
    // orte.json fehlt oder ist kaputt: Sie ist trotzdem zu sehen, nur ohne das, wofür es keinen Platz gibt
    const O = () => JSON.parse(orte), jeSicht = (f) => { const o = O(); for (const s of Object.values(o)) for (const v of Object.keys(s)) if (v !== "drinnen") s[v] = f(s[v]); return o; };
    const ORTE_KAPUTT = { "fehlt": () => null, "leer": () => "", "kein JSON": () => "{kaputt", "null": () => "null", "Liste": () => "[]", "leeres Objekt": () => "{}", "eine Szene fehlt": () => { const o = O(); delete o.wiese; return o; }, "Szene null": () => ({ ...O(), wiese: null, regen: null }), "ohne nah": () => { const o = O(); for (const s of Object.values(o)) delete s.nah; return o; }, "Ansichten null": () => jeSicht(() => null), "Ansichten leer": () => jeSicht(() => ({})), "ohne dinge": () => jeSicht((v) => ({ ...v, dinge: undefined })), "Punkte als Text": () => jeSicht((v) => ({ ...v, auge_links: "x", mund: "y" })), "Punkte null": () => jeSicht((v) => ({ ...v, auge_links: null, auge_rechts: null, mund: null })) };
    const d = neu(); for (const p of auswahl) fs.writeFileSync(path.join(d, `${p}.json`), texte[p]);
    for (const [name, mach] of Object.entries(ORTE_KAPUTT)) { const x = mach(), f = path.join(d, "orte.json"); if (x === null) fs.rmSync(f, { force: true }); else fs.writeFileSync(f, typeof x === "string" ? x : JSON.stringify(x)); spielen(`orte.json „${name}“`); for (const gross of [false, true]) melde(abspielen(H, "Musik", "wiese", gross, { bilder: 3 }).every(jpegs), `orte.json „${name}“: Yoru ist weg`); }
    // Zweite Pose: gelesen wird sie erst, wenn sie etwas in die Hand nimmt. Ist sie kaputt oder fehlt sie, liegt sie einfach weiter da, ganz ohne Lücke
    const beide = Y.bauen(path.join(temp, "beide")), karte2 = M.verzeichnis(beide), aufPakete = Y.MIT_AUF.filter((p) => p.includes(Y.AUF)), aufTexte = Object.fromEntries(Y.MIT_AUF.map((p) => [p, fs.readFileSync(path.join(beide, `${p}.json`), "utf8")])), tun = ["Ruhig", "Video", "Ruft", "Jubelt", "MusikRuft", "Aufnahme", "Heiss", "Weg", "Tippt"];
    H = start(beide); gelesen.length = 0; for (const n of ["Ruhig", "Musik", "Tippt", "Kanal"]) for (const g of [false, true]) abspielen(H, n, "regen", g, { bilder: 8 }); melde(!gelesen.some((n) => n.includes(Y.AUF)), `zweite Pose ohne Grund gelesen: ${[...new Set(gelesen)]}`); abspielen(H, "Video", "regen", false, { bilder: 8 }); melde(gelesen.includes("regen_auf-ruhe-klein"), "zweite Pose wird nicht gelesen");
    for (const [name, mach] of Object.entries({ ...KAPUTT, "gibt es nicht mehr": () => null, "ohne die Dinge": (p) => ({ ...p, lagen: Object.fromEntries(Object.entries(p.lagen).filter(([k]) => !HAENDE.includes(k))) }) })) {
        const d = neu(); fs.writeFileSync(path.join(d, "orte.json"), fs.readFileSync(path.join(beide, "orte.json"))); for (const p of Y.MIT_AUF) if (/^(wiese|regen)/.test(p)) { const x = p.includes(Y.AUF) ? "" : aufTexte[p]; fs.writeFileSync(path.join(d, `${p}.json`), x); }
        H = laden(d); for (const p of aufPakete.filter((x) => /^(wiese|regen)/.test(x))) { const x = mach(JSON.parse(aufTexte[p])), f = path.join(d, `${p}.json`); if (x === null) fs.rmSync(f); else fs.writeFileSync(f, typeof x === "string" ? x : JSON.stringify(x)); }
        for (const szene of ["wiese", "regen"]) for (const n of tun) for (const g of [false, true]) { const was = `zweite Pose „${name}“, ${n} ${g ? "groß" : "klein"}`; try { for (const b of abspielen(H, n, szene, g, { bilder: 6 })) { melde(jpegs(b), `${was}: Yoru ist weg`); for (const s of [].concat(b)) for (const [, x] of svgPruefen(s, was, !g)) melde(karte2.has(x), `${was}: ein Bild, das keines ist`); if (name === "ohne die Dinge" || name === "gibt es nicht mehr" || name === "kein JSON") { const r = lesen(b, karte2, was, g); melde(r && !r.auf, `${was}: aufgestützt, obwohl dort nichts zu halten ist`); } } } catch (e) { melde(false, `${was}: stürzt ab: ${e.stack.split("\n").slice(0, 2).join(" ")}`); } }
    }
    schluss(`${Object.keys(KAPUTT).length} Arten kaputter Pakete, ${Object.keys(ORTE_KAPUTT).length} Arten kaputter orte.json, Laden nach Bedarf`);
}

// ---- Teil 6: die echten Pakete ----
function teil6() {
    const echt = path.join(HAUSTIER, "tiere", "yoru"), da = [...Y.ALLE_PAKETE, ...M.NEUE.yoru.flatMap((s) => Object.keys(Y.BEWEGUNGEN).flatMap((b) => ["gross", "klein", ...(["ruhe", "kitzel"].includes(b) ? ["nah"] : [])].map((a) => `${s}-${b}-${a}`))), ...Y.aufPakete(...Y.SZENEN, ...M.NEUE.yoru)].filter((n) => fs.existsSync(path.join(echt, `${n}.json`))), fehlen = Y.ALLE_PAKETE.filter((n) => !da.includes(n)), zeilen = [], aufDa = Y.aufIn(da); let summe = 0; for (const s of aufDa) for (const p of Y.aufPakete(Y.grundszene(s))) melde(da.includes(p), `Pakete fehlen: ${p}`);
    // Die zweite Pose kommt Szene für Szene dazu. Ohne sie bleibt es dort bei der liegenden, das ist kein Fehler
    const ohneAuf = [...new Set(da.map((n) => Y.grundszene(n.split("-")[0])))].filter((s) => !aufDa.has(s + Y.AUF)); if (ohneAuf.length) console.log(`HINWEIS: ohne zweite Pose (kein Fehler): ${ohneAuf.join(", ")}`);
    melde(!fehlen.length, `Pakete fehlen: ${fehlen.length === Y.ALLE_PAKETE.length ? "alle" : fehlen.join(", ")}`); if (da.length) for (const n of fs.readdirSync(echt)) melde(M.erlaubt(n, da), `überflüssige Datei tiere\\yoru\\${n}`);
    for (const [szene, s] of Object.entries(ORTE)) for (const [ansicht, o] of Object.entries(s)) { if (ansicht === "drinnen") { melde(typeof o === "boolean", `orte.json: ${szene} drinnen ${o}`); continue; } for (const k of ["auge_links", "auge_rechts", "mund"]) melde(o[k]?.every(Number.isFinite) && o[k][0] > 0 && o[k][1] > 0 && o[k][0] < (ansicht === "klein" ? 144 : 880) && o[k][1] < (ansicht === "klein" ? 144 : 512), `orte.json: ${szene} ${ansicht} ${k} ${o[k]}`); if (ansicht === "nah") { const taste = (p) => (p[0] % 184 < 144 && p[1] % 184 < 144 ? Math.floor(p[0] / 184) + 5 * Math.floor(p[1] / 184) : -1), [l, r] = [taste(o.auge_links), taste(o.auge_rechts)]; melde(l >= 0 && r >= 0 && l !== r, `orte.json: ${szene} nah, jedes Auge soll auf einer eigenen Taste liegen (${l}, ${r})`); } }
    for (const name of da) {
        const [szene, bewegung, ansicht] = name.split("-"), { kacheln } = Y.GROESSEN[ansicht], roh = fs.readFileSync(path.join(echt, `${name}.json`)); summe += roh.length; let p; try { p = JSON.parse(roh); } catch (e) { melde(false, `${name}: ${e.message}`); continue; }
        const n = Y.BEWEGUNGEN[bewegung], geprueft = new Set(), masse = new Set(), kachel = (d, art, was) => {
            if (geprueft.has(art + d)) return; geprueft.add(art + d); if (!melde(typeof d === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(d) && d.length % 4 === 0, `${was}: kein reines Base64`)) return;
            try { const m = M.bildmasse(Buffer.from(d, "base64")); masse.add(m.breite); melde(m.art === art && m.breite === m.hoehe && m.breite >= (ansicht === "klein" ? 144 : 72) && m.breite <= 144, `${was}: ${m.art} ${m.breite} x ${m.hoehe}`); if (art === "png") { melde(m.durchsichtig, `${was}: PNG ohne Durchsichtigkeit`); melde(!m.leer, `${was}: ganz leeres PNG statt null`); } else melde(m.farben === 3, `${was}: JPEG nicht farbig`); } catch (e) { melde(false, `${was}: ${e.message}`); }
        };
        melde(Object.keys(p).sort().join() === "bilder,grund,lagen", `${name}: Felder ${Object.keys(p)}`); melde(p.bilder === n, `${name}: ${p.bilder} statt ${n} Bilder`);
        if (melde(p.grund?.length === n && p.grund.every((g) => g?.length === kacheln), `${name}: Aufbau von grund`)) p.grund.forEach((g) => g.forEach((d) => kachel(d, "jpeg", `${name} grund`)));
        const darf = szene.endsWith(Y.AUF) ? [...M.FREIWILLIG, "tasse"] : M.FREIWILLIG, soll = Y.lagenFuer(bewegung, szene, ansicht, aufDa), ist = Object.keys(p.lagen ?? {}); for (const t of soll) melde(ist.includes(t) || M.FREIWILLIG.includes(t) || (t === "schneefall" && /^(sommer|herbst)_/.test(szene)), `${name}: ${t} fehlt`); /* dort schneit es nie, bei Schnee gilt immer der Winter */ for (const t of ist) melde(soll.includes(t) || darf.includes(t), `${name}: ${t} gehört nicht hinein`);
        for (const [t, b] of Object.entries(p.lagen ?? {})) if (melde(b?.length === n && b.every((g) => g?.length === kacheln), `${name}: Aufbau von ${t}`)) {
            if ((t === "partyhut" && ansicht === "nah") || (name.startsWith("sterne_auf-") && ansicht === "klein" && ["partyhut", "weihnachtsmuetze"].includes(t))) void 0; /* sitzt über dem Bildrand, dort ist nur das Gesicht zu sehen. sterne gilt mit den neuen Szenen nur in Frühlingsnächten, da trägt sie beides nie */ else if (!WETTERLAGEN.includes(t)) melde(b.every((g) => g.some(Boolean)), `${name}: ${t} ist in manchen Bildern gar nicht da`); else melde(b.some((g) => g.some(Boolean)), `${name}: ${t} ist leer`); b.forEach((g) => g.forEach((d) => d !== null && kachel(d, "png", `${name} ${t}`)));
            // Dinge und Wetter nie über den Augen. Geschlossene Augen und Brille sitzen genau darauf.
            const drauf = ["augen_zu", "sonnenbrille"].includes(t); if (!drauf && !Y.DINGE.includes(t) && !WETTERLAGEN.includes(t)) continue;
            for (const [i, g] of b.entries()) for (const a of augenIn(szene, ansicht)) {
                const k = kacheln === 1 ? 0 : Math.floor(a.x / 184) + 5 * Math.floor(a.y / 184), [x, y] = kacheln === 1 ? [a.x, a.y] : [a.x % 184, a.y % 184]; if (x >= 144 || y >= 144) continue; // liegt in der Lücke
                let mittel = 0; if (g[k]) { const png = deckkraft(Buffer.from(g[k], "base64")), f = png.breite / 144, deckt = (dx, dy) => [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].reduce((s, [u, v]) => s + png.bei((x + dx + u * a.r) * f, (y + dy + v * a.r) * f), 0) / (5 * 255); mittel = deckt(0, 0);
                    // Bei Tanz und Jubel wandert der Kopf, und das Auge mit ihm: dort zählt die beste Stelle bis 1,8 Augenradien weiter (nachgesehen am 31.12.2026: die Augen sind in jedem Bild ganz zu)
                    if (drauf && ["tanz", "jubel"].includes(bewegung)) for (const weit of [0.6, 1.2, 1.8]) for (let w = 0; w < 12; w++) mittel = Math.max(mittel, deckt(Math.cos(w * Math.PI / 6) * weit * a.r, Math.sin(w * Math.PI / 6) * weit * a.r)); // Aufgestützt gehört zur Lage auch Haar neben dem Auge, das mit dem Kopf wandert: dort zählt die freieste Stelle
                    if (!drauf && szene.endsWith(Y.AUF) && ["tanz", "jubel"].includes(bewegung)) for (const weit of [0.6, 1.2, 1.8]) for (let w = 0; w < 12; w++) mittel = Math.min(mittel, deckt(Math.cos(w * Math.PI / 6) * weit * a.r, Math.sin(w * Math.PI / 6) * weit * a.r)); }
                const gut = drauf ? mittel > 0.5 : mittel < 0.15, satz = `${name}: ${t} ${drauf ? `deckt das Auge nur zu ${(mittel * 100).toFixed(0)} %` : `liegt über dem Auge (${(mittel * 100).toFixed(0)} %)`}`; void i;
                if (!gut && !drauf && t !== "laptop" && ohneAuf.includes(szene)) { console.log(`HINWEIS: ${satz}, fällt mit der zweiten Pose weg`); continue; }
                melde(gut, satz);
            }
        }
        const verschieden = new Set(p.grund?.map((g) => JSON.stringify(g))).size; melde(verschieden > 1, `${name}: nichts bewegt sich`); const neu = p.grund?.reduce((s, g, i) => s + g.filter((d, k) => d !== p.grund.at(i - 1)[k]).length, 0) / n; zeilen.push(`${name.padEnd(21)} ${(roh.length / KB / KB).toFixed(2)} MB, ${neu?.toFixed(1)} von ${kacheln} Kacheln neu je Bild, ${[...masse].join("/")} Punkte`);
    }
    if (da.length) console.log(zeilen.join("\n")); melde(summe <= da.length * 1.1 * KB * KB, `alle Pakete zusammen ${(summe / KB / KB).toFixed(1)} MB, Ziel sind ${(da.length * 1.1).toFixed(0)}`); schluss(`${da.length} echte Pakete, zusammen ${(summe / KB / KB).toFixed(1)} MB`);
}

// ---- Teil 7: Datenmenge wie im Plugin, nur geänderte Tasten als ganze Nachricht. Mit der Attrappe sagt das nichts, deshalb die Grenze nur mit echten Paketen ----
function teil7() {
    const wahl = Y.ordnerFuer(HAUSTIER); process.on("exit", wahl.weg); const H = start(wahl.attrappe ? wahl.ordner : undefined), nachricht = (s, gross) => JSON.stringify({ event: "setImage", context: "0123456789ABCDEF0123456789ABCDEF", payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(gross ? `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">${s}</svg>` : s)}`, target: 0 } }).length;
    const seiten = [], mengen = [], je15 = (g) => g.map((s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">${s}</svg>`).join("");
    const messen = (name, szene, gross, folge) => { const je = folge.map((b, i) => { const neu = [].concat(b), alt = i ? [].concat(folge[i - 1]) : []; return i ? neu.reduce((s, x, k) => s + (x === alt[k] ? 0 : nachricht(x, gross)), 0) : 0; }).slice(1); mengen.push([`${name} ${szene}`, gross, (je.reduce((a, b) => a + b, 0) / je.length) * 4 / KB, Math.max(...je.map((_, i) => je.slice(i, i + 4).reduce((a, b) => a + b, 0))) / KB]); };
    for (const [name, szene, def] of PAARE) {
        if (def[7]?.streich && !H.TIERE[7].streiche?.[def[7].streich]) continue;
        const folgen = [false, true].map((gross) => { const f = abspielen(H, name, szene, gross, { bilder: 40 }); messen(name, szene, gross, f); return f; }), g = folgen[1][Math.floor(folgen[1].length * 0.4)];
        seiten.push(`<section><h3>${name}, ${szene}</h3><div class="k">${[0.15, 0.4, 0.65, 0.9].map((x) => folgen[0][Math.floor(folgen[0].length * x)]).join("")}</div><div class="g">${je15(g)}</div></section>`);
    }
    // Hände und Gegenstände liegend gibt es nur noch, bis die Szene ihre zweite Pose hat: dann zu viel ist ein Hinweis, kein Fehler
    let karte; const spaeter = (name, szene, gross) => {
        const [, , , , immer = [], mal = []] = LAGEN[name]; if (wahl.attrappe || ![...immer, ...mal].some((x) => HAENDE.includes(x) && x !== "laptop")) return "";
        karte ??= M.verzeichnis(path.join(HAUSTIER, "tiere", "yoru")); const b = [].concat(abspielen(H, name, szene, gross, { bilder: 24 }).at(-1))[0], voll = karte.get(b.match(/data:image\/jpeg;base64,([^"]*)/)?.[1])?.[0].paket.split("-")[0];
        return voll && !Y.aufImOrdner(path.join(HAUSTIER, "tiere", "yoru")).has(Y.grundszene(voll) + Y.AUF) ? voll : "";
    };
    for (const gross of [false, true]) { const m = mengen.filter((x) => x[1] === gross).sort((a, b) => b[2] - a[2]); console.log(`${gross ? "groß " : "klein"}: KB je Sekunde im Schnitt (Spitze): ${m.slice(0, 6).map((x) => `${x[0]} ${x[2].toFixed(0)} (${x[3].toFixed(0)})`).join(", ")}, am wenigsten ${m.at(-1)[0]} ${m.at(-1)[2].toFixed(0)}`); if (!wahl.attrappe) for (const x of m) { if (x[2] <= 440) continue; const voll = spaeter(...x[0].split(" "), gross), satz = `${x[0]} ${gross ? "groß" : "klein"}: ${x[2].toFixed(0)} KB je Sekunde, höchstens 440`; if (voll) console.log(`HINWEIS: ${satz}. ${voll} hat noch keine zweite Pose, damit fällt das weg`); else melde(false, satz); } }
    fs.writeFileSync(ausgabe, `<meta charset="utf-8"><title>Yoru</title><style>body{margin:8px;background:#111;color:#fff;font:14px sans-serif;display:grid;grid-template-columns:repeat(3,max-content);gap:16px 32px}h3{margin:0 0 4px}.k{display:flex;gap:8px;margin-bottom:8px}.k svg{width:96px;height:96px;border-radius:8px}.g{display:grid;grid-template-columns:repeat(5,96px);gap:26px}.g svg{width:96px;height:96px;border-radius:8px}</style>${seiten.join("")}`);
    schluss(`${seiten.length} Bilder zum Ansehen in ${ausgabe}${wahl.attrappe ? " (nur Attrappe, noch keine vollständigen echten Pakete)" : ""}`);
}
({ 1: () => lagenPruefen(false), 2: () => lagenPruefen(true), 3: teil3, 4: teil4, 5: teil5, 6: teil6, 7: teil7 })[teil]();
