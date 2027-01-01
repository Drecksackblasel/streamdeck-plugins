// Miu, das gemalte Haustier: Zeichnung, Bildpakete und Datenmenge. Aufruf: node miu.js <Ordner dateien> <ausgabe.html> [1|2|3] [Monat], ohne Nummer laufen alle Teile gleichzeitig, Teil 3 für jede Jahreszeit.
//   1 = alle Lagen, Kombinationen und zufällige Mischungen mit nachgebauten Paketen (miu-attrappe.js), jede Kachel wird wiedererkannt
//   2 = fehlende und kaputte Pakete, Laden nach Bedarf, höchstens 4 Pakete im Speicher
//   3 = die echten Pakete (Monat 1 bis 12 wählt die Szenen, ohne Angabe September): Aufbau, Maße, Größe, Datenmenge je Sekunde. Schreibt die Ausgabe zum Ansehen, jede Lage klein und groß
// Es läuft kein Plugin und nichts Echtes wird angesprochen, Uhr und Zufall sind nachgemacht. Dauert zusammen unter 1 min.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), assert = require("node:assert"), { spawn } = require("node:child_process");
const A = require("./miu-attrappe.js");
const [dateien, ausgabe, teil, monat] = process.argv.slice(2), HAUSTIER = path.join(path.resolve(dateien), "haustier", "local.haustier.sdPlugin"), T = 1e12, KB = 1024;
if (!teil) {
    Promise.all(["1", "2", "3", "3 1", "3 4", "3 7"].map((n) => new Promise((r) => { const k = spawn(process.execPath, [__filename, dateien, n.length > 1 ? ausgabe.replace(/(\.\w+)?$/, `-monat${n.slice(2)}$1`) : ausgabe, ...n.split(" ")]); let s = ""; k.stdout.on("data", (d) => (s += d)); k.stderr.on("data", (d) => (s += d)); k.on("close", (code) => { console.log(`---- Teil ${n} ----\n${s.trimEnd()}`); r(code); }); })))
        .then((codes) => { const gut = codes.every((c) => c === 0); console.log(gut ? "ALLES OK" : "FEHLER"); process.exit(gut ? 0 : 1); });
    return;
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), `miu-test-${teil}-`)); process.on("exit", () => fs.rmSync(temp, { recursive: true, force: true }));
process.env.STREAMDECK_ZUSTAND = path.join(temp, "zustand"); process.env.STREAMDECK_PIPE = path.join(temp, "pipe"); delete process.env.STREAMDECK_STREICH; fs.mkdirSync(process.env.STREAMDECK_ZUSTAND); Object.assign(process.env, A.zwoelf.ohne(temp)); // die sechs Tiere bleiben hier gepixelt

let uhr = T; const echteUhr = Date.now; Date.now = () => uhr;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const fehler = new Map(); // Meldung -> wie oft
const melde = (gut, was) => { if (!gut) fehler.set(was, (fehler.get(was) ?? 0) + 1); return !!gut; };
function schluss(gesagt) { for (const [was, n] of fehler) console.log(`FEHLER ${was}${n > 1 ? ` (${n}-mal)` : ""}`); console.log(gesagt); if (!fehler.size) console.log("OK"); process.exit(fehler.size ? 1 : 0); }
process.on("uncaughtException", (e) => { melde(false, `Absturz: ${e.stack}`); schluss("abgebrochen"); });

// Lädt das Haustier frisch, mit eigenem Paketordner (leer = der echte)
function laden(pakete) {
    for (const k of Object.keys(require.cache)) if (k.startsWith(HAUSTIER)) delete require.cache[k];
    if (pakete) process.env.STREAMDECK_MIU = pakete; else delete process.env.STREAMDECK_MIU;
    const z = require(path.join(HAUSTIER, "zeichnung.js")), fell = z.TIERE.findIndex((t) => t.name === "Miu");
    return { ...z, fell };
}

const LOS = { musik: false, video: false, heiss: false, claude: "", leer: false, weg: false, besuch: 0, kanal: false, stumm: false, taub: false, aufnahme: false, regen: false, schnee: false, sommer: false };
const LAGE = { stunde: 12, nacht: false, silvester: false, hut: "", winktBis: 0, stummBis: 0, ...(monat ? { monat: Number(monat) } : {}) }, NACHT = { stunde: 2, nacht: true }, SILVESTER = { stunde: 23, nacht: true, silvester: true, hut: "party" }, WEIHNACHT = { hut: "weihnacht" };
const FROH = { gestreichelt: T }, KITZEL = { gestreichelt: T, gekitzelt: T };
// Name: [los, lage, taste, Outfit, Bewegung, in jedem Bild, irgendwann, höchstens, Bilder]. Alles nicht Genannte darf nicht vorkommen. Blinzeln (augen_zu) ist immer erlaubt.
const LAGEN = {
    Tag: [{}, {}, {}, "tag", "ruhe", [], ["augen_zu"]],
    Nacht: [{ kanal: true }, NACHT, {}, "nacht", "ruhe", ["headset", "headset_mikro"], ["augen_zu"]],
    Regen: [{ regen: true }, {}, {}, "regen", "ruhe", ["schirm"], ["augen_zu"]],
    Musik: [{ musik: true }, {}, {}, "tag", "tanz", ["kopfhoerer"], ["mund_offen", "augen_zu"]],
    MusikNacht: [{ musik: true }, NACHT, {}, "nacht", "tanz", ["kopfhoerer"], ["mund_offen", "augen_zu"]],
    MusikRegen: [{ musik: true, regen: true }, {}, {}, "regen", "tanz", ["kopfhoerer", "schirm"], ["mund_offen"]],
    // Das Wetter bleibt, egal was sonst los ist
    RegenRedet: [{ regen: true, kanal: true, aufnahme: true }, WEIHNACHT, {}, "regen", "ruhe", ["headset", "mikrofon", "weihnachtsmuetze", "schirm"], [], ["headset_mikro", "mund_offen"]],
    RegenAlles: [{ regen: true, musik: true, kanal: true, claude: "arbeitet" }, WEIHNACHT, {}, "regen", "tanz", ["headset", "headset_mikro", "weihnachtsmuetze", "schirm", "laptop"], [], ["mund_offen"]],
    RegenVideo: [{ regen: true, video: true }, {}, {}, "regen", "ruhe", ["popcorn", "schirm"], [], ["mund_offen"]],
    RegenHeiss: [{ regen: true, heiss: true }, {}, {}, "regen", "ruhe", ["backen_rot", "faecher", "schirm"], []],
    RegenRuft: [{ regen: true, claude: "wartet" }, {}, {}, "regen", "ruhe", ["schirm"], ["hand_winkt"]],
    RegenJubelt: [{ regen: true, claude: "fertig" }, WEIHNACHT, {}, "regen", "jubel", ["hand_peace", "augen_zu", "schirm", "weihnachtsmuetze"], [], ["mund_offen"]],
    RegenKitzeln: [{ regen: true }, {}, KITZEL, "regen", "kitzel", ["augen_zu", "mund_offen", "schirm"], [], [], 10],
    RegenWeg: [{ regen: true, weg: true }, {}, {}, "regen", "ruhe", ["buch", "schirm"], [], ["augen_halb"]],
    SchneeMusik: [{ schnee: true, musik: true, kanal: true }, WEIHNACHT, {}, "tag", "tanz", ["headset", "headset_mikro", "schal", "weihnachtsmuetze"], [], ["mund_offen"]],
    SchneeSchlaf: [{ schnee: true }, NACHT, {}, "nacht", "schlaf", ["augen_zu", "schal"], []],
    SommerMusik: [{ sommer: true, musik: true }, {}, {}, "tag", "tanz", ["kopfhoerer", "sonnenbrille"], [], ["mund_offen"]],
    Video: [{ video: true }, {}, {}, "tag", "ruhe", ["popcorn"], ["mund_offen"]],
    Heiss: [{ heiss: true }, {}, {}, "tag", "ruhe", ["backen_rot", "faecher"], []],
    Tippt: [{ claude: "arbeitet" }, {}, {}, "tag", "ruhe", ["laptop"], []],
    Ruft: [{ claude: "wartet" }, {}, {}, "tag", "ruhe", [], ["hand_winkt"]],
    Jubelt: [{ claude: "fertig" }, {}, {}, "tag", "jubel", ["hand_peace", "augen_zu"], [], ["mund_offen"]],
    Leer: [{ leer: true }, {}, {}, "tag", "ruhe", [], ["augen_halb"]],
    LeerNacht: [{ leer: true, kanal: true }, NACHT, {}, "nacht", "ruhe", ["headset", "headset_mikro"], ["augen_halb"]],
    Schlaeft: [{}, NACHT, {}, "nacht", "schlaf", ["augen_zu"], []],
    SchlaeftRegen: [{ regen: true }, NACHT, {}, "regen", "schlaf", ["augen_zu", "schirm"], []],
    SchlaeftMuetze: [{}, { ...NACHT, ...WEIHNACHT }, {}, "nacht", "schlaf", ["augen_zu", "weihnachtsmuetze"], []],
    Streicheln: [{}, {}, FROH, "tag", "ruhe", ["augen_zu"], [], [], 10],
    StreichelnNacht: [{}, NACHT, FROH, "nacht", "ruhe", ["augen_zu"], [], [], 10],
    Kitzeln: [{}, {}, KITZEL, "tag", "kitzel", ["augen_zu", "mund_offen"], [], [], 10],
    Winkt: [{}, { winktBis: T + 5000 }, {}, "tag", "ruhe", [], ["hand_winkt"], [], 19],
    Morgens: [{}, { stunde: 8 }, {}, "tag", "ruhe", [], ["tasse", "mund_offen"]],
    Weg: [{ weg: true }, {}, {}, "tag", "ruhe", ["buch"], [], ["augen_halb"]],
    Schnee: [{ schnee: true }, {}, {}, "tag", "ruhe", ["schal"], [], ["mund_offen"]],
    Sommer: [{ sommer: true }, {}, {}, "tag", "ruhe", ["sonnenbrille"], ["eis"], ["mund_offen"]],
    Kanal: [{ kanal: true }, {}, {}, "tag", "ruhe", ["headset", "headset_mikro"], []],
    KanalStumm: [{ kanal: true, stumm: true }, {}, {}, "tag", "ruhe", ["headset", "pflaster"], []],
    KanalTaub: [{ kanal: true, stumm: true, taub: true }, {}, {}, "tag", "ruhe", ["schuetzer", "pflaster"], []],
    StummDraussen: [{ stumm: true }, {}, {}, "tag", "ruhe", [], []],
    StummUmgeschaltet: [{ stumm: true }, { stummBis: T + 10000 }, {}, "tag", "ruhe", ["pflaster"], [], [], 39],
    TaubUmgeschaltet: [{ taub: true }, { stummBis: T + 10000 }, {}, "tag", "ruhe", ["schuetzer"], [], [], 39],
    Aufnahme: [{ kanal: true, aufnahme: true }, {}, {}, "tag", "ruhe", ["headset", "mikrofon"], [], ["headset_mikro", "mund_offen"]],
    AufnahmeStumm: [{ stumm: true, kanal: true, aufnahme: true }, {}, {}, "tag", "ruhe", ["headset", "mikrofon"], [], ["mund_offen"]],
    Besuch: [{ besuch: T }, {}, {}, "tag", "ruhe", [], [], [], 27],
    Weihnacht: [{}, WEIHNACHT, {}, "tag", "ruhe", ["weihnachtsmuetze"], []],
    Party: [{}, { hut: "party" }, {}, "tag", "ruhe", ["partyhut"], []],
    Silvester: [{}, SILVESTER, {}, "nacht", "ruhe", ["partyhut"], []],
    SilvesterRegen: [{ regen: true }, SILVESTER, {}, "regen", "ruhe", ["partyhut", "schirm"], []],
    MusikHeadsetMuetze: [{ musik: true, kanal: true }, WEIHNACHT, {}, "tag", "tanz", ["headset", "headset_mikro", "weihnachtsmuetze"], [], ["mund_offen"]],
    MusikStummMuetze: [{ musik: true, kanal: true, stumm: true }, WEIHNACHT, {}, "tag", "tanz", ["headset", "pflaster", "weihnachtsmuetze"], []],
    LaptopPopcorn: [{ video: true, claude: "arbeitet" }, {}, {}, "tag", "ruhe", ["laptop"], []], // tippt sie, gibt es kein Popcorn dahinter
    MusikLaptop: [{ musik: true, claude: "arbeitet" }, {}, {}, "tag", "tanz", ["laptop", "kopfhoerer"], [], ["mund_offen"]],
    MusikHitzeLaptop: [{ musik: true, heiss: true, claude: "arbeitet" }, {}, {}, "tag", "tanz", ["laptop", "kopfhoerer", "backen_rot"], [], ["mund_offen"]],
    MusikRuft: [{ musik: true, claude: "wartet" }, {}, {}, "tag", null, [], ["hand_winkt"], ["kopfhoerer", "mund_offen"]],
    JubelMuetze: [{ claude: "fertig", kanal: true }, WEIHNACHT, {}, "tag", "jubel", ["hand_peace", "augen_zu", "weihnachtsmuetze", "headset"], [], ["headset_mikro", "mund_offen"]],
    KitzelnMusik: [{ musik: true }, {}, KITZEL, "tag", "kitzel", ["augen_zu", "mund_offen"], [], ["kopfhoerer"], 10],
    RegenMuetzeKanal: [{ regen: true, kanal: true }, { ...NACHT, ...WEIHNACHT }, {}, "regen", "ruhe", ["headset", "headset_mikro", "weihnachtsmuetze", "schirm"], []],
    Keks: [{}, {}, { streich: { art: "keks", ab: 0 } }, "tag", "ruhe", [], ["keks"], ["mund_offen"], 10],
    Niesen: [{}, {}, { streich: { art: "niesen", ab: 0 } }, "tag", "ruhe", [], ["augen_zu"], ["mund_offen"], 10],
    Schmetterling: [{}, {}, { streich: { art: "schmetterling", ab: 0 } }, "tag", "ruhe", [], ["schmetterling"], ["mund_offen"], 10],
};

const svgPruefen = (s, was, ganzes) => A.svgPruefen(s, was, ganzes, melde);
const ohneBilder = (s) => [].concat(s).join("").replace(A.BILD, ""); // nur das Gezeichnete

// Prüft ein Bild ganz und sagt, was darauf ist
function lesen(b, karte, was, gross) {
    const kacheln = gross ? b : [b]; if (!melde(Array.isArray(kacheln) && kacheln.length === (gross ? 15 : 1), `${was}: Zahl der Kacheln`)) return null;
    const teile = new Set(), pakete = new Set(); let nr = null;
    for (const [k, s] of kacheln.entries()) {
        const bilder = svgPruefen(s, was, !gross); let wo = [];
        melde(bilder.length && bilder[0][0] === "jpeg" && bilder.filter(([a]) => a === "jpeg").length === 1, `${was}: genau ein Grundbild, und zwar ganz unten`);
        for (const [i, [, d]] of bilder.entries()) {
            const e = karte.get(d)?.filter((x) => x.kachel === k && x.groesse === (gross ? "gross" : "klein")); if (!melde(e?.length, `${was}: Kachel aus dem falschen Paket oder am falschen Platz`)) continue;
            if (i === 0) { wo = e.filter((x) => x.teil === "grund"); const n = new Set(wo.map((x) => x.nr)); nr = nr ? new Set([...nr].filter((x) => n.has(x))) : n; wo.forEach((x) => pakete.add(x.paket)); continue; }
            teile.add(e[0].teil); melde(e.some((x) => wo.some((g) => g.paket === x.paket)), `${was}: ${e[0].teil} aus einem anderen Paket als das Grundbild`);
            if (A.KOERPER.includes(e[0].teil)) melde(e.some((x) => wo.some((g) => g.nr === x.nr)), `${was}: ${e[0].teil} gehört zu einem anderen Bild der Bewegung und verrutscht`);
        }
    }
    const falsch = A.reihenfolge(kacheln, karte); melde(!falsch, `${was}: ${falsch}`);
    melde(nr?.size, `${was}: die 15 Tasten zeigen verschiedene Bilder der Bewegung`);
    const [paket] = pakete, [outfit, bewegung] = (paket ?? "").split("-"); return { teile, outfit, bewegung, nr: nr?.size ? [...nr][0] : null };
}
function unvereinbar(t, was) {
    for (const gruppe of [["kopfhoerer", "headset", "schuetzer"], ["weihnachtsmuetze", "partyhut"], ["augen_zu", "augen_halb"], ["pflaster", "mund_offen"], ["sonnenbrille", "augen_halb"]]) { const da = gruppe.filter((n) => t.has(n)); melde(da.length < 2, `${was}: ${da.join(" und ")} zugleich`); }
}

// Spielt eine Lage ab, vier Bilder je Sekunde. Ab Bild 1, wie im Plugin
function abspielen({ bild, fell }, [los, lage, taste, , , , , , bilder = 240], gross, aufCover = false) {
    const t = { fell, gestreichelt: -Infinity, ...structuredClone(taste) }, folge = [];
    for (let i = 0; i < bilder; i++) { uhr = T + i * 250; folge.push(bild(t, i, { ...LOS, ...los }, { ...LAGE, ...lage, jetzt: uhr }, gross, aufCover)); }
    uhr = T; return folge;
}

async function teil1() {
    const ordner = A.bauen(path.join(temp, "pakete")), karte = A.verzeichnis(ordner), H = laden(ordner); if (!melde(H.fell === 6 && H.TIERE.map((t) => t.name).join() === ["Pinguin", "Mimigma", "Panflam", "Evoli", "Pikachu", "Mampfaxo", "Miu", "Yoru", "Ai", "Suisei", "Lucia", "Nagi"].join(), "Miu ist das siebte Tier, danach kommen Yoru, Ai, Suisei, Lucia und Nagi")) schluss("ohne Miu geht es nicht weiter");
    melde(H.TIERE[6].gemalt === true, "gemalt: true fehlt"); let geprueft = 0; const gezeichnet = {};
    for (const [name, def] of Object.entries(LAGEN)) for (const gross of [false, true]) {
        const [, , , outfit, bewegung, immer, mal, darf = []] = def, was = `${name} ${gross ? "groß" : "klein"}`; let folge;
        try { folge = abspielen(H, def, gross); } catch (e) { melde(false, `${was}: ${e.stack.split("\n").slice(0, 3).join(" ")}`); continue; }
        const gelesen = folge.map((b) => lesen(b, karte, was, gross)).filter(Boolean), zahl = {}; geprueft += folge.length; gezeichnet[was] = folge.map(ohneBilder);
        for (const g of gelesen) { melde(g.outfit === outfit, `${was}: Outfit ${g.outfit} statt ${outfit}`); if (bewegung) melde(g.bewegung === bewegung, `${was}: Bewegung ${g.bewegung} statt ${bewegung}`); unvereinbar(g.teile, was); for (const t of g.teile) zahl[t] = (zahl[t] ?? 0) + 1; }
        for (const t of immer) melde(zahl[t] === gelesen.length, `${was}: ${t} nur in ${zahl[t] ?? 0} von ${gelesen.length} Bildern`);
        for (const t of mal) melde(zahl[t] > 0, `${was}: ${t} kommt nie vor`);
        for (const t of Object.keys(zahl)) melde([...immer, ...mal, ...darf, "augen_zu"].includes(t), `${was}: ${t} hat hier nichts zu suchen (${zahl[t]} von ${gelesen.length})`);
        if (!immer.includes("augen_zu") && folge.length > 100) melde((zahl.augen_zu ?? 0) < gelesen.length * 0.6, `${was}: Augen meistens zu (${zahl.augen_zu} von ${gelesen.length})`);
        // Die Bewegung läuft Bild für Bild im Kreis: ruhe und schlaf alle 500 ms eins weiter, sonst alle 250 ms
        const nrn = gelesen.map((g) => g.nr), soll = ["ruhe", "schlaf"].includes(bewegung) ? 2 : 1, n = A.BEWEGUNGEN[bewegung];
        if (n) { let steht = 1; for (let i = 1; i < nrn.length; i++) { const schritt = (nrn[i] - nrn[i - 1] + n) % n; if (schritt === 0) steht++; else { melde(schritt === 1, `${was}: Bild ${nrn[i]} folgt auf ${nrn[i - 1]}`); melde(steht === soll || i <= soll, `${was}: Bild wechselt nach ${steht * 250} statt ${soll * 250} ms`); steht = 1; } } if (folge.length > 40) melde(new Set(nrn).size === n, `${was}: nur ${new Set(nrn).size} von ${n} Bildern der Bewegung`); }
    }
    // Was als SVG dazukommt
    // Regen: Es regnet in jedem Bild jeder Regenlage, erkennbar an der Farbe der Striche
    for (const [name, def] of Object.entries(LAGEN)) for (const g of ["klein", "groß"]) { const s = gezeichnet[`${name} ${g}`] ?? [], n = s.filter((x) => x.includes("#DCEBFF")).length; melde(n === (def[0].regen ? s.length : 0), `${name} ${g}: Regen in ${n} von ${s.length} Bildern`); }
    const farbe = (was, f, da = true) => { for (const g of ["klein", "groß"]) { const s = gezeichnet[`${was} ${g}`]?.join("") ?? ""; melde(new RegExp(f, "i").test(s) === da, `${was} ${g}: ${f} ${da ? "fehlt" : "zu viel"}`); } };
    const HERZ = "#FF6F9C", RUF = "#F0601C", FREUND = "#7048E8"; for (const [was, f, da] of [["Streicheln", HERZ], ["Kitzeln", HERZ, false], ["Besuch", FREUND], ["Ruft", RUF], ["MusikRuft", RUF], ["Tag", `${HERZ}|${RUF}|${FREUND}`, false]]) farbe(was, f, da);
    for (const g of ["klein", "groß"]) {
        const ruhe = new Set(gezeichnet[`Tag ${g}`]);
        for (const n of ["Nacht", "Regen", "Musik", "Video", "Heiss", "Tippt", "Ruft", "Jubelt", "Leer", "Schlaeft", "Streicheln", "Morgens", "Schnee", "Sommer", "Aufnahme", "Besuch", "Silvester", "Niesen"]) { const s = gezeichnet[`${n} ${g}`] ?? [""]; melde(s.some((x) => !ruhe.has(x)), `${n} ${g}: es wird nichts Eigenes gezeichnet`); melde(new Set(s).size > 1, `${n} ${g}: das Gezeichnete bewegt sich nicht`); }
        melde(new Set(gezeichnet[`Aufnahme ${g}`]).size > 1 && gezeichnet[`Kanal ${g}`]?.join("") !== gezeichnet[`Aufnahme ${g}`]?.join(""), `Aufnahme ${g}: roter Punkt fehlt`);
    }
    // Zufällig gemischt und mitten in der Bewegung umgeschaltet, wie im Alltag. Hier zählt nur: heil, zusammenpassend, richtiges Outfit.
    // Abwechselnd alle 5 und alle 40 Bilder. Ein Übergang dauert höchstens 12 Bilder, danach kann noch einer folgen: Ab dem 27. Bild muss alles stimmen, vorher nur heiles SVG mit bekannten Bildern (Einzelheiten prüft uebergang.js)
    const RUHIG_AB = 27; let streng = 0;
    let saat = 7; const z = (n) => { saat = (saat * 48271) % 2147483647; return saat % n; }, echt = Math.random; Math.random = () => z(1e6) / 1e6;
    for (const gross of [false, true]) {
        const t = { fell: 6, gestreichelt: -Infinity }; let los = LOS, lage = LAGE, zuletzt = 0;
        for (let i = 0; i < (gross ? 6000 : 12000); i++) {
            uhr = T + i * 250;
            if (i % (Math.floor(i / 1000) % 2 ? 40 : 5) === 0) {
                zuletzt = i;
                const medien = z(3); los = { ...LOS, musik: medien === 1, video: medien === 2, heiss: z(4) === 0, claude: ["", "", "ruhig", "arbeitet", "wartet", "fertig"][z(6)], leer: z(5) === 0, weg: z(5) === 0, besuch: z(5) ? 0 : uhr - z(8000), kanal: z(3) === 0, stumm: z(3) === 0, taub: z(5) === 0, aufnahme: z(6) === 0, ...[{}, { regen: true }, { schnee: true }, { sommer: true }][z(4)] };
                const h = z(24), nacht = h >= 23 || h < 7; lage = { ...LAGE, stunde: h, nacht, silvester: z(6) === 0 && (h >= 18 || h < 3), hut: ["", "weihnacht", "party"][z(3)], winktBis: z(6) ? 0 : uhr + 3000, stummBis: z(5) ? 0 : uhr + 3000 };
                if (z(6) === 0) t.gestreichelt = uhr; if (z(12) === 0) t.gekitzelt = uhr; if (z(6) === 0) t.streichAb = uhr; if (z(40) === 0) { los = { ...LOS }; lage = { ...LAGE }; }
            }
            const was = `Mischung ${gross ? "groß" : "klein"}`; let g;
            try { const b = H.bild(t, i, los, { ...lage, jetzt: uhr }, gross); if (i - zuletzt >= RUHIG_AB) { streng++; g = lesen(b, karte, was, gross); } else for (const [k, s] of [].concat(b).entries()) for (const [, d] of svgPruefen(s, was, !gross)) melde(karte.get(d)?.some((e) => e.kachel === k), `${was}: Bild am falschen Platz`); } catch (e) { melde(false, `${was}: ${e.stack.split("\n").slice(0, 3).join(" ")} bei ${JSON.stringify([los, lage])}`); }
            if (g) { unvereinbar(g.teile, was); melde(g.teile.has("schirm") === los.regen, `${was}: Regen ${los.regen}, Schirm ${g.teile.has("schirm")}`); melde(g.teile.has("schal") === los.schnee, `${was}: Schnee ${los.schnee}, Schal ${g.teile.has("schal")}`); const soll = los.regen ? "regen" : lage.nacht || lage.silvester ? "nacht" : "tag"; melde(g.outfit === soll, `${was}: Outfit ${g.outfit} statt ${soll}`); } geprueft++;
        }
    }
    melde(streng > 2000, `nur ${streng} Bilder der Mischung streng geprüft`); Math.random = echt; uhr = T;
    // Taste halten mitten in einer Überraschung: Das nächste Tier darf weder abstürzen noch für immer darin hängen bleiben. Danach muss es wieder auf das Wetter reagieren.
    for (const [von, art] of [[5, "eigen"], [5, "fisch"], [5, "rutschen"], [6, "keks"], [6, "niesen"], [6, "schmetterling"], [4, "eigen"]]) for (const wechsel of [1, 2]) for (const gross of [false, true]) {
        const t = { fell: von, gestreichelt: -Infinity, streich: { art, ab: 0 } }, was = `${wechsel}-mal weiter bei „${art}“ von ${H.TIERE[von].name}, ${gross ? "groß" : "klein"}`;
        try { for (let i = 0; i < 140; i++) { uhr = T + i * 250; if (i === 3 || (wechsel === 2 && i === 6)) t.fell = (t.fell + 1) % H.TIERE.length; H.bild(t, i, LOS, { ...LAGE, jetzt: uhr }, gross); } melde(!t.streich, `${was}: Überraschung endet nie`); } catch (e) { melde(false, `${was}: stürzt ab, ${e.stack.split("\n").slice(0, 2).join(" ")}`); }
    }
    uhr = T;
    // Auch wenn jemand das Albumcover dahinter verlangt, gibt es ein heiles Bild
    for (const b of abspielen(H, LAGEN.Musik, true, true)) lesen(b, karte, "Musik mit aufCover", true);
    schluss(`${Object.keys(LAGEN).length} Lagen klein und groß, ${geprueft} Bilder`);
}

async function teil2() {
    // Lesezugriffe mitzählen
    const gelesen = []; const merk = (d) => { const n = /((?:regen|nacht|tag)-\w+-\w+)\.json$/.exec(String(d))?.[1]; if (n) gelesen.push(n); };
    for (const [wo, name] of [[fs, "readFileSync"], [fs, "readFile"], [fs.promises, "readFile"], [fs, "openSync"]]) { const alt = wo[name]; wo[name] = function (d, ...r) { merk(d); return alt.call(this, d, ...r); }; }
    const ganz = A.bauen(path.join(temp, "ganz")), karte = A.verzeichnis(ganz); gelesen.length = 0;
    const jpegs = (b) => /data:image\/jpeg/.test([].concat(b).join(""));
    // Lage, die ein bestimmtes Paket braucht. Schlafen geht nur nachts, "tag-schlaf" kommt deshalb nie vor.
    const weg = (paket) => { const [o, b] = paket.split("-"); if (paket.startsWith("tag-schlaf")) return null; return [{ regen: o === "regen", musik: b === "tanz", claude: b === "jubel" ? "fertig" : "", kanal: o === "nacht" && b === "ruhe" }, o === "nacht" || b === "schlaf" ? NACHT : {}, b === "kitzel" ? KITZEL : {}, o, b, [], [], [], 1]; };
    const einmal = (H, paket) => abspielen(H, weg(paket), paket.endsWith("gross"))[0], pakete = A.ALLE_PAKETE.filter(weg);
    let H = laden(ganz); await warte(300); melde(!gelesen.length, `schon beim Laden des Plugins gelesen: ${gelesen}`);
    abspielen(H, LAGEN.Tag, false); await warte(50); const nur = new Set(gelesen); melde([...nur].every((n) => n === "tag-ruhe-klein"), `für „Tag klein“ gelesen: ${[...nur]}`); melde(gelesen.length <= 1, `dasselbe Paket ${gelesen.length}-mal gelesen`);
    // Alle Pakete durchgehen, dann den Ordner wegnehmen: Nur was noch im Speicher ist, hat noch ein Grundbild
    for (const p of pakete) { let b = einmal(H, p); if (!jpegs(b)) { await warte(100); b = einmal(H, p); } melde(jpegs(b), `${p}: wird nicht gezeichnet`); const g = lesen(b, karte, p, p.endsWith("gross")); melde(`${g?.outfit}-${g?.bewegung}` === p.replace(/-\w+$/, ""), `${p}: gezeichnet wird ${g?.outfit}-${g?.bewegung}`); }
    const n0 = gelesen.length; einmal(H, pakete.at(-1)); melde(gelesen.length === n0, "zuletzt benutztes Paket wird neu gelesen");
    fs.renameSync(ganz, `${ganz}-weg`); let da = 0; for (const p of [...pakete].reverse()) if (jpegs(einmal(H, p))) da++; await warte(50); melde(da >= 1 && da <= 4, `${da} Pakete im Speicher, erlaubt sind 4`);
    // Kommt der Ordner zurück (Platte war kurz weg), soll sie wieder erscheinen
    fs.renameSync(`${ganz}-weg`, ganz); uhr = T; let zurueck = false; const lang = [...LAGEN.Tag]; lang[8] = 400; for (const b of abspielen(H, lang, true)) zurueck ||= jpegs(b); console.log(`Speicher: ${da} Pakete. Nach einem Lesefehler ${zurueck ? "kommt das Bild von selbst wieder" : "bleibt das Bild weg bis zum Neustart (Hinweis)"}`);
    // Fehlt alles: wie oft wird vergeblich nachgesehen?
    H = laden(path.join(temp, "gibt es nicht")); gelesen.length = 0; const leer = abspielen(H, LAGEN.Tag, false); console.log(`Ohne Pakete: ${gelesen.length} Leseversuche in 60 s`); melde(gelesen.length <= 70, "ohne Pakete wird ständig auf die Platte zugegriffen"); melde(leer.every((b) => typeof b === "string" && b.startsWith("<svg")), "ohne Pakete kein Bild");

    const gut = (name) => JSON.parse(fs.readFileSync(path.join(ganz, `${name}.json`), "utf8"));
    const KAPUTT = {
        "Datei leer": () => "", "kein JSON": () => "{kaputt", "null": () => "null", "Zahl": () => "7", "Liste": () => "[]", "leeres Objekt": () => "{}", "nur die Zahl": (p) => ({ bilder: p.bilder }), "null Bilder": (p) => ({ ...p, bilder: 0, grund: [] }), "Zahl als Text": (p) => ({ ...p, bilder: "zwölf" }), "Zahl zu groß": (p) => ({ ...p, bilder: p.bilder + 5 }),
        "ohne lagen": (p) => ({ ...p, lagen: undefined }), "lagen null": (p) => ({ ...p, lagen: null }), "Teil null": (p) => ({ ...p, lagen: Object.fromEntries(Object.keys(p.lagen).map((k) => [k, null])) }), "Teile leer": (p) => ({ ...p, lagen: Object.fromEntries(Object.keys(p.lagen).map((k) => [k, []])) }), "Teile zu kurz": (p) => ({ ...p, lagen: Object.fromEntries(Object.entries(p.lagen).map(([k, v]) => [k, v.slice(0, 2)])) }), "Teilbild null": (p) => ({ ...p, lagen: Object.fromEntries(Object.entries(p.lagen).map(([k, v]) => [k, v.map(() => null)])) }),
        "ohne ein einziges Teil": (p) => ({ ...p, lagen: {} }), "grund null": (p) => ({ ...p, grund: null }), "grund zu kurz": (p) => ({ ...p, grund: p.grund.slice(0, 2) }), "grund ohne Kacheln": (p) => ({ ...p, grund: p.grund.map(() => []) }), "grund mit Lücken": (p) => ({ ...p, grund: p.grund.map((g) => g.map((k, i) => (i % 2 ? null : k))) }), "Kacheln sind Zahlen": (p) => ({ ...p, grund: p.grund.map((g) => g.map(() => 5)) }),
    };
    for (const [name, mach] of Object.entries(KAPUTT)) {
        const d = path.join(temp, "kaputt"); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
        for (const p of A.ALLE_PAKETE) { const x = mach(gut(p)); fs.writeFileSync(path.join(d, `${p}.json`), typeof x === "string" ? x : JSON.stringify(x)); }
        H = laden(d); for (const [l, def] of Object.entries(LAGEN)) for (const gross of [false, true]) { const was = `Paket „${name}“, ${gross ? "groß" : "klein"}`, kurz = [...def]; kurz[8] = Math.min(def[8] ?? 14, 14); try { for (const b of abspielen(H, kurz, gross)) { if (gross) melde(Array.isArray(b) && b.length === 15, `${was}: Zahl der Kacheln`); for (const s of [].concat(b)) for (const [, d] of svgPruefen(s, was, !gross)) melde(karte.has(d), `${was}: ein Bild, das keines ist`); } } catch (e) { melde(false, `${was}: stürzt ab bei ${l}: ${e.stack.split("\n").slice(0, 2).join(" ")}`); } }
    }
    schluss(`${Object.keys(KAPUTT).length} Arten kaputter Pakete, Laden nach Bedarf`);
}

function teil3() {
    const echt = path.join(HAUSTIER, "tiere", "miu"), da = [...A.ALLE_PAKETE, ...A.NEUE.miu.flatMap((o) => Object.keys(A.BEWEGUNGEN).flatMap((b) => Object.keys(A.GROESSEN).map((g) => `${o}-${b}-${g}`)))].filter((n) => fs.existsSync(path.join(echt, `${n}.json`))), fehlen = A.ALLE_PAKETE.filter((n) => !da.includes(n)), zeilen = [];
    melde(!fehlen.length, `Pakete fehlen: ${fehlen.length === 30 ? "alle 30" : fehlen.join(", ")}`); let summe = 0;
    if (da.length) for (const n of fs.readdirSync(echt)) melde(A.erlaubt(n, da), `überflüssige Datei tiere\\miu\\${n}`);
    for (const name of da) {
        const [, bewegung, groesse] = name.split("-"), { kacheln, pixel } = A.GROESSEN[groesse], roh = fs.readFileSync(path.join(echt, `${name}.json`)); summe += roh.length; melde(roh.length <= 3.3 * KB * KB, `${name}: ${(roh.length / KB / KB).toFixed(1)} MB, Ziel sind 3`); let p; try { p = JSON.parse(roh); } catch (e) { melde(false, `${name}: ${e.message}`); continue; }
        const n = A.BEWEGUNGEN[bewegung], geprueft = new Set(), kachel = (d, art, was) => {
            if (geprueft.has(art + d)) return; geprueft.add(art + d); if (!melde(typeof d === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(d) && d.length % 4 === 0, `${was}: kein reines Base64`)) return;
            try { const m = A.bildmasse(Buffer.from(d, "base64")); melde(m.art === art && m.breite === pixel && m.hoehe === pixel, `${was}: ${m.art} ${m.breite} x ${m.hoehe} statt ${art} ${pixel}`); if (art === "png") { melde(m.durchsichtig, `${was}: PNG ohne Durchsichtigkeit`); melde(!m.leer, `${was}: ganz leeres PNG statt null`); } else melde(m.farben === 3, `${was}: JPEG nicht farbig`); } catch (e) { melde(false, `${was}: ${e.message}`); }
        };
        melde(Object.keys(p).sort().join() === "bilder,grund,lagen", `${name}: Felder ${Object.keys(p)}`); melde(p.bilder === n, `${name}: ${p.bilder} statt ${n} Bilder`);
        if (melde(p.grund?.length === n && p.grund.every((g) => g?.length === kacheln), `${name}: Aufbau von grund`)) p.grund.forEach((g) => g.forEach((d) => kachel(d, "jpeg", `${name} grund`)));
        const soll = A.lagenFuer(bewegung, name.split("-")[0]), ist = Object.keys(p.lagen ?? {}); for (const t of soll) melde(ist.includes(t) || A.FREIWILLIG.includes(t), `${name}: ${t} fehlt`); for (const t of ist) melde(soll.includes(t) || A.FREIWILLIG.includes(t), `${name}: ${t} gehört nicht hinein`);
        for (const [t, b] of Object.entries(p.lagen ?? {})) if (melde(b?.length === n && b.every((g) => g?.length === kacheln), `${name}: Aufbau von ${t}`)) { melde(b.every((g) => g.some(Boolean)), `${name}: ${t} ist in manchen Bildern gar nicht da`); b.forEach((g) => g.forEach((d) => d !== null && kachel(d, "png", `${name} ${t}`))); }
        const verschieden = new Set(p.grund?.map((g) => JSON.stringify(g))).size; melde(verschieden > 1, `${name}: nichts bewegt sich`);
        const neu = p.grund?.reduce((s, g, i) => s + g.filter((d, k) => d !== p.grund.at(i - 1)[k]).length, 0) / n; zeilen.push(`${name.padEnd(20)} ${(roh.length / KB / KB).toFixed(2)} MB, ${neu?.toFixed(1)} von ${kacheln} Kacheln neu je Bild`);
    }
    if (da.length) console.log(zeilen.join("\n")); console.log(`${da.length} echte Pakete, zusammen ${(summe / KB / KB).toFixed(1)} MB`); melde(summe <= da.length * 2 * KB * KB, `alle Pakete zusammen ${(summe / KB / KB).toFixed(1)} MB, Ziel sind ${da.length * 2}`);
    // Datenmenge wie im Plugin: nur geänderte Tasten, als ganze Nachricht. Schlimmste Sekunde und Schnitt. Mit der Attrappe sagt das nichts, deshalb nur mit echten Paketen.
    const H = laden(da.length ? undefined : A.bauen(path.join(temp, "pakete"))); if (H.fell < 0) { melde(false, "Miu steht nicht in TIERE"); schluss("nur die Pakete geprüft"); }
    const nachricht = (s, gross) => JSON.stringify({ event: "setImage", context: "0123456789ABCDEF0123456789ABCDEF", payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(gross ? `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">${s}</svg>` : s)}`, target: 0 } }).length;
    const seiten = [], mengen = [];
    for (const [name, def] of Object.entries(LAGEN)) {
        const folgen = [false, true].map((gross) => {
            const kurz = [...def]; kurz[8] = Math.min(def[8] ?? 100, 100); const folge = abspielen(H, kurz, gross), je = folge.map((b, i) => { const neu = [].concat(b), alt = i ? [].concat(folge[i - 1]) : []; return i ? neu.reduce((s, x, k) => s + (x === alt[k] ? 0 : nachricht(x, gross)), 0) : 0; }).slice(1);
            const schnitt = (je.reduce((a, b) => a + b, 0) / je.length) * 4, spitze = Math.max(...je.map((_, i) => je.slice(i, i + 4).reduce((a, b) => a + b, 0))); mengen.push([name, gross, schnitt / KB, spitze / KB]); return folge;
        });
        const wahl = (f) => [0.15, 0.4, 0.65, 0.9].map((x) => f[Math.floor(f.length * x)]), g = folgen[1][Math.floor(folgen[1].length * 0.4)];
        seiten.push(`<section><h3>${name}</h3><div class="k">${wahl(folgen[0]).join("")}</div><div class="g">${g.map((s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">${s}</svg>`).join("")}</div></section>`);
    }
    for (const gross of [false, true]) { const m = mengen.filter((x) => x[1] === gross).sort((a, b) => b[2] - a[2]); console.log(`${gross ? "groß " : "klein"}: KB je Sekunde im Schnitt (Spitze): ${m.slice(0, 6).map((x) => `${x[0]} ${x[2].toFixed(0)} (${x[3].toFixed(0)})`).join(", ")}, am wenigsten ${m.at(-1)[0]} ${m.at(-1)[2].toFixed(0)}`); if (da.length) for (const x of m) melde(x[2] <= 440, `${x[0]} ${gross ? "groß" : "klein"}: ${x[2].toFixed(0)} KB je Sekunde, Ziel sind rund 400`); }
    fs.writeFileSync(ausgabe, `<meta charset="utf-8"><title>Miu</title><style>body{margin:8px;background:#111;color:#fff;font:14px sans-serif;display:grid;grid-template-columns:repeat(2,max-content);gap:16px 32px}h3{margin:0 0 4px}.k{display:flex;gap:8px;margin-bottom:8px}.k svg{width:96px;height:96px;border-radius:8px}.g{display:grid;grid-template-columns:repeat(5,96px);gap:26px}.g svg{width:96px;height:96px;border-radius:8px}</style>${seiten.join("")}`);
    schluss(`${seiten.length} Lagen zum Ansehen in ${ausgabe}${da.length ? "" : " (nur Attrappe)"}`);
}
({ 1: teil1, 2: teil2, 3: teil3 })[teil]();
