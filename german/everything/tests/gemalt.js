// Ai, Suisei, Lucia, Nagi und die sechs Tiere in gemalter Fassung: für jede Figur dasselbe, was miu.js für Miu prüft. Was gelten muss, steht in haustier\werkzeug-gemeinsam\SCHNITTSTELLE.md.
// Aufruf: node gemalt.js <Ordner dateien> <ausgabe.html> <figur|alle> [Teil] [Monat]. figur = ai, suisei, lucia, nagi, pinguin, mimigma, panflam, evoli, pikachu oder mampfaxo. Ohne Teil laufen alle, höchstens drei gleichzeitig.
//   1 = alle Lagen, Kombinationen und zufällige Mischungen klein und groß mit nachgebauten Paketen (miu-attrappe.js), jede Kachel wird wiedererkannt
//   2 = Szenenwahl, fehlende und kaputte Pakete und orte.json, Laden nach Bedarf, höchstens 4 Pakete im Speicher, die Tiere ohne Pakete gepixelt
//   3 = die echten Pakete: vollständig, Maße, Größe, Augen und Mund frei. Mit Monat (1 bis 12) stattdessen die Datenmenge in dessen Szenen, dazu die Ausgabe zum Ansehen
//   4 = alle Lagen in allen zwölf Szenen samt Gesicht frei (szenen.js), Übergänge, Wetter und Datenmenge beim Wechsel (uebergang.js). Mit echten Paketen gelten deren Plätze
//   5 = Gegenprobe: absichtlich falsche Pakete, jedes muss mit der richtigen Meldung auffallen. Bei „alle“ nur einmal
// Echte Pakete liegen in tiere\<figur>. Zeigt STREAMDECK_<FIGUR> auf einen anderen Ordner, gilt der: so lässt sich ein fertiger Bau im Temp-Ordner prüfen, bevor er ins Plugin kommt.
// Gibt es noch gar keine, entfallen 3 und die Datenmenge mit einem Hinweis. Es läuft kein Plugin und nichts Echtes wird angesprochen, Uhr und Zufall sind nachgemacht.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), { spawn, spawnSync } = require("node:child_process");
const A = require("./miu-attrappe.js"), Z = A.zwoelf;
const [dateien, ausgabe, figur, teil, monat] = process.argv.slice(2), HAUSTIER = path.join(path.resolve(dateien), "haustier", "local.haustier.sdPlugin"), T = 1e12, KB = 1024;
if (figur !== "alle" && !Z.NAMEN.includes(figur)) { console.log(`FEHLER: ${figur} gibt es nicht, nur alle, ${Z.NAMEN.join(", ")}`); process.exit(1); }
const echtVon = (f) => process.env[Z.umgebungFuer(f)] || path.join(HAUSTIER, "tiere", f);
const paketeIn = (ordner) => (fs.existsSync(ordner) ? fs.readdirSync(ordner).filter((d) => d.endsWith(".json") && d !== "orte.json").map((d) => d.slice(0, -5)) : []);
const dateiFuer = (f, n) => ausgabe.replace(/(\.\w+)?$/, `-${f}${n ? `-monat${n}` : ""}$1`);
if (!teil || figur === "alle") {
    const aufgaben = (figur === "alle" ? Z.NAMEN : [figur]).flatMap((f, i) => (teil ? [[f, teil, monat]] : [[f, 1], [f, 2], ...(paketeIn(echtVon(f)).length ? [[f, 3], [f, 3, 1], [f, 3, 4], [f, 3, 7], [f, 3, 10]] : []), [f, 4], ...(i ? [] : [[f, 5]])]));
    const ohne = (figur === "alle" ? Z.NAMEN : [figur]).filter((f) => !paketeIn(echtVon(f)).length); if (ohne.length) console.log(`HINWEIS: noch keine echten Pakete, nur mit nachgebauten geprüft: ${ohne.join(", ")}`);
    const codes = [], eins = async () => {
        for (let a; (a = aufgaben.shift()); ) await new Promise((r) => {
            const [f, t, m] = a, ab = Date.now(), k = spawn(process.execPath, [__filename, dateien, m ? dateiFuer(f, m) : ausgabe, f, String(t), ...(m ? [String(m)] : [])]); let s = ""; k.stdout.on("data", (d) => (s += d)); k.stderr.on("data", (d) => (s += d));
            k.on("close", (code) => { console.log(`---- ${f}, Teil ${t}${m ? `, Monat ${m}` : ""} (${((Date.now() - ab) / 1000).toFixed(0)} s) ----\n${s.trimEnd()}`); codes.push(code); r(); });
        });
    };
    Promise.all([eins(), eins(), eins()]).then(() => { const gut = codes.every((c) => c === 0); console.log(gut ? "ALLES OK" : "FEHLER"); process.exit(gut ? 0 : 1); });
    return;
}
const ECHT = echtVon(figur), FELL = Z.FELL[figur], TIER = Z.PIXELTIERE.includes(figur), VARIABLE = Z.umgebungFuer(figur);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), `gemalt-${figur}-${teil}-`)); process.on("exit", () => fs.rmSync(temp, { recursive: true, force: true }));
process.env.STREAMDECK_ZUSTAND = path.join(temp, "zustand"); process.env.STREAMDECK_PIPE = path.join(temp, "pipe"); process.env.STREAMDECK_AUFTRITT = "aus"; delete process.env.STREAMDECK_STREICH; fs.mkdirSync(process.env.STREAMDECK_ZUSTAND);

let uhr = T; Date.now = () => uhr;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const fehler = new Map(); // Meldung -> wie oft
const melde = (gut, was) => { if (!gut) fehler.set(was, (fehler.get(was) ?? 0) + 1); return !!gut; };
function schluss(gesagt) { for (const [was, n] of [...fehler].slice(0, 60)) console.log(`FEHLER ${was}${n > 1 ? ` (${n}-mal)` : ""}`); if (fehler.size > 60) console.log(`... und ${fehler.size - 60} weitere`); console.log(gesagt); if (!fehler.size) console.log("OK"); process.exit(fehler.size ? 1 : 0); }
process.on("uncaughtException", (e) => { melde(false, `Absturz: ${e.stack}`); schluss("abgebrochen"); });
process.on("unhandledRejection", (e) => { melde(false, `Absturz: ${e?.stack ?? e}`); schluss("abgebrochen"); });

// Lädt das Haustier frisch mit diesem Paketordner. Die anderen finden nie Pakete, so kann keine fremde Figur aushelfen
function laden(pakete) {
    for (const k of Object.keys(require.cache)) if (k.startsWith(HAUSTIER)) delete require.cache[k];
    Object.assign(process.env, Z.ohne(temp), { [VARIABLE]: pakete }); return require(path.join(HAUSTIER, "zeichnung.js"));
}
const LOS = { musik: false, video: false, heiss: false, claude: "", leer: false, weg: false, besuch: 0, kanal: false, stumm: false, taub: false, aufnahme: false, regen: false, schnee: false, sommer: false };
const LAGE = { stunde: 12, nacht: false, silvester: false, hut: "", winktBis: 0, stummBis: 0, monat: 5 }, NACHT = { stunde: 2, nacht: true }, SILVESTER = { stunde: 23, nacht: true, silvester: true, hut: "party", monat: 12 }, WEIHNACHT = { hut: "weihnacht", monat: 12 };
const FROH = { gestreichelt: T }, KITZEL = { gestreichelt: T, gekitzelt: T }, MONATE = [5, 7, 10, 1];
// Welche Szene gelten muss, unabhängig vom Plugin nachgerechnet
const zeitVon = (m) => ["winter", "fruehling", "sommer", "herbst"][Math.floor((m % 12) / 3)];
const szeneFuer = (los, lage) => (los.schnee ? "winter" : zeitVon(lage.monat)) + (los.regen ? "_regen" : lage.nacht || lage.silvester ? "_nacht" : "");
const ueberraschung = (art) => ({ streich: { art, ab: 0 } });
// Name: [los, lage, taste, Bewegung, in jedem Bild, irgendwann, höchstens, Bilder]. Alles nicht Genannte darf nicht vorkommen. Blinzeln (augen_zu) ist immer erlaubt.
// Steht kein Monat dabei, wechselt die Jahreszeit von Lage zu Lage und von Figur zu Figur. Jede Lage in jeder Szene prüft Teil 4
const LAGEN = {
    Tag: [{}, {}, {}, "ruhe", [], ["augen_zu"]],
    Nacht: [{ kanal: true }, NACHT, {}, "ruhe", ["headset", "headset_mikro"], ["augen_zu"]],
    Regen: [{ regen: true }, {}, {}, "ruhe", ["schirm"], ["augen_zu"]],
    Musik: [{ musik: true }, {}, {}, "tanz", ["kopfhoerer"], ["mund_offen", "augen_zu"]],
    MusikNacht: [{ musik: true }, NACHT, {}, "tanz", ["kopfhoerer"], ["mund_offen", "augen_zu"]],
    MusikRegen: [{ musik: true, regen: true }, {}, {}, "tanz", ["kopfhoerer", "schirm"], ["mund_offen"]],
    RegenRedet: [{ regen: true, kanal: true, aufnahme: true }, WEIHNACHT, {}, "ruhe", ["headset", "mikrofon", "weihnachtsmuetze", "schirm"], [], ["headset_mikro", "mund_offen"]],
    RegenAlles: [{ regen: true, musik: true, kanal: true, claude: "arbeitet" }, WEIHNACHT, {}, "tanz", ["headset", "headset_mikro", "weihnachtsmuetze", "schirm", "laptop"], [], ["mund_offen"]],
    RegenVideo: [{ regen: true, video: true }, {}, {}, "ruhe", ["popcorn", "schirm"], [], ["mund_offen"]],
    RegenHeiss: [{ regen: true, heiss: true }, {}, {}, "ruhe", ["backen_rot", "faecher", "schirm"], []],
    RegenRuft: [{ regen: true, claude: "wartet" }, {}, {}, "ruhe", ["schirm"], ["hand_winkt"]],
    RegenJubelt: [{ regen: true, claude: "fertig" }, WEIHNACHT, {}, "jubel", ["hand_peace", "augen_zu", "schirm", "weihnachtsmuetze"], [], ["mund_offen"]],
    RegenKitzeln: [{ regen: true }, {}, KITZEL, "kitzel", ["augen_zu", "mund_offen", "schirm"], [], [], 10],
    RegenWeg: [{ regen: true, weg: true }, {}, {}, "ruhe", ["buch", "schirm"], [], ["augen_halb"]],
    SchneeMusik: [{ schnee: true, musik: true, kanal: true }, WEIHNACHT, {}, "tanz", ["headset", "headset_mikro", "schal", "weihnachtsmuetze"], [], ["mund_offen"]],
    SchneeImMai: [{ schnee: true }, { monat: 5 }, {}, "ruhe", ["schal"], [], ["mund_offen"]],
    SchneeSchlaf: [{ schnee: true }, NACHT, {}, "schlaf", ["augen_zu", "schal"], []],
    SommerMusik: [{ sommer: true, musik: true }, { monat: 7 }, {}, "tanz", ["kopfhoerer", "sonnenbrille"], [], ["mund_offen"]],
    SommerNacht: [{ sommer: true, kanal: true }, { monat: 7, ...NACHT }, {}, "ruhe", ["headset", "headset_mikro"], [], ["eis", "mund_offen"]],
    Video: [{ video: true }, {}, {}, "ruhe", ["popcorn"], ["mund_offen"]],
    Heiss: [{ heiss: true }, {}, {}, "ruhe", ["backen_rot", "faecher"], []],
    Tippt: [{ claude: "arbeitet" }, {}, {}, "ruhe", ["laptop"], []],
    Ruft: [{ claude: "wartet" }, {}, {}, "ruhe", [], ["hand_winkt"]],
    Jubelt: [{ claude: "fertig" }, {}, {}, "jubel", ["hand_peace", "augen_zu"], [], ["mund_offen"]],
    Leer: [{ leer: true }, {}, {}, "ruhe", [], ["augen_halb"]],
    LeerNacht: [{ leer: true, kanal: true }, NACHT, {}, "ruhe", ["headset", "headset_mikro"], ["augen_halb"]],
    Schlaeft: [{}, NACHT, {}, "schlaf", ["augen_zu"], []],
    SchlaeftRegen: [{ regen: true }, NACHT, {}, "schlaf", ["augen_zu", "schirm"], []],
    SchlaeftMuetze: [{}, { ...NACHT, ...WEIHNACHT }, {}, "schlaf", ["augen_zu", "weihnachtsmuetze"], []],
    Streicheln: [{}, {}, FROH, "ruhe", ["augen_zu"], [], [], 10],
    StreichelnNacht: [{}, NACHT, FROH, "ruhe", ["augen_zu"], [], [], 10],
    Kitzeln: [{}, {}, KITZEL, "kitzel", ["augen_zu", "mund_offen"], [], [], 10],
    Winkt: [{}, { winktBis: T + 5000 }, {}, "ruhe", [], ["hand_winkt"], [], 19],
    Morgens: [{}, { stunde: 8 }, {}, "ruhe", [], ["tasse", "mund_offen"]],
    Weg: [{ weg: true }, {}, {}, "ruhe", ["buch"], [], ["augen_halb"]],
    Schnee: [{ schnee: true }, {}, {}, "ruhe", ["schal"], [], ["mund_offen"]],
    Sommer: [{ sommer: true }, { monat: 7 }, {}, "ruhe", ["sonnenbrille"], ["eis"], ["mund_offen"]],
    Kanal: [{ kanal: true }, {}, {}, "ruhe", ["headset", "headset_mikro"], []],
    KanalStumm: [{ kanal: true, stumm: true }, {}, {}, "ruhe", ["headset", "pflaster"], []],
    KanalTaub: [{ kanal: true, stumm: true, taub: true }, {}, {}, "ruhe", ["schuetzer", "pflaster"], []],
    StummDraussen: [{ stumm: true }, {}, {}, "ruhe", [], []],
    StummUmgeschaltet: [{ stumm: true }, { stummBis: T + 10000 }, {}, "ruhe", ["pflaster"], [], [], 39],
    TaubUmgeschaltet: [{ taub: true }, { stummBis: T + 10000 }, {}, "ruhe", ["schuetzer"], [], [], 39],
    Aufnahme: [{ kanal: true, aufnahme: true }, {}, {}, "ruhe", ["headset", "mikrofon"], [], ["headset_mikro", "mund_offen"]],
    AufnahmeStumm: [{ stumm: true, kanal: true, aufnahme: true }, {}, {}, "ruhe", ["headset", "mikrofon"], [], ["mund_offen"]],
    Besuch: [{ besuch: T }, {}, {}, "ruhe", [], [], [], 27],
    Weihnacht: [{}, WEIHNACHT, {}, "ruhe", ["weihnachtsmuetze"], []],
    Party: [{}, { hut: "party" }, {}, "ruhe", ["partyhut"], []],
    Silvester: [{}, SILVESTER, {}, "ruhe", ["partyhut"], []],
    SilvesterRegen: [{ regen: true }, SILVESTER, {}, "ruhe", ["partyhut", "schirm"], []],
    MusikHeadsetMuetze: [{ musik: true, kanal: true }, WEIHNACHT, {}, "tanz", ["headset", "headset_mikro", "weihnachtsmuetze"], [], ["mund_offen"]],
    MusikStummMuetze: [{ musik: true, kanal: true, stumm: true }, WEIHNACHT, {}, "tanz", ["headset", "pflaster", "weihnachtsmuetze"], []],
    LaptopPopcorn: [{ video: true, claude: "arbeitet" }, {}, {}, "ruhe", ["laptop"], []], // wer tippt, hat kein Popcorn dahinter
    MusikLaptop: [{ musik: true, claude: "arbeitet" }, {}, {}, "tanz", ["laptop", "kopfhoerer"], [], ["mund_offen"]],
    MusikHitzeLaptop: [{ musik: true, heiss: true, claude: "arbeitet" }, {}, {}, "tanz", ["laptop", "kopfhoerer", "backen_rot"], [], ["mund_offen"]],
    MusikRuft: [{ musik: true, claude: "wartet" }, {}, {}, null, [], ["hand_winkt"], ["kopfhoerer", "mund_offen"]],
    JubelMuetze: [{ claude: "fertig", kanal: true }, WEIHNACHT, {}, "jubel", ["hand_peace", "augen_zu", "weihnachtsmuetze", "headset"], [], ["headset_mikro", "mund_offen"]],
    KitzelnMusik: [{ musik: true }, {}, KITZEL, "kitzel", ["augen_zu", "mund_offen"], [], ["kopfhoerer"], 10],
    RegenMuetzeKanal: [{ regen: true, kanal: true }, { ...NACHT, ...WEIHNACHT }, {}, "ruhe", ["headset", "headset_mikro", "weihnachtsmuetze", "schirm"], []],
    Keks: [{}, {}, ueberraschung("keks"), "ruhe", [], ["keks"], ["mund_offen"], 20],
    Niesen: [{}, {}, ueberraschung("niesen"), "ruhe", [], ["augen_zu"], ["mund_offen"], 14],
    Schmetterling: [{}, {}, ueberraschung("schmetterling"), "ruhe", [], ["schmetterling"], ["mund_offen"], 28],
    ...(TIER && { Rutschen: [{}, {}, ueberraschung("rutschen"), "jubel", ["augen_zu"], [], [], 12] }),
    ...({
        mimigma: { Eigen: [{}, {}, ueberraschung("eigen"), "ruhe", [], [], [], 18] },
        panflam: { Eigen: [{}, {}, ueberraschung("eigen"), "ruhe", [], ["mund_offen"], [], 16] },
        evoli: { Eigen: [{}, {}, ueberraschung("eigen"), "kitzel", ["augen_zu"], [], [], 16] },
        pikachu: { Eigen: [{}, {}, ueberraschung("eigen"), "ruhe", ["augen_zu"], [], [], 16] },
        mampfaxo: { Eigen: [{}, {}, ueberraschung("eigen"), "ruhe", [], ["keks", "mund_offen", "augen_zu"], [], 20] },
    })[figur],
    JubeltStumm: [{ claude: "fertig", kanal: true, stumm: true }, {}, {}, "jubel", ["hand_peace", "augen_zu", "headset", "pflaster"], []],
    StreichelnStumm: [{ kanal: true, stumm: true }, {}, FROH, "ruhe", ["augen_zu", "headset", "pflaster"], [], [], 10],
    KitzelnStumm: [{ kanal: true, stumm: true }, {}, KITZEL, "kitzel", ["augen_zu", "headset", "pflaster"], [], [], 10],
    LeerMorgens: [{ leer: true }, { stunde: 8 }, {}, "ruhe", [], ["augen_halb"], ["tasse", "mund_offen"]],
};
// Wer im Grundbild mit offenem Mund lacht, macht ihn müde, im Schlaf und unter dem Pflaster zu. In allen anderen Lagen darf mund_zu nicht vorkommen, auch nicht beim Blinzeln
const MUND = Z.MUND_ZU.includes(figur);
// Wer den Schal schon im Grundbild trägt, hat kein Teil dafür: dann darf er nie zusätzlich kommen
const SCHAL = !Z.SCHAL_GEMALT.includes(figur); if (!SCHAL) for (const def of Object.values(LAGEN)) def[4] = def[4].filter((t) => t !== "schal");
if (MUND) for (const def of Object.values(LAGEN)) { const i = def[3] === "schlaf" || def[4].includes("pflaster") ? 4 : def[0].leer ? 5 : 0; if (i) def[i] = [...def[i], "mund_zu"]; }
for (const [i, def] of Object.values(LAGEN).entries()) def[1] = { monat: monat ? Number(monat) : MONATE[(i + FELL) % 4], ...def[1] };
// Was gewünscht ist (STREAMDECK_STREICH) und was daraus wird
const EIGEN = TIER && figur !== "pinguin", WUNSCH = { keks: "keks", niesen: "niesen", schmetterling: "schmetterling", fisch: "keks", rutschen: TIER ? "rutschen" : "schmetterling", eigen: EIGEN ? "eigen" : "schmetterling" };

const svgPruefen = (s, was, ganzes) => A.svgPruefen(s, was, ganzes, melde);
const ohneBilder = (s) => [].concat(s).join("").replace(A.BILD, ""); // nur das Gezeichnete
const jpegs = (b) => /data:image\/jpeg/.test([].concat(b).join(""));

// Prüft ein Bild ganz und sagt, was darauf ist
function lesen(b, karte, was, gross) {
    const kacheln = gross ? b : [b]; if (!melde(Array.isArray(kacheln) && kacheln.length === (gross ? 15 : 1), `${was}: Zahl der Kacheln`)) return null;
    const teile = new Set(), pakete = new Set(), folge = ["backen_rot", "mund_zu", "augen_zu", "augen_halb"]; let nr = null;
    for (const [k, s] of kacheln.entries()) {
        const bilder = svgPruefen(s, was, !gross), lage = bilder.map(([, d]) => folge.indexOf(karte.get(d)?.[0].teil)).filter((x) => x >= 0); let wo = [];
        if (lage.includes(1)) melde(lage.every((x, i) => !i || x > lage[i - 1]), `${was}: mund_zu gehört über backen_rot und unter die Augen`);
        melde(bilder.length && bilder[0][0] === "jpeg" && bilder.filter(([a]) => a === "jpeg").length === 1, `${was}: genau ein Grundbild, und zwar ganz unten`);
        for (const [i, [, d]] of bilder.entries()) {
            const e = karte.get(d)?.filter((x) => x.kachel === k && x.groesse === (gross ? "gross" : "klein")); if (!melde(e?.length, `${was}: Kachel aus dem falschen Paket oder am falschen Platz`)) continue;
            if (i === 0) { wo = e.filter((x) => x.teil === "grund"); const n = new Set(wo.map((x) => x.nr)); nr = nr ? new Set([...nr].filter((x) => n.has(x))) : n; wo.forEach((x) => pakete.add(x.paket)); continue; }
            teile.add(e[0].teil); melde(e.some((x) => wo.some((g) => g.paket === x.paket)), `${was}: ${e[0].teil} aus einem anderen Paket als das Grundbild`);
            if ([...A.KOERPER, "mund_zu"].includes(e[0].teil)) melde(e.some((x) => wo.some((g) => g.nr === x.nr)), `${was}: ${e[0].teil} gehört zu einem anderen Bild der Bewegung und verrutscht`);
        }
    }
    const falsch = A.reihenfolge(kacheln, karte); melde(!falsch, `${was}: ${falsch}`);
    melde(nr?.size, `${was}: die 15 Tasten zeigen verschiedene Bilder der Bewegung`); melde(pakete.size === 1, `${was}: Grundbild aus ${pakete.size} Paketen`);
    const [paket] = pakete, [szene, bewegung] = (paket ?? "").split("-"); return { teile, szene, bewegung, nr: nr?.size ? [...nr][0] : null };
}
function unvereinbar(t, was) {
    for (const gruppe of [["kopfhoerer", "headset", "schuetzer"], ["weihnachtsmuetze", "partyhut"], ["augen_zu", "augen_halb"], ["pflaster", "mund_offen"], ["mund_zu", "mund_offen"], ["sonnenbrille", "augen_halb"], A.TAETIGKEITEN]) { const da = gruppe.filter((n) => t.has(n)); melde(da.length < 2, `${was}: ${da.join(" und ")} zugleich`); }
}

function mundPruefen({ teile: t, bewegung }, los, lage, was) {
    const zu = t.has("mund_zu"), schlaf = bewegung === "schlaf"; if (!MUND) return void melde(!zu, `${was}: mund_zu gibt es hier nicht`);
    for (const [wann, x] of [["unter dem Pflaster", t.has("pflaster")], ["im Schlaf", schlaf], ["müde", t.has("augen_halb") && !t.has("mund_offen")]]) melde(!x || zu, `${was}: ${wann} ist der Mund offen`);
    melde(!zu || t.has("pflaster") || schlaf || los.leer || lage.nacht, `${was}: Mund ohne Grund zu`);
}

// Spielt eine Lage ab, vier Bilder je Sekunde. Ab Bild 1, wie im Plugin
function abspielen({ bild }, [los, lage, taste, , , , , bilder = 240], gross, aufCover = false) {
    const t = { fell: FELL, gestreichelt: -Infinity, ...structuredClone(taste) }, folge = [];
    for (let i = 0; i < bilder; i++) { uhr = T + i * 250; folge.push(bild(t, i, { ...LOS, ...los }, { ...LAGE, ...lage, jetzt: uhr }, gross, aufCover)); }
    uhr = T; return folge;
}
// Spielt Lagen ab und prüft jedes Bild. Gibt zurück, was dabei gezeichnet wurde
function lagenPruefen(H, karte, namen = Object.keys(LAGEN)) {
    const gezeichnet = {}; let geprueft = 0;
    for (const name of namen) for (const gross of [false, true]) {
        const def = LAGEN[name], [los, lage, , bewegung, immer, mal, darf = []] = def, was = `${name} ${gross ? "groß" : "klein"}`, szene = szeneFuer(los, { ...LAGE, ...lage }); let folge;
        try { folge = abspielen(H, def, gross); } catch (e) { melde(false, `${was}: ${e.stack.split("\n").slice(0, 3).join(" ")}`); continue; }
        const gelesen = folge.map((b) => lesen(b, karte, was, gross)).filter(Boolean), zahl = {}; geprueft += folge.length; gezeichnet[was] = folge.map(ohneBilder);
        for (const g of gelesen) { melde(g.szene === szene, `${was}: Szene ${g.szene} statt ${szene}`); if (bewegung) melde(g.bewegung === bewegung, `${was}: Bewegung ${g.bewegung} statt ${bewegung}`); unvereinbar(g.teile, was); mundPruefen(g, los, { ...LAGE, ...lage }, was); for (const t of g.teile) zahl[t] = (zahl[t] ?? 0) + 1; }
        for (const t of immer) melde(zahl[t] === gelesen.length, `${was}: ${t} nur in ${zahl[t] ?? 0} von ${gelesen.length} Bildern`);
        for (const t of mal) melde(zahl[t] > 0, `${was}: ${t} kommt nie vor`);
        for (const t of Object.keys(zahl)) melde([...immer, ...mal, ...darf, "augen_zu"].includes(t), `${was}: ${t} hat hier nichts zu suchen (${zahl[t]} von ${gelesen.length})`);
        if (!immer.includes("augen_zu") && folge.length > 100) melde((zahl.augen_zu ?? 0) < gelesen.length * 0.6, `${was}: Augen meistens zu (${zahl.augen_zu} von ${gelesen.length})`);
        // Die Bewegung läuft Bild für Bild im Kreis: ruhe und schlaf alle 500 ms eins weiter, sonst alle 250 ms
        const nrn = gelesen.map((g) => g.nr), soll = ["ruhe", "schlaf"].includes(bewegung) ? 2 : 1, n = A.BEWEGUNGEN[bewegung];
        if (n) { let steht = 1; for (let i = 1; i < nrn.length; i++) { const schritt = (nrn[i] - nrn[i - 1] + n) % n; if (schritt === 0) steht++; else { melde(schritt === 1, `${was}: Bild ${nrn[i]} folgt auf ${nrn[i - 1]}`); melde(steht === soll || i <= soll, `${was}: Bild wechselt nach ${steht * 250} statt ${soll * 250} ms`); steht = 1; } } if (folge.length > 40) melde(new Set(nrn).size === n, `${was}: nur ${new Set(nrn).size} von ${n} Bildern der Bewegung`); }
    }
    return { gezeichnet, geprueft };
}

function teil1() {
    const ordner = Z.bauen(path.join(temp, "pakete"), figur), karte = A.verzeichnis(ordner), H = laden(ordner);
    if (!melde(H.TIERE.length === Z.REIHE.length, `${H.TIERE.length} Tiere statt ${Z.REIHE.length}`) | !melde(H.TIERE[FELL]?.gemalt === true, `${figur} muss an Stelle ${FELL} stehen und mit Paketen gemalt sein`)) schluss("ohne die Figur geht es nicht weiter");
    melde(H.TIERE[FELL].name.toLowerCase() === figur, `an Stelle ${FELL} steht ${H.TIERE[FELL].name}`);
    let { gezeichnet, geprueft } = lagenPruefen(H, karte);
    // Regen: Es regnet in jedem Bild jeder Regenlage, erkennbar an der Farbe der Striche
    for (const [name, def] of Object.entries(LAGEN)) for (const g of ["klein", "groß"]) { const s = gezeichnet[`${name} ${g}`] ?? [], n = s.filter((x) => x.includes("#DCEBFF")).length; melde(n === (def[0].regen ? s.length : 0), `${name} ${g}: Regen in ${n} von ${s.length} Bildern`); }
    const farbe = (was, f, da = true) => { for (const g of ["klein", "groß"]) { const s = gezeichnet[`${was} ${g}`]?.join("") ?? ""; melde(new RegExp(f, "i").test(s) === da, `${was} ${g}: ${f} ${da ? "fehlt" : "zu viel"}`); } };
    const HERZ = "#FF6F9C", RUF = "#F0601C", FREUND = "#7048E8"; for (const [was, f, da] of [["Streicheln", HERZ], ["Kitzeln", HERZ, false], ["Besuch", FREUND], ["Ruft", RUF], ["MusikRuft", RUF], ["Tag", `${HERZ}|${RUF}|${FREUND}`, false]]) farbe(was, f, da);
    for (const g of ["klein", "groß"]) {
        const ruhe = new Set(gezeichnet[`Tag ${g}`]);
        for (const n of ["Nacht", "Regen", "Musik", "Video", "Heiss", "Tippt", "Ruft", "Jubelt", "Leer", "Schlaeft", "Streicheln", "Morgens", "Schnee", "Sommer", "Aufnahme", "Besuch", "Silvester", "Niesen", ...(TIER ? ["Rutschen"] : []), ...(EIGEN ? ["Eigen"] : [])]) { const s = gezeichnet[`${n} ${g}`] ?? [""]; melde(s.some((x) => !ruhe.has(x)), `${n} ${g}: es wird nichts Eigenes gezeichnet`); melde(new Set(s).size > 1, `${n} ${g}: das Gezeichnete bewegt sich nicht`); }
        melde(gezeichnet[`Kanal ${g}`]?.join("") !== gezeichnet[`Aufnahme ${g}`]?.join(""), `Aufnahme ${g}: roter Punkt fehlt`);
    }
    // Welche Überraschung kommt, wenn eine gewünscht ist, und wie lange sie dauert
    const DAUER = { keks: 20, niesen: 14, schmetterling: 28, rutschen: 12, eigen: { mimigma: 18, mampfaxo: 20 }[figur] ?? 16 };
    for (const [wunsch, soll] of Object.entries(WUNSCH)) for (const gross of [false, true]) { process.env.STREAMDECK_STREICH = wunsch; const t = { fell: FELL, gestreichelt: -Infinity, streichAb: T }, da = []; for (let i = 0; i < 40; i++) { uhr = T + i * 250; if (i) t.streichAb = t.streich ? t.streichAb : Infinity; H.bild(t, i, LOS, { ...LAGE, jetzt: uhr }, gross); da.push(t.streich?.art ?? ""); } melde(da[0] === soll && da.filter(Boolean).length === DAUER[soll] && da.every((x) => !x || x === soll), `Überraschung „${wunsch}“ ${gross ? "groß" : "klein"}: ${da[0]}, ${da.filter(Boolean).length} Bilder statt ${soll}, ${DAUER[soll]}`); } delete process.env.STREAMDECK_STREICH; uhr = T;
    // Zufällig gemischt und mitten in der Bewegung umgeschaltet, wie im Alltag. Hier zählt nur: heil, zusammenpassend, richtige Szene.
    // Abwechselnd alle 5 und alle 40 Bilder. Ein Übergang dauert höchstens 12 Bilder, danach kann noch einer folgen: Ab dem 27. Bild muss alles stimmen, vorher nur heiles SVG mit bekannten Bildern (Einzelheiten prüft uebergang.js)
    const RUHIG_AB = 27, gesehen = new Set(); let streng = 0;
    let saat = 7 + FELL; const z = (n) => { saat = (saat * 48271) % 2147483647; return saat % n; }, echt = Math.random; Math.random = () => z(1e6) / 1e6;
    for (const gross of [false, true]) {
        const t = { fell: FELL, gestreichelt: -Infinity }; let los = LOS, lage = LAGE, zuletzt = 0;
        for (let i = 0; i < (gross ? 6000 : 12000); i++) {
            uhr = T + i * 250;
            if (i % (Math.floor(i / 1000) % 2 ? 40 : 5) === 0) {
                zuletzt = i;
                const medien = z(3); los = { ...LOS, musik: medien === 1, video: medien === 2, heiss: z(4) === 0, claude: ["", "", "ruhig", "arbeitet", "wartet", "fertig"][z(6)], leer: z(5) === 0, weg: z(5) === 0, besuch: z(5) ? 0 : uhr - z(8000), kanal: z(3) === 0, stumm: z(3) === 0, taub: z(5) === 0, aufnahme: z(6) === 0, ...[{}, { regen: true }, { schnee: true }, { sommer: true }][z(4)] };
                const h = z(24), nacht = h >= 23 || h < 7; lage = { ...LAGE, monat: 1 + z(12), stunde: h, nacht, silvester: z(6) === 0 && (h >= 18 || h < 3), hut: ["", "weihnacht", "party"][z(3)], winktBis: z(6) ? 0 : uhr + 3000, stummBis: z(5) ? 0 : uhr + 3000 };
                if (z(6) === 0) t.gestreichelt = uhr; if (z(12) === 0) t.gekitzelt = uhr; if (z(6) === 0) t.streichAb = uhr; if (z(40) === 0) { los = { ...LOS }; lage = { ...LAGE }; }
            }
            const was = `Mischung ${gross ? "groß" : "klein"}`; let g;
            try { const b = H.bild(t, i, los, { ...lage, jetzt: uhr }, gross); if (i - zuletzt >= RUHIG_AB) { streng++; g = lesen(b, karte, was, gross); } else for (const [k, s] of [].concat(b).entries()) for (const [, d] of svgPruefen(s, was, !gross)) melde(karte.get(d)?.some((e) => e.kachel === k), `${was}: Bild am falschen Platz`); } catch (e) { melde(false, `${was}: ${e.stack.split("\n").slice(0, 3).join(" ")} bei ${JSON.stringify([los, lage])}`); }
            if (g) { gesehen.add(g.szene); unvereinbar(g.teile, was); mundPruefen(g, los, lage, was); melde(g.teile.has("schirm") === los.regen, `${was}: Regen ${los.regen}, Schirm ${g.teile.has("schirm")}`); melde(g.teile.has("schal") === (SCHAL && los.schnee), `${was}: Schnee ${los.schnee}, Schal ${g.teile.has("schal")}`); const soll = szeneFuer(los, lage); melde(g.szene === soll, `${was}: Szene ${g.szene} statt ${soll}`); } geprueft++;
        }
    }
    melde(streng > 2000, `nur ${streng} Bilder der Mischung streng geprüft`); melde(gesehen.size === 12, `in der Mischung nur ${gesehen.size} von 12 Szenen: ${[...gesehen]}`); Math.random = echt; uhr = T;
    // Taste halten mitten in einer Überraschung: Das nächste Tier darf weder abstürzen noch für immer darin hängen bleiben.
    const davor = (FELL + H.TIERE.length - 1) % H.TIERE.length; for (const [von, arten] of [[davor, ["eigen", "fisch", "rutschen", "keks", "niesen", "schmetterling"]], [FELL, Object.values(WUNSCH)]]) for (const art of new Set(arten)) for (const wechsel of [1, 2]) for (const gross of [false, true]) {
        const t = { fell: von, gestreichelt: -Infinity, streich: { art, ab: 0 } }, was = `${wechsel}-mal weiter bei „${art}“ von ${H.TIERE[von].name}, ${gross ? "groß" : "klein"}`;
        try { for (let i = 0; i < 140; i++) { uhr = T + i * 250; if (i === 3 || (wechsel === 2 && i === 6)) t.fell = (t.fell + 1) % H.TIERE.length; H.bild(t, i, LOS, { ...LAGE, jetzt: uhr }, gross); } melde(!t.streich, `${was}: Überraschung endet nie`); } catch (e) { melde(false, `${was}: stürzt ab, ${e.stack.split("\n").slice(0, 2).join(" ")}`); }
    }
    uhr = T;
    // Auch wenn jemand das Albumcover dahinter verlangt, bleibt es genau bei der eigenen Umgebung
    for (const [b, c] of abspielen(H, LAGEN.Musik, true, true).map((b, i, alle) => [b, (alle.ohne ??= abspielen(H, LAGEN.Musik, true))[i]])) { lesen(b, karte, "Musik mit aufCover", true); melde(b.join() === c.join(), "aufCover ändert das Bild einer gemalten Figur"); }
    schluss(`${Object.keys(LAGEN).length} Lagen klein und groß, ${geprueft} Bilder`);
}

// Reihenfolge laut SCHNITTSTELLE.md, wenn eine Szene fehlt
function ersatz(da, los, lage) {
    const z = los.schnee ? "winter" : zeitVon(lage.monat), nachts = lage.nacht || lage.silvester, je = !los.regen ? (nachts ? ["_nacht", "", "_regen"] : ["", "_regen", "_nacht"]) : nachts ? ["_regen", "_nacht", ""] : ["_regen", "", "_nacht"];
    const hier = je.map((e) => z + e).find((s) => da.includes(s)); if (hier) return [hier];
    const gleich = da.filter((s) => (/_(regen|nacht)$/.exec(s)?.[0] ?? "") === je[0]); return gleich.length ? gleich : da;
}
async function teil2() {
    const gelesen = []; const merk = (d) => { const n = /([^\\/]+-(?:klein|gross))\.json$/.exec(String(d))?.[1]; if (n) gelesen.push(n); }; // Lesezugriffe mitzählen
    for (const [wo, name] of [[fs, "readFileSync"], [fs, "readFile"], [fs.promises, "readFile"], [fs, "openSync"]]) { const alt = wo[name]; wo[name] = function (d, ...r) { merk(d); return alt.call(this, d, ...r); }; }
    const ganz = Z.bauen(path.join(temp, "ganz"), figur), karte = A.verzeichnis(ganz), alle = Z.pakete(); gelesen.length = 0;
    // Lage, die ein bestimmtes Paket braucht. Schlafen geht nur nachts, am Tag ohne Regen kommt es deshalb nie vor
    const lageFuer = (paket) => { const [szene, b] = paket.split("-"), [z, art] = szene.split("_"); if (b === "schlaf" && !art) return null; return [{ regen: art === "regen", musik: b === "tanz", claude: b === "jubel" ? "fertig" : "", kanal: art === "nacht" && b === "ruhe" }, { monat: { fruehling: 4, sommer: 8, herbst: 11, winter: 2 }[z], ...(art === "nacht" || b === "schlaf" ? NACHT : {}) }, b === "kitzel" ? KITZEL : {}, b, [], [], [], 1]; };
    const einmal = (H, paket) => abspielen(H, lageFuer(paket), paket.endsWith("gross"))[0], pakete = alle.filter(lageFuer), szene0 = szeneFuer({}, LAGEN.Tag[1]);
    let H = laden(ganz); await warte(300); melde(!gelesen.length, `schon beim Laden des Plugins gelesen: ${gelesen}`);
    abspielen(H, LAGEN.Tag, false); await warte(50); const nur = new Set(gelesen); melde([...nur].every((n) => n === `${szene0}-ruhe-klein`), `für „Tag klein“ gelesen: ${[...nur]}`); melde(gelesen.length === 1, `dasselbe Paket ${gelesen.length}-mal gelesen`);
    // Alle Pakete durchgehen, dann den Ordner wegnehmen: Nur was noch im Speicher ist, hat noch ein Grundbild
    for (const p of pakete) { let b = einmal(H, p); if (!jpegs(b)) { await warte(100); b = einmal(H, p); } melde(jpegs(b), `${p}: wird nicht gezeichnet`); const g = lesen(b, karte, p, p.endsWith("gross")); melde(`${g?.szene}-${g?.bewegung}` === p.replace(/-\w+$/, ""), `${p}: gezeichnet wird ${g?.szene}-${g?.bewegung}`); }
    const n0 = gelesen.length; einmal(H, pakete.at(-1)); melde(gelesen.length === n0, "zuletzt benutztes Paket wird neu gelesen");
    fs.renameSync(ganz, `${ganz}-weg`); let da = 0; for (const p of [...pakete].reverse()) if (jpegs(einmal(H, p))) da++; await warte(50); melde(da >= 1 && da <= 4, `${da} Pakete im Speicher, erlaubt sind 4`);
    // Kommt der Ordner zurück (Platte war kurz weg), muss sie spätestens nach gut 60 s wieder erscheinen
    fs.renameSync(`${ganz}-weg`, ganz); uhr = T; const lang = [...LAGEN.Tag]; lang[7] = 400; melde(abspielen(H, lang, true).slice(260).every(jpegs), "nach einem Lesefehler kommt das Bild nicht von selbst wieder");
    // Fehlt alles: die Tiere bleiben gepixelt, die Figuren einfarbig, und die Platte hat Ruhe
    H = laden(path.join(temp, "gibt es nicht")); gelesen.length = 0; melde(TIER ? !H.TIERE[FELL].gemalt : H.TIERE[FELL].gemalt === true, `ohne Pakete: gemalt ist ${H.TIERE[FELL].gemalt}`);
    for (const gross of [false, true]) { const leer = abspielen(H, LAGEN.Tag, gross); melde(leer.every((b) => (gross ? b.length === 15 : b.startsWith("<svg")) && !jpegs(b)), "ohne Pakete kein heiles Bild"); leer.slice(0, 20).forEach((b) => [].concat(b).forEach((s) => svgPruefen(s, "ohne Pakete", !gross))); if (TIER) melde(leer.every((b) => !/<image/.test([].concat(b).join(""))) && /<path|<rect/.test([].concat(leer[0]).join("")), "ohne Pakete nicht gepixelt"); }
    melde(gelesen.length <= 140, `ohne Pakete ${gelesen.length} Leseversuche in 2-mal 60 s`);

    // Nur manche Szenen da: Es gilt die nächste passende. Gemalt ist sie, sobald eine Szene ruhig klein und groß hat
    const teilweise = (namen, ordner = path.join(temp, "teilweise")) => { fs.rmSync(ordner, { recursive: true, force: true }); fs.mkdirSync(ordner); for (const n of ["orte", ...namen]) fs.linkSync(path.join(ganz, `${n}.json`), path.join(ordner, `${n}.json`)); return ordner; };
    for (const [namen, soll] of [[["sommer-ruhe-klein"], false], [["sommer-ruhe-gross", "sommer-tanz-klein"], false], [["sommer-ruhe-klein", "herbst-ruhe-gross"], false], [["sommer-ruhe-klein", "sommer-ruhe-gross"], true]]) { H = laden(teilweise(namen)); if (TIER) melde((H.TIERE[FELL].gemalt === true) === soll, `nur ${namen.join(" und ")}: gemalt ist ${H.TIERE[FELL].gemalt}`); for (const gross of [false, true]) for (const s of [].concat(abspielen(H, LAGEN.Musik, gross).at(-1))) svgPruefen(s, `nur ${namen.join(" und ")}`, !gross); }
    let saat = 11 + FELL, faelle = 0; const z = (n) => { saat = (saat * 48271) % 2147483647; return saat % n; };
    for (let runde = 0; runde < 40; runde++) {
        const namen = runde < 12 ? [Z.SZENEN[runde]] : Z.SZENEN.filter(() => z(3) === 0); if (!namen.length) continue; H = laden(teilweise(namen.flatMap((s) => [`${s}-ruhe-klein`, `${s}-ruhe-gross`])));
        for (const m of [1, 4, 7, 10, 12]) for (const [los, lage] of [[{}, {}], [{}, NACHT], [{}, { silvester: true, stunde: 20 }], [{ regen: true }, {}], [{ regen: true }, NACHT], [{ schnee: true }, {}], [{ schnee: true }, NACHT]]) { const l = { ...LAGE, ...lage, monat: m }, gross = faelle++ % 2 === 1, g = lesen(abspielen(H, [{ kanal: true, ...los }, l, {}, , , , , 1], gross)[0], karte, `da sind ${namen}`, gross), soll = ersatz(namen, los, l); melde(soll.includes(g?.szene), `Monat ${m}, ${Object.keys(los)} ${Object.keys(lage)}, da sind nur ${namen}: ${g?.szene} statt ${soll.join(" oder ")}`); }
    }
    // Fehlt eine Bewegung, gilt die ruhige
    H = laden(teilweise(alle.filter((p) => p.includes("-ruhe-")))); for (const l of ["Musik", "Jubelt", "Kitzeln", "Schlaeft"]) for (const gross of [false, true]) for (const b of abspielen(H, LAGEN[l], gross).slice(0, 10)) melde(jpegs(b) && lesen(b, karte, `${l} ohne Paket für die Bewegung`, gross)?.bewegung === "ruhe", `${l} ohne Paket für die Bewegung, ${gross ? "groß" : "klein"}: nicht die ruhige`);

    const dabei = ["sommer", "winter_regen", "herbst_nacht"], auswahl = Z.pakete(dabei), texte = Object.fromEntries(auswahl.map((p) => [p, fs.readFileSync(path.join(ganz, `${p}.json`), "utf8")])), orte = fs.readFileSync(path.join(ganz, "orte.json"), "utf8"); // drei Szenen genügen, die anderen fehlen dabei ganz
    const alleTeile = (p, f) => ({ ...p, lagen: Object.fromEntries(Object.entries(p.lagen).map(([k, v]) => [k, f(v)])) });
    const KAPUTT = {
        "Datei leer": () => "", "kein JSON": () => "{kaputt", "null": () => "null", "Zahl": () => "7", "Liste": () => "[]", "leeres Objekt": () => "{}", "nur die Zahl": (p) => ({ bilder: p.bilder }), "null Bilder": (p) => ({ ...p, bilder: 0, grund: [] }), "Zahl als Text": (p) => ({ ...p, bilder: "zwölf" }), "Zahl zu groß": (p) => ({ ...p, bilder: p.bilder + 5 }),
        "ohne lagen": (p) => ({ ...p, lagen: undefined }), "lagen null": (p) => ({ ...p, lagen: null }), "Teil null": (p) => alleTeile(p, () => null), "Teile leer": (p) => alleTeile(p, () => []), "Teile zu kurz": (p) => alleTeile(p, (v) => v.slice(0, 2)), "Teilbild null": (p) => alleTeile(p, (v) => v.map(() => null)),
        "ohne ein einziges Teil": (p) => ({ ...p, lagen: {} }), "grund null": (p) => ({ ...p, grund: null }), "grund zu kurz": (p) => ({ ...p, grund: p.grund.slice(0, 2) }), "grund ohne Kacheln": (p) => ({ ...p, grund: p.grund.map(() => []) }), "grund mit Lücken": (p) => ({ ...p, grund: p.grund.map((g) => g.map((k, i) => (i % 2 ? null : k))) }), "Kacheln sind Zahlen": (p) => ({ ...p, grund: p.grund.map((g) => g.map(() => 5)) }),
    };
    const d = path.join(temp, "kaputt"), neu = () => { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); };
    const spielen = (was0, zuSehen) => { H = laden(d); for (const [l, def] of Object.entries(LAGEN)) for (const gross of [false, true]) { const was = `${was0}, ${gross ? "groß" : "klein"}`, kurz = [...def]; kurz[7] = Math.min(def[7] ?? 12, 12); try { for (const b of abspielen(H, kurz, gross)) { if (gross) melde(Array.isArray(b) && b.length === 15, `${was}: Zahl der Kacheln`); if (zuSehen) melde(jpegs(b), `${was}: die Figur ist weg`); for (const s of [].concat(b)) for (const [, x] of svgPruefen(s, was, !gross)) melde(karte.has(x), `${was}: ein Bild, das keines ist`); } } catch (e) { melde(false, `${was}: stürzt ab bei ${l}: ${e.stack.split("\n").slice(0, 2).join(" ")}`); } } };
    for (const [name, mach] of Object.entries(KAPUTT)) { neu(); fs.writeFileSync(path.join(d, "orte.json"), orte); for (const p of auswahl) { const x = mach(JSON.parse(texte[p])); fs.writeFileSync(path.join(d, `${p}.json`), typeof x === "string" ? x : JSON.stringify(x)); } spielen(`Paket „${name}“`); }
    // orte.json fehlt oder ist kaputt: Die Figur ist trotzdem zu sehen
    const O = () => JSON.parse(orte), jeSicht = (f) => Object.fromEntries(Object.entries(O()).map(([s, v]) => [s, Object.fromEntries(Object.entries(v).map(([a, o]) => [a, f(o)]))]));
    const ORTE_KAPUTT = { "fehlt": () => null, "leer": () => "", "kein JSON": () => "{kaputt", "null": () => "null", "Liste": () => "[]", "leeres Objekt": () => "{}", "eine Szene fehlt": () => { const o = O(); delete o.sommer; return o; }, "Szene null": () => ({ ...O(), sommer: null }), "Ansichten null": () => jeSicht(() => null), "Ansichten leer": () => jeSicht(() => ({})), "ohne dinge": () => jeSicht((v) => ({ ...v, dinge: undefined })), "ohne gesicht_kacheln": () => jeSicht((v) => ({ ...v, gesicht_kacheln: undefined })), "Punkte als Text": () => jeSicht((v) => ({ ...v, auge_links: "x", mund: "y" })), "Punkte null": () => jeSicht((v) => ({ ...v, auge_links: null, auge_rechts: null, mund: null })) };
    neu(); for (const p of auswahl) fs.writeFileSync(path.join(d, `${p}.json`), texte[p]);
    for (const [name, mach] of Object.entries(ORTE_KAPUTT)) { const x = mach(), f = path.join(d, "orte.json"); if (x === null) fs.rmSync(f, { force: true }); else fs.writeFileSync(f, typeof x === "string" ? x : JSON.stringify(x)); spielen(`orte.json „${name}“`, true); }
    schluss(`Speicher: ${da} Pakete. ${faelle} Lagen mit fehlenden Szenen, ${Object.keys(KAPUTT).length} Arten kaputter Pakete, ${Object.keys(ORTE_KAPUTT).length} Arten kaputter orte.json`);
}

// Grenzen für Augen und Mund, am 01.01.2027 an Mius fertigen Paketen gemessen: [Stelle, mindestens, höchstens gedeckt] in ruhe und schlaf. Die Muscheln reichen bei schiefem Kopf bis ans Auge.
// Was hier nicht steht, lässt beides frei. Dinge, Schirm und Schmetterling auch in jeder anderen Bewegung, die wandern ja nicht mit dem Kopf
const DECKT = { augen_zu: ["auge", 0.5], augen_halb: ["auge", 0.5], sonnenbrille: ["auge", 0.8], mund_offen: ["mund", 0.45], mund_zu: ["mund", 0.5], pflaster: ["mund", 0.5] }, HOECHSTENS = { kopfhoerer: 0.35, headset: 0.35, schuetzer: 0.35, backen_rot: 0.3 };
const FEST = [...A.DINGE]; // Dinge, Schirm, Schmetterling
function aufbauPruefen(ordner, szenen = Z.SZENEN) {
    const sollPakete = Z.pakete(szenen), da = sollPakete.filter((n) => fs.existsSync(path.join(ordner, `${n}.json`))), fehlen = sollPakete.filter((n) => !da.includes(n)), zeilen = []; let summe = 0;
    melde(!fehlen.length, `Pakete fehlen: ${fehlen.length === sollPakete.length ? "alle" : fehlen.join(", ")}`); for (const n of fs.existsSync(ordner) ? fs.readdirSync(ordner) : []) melde(n === "orte.json" || sollPakete.includes(n.replace(/\.json$/, "")), `überflüssige Datei ${n}`);
    let orte = {}; try { orte = JSON.parse(fs.readFileSync(path.join(ordner, "orte.json"), "utf8")); } catch (e) { melde(false, `orte.json: ${e.message}`); }
    const platz = ([x, y], klein) => (klein ? [0, x, y] : [Math.floor(x / 184) + 5 * Math.floor(y / 184), x % 184, y % 184]);
    for (const szene of szenen) for (const ansicht of ["gross", "klein"]) {
        const o = orte[szene]?.[ansicht], was = `orte.json: ${szene} ${ansicht}`, klein = ansicht === "klein", [B, H] = klein ? [144, 144] : [880, 512]; if (!melde(o, `${was} fehlt`)) continue;
        const stellen = ["auge_links", "auge_rechts", "mund"].filter((k) => melde(Array.isArray(o[k]) && o[k].length === 2 && o[k].every(Number.isFinite) && o[k][0] > 0 && o[k][1] > 0 && o[k][0] < B && o[k][1] < H, `${was}: ${k} ${o[k]}`)); if (stellen.length < 3) continue;
        const weit = Math.hypot(o.auge_links[0] - o.auge_rechts[0], o.auge_links[1] - o.auge_rechts[1]); melde(o.auge_links[0] < o.auge_rechts[0], `${was}: Augen vertauscht`); if (melde(o.augenabstand > 0, `${was}: augenabstand ${o.augenabstand}`)) melde(Math.abs(o.augenabstand - weit) < 0.15 * weit, `${was}: augenabstand ${o.augenabstand}, die Augen liegen ${weit.toFixed(0)} auseinander`);
        if (!klein) { for (const k of stellen) { const [, x, y] = platz(o[k]); melde(x < 144 && y < 144, `${was}: ${k} liegt in einer Lücke zwischen den Tasten`); } const soll = [...new Set(stellen.map((k) => platz(o[k])[0]))]; melde(Array.isArray(o.gesicht_kacheln) && soll.every((k) => o.gesicht_kacheln.includes(k)) && o.gesicht_kacheln.every((k) => Number.isInteger(k) && k >= 0 && k < 15), `${was}: gesicht_kacheln ${o.gesicht_kacheln}, Augen und Mund liegen auf ${soll}`); }
        const dampf = o.dinge?.dampf; melde(Array.isArray(dampf) && dampf.length === 2 && dampf.every(Number.isFinite), `${was}: dinge.dampf ${dampf}`);
    }
    for (const name of da) {
        const [szene, bewegung, groesse] = name.split("-"), klein = groesse === "klein", { kacheln, pixel } = A.GROESSEN[groesse], roh = fs.readFileSync(path.join(ordner, `${name}.json`)); summe += roh.length; melde(roh.length <= 3.3 * KB * KB, `${name}: ${(roh.length / KB / KB).toFixed(1)} MB, Ziel sind 3`); let p; try { p = JSON.parse(roh); } catch (e) { melde(false, `${name}: ${e.message}`); continue; }
        const n = A.BEWEGUNGEN[bewegung], geprueft = new Set(), heil = new Set(), kachel = (d, art, was) => {
            if (geprueft.has(art + d)) return; geprueft.add(art + d); if (!melde(typeof d === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(d) && d.length % 4 === 0, `${was}: kein reines Base64`)) return;
            try { const m = A.bildmasse(Buffer.from(d, "base64")); if (melde(m.art === art && m.breite === pixel && m.hoehe === pixel, `${was}: ${m.art} ${m.breite} x ${m.hoehe} statt ${art} ${pixel}`)) heil.add(d); if (art === "png") { melde(m.durchsichtig, `${was}: PNG ohne Durchsichtigkeit`); melde(!m.leer, `${was}: ganz leeres PNG statt null`); } else melde(m.farben === 3, `${was}: JPEG nicht farbig`); } catch (e) { melde(false, `${was}: ${e.message}`); }
        };
        melde(Object.keys(p).sort().join() === "bilder,grund,lagen", `${name}: Felder ${Object.keys(p)}`); melde(p.bilder === n, `${name}: ${p.bilder} statt ${n} Bilder`);
        if (melde(p.grund?.length === n && p.grund.every((g) => g?.length === kacheln), `${name}: Aufbau von grund`)) p.grund.forEach((g) => g.forEach((d) => kachel(d, "jpeg", `${name} grund`)));
        const soll = Z.lagenFuer(bewegung, szene, figur), ist = Object.keys(p.lagen ?? {}); for (const t of soll) melde(ist.includes(t), `${name}: ${t} fehlt`); for (const t of ist) melde(soll.includes(t) || t in Z.NUR, `${name}: ${t} gehört nicht hinein`);
        const o = orte[szene]?.[groesse], stellen = o?.augenabstand > 0 ? [["auge", o.auge_links], ["auge", o.auge_rechts], ["mund", o.mund]].filter(([, q]) => Array.isArray(q)) : [], r = o?.augenabstand * 0.2, ruhig = ["ruhe", "schlaf"].includes(bewegung);
        for (const [t, b] of Object.entries(p.lagen ?? {})) if (melde(b?.length === n && b.every((g) => g?.length === kacheln), `${name}: Aufbau von ${t}`)) {
            melde(b.every((g) => g.some(Boolean)), `${name}: ${t} ist in manchen Bildern gar nicht da`); b.forEach((g) => g.forEach((d) => d !== null && kachel(d, "png", `${name} ${t}`)));
            const [deckt, mindestens] = DECKT[t] ?? [], pngs = new Map();
            for (const g of b) for (const [art, q] of stellen) {
                const [k, x, y] = platz(q, klein); if (x >= 144 || y >= 144) continue; if (g[k] && !heil.has(g[k])) continue; // kaputte sind schon gemeldet
                if (g[k] && !pngs.has(g[k])) pngs.set(g[k], A.deckkraft(Buffer.from(g[k], "base64"))); const png = pngs.get(g[k]), f = (png?.breite ?? 0) / 144;
                const mittel = (dx, dy) => (png ? [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].reduce((s, [u, v]) => s + png.bei((x + dx + u * r) * f, (y + dy + v * r) * f), 0) / (5 * 255) : 0), wo = art === "auge" ? "dem Auge" : "dem Mund"; let m = mittel(0, 0);
                if (deckt === art) { // wandert der Kopf, zählt die beste Stelle bis 1,8 Augenradien weiter. Die Kante des halben Lids geht durch die Augenmitte, da zählt schon das leichte Wiegen in Ruhe (bei den Tieren gemessen bis 0,28)
                    for (const weit of !ruhig ? [0.6, 1.2, 1.8] : t === "augen_halb" ? [0.15, 0.3] : []) for (let w = 0; w < 12; w++) m = Math.max(m, mittel(Math.cos((w * Math.PI) / 6) * weit * r, Math.sin((w * Math.PI) / 6) * weit * r));
                    melde(m >= mindestens, `${name}: ${t} sitzt nicht auf ${wo} (deckt ${(m * 100).toFixed(0)} %)`);
                } else if (ruhig || FEST.includes(t)) melde(m <= (FEST.includes(t) ? 0.05 : art === "auge" ? (HOECHSTENS[t] ?? 0.1) : 0.1), `${name}: ${t} liegt über ${wo} (${(m * 100).toFixed(0)} %)`);
            }
        }
        const verschieden = new Set(p.grund?.map((g) => JSON.stringify(g))).size; melde(verschieden > 1, `${name}: nichts bewegt sich`);
        const neu = p.grund?.reduce((s, g, i) => s + (g?.filter((d, k) => d !== p.grund.at(i - 1)?.[k]).length ?? 0), 0) / n; zeilen.push(`${name.padEnd(28)} ${(roh.length / KB / KB).toFixed(2)} MB, ${neu?.toFixed(1)} von ${kacheln} Kacheln neu je Bild`);
    }
    const mb = summe / KB / KB; melde(mb <= 90, `alle Pakete zusammen ${mb.toFixed(1)} MB, höchstens rund 85`); return { zeilen, da, mb };
}
const nachricht = (s, gross) => JSON.stringify({ event: "setImage", context: "0123456789ABCDEF0123456789ABCDEF", payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(gross ? `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">${s}</svg>` : s)}`, target: 0 } }).length;
// Wie im Plugin: nur geänderte Tasten, als ganze Nachricht. Schlimmste Sekunde und Schnitt je Lage
function datenmenge(H, namen = Object.keys(LAGEN)) {
    const mengen = [], seiten = [];
    for (const name of namen) {
        const def = LAGEN[name], folgen = [false, true].map((gross) => {
            const kurz = [...def]; kurz[7] = Math.min(def[7] ?? 100, 100); const folge = abspielen(H, kurz, gross), je = folge.map((b, i) => { const neu = [].concat(b), alt = i ? [].concat(folge[i - 1]) : []; return i ? neu.reduce((s, x, k) => s + (x === alt[k] ? 0 : nachricht(x, gross)), 0) : 0; }).slice(1);
            mengen.push([name, gross, ((je.reduce((a, b) => a + b, 0) / je.length) * 4) / KB, Math.max(...je.map((_, i) => je.slice(i, i + 4).reduce((a, b) => a + b, 0))) / KB]); return folge;
        });
        const g = folgen[1][Math.floor(folgen[1].length * 0.4)];
        seiten.push(`<section><h3>${name}, ${szeneFuer(def[0], def[1])}</h3><div class="k">${[0.15, 0.4, 0.65, 0.9].map((x) => folgen[0][Math.floor(folgen[0].length * x)]).join("")}</div><div class="g">${g.map((s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">${s}</svg>`).join("")}</div></section>`);
    }
    for (const x of mengen) melde(x[2] <= 440, `${x[0]} ${x[1] ? "groß" : "klein"}: ${x[2].toFixed(0)} KB je Sekunde, höchstens 440`); return { mengen, seiten };
}
function teil3() {
    if (!paketeIn(ECHT).length) { melde(false, `keine echten Pakete in ${ECHT}`); schluss("nichts geprüft"); }
    if (!monat) { const { zeilen, da, mb } = aufbauPruefen(ECHT); console.log(zeilen.join("\n")); schluss(`${da.length} echte Pakete, zusammen ${mb.toFixed(1)} MB`); }
    const H = laden(ECHT); if (!melde(H.TIERE[FELL]?.gemalt, `${figur} ist nicht gemalt`)) schluss("keine Datenmenge"); const { mengen, seiten } = datenmenge(H);
    for (const gross of [false, true]) { const m = mengen.filter((x) => x[1] === gross).sort((a, b) => b[2] - a[2]); console.log(`${gross ? "groß " : "klein"}: KB je Sekunde im Schnitt (Spitze): ${m.slice(0, 6).map((x) => `${x[0]} ${x[2].toFixed(0)} (${x[3].toFixed(0)})`).join(", ")}, am wenigsten ${m.at(-1)[0]} ${m.at(-1)[2].toFixed(0)}`); }
    fs.writeFileSync(ausgabe, `<meta charset="utf-8"><title>${H.TIERE[FELL].name}</title><style>body{margin:8px;background:#111;color:#fff;font:14px sans-serif;display:grid;grid-template-columns:repeat(2,max-content);gap:16px 32px}h3{margin:0 0 4px}.k{display:flex;gap:8px;margin-bottom:8px}.k svg{width:96px;height:96px;border-radius:8px}.g{display:grid;grid-template-columns:repeat(5,96px);gap:26px}.g svg{width:96px;height:96px;border-radius:8px}</style>${seiten.join("")}`);
    schluss(`${seiten.length} Lagen zum Ansehen in ${ausgabe}`);
}

// Ein anderer Test als Kindprozess. Gibt Ausgabe und Ergebnis zurück
const anderer = (datei, rest, mehr = {}) => { const k = spawnSync(process.execPath, [path.join(__dirname, datei), dateien, ...rest], { env: { ...process.env, ...Z.ohne(temp), [VARIABLE]: undefined, ...mehr }, encoding: "utf8", maxBuffer: 1e8 }); return { gut: k.status === 0, text: `${k.stdout}${k.stderr}`.trimEnd() }; };
function teil4() {
    const echt = paketeIn(ECHT).length ? { [VARIABLE]: ECHT } : {};
    for (const [datei, ...rest] of [["szenen.js", `${figur}-klein`], ["szenen.js", `${figur}-gross`], ["uebergang.js", path.join(temp, "u.html"), "2", figur], ["uebergang.js", path.join(temp, "u.html"), "3", figur], ...(echt[VARIABLE] ? [["uebergang.js", dateiFuer(`${figur}-uebergang`), "4", figur]] : [])]) { const { gut, text } = anderer(datei, rest, echt); console.log(`-- ${datei} ${rest.filter((x) => !x.includes(path.sep)).join(" ")}\n${text}`); melde(gut, `${datei} ${rest.at(-1) === figur ? `Teil ${rest.at(-2)}` : rest.at(-1)}`); }
    schluss(Object.keys(echt).length ? "mit den Plätzen der echten Pakete" : "nur mit nachgebauten Paketen, ohne Datenmenge beim Wechsel");
}

// ---- Gegenprobe: Jeder Eintrag macht etwas Bestimmtes kaputt, und die Prüfung muss es mit der passenden Meldung finden. Vorher muss dieselbe Prüfung ohne den Fehler grün sein ----
function teil5() {
    const gut = Z.bauen(path.join(temp, "gut"), figur), karte = A.verzeichnis(gut); let nr = 0, gefunden = 0;
    const kopie = (von) => { const d = path.join(temp, `falsch-${nr++}`); fs.mkdirSync(d); for (const f of fs.readdirSync(von)) fs.linkSync(path.join(von, f), path.join(d, f)); return d; };
    const schreiben = (d, name, inhalt) => { const f = path.join(d, `${name}.json`); fs.rmSync(f, { force: true }); fs.writeFileSync(f, typeof inhalt === "string" ? inhalt : JSON.stringify(inhalt)); }; // erst löschen, sonst träfe es durch die Verknüpfung auch das Original
    const aendern = (d, muster, f) => { let n = 0; for (const p of paketeIn(d)) if (muster.test(p)) { const x = JSON.parse(fs.readFileSync(path.join(d, `${p}.json`), "utf8")); schreiben(d, p, f(x, p) ?? x); n++; } if (!n) throw new Error(`kein Paket passt auf ${muster}`); };
    const muss = (name, von, machen, pruefen, erwartet) => { const d = kopie(von); machen(d); fehler.clear(); pruefen(d); const alle = [...fehler.keys()], passt = alle.find((x) => erwartet.test(x)); fehler.clear(); if (passt) { gefunden++; console.log(`gefunden  ${name}: ${passt}`); } else offen.push(`${name} fällt nicht auf, gemeldet wurde ${alle.length ? alle.slice(0, 3).join(" | ") : "nichts"}`); fs.rmSync(d, { recursive: true, force: true }); };
    const offen = [], sauber = (name, pruefen) => { fehler.clear(); pruefen(); if (fehler.size) offen.push(`${name} ist schon ohne Fehler rot: ${[...fehler.keys()].slice(0, 3).join(" | ")}`); fehler.clear(); };
    // Alles im Frühling, damit klar ist, welches Paket drankommt
    for (const n of ["Tag", "Musik", "MusikLaptop", "Video", "Regen", "Jubelt"]) LAGEN[n][1] = { monat: 5 };
    const zeichnung = (...namen) => (d) => lagenPruefen(laden(d), karte, namen); sauber("Zeichnung", () => zeichnung("Tag", "Musik", "MusikLaptop", "Video", "Regen", "Jubelt")(gut));
    const jedes = (x, teil, f) => { x.lagen[teil] = x.lagen[teil].map(f); };
    muss("Kacheln vertauscht", gut, (d) => aendern(d, /^fruehling-tanz-gross/, (x) => { x.grund = x.grund.map(([a, b, ...r]) => [b, a, ...r]); }), zeichnung("Musik"), /Musik groß: Kachel aus dem falschen Paket oder am falschen Platz/);
    muss("Kachel eines Teils am falschen Platz", gut, (d) => aendern(d, /^fruehling-tanz-gross/, (x) => jedes(x, "kopfhoerer", (g) => [...g.slice(1), g[0]])), zeichnung("Musik"), /Musik groß: Kachel aus dem falschen Paket oder am falschen Platz/);
    muss("Szenen vertauscht", gut, (d) => aendern(d, /^fruehling-ruhe/, (_, p) => JSON.parse(fs.readFileSync(path.join(gut, `${p.replace("fruehling", "herbst")}.json`), "utf8"))), zeichnung("Tag"), /Tag klein: Szene herbst statt fruehling/);
    muss("Szene fehlt", gut, (d) => { for (const p of paketeIn(d)) if (p.startsWith("fruehling-")) fs.rmSync(path.join(d, `${p}.json`)); }, zeichnung("Tag"), /Szene fruehling_regen statt fruehling/);
    muss("Bewegung fehlt", gut, (d) => fs.rmSync(path.join(d, "fruehling-tanz-gross.json")), zeichnung("Musik"), /Musik groß: Bewegung ruhe statt tanz/);
    muss("Teil fehlt", gut, (d) => aendern(d, /^fruehling-tanz/, (x) => { delete x.lagen.kopfhoerer; }), zeichnung("Musik"), /kopfhoerer nur in 0 von/);
    muss("Schirm fehlt", gut, (d) => aendern(d, /^fruehling_regen-ruhe/, (x) => { delete x.lagen.schirm; }), zeichnung("Regen"), /schirm nur in 0 von/);
    muss("Teil verrutscht", gut, (d) => aendern(d, /^fruehling-tanz/, (x) => { x.lagen.kopfhoerer.push(x.lagen.kopfhoerer.shift()); }), zeichnung("Musik"), /kopfhoerer gehört zu einem anderen Bild der Bewegung/);
    muss("falsches Teil", gut, (d) => aendern(d, /^fruehling-ruhe/, (x) => { x.lagen.popcorn = x.lagen.buch; }), zeichnung("Video"), /buch hat hier nichts zu suchen/);
    muss("zwei Tätigkeiten", gut, (d) => aendern(d, /^fruehling-tanz/, (x) => { x.lagen.kopfhoerer = x.lagen.popcorn; }), zeichnung("MusikLaptop"), /(laptop und popcorn|popcorn und laptop) zugleich/);
    muss("Bewegung springt", gut, (d) => aendern(d, /^fruehling-ruhe/, (x) => { for (const b of [x.grund, ...Object.values(x.lagen)]) [b[0], b[5]] = [b[5], b[0]]; }), zeichnung("Tag"), /Tag klein: Bild \d+ folgt auf \d+/);
    muss("fremdes Paket", gut, (d) => aendern(d, /^fruehling-tanz/, (x, p) => { x.lagen.kopfhoerer = JSON.parse(fs.readFileSync(path.join(gut, `${p.replace("fruehling", "sommer")}.json`), "utf8")).lagen.kopfhoerer; }), zeichnung("Musik"), /kopfhoerer aus einem anderen Paket als das Grundbild/);
    if (MUND) muss("Mund geht beim Blinzeln zu", gut, (d) => aendern(d, /^fruehling-ruhe/, (x) => { x.lagen.augen_zu = x.lagen.mund_zu; }), zeichnung("Tag"), /Tag klein: mund_zu hat hier nichts zu suchen/);
    if (MUND) muss("Mund bleibt im Schlaf offen", gut, (d) => aendern(d, /-schlaf-/, (x) => { delete x.lagen.mund_zu; }), zeichnung("Schlaeft"), /Schlaeft klein: im Schlaf ist der Mund offen/);
    if (MUND) muss("Mund bleibt unter dem Pflaster offen", gut, (d) => aendern(d, /-ruhe-/, (x) => { delete x.lagen.mund_zu; }), zeichnung("KanalStumm"), /KanalStumm klein: unter dem Pflaster ist der Mund offen/);

    // Für die Prüfung der echten Pakete: zwei Szenen, in denen die Gesichtsteile wirklich auf Augen und Mund liegen und alles andere daneben
    const szenen = ["sommer", "sommer_regen"], orte = JSON.parse(fs.readFileSync(path.join(gut, "orte.json"), "utf8")), echtartig = path.join(temp, "echtartig"); fs.mkdirSync(echtartig); fs.writeFileSync(path.join(echtartig, "orte.json"), JSON.stringify(orte));
    for (const p of Z.pakete(szenen)) {
        const [szene, , a] = p.split("-"), o = orte[szene][a], klein = a === "klein", px = klein ? 144 : 96, f = px / 144, r = o.augenabstand * 0.4, x = JSON.parse(fs.readFileSync(path.join(gut, `${p}.json`), "utf8"));
        const scheiben = (was) => Array.from({ length: klein ? 1 : 15 }, (_, k) => { const hier = (was === "auge" ? [o.auge_links, o.auge_rechts] : was === "mund" ? [o.mund] : [[klein ? 8 : 20, klein ? 8 : 20]]).map(([x, y]) => [x - (klein ? 0 : 184 * (k % 5)), y - (klein ? 0 : 184 * Math.floor(k / 5))]).filter(([x, y]) => x > -r && y > -r && x < 144 + r && y < 144 + r); return hier.length ? A.scheibe(px, hier.map(([x, y]) => [x * f, y * f, (was ? r : 6) * f])).toString("base64") : null; });
        for (const t of Object.keys(x.lagen)) { const g = scheiben(DECKT[t]?.[0]); x.lagen[t] = x.lagen[t].map(() => g); } schreiben(echtartig, p, x);
    }
    const aufbau = (d) => aufbauPruefen(d, szenen); sauber("Aufbau", () => aufbau(echtartig));
    const bild = (d) => JSON.parse(fs.readFileSync(path.join(d, "orte.json"), "utf8")), orteAendern = (f) => (d) => { const o = bild(d); f(o); schreiben(d, "orte", o); };
    const EINS = /^sommer-ruhe-gross/;
    for (const [name, machen, erwartet] of [
        ["Paket fehlt", (d) => fs.rmSync(path.join(d, "sommer-jubel-gross.json")), /^Pakete fehlen: sommer-jubel-gross$/], ["Datei zu viel", (d) => fs.writeFileSync(path.join(d, "alt.json"), "{}"), /überflüssige Datei alt\.json/],
        ["Teil fehlt im Paket", (d) => aendern(d, EINS, (x) => { delete x.lagen.buch; }), /sommer-ruhe-gross: buch fehlt/], ["Schirm ohne Regen", (d) => aendern(d, EINS, (x) => { x.lagen.schirm = x.lagen.buch; }), /schirm gehört nicht hinein/],
        ["Teil setzt aus", (d) => aendern(d, EINS, (x) => { x.lagen.buch[3] = Array(15).fill(null); }), /buch ist in manchen Bildern gar nicht da/], ["Zahl der Bilder", (d) => aendern(d, EINS, (x) => { x.bilder = 11; }), /11 statt 12 Bilder/], ["zu wenige Kacheln", (d) => aendern(d, EINS, (x) => { x.grund[2].pop(); }), /Aufbau von grund/],
        ["falsche Maße", (d) => aendern(d, EINS, (x) => { x.grund[0][0] = JSON.parse(fs.readFileSync(path.join(gut, "sommer-ruhe-klein.json"), "utf8")).grund[0][0]; }), /jpeg 144 x 144 statt jpeg 96/], ["JPEG statt PNG", (d) => aendern(d, EINS, (x) => { x.lagen.buch[0][0] = x.grund[0][0]; }), /buch: jpeg 96 x 96 statt png 96/],
        ["Bild abgeschnitten", (d) => aendern(d, EINS, (x) => { const k = x.lagen.buch[0].findIndex(Boolean); x.lagen.buch[0][k] = Buffer.from(x.lagen.buch[0][k], "base64").subarray(0, 90).toString("base64"); }), /buch: PNG/],
        ["leeres PNG", (d) => aendern(d, EINS, (x) => { x.lagen.buch[0][9] = A.scheibe(96, []).toString("base64"); }), /ganz leeres PNG statt null/], ["nichts bewegt sich", (d) => aendern(d, EINS, (x) => { x.grund = x.grund.map(() => x.grund[0]); }), /nichts bewegt sich/],
        ["Ding über den Augen", (d) => aendern(d, EINS, (x) => { x.lagen.laptop = x.lagen.augen_zu; }), /laptop liegt über dem Auge/], ["Ding über dem Mund", (d) => aendern(d, /^sommer-ruhe-klein/, (x) => { x.lagen.popcorn = x.lagen.mund_offen; }), /popcorn liegt über dem Mund/], ["Mütze über den Augen", (d) => aendern(d, EINS, (x) => { x.lagen.partyhut = x.lagen.augen_zu; }), /partyhut liegt über dem Auge/],
        ["geschlossene Augen daneben", (d) => aendern(d, EINS, (x) => { x.lagen.augen_zu = x.lagen.buch; }), /augen_zu sitzt nicht auf dem Auge/], ["geschlossene Augen beim Jubeln daneben", (d) => aendern(d, /^sommer-jubel-gross/, (x) => { x.lagen.augen_zu = x.lagen.hand_peace; }), /sommer-jubel-gross: augen_zu sitzt nicht/],
        ...(MUND ? [["geschlossener Mund fehlt", (d) => aendern(d, EINS, (x) => { delete x.lagen.mund_zu; }), /sommer-ruhe-gross: mund_zu fehlt/], ["geschlossener Mund daneben", (d) => aendern(d, EINS, (x) => { x.lagen.mund_zu = x.lagen.buch; }), /mund_zu sitzt nicht auf dem Mund/]] : [["geschlossener Mund, wo es keinen gibt", (d) => aendern(d, EINS, (x) => { x.lagen.mund_zu = x.lagen.mund_offen; }), /mund_zu gehört nicht hinein/]]),
        ["Paket zu groß", (d) => aendern(d, EINS, (x) => { x.grund[0][0] += "A".repeat(4 * KB * KB); }), /sommer-ruhe-gross: 4\.\d MB/],
        ["Auge in der Lücke", orteAendern((o) => { o.sommer.gross.auge_links = [350, 250]; }), /auge_links liegt in einer Lücke/], ["Szene fehlt in orte.json", orteAendern((o) => { delete o.sommer_regen; }), /sommer_regen gross fehlt/], ["falsche Gesichtskachel", orteAendern((o) => { o.sommer.gross.gesicht_kacheln = [1]; }), /gesicht_kacheln 1, Augen und Mund liegen auf/], ["Plätze einer anderen Szene", orteAendern((o) => { const q = o.sommer.klein; for (const k of ["auge_links", "auge_rechts"]) q[k] = [q[k][0], q[k][1] + 60]; }), /sommer-ruhe-klein: augen_zu sitzt nicht auf dem Auge/],
    ]) muss(name, echtartig, machen, aufbau, erwartet);

    // Zu viele Daten: Jede Kachel trägt 20 KB, die sich nicht wiederholen
    LAGEN.Musik[1] = { monat: 7 }; const menge = (d) => datenmenge(laden(d), ["Musik"]), fett = (d) => aendern(d, /-gross$/, (x) => { const roh = require("node:crypto"); x.grund = x.grund.map((g) => g.map(() => roh.randomBytes(15 * KB).toString("base64"))); });
    sauber("Datenmenge", () => menge(echtartig)); muss("zu viele Daten", echtartig, fett, menge, /Musik groß: \d+ KB je Sekunde, höchstens 440/);
    const wechsel = (d) => { const { gut, text } = anderer("uebergang.js", [path.join(temp, "u.html"), "4", figur], { [VARIABLE]: d }); if (!gut) for (const z of text.split("\n").filter((x) => x.startsWith("FEHLER"))) melde(false, z); };
    sauber("Datenmenge beim Wechsel", () => wechsel(echtartig)); muss("zu viele Daten beim Wechsel", echtartig, fett, wechsel, /KB in einer Sekunde bei/);
    // Und zuletzt der ganze Weg von außen: Ein falsches Paket im Ordner muss Teil 3 rot enden lassen
    { const d = kopie(echtartig); aendern(d, EINS, (x) => { x.lagen.laptop = x.lagen.augen_zu; }); const { gut: gruen, text } = anderer("gemalt.js", [ausgabe, figur, "3"], { [VARIABLE]: d }); if (!gruen && /laptop liegt über dem Auge/.test(text) && !/^OK$/m.test(text)) { gefunden++; console.log("gefunden  Teil 3 endet mit einem falschen Paket rot"); } else offen.push("Teil 3 bleibt mit einem falschen Paket grün"); }
    fehler.clear(); for (const o of offen) melde(false, o); schluss(`${gefunden} absichtliche Fehler gefunden, ${offen.length} nicht`);
}
({ 1: teil1, 2: teil2, 3: teil3, 4: teil4, 5: teil5 })[teil]();
