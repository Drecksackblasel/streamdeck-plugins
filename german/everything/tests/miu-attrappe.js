// Hilfen für die Tests der gemalten Haustiere Miu und Yoru: baut nachgemachte Bildpakete und liest Pakete ein. Kein eigener Test, wird von miu.js, yoru.js, haustier.js,
// haustier-ereignisse.js, haustier-besonderes.js, haustier-galerie.js und medien.js benutzt. In der Attrappe ist jede Kachel einmalig, daran erkennen die Tests, was wirklich gezeichnet wurde.
// Direkt am Modul hängt alles für Miu, dasselbe für Yoru steht unter .yoru, für Ai, Suisei, Lucia, Nagi und die sechs Tiere in gemalter Fassung unter .zwoelf (sie haben alle dieselben zwölf Szenen), alles zusammen unter .gemalte.
const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib"), crypto = require("node:crypto"), os = require("node:os"), { spawn } = require("node:child_process");

const OUTFITS = ["regen", "nacht", "tag"];
const BEWEGUNGEN = { ruhe: 12, tanz: 8, jubel: 4, kitzel: 4, schlaf: 12 }; // Name -> Zahl der Bilder
const GROESSEN = { klein: { kacheln: 1, pixel: 144 }, gross: { kacheln: 15, pixel: 96 } };
const MUETZEN = ["weihnachtsmuetze", "partyhut"];
const KOERPER = ["augen_zu", "augen_halb", "mund_offen", "kopfhoerer", "headset", "headset_mikro", "schuetzer", "sonnenbrille", ...MUETZEN, "schal", "backen_rot", "pflaster"];
const DINGE = ["laptop", "popcorn", "tasse", "eis", "mikrofon", "schirm", "buch", "faecher", "hand_winkt", "hand_peace", "keks", "schmetterling"];
const NICHT_IM_TANZ = ["buch", "faecher", "keks"];
// Welche Teile laut Bauplan in welchem Paket liegen
// Der Schirm steckt in jeder Bewegung, aber nur beim Regen-Outfit
const lagenFuer = (bewegung, outfit) => nurWasEsGibt(outfit, NEUE.miu, WARM.miu, [...(bewegung === "ruhe" ? [...KOERPER, ...DINGE] : bewegung === "tanz" ? [...KOERPER, ...DINGE].filter((n) => !NICHT_IM_TANZ.includes(n)) : bewegung === "schlaf" ? ["augen_zu", "schal", ...MUETZEN] : [...KOERPER, "hand_peace"]).filter((n) => n !== "schirm"), ...(outfitVon(outfit) === "regen" ? ["schirm"] : [])]);
// Neue Szenen je Jahreszeit (jahreszeit.js) heißen <zeit>, <zeit>_regen, <zeit>_nacht, <zeit>_nachtregen. Für den Aufbau gelten sie wie die Grundszene, die sie ersetzen
const ZEITSZENEN = ["fruehling", "sommer", "herbst", "winter"].flatMap((z) => ["", "_regen", "_nacht", "_nachtregen"].map((e) => z + e));
const outfitVon = (szene) => (OUTFITS.includes(szene) ? szene : /regen$/.test(szene) ? "regen" : /_nacht$/.test(szene) ? "nacht" : "tag");
// Die freigegebenen neuen Szenen (BAUPLAN Szenen und Tätigkeiten.md). Sie haben nicht alles: Mütze bei Winter und Regen, Schal im Winter, Brille am Tag ohne Regen, Eis nur, wo es warm ist
const NEUE = { miu: ["fruehling", "herbst", "winter", "fruehling_regen", "sommer_regen", "herbst_regen", "herbst_nacht", "winter_nacht"], yoru: ["sommer", "winter", "fruehling_regen", "sommer_regen", "herbst_regen", "sommer_nacht", "herbst_nacht", "winter_nacht"] };
const WARM = { miu: ["tag", "sommer_regen", "fruehling", "herbst"], yoru: ["sommer", "sommer_regen", "wiese", "sommer_nacht"] };
const FREIWILLIG = ["eis", "weihnachtsmuetze", "schal", "sonnenbrille"]; // Teile, die eine Szene haben darf, aber nicht muss
const nurWasEsGibt = (szene, neue, warm, teile) => (!neue.includes(szene) ? teile : teile.filter((t) => ({ eis: warm.includes(szene), weihnachtsmuetze: /winter|regen/.test(szene), schal: /winter/.test(szene), sonnenbrille: !/_/.test(szene) })[t] ?? true));
// Nachgemachte orte.json mit den echten Maßen aller freigegebenen Szenen: { miu: { <szene>: { gross, klein } }, yoru: { ..., nah } }
const NEUE_ORTE = JSON.parse(fs.readFileSync(path.join(__dirname, "neue-orte.json"), "utf8"));
// Darf die Datei im Ordner liegen? Die festen Pakete, orte.json und Pakete neuer Szenen
const erlaubt = (datei, fest) => datei === "orte.json" || ([...SZENEN, ...ZEITSZENEN].some((s) => datei.startsWith(`${s}${AUF}-`)) && /-(ruhe|tanz|jubel)-(klein|gross)\.json$/.test(datei)) || fest.includes(datei.replace(/\.json$/, "")) || (ZEITSZENEN.includes(datei.split("-")[0]) && /^\w+-(ruhe|tanz|jubel|kitzel|schlaf)-(klein|gross|nah)\.json$/.test(datei));
const ALLE_PAKETE = OUTFITS.flatMap((o) => Object.keys(BEWEGUNGEN).flatMap((b) => Object.keys(GROESSEN).map((g) => `${o}-${b}-${g}`)));

// ---- Yoru, nach entwurf-yoru\Benutzt\Werkzeug\BAUPLAN.md: fünf Szenen statt Outfits, dazu die Nahaufnahme "nah" nur in ruhe und kitzel. Kein Schirm, dafür Regen und Schnee als Lage ----
const SZENEN = ["fenster", "wiese", "herbst", "sterne", "regen"];
const Y_GROESSEN = { ...GROESSEN, nah: { kacheln: 15, pixel: 96 } };
const TEILE_JE_SZENE = { fenster: ["weihnachtsmuetze", "schal"], sterne: ["weihnachtsmuetze", "schal"], regen: ["weihnachtsmuetze"], wiese: ["sonnenbrille"], herbst: ["sonnenbrille"] };
const WETTER = { fenster: ["schneefall"], sterne: ["schneefall"], regen: ["regenfall"], wiese: [], herbst: [] }; // neue Szenen wie ihre Grundszene
const Y_KOERPER = ["augen_zu", "augen_halb", "mund_offen", "kopfhoerer", "headset", "headset_mikro", "schuetzer", "partyhut", "backen_rot", "pflaster", "weihnachtsmuetze", "schal", "sonnenbrille"];
const Y_DINGE = DINGE.filter((n) => n !== "schirm");
// Zweite Pose: <szene>_auf, sie stützt sich auf beide Ellbogen und hat die Hände frei. Gibt es sie zu einer Szene, liegt alles in den Händen außer dem Laptop nur noch dort. Tasse und Eis nur, wo sie vorkommen
const AUF = "_auf", grundszene = (szene) => szene.replace(/_auf$/, ""), AUF_BEWEGT = ["ruhe", "tanz", "jubel"];
const AUF_ANDERS = { tasse: ["wiese", "herbst", "sommer", "fruehling", "fenster", "winter"], eis: ["wiese", "herbst", "sommer", "fruehling"] };
const hatAuf = (szene, da) => da.has(`${grundszene(szene)}${AUF}`), aufIn = (pakete) => new Set(pakete.filter((p) => p.includes(`${AUF}-ruhe-klein`)).map((p) => p.split("-")[0]));
const yVerwandt = (name, szene = grundszene(name)) => (SZENEN.includes(szene) ? szene : /regen$/.test(szene) ? "regen" : /_nacht$/.test(szene) ? "sterne" : { fruehling: "wiese", sommer: "wiese", winter: "fenster" }[szene]);
// da = Namen aller Szenen <szene>_auf, die es im selben Ordner gibt
function yLagenFuer(bewegung, voll, ansicht, da = new Set()) {
    const name = grundszene(voll), auf = voll !== name, szene = yVerwandt(name);
    const koerper = NEUE.yoru.includes(name) ? nurWasEsGibt(name, NEUE.yoru, WARM.yoru, Y_KOERPER) : Y_KOERPER.filter((n) => !["weihnachtsmuetze", "schal", "sonnenbrille"].includes(n) || TEILE_JE_SZENE[szene].includes(n));
    if (ansicht === "nah") return koerper;
    if (auf) return [...koerper, ...(bewegung === "jubel" ? ["hand_peace"] : TAETIGKEITEN.filter((n) => n !== "laptop" && !(bewegung === "tanz" && ["buch", "keks"].includes(n)) && (AUF_ANDERS[n]?.includes(name) ?? true))), ...(WETTER[szene] ?? [])];
    if (hatAuf(name, da)) return [...yLagenFuer(bewegung, name, ansicht).filter((n) => n === "laptop" || !TAETIGKEITEN.includes(n))];
    const teile = bewegung === "ruhe" ? [...koerper, ...Y_DINGE] : bewegung === "tanz" ? [...koerper, ...Y_DINGE].filter((n) => !NICHT_IM_TANZ.includes(n)) : bewegung === "schlaf" ? koerper.filter((n) => ["augen_zu", "schal", ...MUETZEN].includes(n)) : [...koerper, "hand_peace"];
    return [...nurWasEsGibt(name, NEUE.yoru, WARM.yoru, teile), ...(WETTER[szene] ?? [])];
}
const Y_ALLE_PAKETE = SZENEN.flatMap((s) => Object.keys(BEWEGUNGEN).flatMap((b) => Object.keys(Y_GROESSEN).filter((g) => g !== "nah" || ["ruhe", "kitzel"].includes(b)).map((g) => `${s}-${b}-${g}`)));

const yAufPakete = (...szenen) => szenen.flatMap((s) => AUF_BEWEGT.flatMap((b) => ["klein", "gross"].map((g) => `${s}${AUF}-${b}-${g}`)));
// Die Attrappe hat zu drei der fünf Szenen eine zweite Pose, zu fenster und sterne absichtlich nicht
const Y_MIT_AUF = [...Y_ALLE_PAKETE, ...yAufPakete("regen", "wiese", "herbst")];

// Einfarbiges JPEG, die Aufschrift steht als Kommentar darin
function jpeg(pixel, aufschrift) {
    const teil = (kennung, daten) => Buffer.concat([Buffer.from([0xff, kennung, (daten.length + 2) >> 8, (daten.length + 2) & 255]), daten]);
    const tafel = (klasse) => teil(0xc4, Buffer.from([klasse, 1, ...Array(15).fill(0), 0])); // ein einziges Zeichen: "nichts"
    const bloecke = Math.ceil(pixel / 8) ** 2 * 3; // drei Farben wie die echten
    return Buffer.concat([Buffer.from([0xff, 0xd8]), teil(0xfe, Buffer.from(aufschrift)), teil(0xdb, Buffer.from([0, ...Array(64).fill(1)])),
        teil(0xc0, Buffer.from([8, pixel >> 8, pixel & 255, pixel >> 8, pixel & 255, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0])), tafel(0x00), tafel(0x10), teil(0xda, Buffer.from([3, 1, 0, 2, 0, 3, 0, 0, 63, 0])), Buffer.alloc(Math.ceil((bloecke * 2) / 8)), Buffer.from([0xff, 0xd9])]);
}
// Durchsichtiges PNG mit einem farbigen Quadrat, Aufschrift als Textfeld
const chunk = (art, daten) => { const k = Buffer.concat([Buffer.from(art), daten]), b = Buffer.alloc(k.length + 8); b.writeUInt32BE(daten.length); k.copy(b, 4); b.writeUInt32BE(zlib.crc32(k), k.length + 4); return b; };
const pngTeile = new Map();
function png(pixel, name, aufschrift) {
    const schluessel = `${pixel} ${name}`;
    if (!pngTeile.has(schluessel)) {
        const h = crypto.createHash("md5").update(name).digest(), roh = Buffer.alloc((pixel * 4 + 1) * pixel), g = pixel >> 3, x0 = (h[0] % 6) * g, y0 = (h[1] % 6) * g;
        for (let y = y0; y < y0 + g * 2; y++) for (let x = x0; x < x0 + g * 2; x++) roh.set([h[2], h[3], h[4], 200], y * (pixel * 4 + 1) + 1 + x * 4);
        const kopf = Buffer.alloc(13); kopf.writeUInt32BE(pixel, 0); kopf.writeUInt32BE(pixel, 4); kopf.set([8, 6, 0, 0, 0], 8);
        pngTeile.set(schluessel, [Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", kopf)]), Buffer.concat([chunk("IDAT", zlib.deflateSync(roh)), chunk("IEND", Buffer.alloc(0))])]);
    }
    const [vorne, hinten] = pngTeile.get(schluessel);
    return Buffer.concat([vorne, chunk("tEXt", Buffer.from(`Comment\0${aufschrift}`)), hinten]);
}

// Durchsichtiges PNG mit deckenden Scheiben [x, y, Radius], für die Gegenprobe in gemalt.js
function scheibe(pixel, kreise) {
    const roh = Buffer.alloc((pixel * 4 + 1) * pixel), kopf = Buffer.alloc(13); kopf.writeUInt32BE(pixel, 0); kopf.writeUInt32BE(pixel, 4); kopf.set([8, 6, 0, 0, 0], 8);
    for (let y = 0; y < pixel; y++) for (let x = 0; x < pixel; x++) if (kreise.some(([a, b, r]) => (x + 0.5 - a) ** 2 + (y + 0.5 - b) ** 2 <= r * r)) roh.set([200, 60, 60, 255], y * (pixel * 4 + 1) + 1 + x * 4);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", kopf), chunk("IDAT", zlib.deflateSync(roh)), chunk("IEND", Buffer.alloc(0))]);
}

// Groß liegt jedes Teil nur auf drei Tasten, der Rest ist null wie im echten Paket.
const bauen = (ziel, pakete = ALLE_PAKETE) => schreiben(ziel, pakete, "", GROESSEN, lagenFuer);
// orte.json rechnet orte.py aus, die Attrappe nimmt die echte. Die Plätze der zweiten Pose kommen aus neue-orte.json, die Bilder sind ja auch nachgebaut
const ORTE = path.join(__dirname, "..", "files", "haustier", "local.haustier.sdPlugin", "tiere", "yoru", "orte.json");
const yOrte = () => ({ ...JSON.parse(fs.readFileSync(ORTE, "utf8")), ...Object.fromEntries(Object.entries(NEUE_ORTE.yoru).filter(([s]) => s.endsWith(AUF))) });
const yBauen = (ziel, pakete = Y_MIT_AUF) => { const da = aufIn(pakete); schreiben(ziel, pakete, "yoru ", Y_GROESSEN, (b, s, a) => yLagenFuer(b, s, a, da)); fs.writeFileSync(path.join(ziel, "orte.json"), JSON.stringify(yOrte())); return ziel; };
function schreiben(ziel, pakete, vorsatz, GROESSEN, lagenFuer) {
    fs.mkdirSync(ziel, { recursive: true });
    for (const name of pakete) {
        const [, bewegung, groesse] = name.split("-"), { kacheln, pixel } = GROESSEN[groesse], bilder = BEWEGUNGEN[bewegung], reihe = (n, was) => Array.from({ length: n }, (_, i) => was(i));
        const lagen = Object.fromEntries(lagenFuer(bewegung, name.split("-")[0], groesse).map((teil, t) => [teil, reihe(bilder, (nr) => reihe(kacheln, (k) => (kacheln === 1 || [2, 7, 5 + (t % 10)].includes(k) ? png(pixel, teil, `${vorsatz}${name} ${teil} ${nr} ${k}`).toString("base64") : null)))]));
        fs.writeFileSync(path.join(ziel, `${name}.json`), JSON.stringify({ bilder, grund: reihe(bilder, (nr) => reihe(kacheln, (k) => jpeg(pixel, `${vorsatz}${name} grund ${nr} ${k}`).toString("base64"))), lagen }));
    }
    return ziel;
}

// Base64 einer Kachel -> alle Stellen, an denen sie vorkommt: { paket, outfit, bewegung, groesse, teil, nr, kachel }
function verzeichnis(ordner) {
    const karte = new Map();
    for (const datei of fs.readdirSync(ordner).filter((d) => d.endsWith(".json") && d !== "orte.json")) {
        const paket = datei.slice(0, -5), [outfit, bewegung, groesse] = paket.split("-"), p = JSON.parse(fs.readFileSync(path.join(ordner, datei), "utf8"));
        const dazu = (teil, bilder) => bilder.forEach((b, nr) => b.forEach((d, kachel) => { if (!d) return; if (!karte.has(d)) karte.set(d, []); karte.get(d).push({ paket, outfit, bewegung, groesse, teil, nr, kachel }); }));
        dazu("grund", p.grund); for (const [teil, bilder] of Object.entries(p.lagen)) dazu(teil, bilder);
    }
    return karte;
}

// Breite, Höhe und Art aus den Bilddaten, wirft bei kaputten Dateien
function bildmasse(b) {
    if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        let o = 8, breite, hoehe, art, tiefe, durchsichtig = false, ende = false; const daten = [];
        while (o < b.length) {
            const l = b.readUInt32BE(o), name = b.toString("latin1", o + 4, o + 8), d = b.subarray(o + 8, o + 8 + l);
            if (o + 12 + l > b.length) throw new Error("PNG abgeschnitten");
            if (zlib.crc32(b.subarray(o + 4, o + 8 + l)) !== b.readUInt32BE(o + 8 + l)) throw new Error(`PNG: Prüfsumme von ${name}`);
            if (name === "IHDR") { breite = d.readUInt32BE(0); hoehe = d.readUInt32BE(4); tiefe = d[8]; art = d[9]; if (d[12]) throw new Error("PNG: Interlace"); }
            if (name === "tRNS") durchsichtig = true; if (name === "IDAT") daten.push(d); if (name === "IEND") ende = true;
            o += 12 + l;
        }
        const je = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[art], roh = zlib.inflateSync(Buffer.concat(daten));
        if (!ende || roh.length !== (Math.ceil((breite * je * tiefe) / 8) + 1) * hoehe) throw new Error("PNG: Länge der Bilddaten");
        return { art: "png", breite, hoehe, durchsichtig: durchsichtig || art === 4 || art === 6, leer: art === 6 && roh.every((x, i) => x === 0 || i % (breite * 4 + 1) === 0) };
    }
    if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error("weder JPEG noch PNG");
    if (b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) throw new Error("JPEG ohne Ende");
    for (let o = 2; o < b.length; ) {
        if (b[o] !== 0xff) throw new Error("JPEG: Aufbau"); const k = b[o + 1], l = b.readUInt16BE(o + 2);
        if (k >= 0xc0 && k <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(k)) return { art: "jpeg", breite: b.readUInt16BE(o + 7), hoehe: b.readUInt16BE(o + 5), stufen: k === 0xc2, farben: b[o + 9] };
        o += 2 + l;
    }
    throw new Error("JPEG ohne Maße");
}

// Deckkraft 0 bis 255 an einem Punkt eines PNG (8 Bit oder Palette, ohne Interlace)
function deckkraft(b) {
    let o = 8, breite, hoehe, tiefe, art, trns = null; const daten = []; while (o < b.length) { const l = b.readUInt32BE(o), n = b.toString("latin1", o + 4, o + 8), d = b.subarray(o + 8, o + 8 + l); if (n === "IHDR") { breite = d.readUInt32BE(0); hoehe = d.readUInt32BE(4); tiefe = d[8]; art = d[9]; } if (n === "tRNS") trns = d; if (n === "IDAT") daten.push(d); o += 12 + l; }
    const je = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[art], bpp = Math.max(1, (je * tiefe) >> 3), zeile = Math.ceil((breite * je * tiefe) / 8), roh = zlib.inflateSync(Buffer.concat(daten)), aus = Buffer.alloc(zeile * hoehe);
    for (let y = 0; y < hoehe; y++) { const f = roh[y * (zeile + 1)]; for (let x = 0; x < zeile; x++) { const a = x >= bpp ? aus[y * zeile + x - bpp] : 0, u = y ? aus[(y - 1) * zeile + x] : 0, c = x >= bpp && y ? aus[(y - 1) * zeile + x - bpp] : 0; let v = 0; if (f === 1) v = a; else if (f === 2) v = u; else if (f === 3) v = (a + u) >> 1; else if (f === 4) { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); v = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; } aus[y * zeile + x] = roh[y * (zeile + 1) + 1 + x] + v; } }
    return { breite, bei: (x, y) => { x = Math.max(0, Math.min(breite - 1, Math.floor(x))); y = Math.max(0, Math.min(hoehe - 1, Math.floor(y))); if (art === 6 || art === 4) return aus[y * zeile + x * je + je - 1]; if (art === 3) { const i = (aus[y * zeile + ((x * tiefe) >> 3)] >> (8 - tiefe - ((x * tiefe) & 7))) & ((1 << tiefe) - 1); return trns && i < trns.length ? trns[i] : 255; } return 255; } };
}

// Sind alle Pakete mit allen Teilen da?
const vollstaendig = (ordner, pakete, lagenFuer) => pakete.every((n) => { const [o, b, g] = n.split("-"); try { const { lagen } = JSON.parse(fs.readFileSync(path.join(ordner, `${n}.json`), "utf8")); return lagenFuer(b, o, g).every((t) => lagen[t] || FREIWILLIG.includes(t)); } catch { return false; } });
// Für Tests mit dem ganzen Plugin: die echten Pakete, wenn alles da ist, sonst eine Attrappe im Temp-Ordner. "immer" = auf jeden Fall die Attrappe
const ordnerFuer = (pluginOrdner, immer = false) => suchen("miu", ALLE_PAKETE, lagenFuer, bauen, pluginOrdner, immer);
const yOrdnerFuer = (pluginOrdner, immer = false) => suchen("yoru", Y_ALLE_PAKETE, (b, s, a) => yLagenFuer(b, s, a, aufImOrdner(path.join(pluginOrdner, "tiere", "yoru"))), yBauen, pluginOrdner, immer);
const aufImOrdner = (ordner) => aufIn(fs.existsSync(ordner) ? fs.readdirSync(ordner) : []);
function suchen(name, pakete, lagenFuer, bauen, pluginOrdner, immer) {
    const echt = path.join(pluginOrdner, "tiere", name);
    if (!immer && vollstaendig(echt, pakete, lagenFuer)) return { ordner: echt, weg: () => {} };
    const ordner = bauen(fs.mkdtempSync(path.join(os.tmpdir(), `${name}-attrappe-`)));
    return { ordner, attrappe: true, weg: () => fs.rmSync(ordner, { recursive: true, force: true }) };
}

// ---- Ai, Suisei, Lucia, Nagi und die sechs Tiere in gemalter Fassung, nach BAUPLAN Neue Figuren und gemalte Tiere.md und BAUPLAN Lucia und Nagi.md: alle mit denselben zwölf Szenen, sonst Lagen, Bewegungen und Maße wie Miu ----
const ZWOELF = ["fruehling", "sommer", "herbst", "winter"].flatMap((z) => ["", "_regen", "_nacht"].map((e) => z + e));
const PIXELTIERE = ["pinguin", "mimigma", "panflam", "evoli", "pikachu", "mampfaxo"]; // in der Reihenfolge von fell, 0 bis 5. Ohne Pakete bleiben sie gepixelt
const FIGUREN = ["ai", "suisei", "lucia", "nagi"]; // die gemalten nach Miu und Yoru, ab fell 8. Eine neue Figur nur hier anhängen, die Tests nehmen ihre Listen von hier
const REIHE = [...PIXELTIERE, "miu", "yoru", ...FIGUREN]; // alle, der Platz ist fell
const Z_NAMEN = [...PIXELTIERE, ...FIGUREN], Z_FELL = Object.fromEntries(Z_NAMEN.map((n) => [n, REIHE.indexOf(n)])), anzeige = (n) => n[0].toUpperCase() + n.slice(1); // anzeige = der Name, wie er im Plugin steht
const umgebungFuer = (figur) => `STREAMDECK_${figur.toUpperCase()}`;
// Diese vier gibt es nur, wo sie gebraucht werden: Mütze im Dezember, Schal bei Schnee (also immer Winter), Brille am Tag ohne Regen, Eis, wenn es warm ist. Mehr zu haben ist erlaubt
const Z_NUR = { weihnachtsmuetze: /^winter/, schal: /^winter/, sonnenbrille: /^(fruehling|sommer|herbst)$/, eis: /^(fruehling|sommer|herbst)$/ };
const zLagenFuer = (bewegung, szene, figur) => [...lagenFuer(bewegung, /_regen$/.test(szene) ? "regen" : "tag").filter((t) => (Z_NUR[t]?.test(szene) ?? true) && !(t === "schal" && Z_SCHAL_GEMALT.includes(figur))), ...(Z_MUND_ZU.includes(figur) ? ["mund_zu"] : [])];
// Wer im Grundbild mit offenem Mund lacht, hat in jeder Bewegung das Teil mund_zu, alle anderen nie
const Z_MUND_ZU = ["mampfaxo"];
const Z_SCHAL_GEMALT = ["lucia"]; // trägt den Schal schon im Grundbild und hat deshalb kein eigenes Teil dafür
const zPakete = (szenen = ZWOELF) => szenen.flatMap((s) => Object.keys(BEWEGUNGEN).flatMap((b) => Object.keys(GROESSEN).map((g) => `${s}-${b}-${g}`)));
// Die Gesichter liegen wie bei Miu, aber bei jeder Figur in einer anderen Szene. So fällt auf, wenn jemand feste Plätze benutzt statt orte.json
const zOrte = (figur) => { const von = Object.values(NEUE_ORTE.miu); return Object.fromEntries(ZWOELF.map((s, i) => [s, von[(i + Z_NAMEN.indexOf(figur)) % von.length]])); };
function zBauen(ziel, figur, pakete = zPakete()) { schreiben(ziel, pakete, `${figur} `, GROESSEN, (b, s) => zLagenFuer(b, s, figur)); fs.writeFileSync(path.join(ziel, "orte.json"), JSON.stringify(zOrte(figur))); return ziel; }
const zEcht = (pluginOrdner, figur) => { const ordner = path.join(pluginOrdner, "tiere", figur); return { ordner, pakete: fs.existsSync(ordner) ? fs.readdirSync(ordner).filter((d) => d.endsWith(".json") && d !== "orte.json").map((d) => d.slice(0, -5)) : [] }; };
// Umgebung, in der keines der zehn echte oder fremde Pakete findet: Die sechs Tiere sind dann gepixelt
const ohneZwoelf = (ordner, figuren = Z_NAMEN) => Object.fromEntries(figuren.map((f) => [umgebungFuer(f), path.join(ordner, "keine Pakete", f)]));

// Alle zusammen für Tests mit allen Tieren: env = Umgebungsvariablen für das Plugin, karte = Verzeichnis aller (die Kacheln sind nie gleich). Ai, Suisei, Lucia und Nagi sind immer nachgebaut, die echten prüft gemalt.js.
// Die sechs Tiere sind gepixelt, auch wenn schon echte Pakete da sind. tiere = Namen derer, die nachgebaute Pakete bekommen und dann gemalt sein müssen
function gemalte(pluginOrdner, immer = false, tiere = []) {
    const miu = ordnerFuer(pluginOrdner, immer), yoru = yOrdnerFuer(pluginOrdner, immer), temp = fs.mkdtempSync(path.join(os.tmpdir(), "zwoelf-attrappe-"));
    const neue = Object.fromEntries([...FIGUREN, ...tiere].map((f) => [f, { ordner: zBauen(path.join(temp, f), f), attrappe: true }]));
    const env = { STREAMDECK_MIU: miu.ordner, STREAMDECK_YORU: yoru.ordner, ...ohneZwoelf(temp), ...Object.fromEntries(Object.entries(neue).map(([f, { ordner }]) => [umgebungFuer(f), ordner])) };
    return { miu, yoru, ...neue, env, karte: new Map([miu, yoru, ...Object.values(neue)].flatMap(({ ordner }) => [...verzeichnis(ordner)])), weg: () => { miu.weg(); yoru.weg(); fs.rmSync(temp, { recursive: true, force: true }); } };
}

const BILD = /data:image\/(jpeg|png);base64,([^"]*)/g;
// Wechselt gerade die Ansicht, liegt das neue Bild halb durchsichtig über dem alten. Gibt das untere allein zurück und ob etwas darüberlag. Einzelne Teile, die weich kommen oder gehen, bleiben stehen
function klaeren(kachel) {
    const oben = kachel.search(/<g opacity="[\d.]+"><image [^>]*data:image\/jpeg/);
    if (oben < 0) return { unten: kachel, weich: false };
    let tiefe = 0, ende = kachel.length;
    for (const m of kachel.slice(oben).matchAll(/<g[ >]|<\/g>/g)) { tiefe += m[0] === "</g>" ? -1 : 1; if (!tiefe) { ende = oben + m.index + 4; break; } }
    return { unten: kachel.slice(0, oben) + kachel.slice(ende), weich: true };
}
// Startet einen Test in mehreren Teilen, höchstens drei gleichzeitig, jeder mit eigener Ausgabedatei (<name>-teil2.html), und endet mit dem gemeinsamen Ergebnis. argumente(teil, ausgabe) -> Argumente
function nebeneinander(datei, teile, ausgabe, argumente) {
    const offen = [...teile], codes = [];
    const weiter = async () => { for (let n; (n = offen.shift()); ) await new Promise((fertig) => { const k = spawn(process.execPath, [datei, ...argumente(n, ausgabe.replace(/(\.\w+)?$/, `-teil${n}$1`))]); let s = ""; k.stdout.on("data", (d) => (s += d)); k.stderr.on("data", (d) => (s += d)); k.on("close", (code) => { console.log(`---- Teil ${n} ----\n${s.trimEnd()}`); codes.push(code); fertig(); }); }); };
    Promise.all([weiter(), weiter(), weiter()]).then(() => { const gut = codes.length === teile.length && codes.every((c) => c === 0); console.log(gut ? "ALLES OK" : "FEHLER"); process.exit(gut ? 0 : 1); });
}
// Reihenfolge der Lagen: höchstens eine Tätigkeit, und die direkt über dem Grundbild (darunter nur Yorus Wetter). Schirm und Schmetterling zählen nicht dazu.
// Einzige Ausnahme: Yorus gehobene Hand in der zweiten Pose, auch mit dem Fächer, die ist vor Gesicht und Kopfhörern, aber unter Schal, Pflaster und Mütze.
// Was gerade weich kommt oder geht, zählt nicht. Gibt "" zurück oder was falsch ist
const TAETIGKEITEN = DINGE.filter((n) => !["schirm", "schmetterling"].includes(n));
const VOR_DER_HAND = ["backen_rot", "augen_zu", "augen_halb", "mund_offen", "schuetzer", "headset", "headset_mikro", "kopfhoerer"];
function reihenfolge(b, karte) {
    const auf = [].concat(b).some((k) => karte.get(k.match(/data:image\/jpeg;base64,([^"]*)/)?.[1])?.some((e) => e.teil === "grund" && e.paket.split("-")[0].endsWith(AUF)));
    const alle = new Set();
    for (const kachel of [].concat(b)) {
        const namen = [...kachel.matchAll(/(<g opacity="[\d.]+">)?<image [^>]*data:image\/(?:jpeg|png);base64,([^"]*)/g)].filter(([, weich]) => !weich).map(([, , d]) => karte.get(d)?.[0].teil ?? "?"), wo = namen.findIndex((n) => TAETIGKEITEN.includes(n));
        if (wo < 0) continue; alle.add(namen[wo]); namen.filter((n) => TAETIGKEITEN.includes(n)).forEach((n) => alle.add(n));
        const drunter = namen.slice(0, wo).filter((n) => !["grund", "regenfall", "schneefall", ...((namen[wo].startsWith("hand_") || namen[wo] === "faecher") && auf ? VOR_DER_HAND : [])].includes(n)); if (drunter.length) return `${namen[wo]} liegt über ${drunter}`;
    }
    return alle.size > 1 ? `${[...alle].join(" und ")} zugleich` : "";
}
// Namen aller Teile in einem Bild
const teileIn = (svg, karte) => new Set([...svg.matchAll(BILD)].flatMap(([, , d]) => (karte.get(d) ?? [{ teil: "unbekannt" }]).map((e) => e.teil)));

// Ist das Bild sauberes SVG, mit dem auch einfache Programme zurechtkommen? melde(gut, was) sammelt die Fehler. Gibt die eingebetteten Bilder in Reihenfolge zurück.
const ELEMENTE = new Set("svg g rect path circle ellipse image text tspan line polygon polyline defs linearGradient radialGradient stop".split(" "));
function svgPruefen(s, was, ganzes, melde) {
    if (!melde(typeof s === "string", `${was}: kein Text, sondern ${s === null ? "null" : typeof s}`)) return [];
    const bilder = [], kurz = s.replace(BILD, (_, art, d) => { bilder.push([art, d]); return `BILD${art}`; });
    melde(!/undefined|NaN|\bnull\b|Infinity|\[object/.test(kurz), `${was}: undefined, NaN oder Ähnliches im Bild`);
    melde(!/data:/.test(kurz), `${was}: Bilddaten in unerwarteter Form`);
    melde(ganzes ? /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(kurz) && kurz.endsWith("</svg>") : !/<svg/.test(kurz), `${was}: klein ein ganzes <svg>, groß ohne`);
    if (ganzes && /xlink:/.test(kurz)) melde(/xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink"/.test(kurz), `${was}: xmlns:xlink fehlt`);
    const offen = [], teile = /<(\/?)([\w:]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|([^<]+)/gy; let bis = 0;
    for (const m of kurz.matchAll(teile)) {
        bis = m.index + m[0].length; const [, zu, name, werte, leer, text] = m;
        if (text !== undefined) { melde(!text.trim() || ["text", "tspan"].includes(offen.at(-1)), `${was}: loser Text ${text.trim().slice(0, 20)}`); continue; }
        if (zu) { melde(offen.pop() === name, `${was}: </${name}> passt nicht`); continue; }
        melde(ELEMENTE.has(name), `${was}: <${name}> kann die Stream-Deck-Software vielleicht nicht`); if (!leer) offen.push(name);
        const namen = [...werte.matchAll(/([\w:-]+)="([^"]*)"/g)]; melde(new Set(namen.map((w) => w[1])).size === namen.length, `${was}: Angabe doppelt in <${name}>`);
        for (const [, w, v] of namen) {
            if (["fill", "stroke", "stop-color"].includes(w)) melde(/^(#[0-9a-f]{3}|#[0-9a-f]{6}|none|url\(#[\w-]+\))$/i.test(v), `${was}: Farbe ${v}`);
            if (w === "style") melde(!/#[0-9a-f]{8}\b|#[0-9a-f]{4}\b/i.test(v), `${was}: Farbe in style`);
            if (/^(fill|stroke|stop)?-?opacity$/.test(w)) melde(Number(v) >= 0 && Number(v) <= 1, `${was}: ${w}=${v}`);
        }
    }
    melde(bis === kurz.length && !offen.length, `${was}: kein sauberes SVG bei „${kurz.slice(bis, bis + 40)}“`);
    return bilder;
}

const yoru = { SZENEN, BEWEGUNGEN, GROESSEN: Y_GROESSEN, MUETZEN, KOERPER: Y_KOERPER, DINGE: Y_DINGE, WETTER, TEILE_JE_SZENE, ALLE_PAKETE: Y_ALLE_PAKETE, MIT_AUF: Y_MIT_AUF, AUF, AUF_BEWEGT, AUF_ANDERS, grundszene, aufIn, aufImOrdner, aufPakete: yAufPakete, orte: yOrte, lagenFuer: yLagenFuer, verwandt: yVerwandt, bauen: yBauen, ordnerFuer: yOrdnerFuer, ORTE };
const zwoelf = { SZENEN: ZWOELF, NAMEN: Z_NAMEN, PIXELTIERE, FIGUREN, REIHE, anzeige, FELL: Z_FELL, NUR: Z_NUR, MUND_ZU: Z_MUND_ZU, SCHAL_GEMALT: Z_SCHAL_GEMALT, umgebungFuer, lagenFuer: zLagenFuer, pakete: zPakete, orte: zOrte, bauen: zBauen, echt: zEcht, ohne: ohneZwoelf };
module.exports = { zwoelf, OUTFITS, ZEITSZENEN, NEUE, NEUE_ORTE, WARM, FREIWILLIG, TAETIGKEITEN, reihenfolge, outfitVon, erlaubt, klaeren, BEWEGUNGEN, GROESSEN, MUETZEN, KOERPER, DINGE, ALLE_PAKETE, BILD, lagenFuer, bauen, verzeichnis, bildmasse, deckkraft, scheibe, nebeneinander, ordnerFuer, teileIn, svgPruefen, gemalte, yoru };

if (require.main === module) { // node miu-attrappe.js <Zielordner>: nur die Attrappen anlegen und prüfen
    for (const [name, b, n] of [["miu", bauen, ALLE_PAKETE.length], ["yoru", yBauen, Y_MIT_AUF.length], ...Z_NAMEN.map((f) => [f, (z) => zBauen(z, f), zPakete().length])]) { const ziel = path.join(process.argv[2], name); b(ziel); const k = verzeichnis(ziel); for (const d of k.keys()) bildmasse(Buffer.from(d, "base64")); console.log(name, k.size, "Kacheln in", n, "Paketen, ALLES OK"); }
}
