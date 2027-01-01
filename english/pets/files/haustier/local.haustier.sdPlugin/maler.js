// Draws a painted character: a few settings per character become its drawing function here. Used by Miu, Ai, Suisei, Dawn, Nagi and the six pets, as soon as there are painted images for them.
// Yoru draws herself (tiere/yoru.js), because she is lying down and has a second pose and a close-up.
// The finished images are in tiere/<figur> or outside the plugin (ordnerVon), one pack per scene and movement (see gemalt.js). This file decides which effects are added when.
// What is going on comes from wasLos() in zeichnung.js, just like for the pixel pets. What she does and wears is in person.js, jahreszeit.js picks the scene, uebergang.js does the soft transitions.
// The weather always stays visible, also with music, Discord or while Claude is working: rain with umbrella, snow with scarf, sun with sunglasses.
// The umbrella is see-through and lies on top of hat and headphones. Only ice cream and cup have to wait until the hands are free.
//
// maler({ name, ordner, ... }) returns the module of a character. ordner = name in tiere/, can be changed in tests with STREAMDECK_<ORDNER>. Everything else is optional:
//   ersatz       { tag, nacht, regen } color when an image is missing
//   grundszene   (los, lage) -> scene that always exists, for when there is none for the season. Without it, the next best available one is used (naechste in jahreszeit.js)
//   fest         { augen, mund, dampf } fixed positions per base scene when orte.json says nothing, Miu only. Without them the big face may be in any column, and the effects move next to it
//   umgebung     ({ n, gross, p, szene, lage }) -> own little effects when nothing is going on, instead of butterflies, leaves and stars. bausteine below helps with that, p are the positions
//   kruemel      color of the crumbs when nibbling
//   spur         color of the streaks when sliding, pets only
//   streiche, statt   as in zeichnung.js
//   eigen        { dauer, spielt(bei) -> { bewegung, ding, zu, offen }, male({ n, bei, gross, p }) -> effects } own little surprise, everything in it is optional except dauer
// What the tests and the build scripts may expect is described in werkzeug-gemeinsam\SCHNITTSTELLE.md (not part of this repository).
const os = require("node:os");
const path = require("node:path");
const { paket, orteLesen, istPunkt, figuren: f, figur, strahlen, punkte, schleier, gespiegelt, schichten } = require("./gemalt.js");
const wetterbild = require("./jahreszeit.js");
const uebergang = require("./uebergang.js");
const person = require("./person.js");
const besonderes = require("./besonderes.js");

// ---- Positions ----

const GESICHT = [7]; // big: the tile with the face
const ERSATZ = { regen: "#3A4A6B", nacht: "#1E2458", tag: "#8DB9E6" };
// Rough positions in the middle, as long as orte.json says nothing about a scene. augen = [x0, y0, x1, y1] in the field, no effect ever covers it, mund = where crumbs and droplets come out.
// dampf = above the cup: center x, y, size
const NOT = {
    augen: { gross: { alle: [380, 196, 500, 304] }, klein: { alle: [44, 40, 100, 74] } },
    mund: { gross: { alle: [440, 296] }, klein: { alle: [72, 76] } },
    dampf: { gross: [440, 392, 116], klein: [72, 106, 26] },
};
// Kind of scene: regen, nacht or tag
const artVon = (szene) => (/regen$/.test(szene) ? "regen" : /nacht$/.test(szene) ? "nacht" : "tag");

// Big: if a figure would touch the face, it goes to the next free button beside it
function nebenan([x0, y0, x1, y1], x, y, g) {
    const r = g / 2;
    const frei = (mx) => mx + r <= x0 || mx - r >= x1;
    if (y + r <= y0 || y - r >= y1 || frei(x)) return [x, y, g];
    const s = [72, 256, 440, 624, 808].filter(frei).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0];
    return [s ?? x, y, g];
}
// One drop of sweat on each side of the face, not in the gap between the buttons
function tropfenGross([x0, y0, x1, y1]) {
    const aufTaste = (x, hin) => {
        const s = Math.floor(x / 184);
        const r = x - 184 * s;
        return r > 126 ? 184 * s + (hin < 0 ? 126 : 202) : Math.max(x, 184 * s + 18);
    };
    return [[aufTaste(x0 - 26, -1), Math.max(40, (y0 + y1) / 2 - 50), 32], [aufTaste(x1 + 26, 1), Math.max(40, y0 - 20), 34]].filter(([x]) => x > 0 && x < 880);
}

function rechnen({ orte, fest }, szene, gross) {
    const art = artVon(szene);
    const groesse = gross ? "gross" : "klein";
    const o = orte?.[szene]?.[groesse];
    const ersatz = fest ?? NOT;
    const holen = (was) => ersatz[was][groesse][art] ?? ersatz[was][groesse].alle;
    const [x, y, g] = ersatz.dampf[groesse];
    const ding = (name) => (istPunkt(o?.dinge?.[name]) ? o.dinge[name] : null);
    const dampf = ding("dampf");
    const p = { art, gross, dampf: dampf ? [dampf[0], dampf[1], g] : [x, y, g], hand: ding("hand_winkt"), kacheln: Array.isArray(o?.gesicht_kacheln) ? o.gesicht_kacheln : GESICHT };
    if (["auge_links", "auge_rechts", "mund"].every((k) => istPunkt(o?.[k]))) {
        p.mund = o.mund;
        p.gesicht = person.gesichtUm(o);
        p.sperre = p.gesicht;
        if (!gross) p.besonderes = person.fuerBesonderes(p.gesicht);
    } else {
        p.mund = holen("mund");
        p.sperre = holen("augen");
        // Eyes and mouth together, fog and wind steer clear of them
        const [x0, y0, x1, y1] = p.sperre;
        p.gesicht = [Math.min(x0, p.mund[0]), y0, Math.max(x1, p.mund[0]), Math.max(y1, p.mund[1] + (gross ? 14 : 5))];
    }
    // Moves a figure away from the face
    p.rein = (x, y, g) => (!gross ? person.ausweichen(p.sperre, x, y, g) : fest ? [x, y, g] : nebenan(p.sperre, x, y, g));
    if (gross) p.tropfen = fest ? [[308, 204, 32], [574, 70, 34]] : tropfenGross(p.sperre);
    return p;
}

const KONFETTI = ["#FF8FB4", "#8FE3B0", "#FFE08A", "#B79CFF", "#8AD4FF"];
const FUNKEN = ["#FFD9A0", "#C9B3FF", "#8FF0D0", "#FFA9C4", "#FFEE9C"];
const FLACKERN = ["#5FA8FF", "#A98BFF", "#FF9FB8", "#7FE6C4"];

// ---- Effects ----

// In front of her and her hair, the rain only moves on every second frame, and it stays away from the face completely
const VOR_IHR = [6, 8, 10, 11, 12, 13, 14];

// Twinkling stars: only a few at a time, then only their tiles change
function sterne(n, gross, p, farbe, schein) {
    const plaetze = gross ? [[40, 100], [238, 44], [612, 118], [840, 40], [100, 236], [776, 292], [276, 126], [670, 30]] : [[14, 40], [40, 12], [108, 14], [130, 52], [18, 84]];
    const schritt = Math.floor(n / 2);
    return plaetze.flatMap(([x, y], i) => {
        const g = [0.5, 1, 0.6, 0, 0, 0, 0, 0][(schritt + i * 3) % 8];
        const [mx, my, groesse] = p.rein(x, y, gross ? 46 : 20);
        return g ? [figur(mx, my, groesse * g, f.stern(farbe, schein))] : [];
    });
}

// Something small slowly rises at the edges: hearts, sparks, will-o'-the-wisps. stueck(i, schritt) gives the shape, groesse is for the big view.
// A bit every 500 ms, together with the base image, then hardly anything is sent more often
function schweben(n, gross, p, stueck, groesse = 40) {
    const schritt = Math.floor(n / 2);
    const bahnen = gross
        ? [[46, 0], [826, 0.55], [104, 0.5], [770, 0.1]].map(([x, ab], i) => ({ x, ab, g: groesse * [1, 0.85, 0.6, 0.7][i], schwung: 10 }))
        : [-1, 1].flatMap((seite) => { const s = person.randspalte(p.sperre, seite, { abstand: 13, g: groesse * 0.42, schwung: 2, mindestens: 8 }); return s ? [{ ...s, ab: seite < 0 ? 0 : 0.5 }] : []; });
    const [hoch, runde] = gross ? [512, 30] : [144, 20];
    return bahnen.flatMap(({ x, ab, g, schwung }, i) => {
        const weit = (schritt / runde + ab) % 1;
        // Fades in at the bottom and out at the top
        const d = Math.min(1, weit * 6, (1 - weit) * 4);
        return d < 0.15 ? [] : [figur(x + schwung * Math.sin(schritt * 0.5 + i * 2), hoch * (0.94 - 0.9 * weit), g, stueck(i, schritt), 0, d)];
    });
}

function schmetterlinge(n, gross, p) {
    const schlag = [1, 0.7, 0.35, 0.7][n % 4];
    const flug = (x, y, rx, ry, runde, ab, g) => {
        const w = ((n + ab) * 2 * Math.PI) / runde;
        const weit = g + 2 * Math.max(rx, ry);
        const [mx, my, platz] = p.rein(x, y, weit); // the whole flight path stays away from the face
        const k = platz / weit;
        return figur(mx + rx * k * Math.sin(w), my + ry * k * Math.sin(2 * w), g * Math.sqrt(k), f.schmetterling(schlag), 20 * Math.cos(w));
    };
    if (gross) return [flug(76, 164, 40, 110, 56, 0, 72), ...(n % 160 < 80 ? [flug(800, 150, 36, 96, 40, 12, 60)] : [])];
    return n % 80 < 40 ? [flug(20, 24, 10, 12, 40, 0, 26)] : [];
}

// The sun is at the top left, its rays shimmer slowly
function sonnenschein(n, gross, p) {
    const [x, y, g, lang] = gross ? [34, 26, 150, Math.min(330, p.sperre[0] - 35)] : [10, 8, ...person.sonnenmass(p.sperre, -1)];
    return [strahlen(x, y, lang, Math.floor(n / 4) % 2), figur(x, y, g, f.sonne())];
}

function noten(n, gross, p) {
    const farben = ["#FFE59A", "#FFB8DA", "#A8E6FF", "#CDBBFF"];
    const spalten = gross
        ? [74, 262, 622, 806].map((x) => ({ x, g: 72, schwung: 12 }))
        : [-1, 1].map((seite) => person.randspalte(p.sperre, seite, { abstand: 19, g: 28, schwung: 4, mindestens: 15 }));
    const [hoch, start] = gross ? [36, 430] : [11, 128];
    return spalten.flatMap((s, i) => {
        if (!s) return [];
        const weit = (n + i * 5) % 12;
        const rand = Math.min(weit, 11 - weit);
        return [figur(s.x + s.schwung * Math.sin(weit), start - weit * hoch, s.g, i % 2 ? f.noten(farben[i]) : f.note(farben[i]), 12 * Math.sin(weit * 0.9), rand ? 1 : 0.5)];
    });
}

function herzen(n, gross, p) {
    const hebt = Math.floor(n / 2) % 2;
    const plaetze = gross ? [[256, 74, 86], [630, 66, 76], [66, 250, 70], [812, 246, 84], [88, 84, 46], [776, 78, 50]] : [[22, 30, 32], [123, 24, 28], [128, 62, 17]];
    return plaetze.map(([x, y, g], i) => {
        const [mx, my, groesse] = p.rein(x, y, g);
        return figur(mx, my - ((hebt + i) % 2) * (gross ? 12 : 5), groesse, f.herz(i % 2 ? "#FF9CC0" : "#FF6F9C"), i % 2 ? 10 : -10);
    });
}

function konfetti(n, gross) {
    const [breit, hoch, anzahl] = gross ? [880, 512, 34] : [144, 144, 14];
    return Array.from({ length: anzahl }, (_, i) => {
        const farbe = KONFETTI[i % 5];
        const y = ((i * 233 + n * (hoch / 14)) % (hoch + 40)) - 20;
        const s = [f.streifen, f.punkt, f.schlange][i % 3](farbe);
        return figur(((i * 0.618 + 0.09) % 1) * breit, y, (gross ? [30, 17, 34] : [13, 8, 15])[i % 3], s, (i * 67 + n * 40) % 360);
    });
}

function feuerwerk(n, gross, p) {
    const plaetze = gross ? [[72, 74, 136], [256, 62, 112], [624, 70, 128], [808, 96, 138], [68, 262, 110], [812, 270, 112]] : [[24, 28, 46], [120, 24, 44], [72, 11, 24]];
    return plaetze.flatMap(([x, y, g], i) => {
        const stufe = (n + i * 5) % 12;
        return stufe < 4 ? [figur(...p.rein(x, y, g), f.funken(FUNKEN[i % 5], stufe))] : [];
    });
}

function schlafen(n, gross, p) {
    const plaetze = gross ? [[580, 122, 34], [650, 72, 54], [790, 58, 80]] : [[102, 38, 15], [115, 25, 20], [130, 12, 25]];
    return plaetze.slice(0, Math.floor(n / 4) % 4).map((ort) => figur(...p.rein(...ort), f.zett(), 8));
}

function schweiss(n, gross, p) {
    const faellt = Math.floor(n / 2) % 4;
    const plaetze = gross ? p.tropfen : p.besonderes ? person.tropfenstellen(p.gesicht) : [[33, 42, 15], [112, 38, 17]];
    return plaetze.map(([x, y, g], i) => figur(x, y + ((faellt + i * 2) % 4) * (gross ? 22 : 8), g, f.tropfen()));
}

function code(n, gross, p) {
    const schritt = Math.floor(n / 2);
    if (gross) return [figur(72, 254, 136, f.code(schritt)), figur(808, 254, 136, f.code(schritt + 4))];
    return [figur(...p.rein(25, 24, 48), f.code(schritt))];
}

// Droplets when sneezing, crumbs when nibbling
function spritzer(weit, gross, [x, y], farbe, g) {
    return [15, 40, 65, 90, 115, 140, 165].map((grad, i) => {
        const w = (grad * Math.PI) / 180;
        const abstand = ((gross ? 48 : 10) + weit * (gross ? 34 : 9)) * (i % 2 ? 1 : 0.7);
        return figur(x + abstand * Math.cos(w), y + abstand * Math.sin(w) * 0.8, g * (i % 2 ? 0.7 : 1), f.punkt(farbe));
    });
}

function besuch(n, gross, { bild, farben, dauer }, seit, unten) {
    // Small, the visitor always fits below the mouth, otherwise he would be hidden in front of the face. 9 dots, because he hops
    const p = gross ? 14 : Math.max(3, Math.min(5, Math.floor((143 - unten) / 9)));
    const [breit, hoch] = gross ? [880, 512] : [144, 144];
    const x = Math.round(breit - (seit / dauer) * (breit + 8 * p));
    const y = hoch - 8 * p - (n % 2 ? p : 0);
    const fluegel = punkte(x + (Math.floor(n / 2) % 2 ? -p : 0), y + 2 * p, p, ["f", "f", "f"], { f: "#9775FA" });
    return [punkte(x, y, p, bild, farben), fluegel];
}

// What flies around her during the day. In the everyday picture it is butterflies, in separate winter and fall pictures that does not fit
function laub(n, gross, p) {
    const schritt = Math.floor(n / 2);
    const [hoch, tempo] = gross ? [368, 23] : [168, 12];
    const spalten = gross
        ? [70, 262, 620, 808].map((x) => ({ x, g: 40, schwung: 34 }))
        : [-1, 1].map((seite) => person.randspalte(p.sperre, seite, { abstand: 14, g: 20, schwung: 3, mindestens: 12 }));
    return spalten.flatMap((s, i) => {
        if (!s) return [];
        const y = (schritt * tempo + i * hoch * 0.37) % hoch;
        const schwingt = Math.sin(schritt * 0.7 + i * 2);
        return [figur(s.x + s.schwung * schwingt, y - s.g / 2, s.g, f.blatt(["#E8622C", "#F2A23A", "#D23B2E"][i % 3]), 35 * schwingt + i * 40)];
    });
}

// Streaks behind a sliding pet, across the lower part
function sausen(n, gross, p, farbe) {
    const stellen = gross ? [[72, 440, 110], [256, 300, 84], [624, 440, 110], [808, 300, 96]] : [[20, 122, 34], [124, 104, 30]];
    return stellen.map(([x, y, g], i) => figur(...p.rein(x + (((n + i) % 3) - 1) * (gross ? 14 : 5), y, g), f.sausen(farbe)));
}

// Speech bubble when Claude is waiting. If the waving hand is there, it goes to the other side, and if the face almost fills the small button, below it
function sprechblase(n, gross, p, beweglich) {
    const hoch = Math.floor(n / 2) % 2;
    if (gross) {
        const ort = (x) => p.rein(x, 74 - hoch * 6, 136);
        const rechts = ort(624);
        const imWeg = beweglich && p.hand && p.hand[1] < 200 && Math.abs(p.hand[0] - rechts[0]) < 130;
        return imWeg ? figur(...ort(256), gespiegelt(f.blase())) : figur(...rechts, f.blase());
    }
    const links = beweglich && p.hand && p.hand[0] > 72 && p.hand[1] < 90;
    const ort = p.rein(links ? 28 : 116, 28 - hoch * 2, 50);
    const blase = links ? gespiegelt(f.blase()) : f.blase();
    return beweglich && ort[2] < 26 ? figur(links ? 27 : 117, Math.min(116, p.mund[1] + 52) - hoch * 2, 44, blase) : figur(...ort, blase);
}

function effekteWaehlen(fig, { n, los, lage, was, gross, szene, teile, freund, p }) {
    const { ruft, jubelt, tippt, froh, kitzelt, schlaeft, spass, bei, muede, himmel } = was;
    const beweglich = !fig.fest;
    const halb = Math.floor(n / 2);
    const { mund, dampf, gesicht } = p;
    const zeit = wetterbild.zeit(los, lage);
    const mit = [];

    // Light over the whole picture. It only changes together with the base image, then it costs nothing extra.
    if (ruft) mit.push(schleier("#FF7414", halb % 2 ? 0.42 : 0.1));
    else if (los.video) mit.push(schleier(FLACKERN[Math.floor(n / 4) % 4], 0.2));
    else if (los.heiss) mit.push(schleier("#FF5A1F", 0.17));
    if (los.wolken && !ruft) mit.push(wetterbild.wolkenlicht());

    // Sky. Fog always stays, the wind only blows while nothing more important is going on
    if (los.gewitter && !ruft) mit.push(...wetterbild.gewitter(n, gross, (gross ? [[250, 84, 150], [636, 80, 140], [76, 92, 150], [806, 90, 150]] : [[24, 26, 44], [122, 24, 42]]).map((ort) => p.rein(...ort)), !himmel || lage.silvester));
    if (los.nebel) mit.push(...wetterbild.nebel(n, gross, gesicht, !himmel));
    if (los.wind && himmel && !kitzelt) mit.push(...wetterbild.wind(n, gross, gesicht, zeit));
    if (himmel && lage.silvester) mit.push(...feuerwerk(n, gross, p));
    if (los.regen) mit.push(...wetterbild.regen(n, gross, !himmel || lage.silvester, p.kacheln, VOR_IHR));
    else if (los.schnee) mit.push(...wetterbild.schnee(n, gross));
    else if (los.sommer && !lage.nacht) mit.push(...(los.wolken ? [] : sonnenschein(n, gross, p)));
    else if (himmel && !lage.silvester) {
        const ruhig = !froh && !kitzelt && !tippt && !los.wind && !["schmetterling", "rutschen", "eigen"].includes(spass);
        if (fig.umgebung) mit.push(...(ruhig ? fig.umgebung({ n, gross, p, szene, lage }) : []));
        else if (lage.nacht) mit.push(...(los.wolken || los.nebel ? [] : sterne(n, gross, p)));
        else if (ruhig) mit.push(...(/^herbst/.test(szene) ? laub : /^winter/.test(szene) ? sterne : schmetterlinge)(n, gross, p));
    }

    if (jubelt) mit.push(...konfetti(n, gross));
    if (los.heiss) mit.push(...schweiss(n, gross, p));
    if (tippt) mit.push(...code(n, gross, p));
    if (los.musik) mit.push(...noten(n, gross, p));
    if (teile.includes("tasse")) {
        const ort = gross && !beweglich ? dampf : person.dampfstelle(p.sperre, dampf, dampf[2]);
        if (ort) mit.push(figur(...ort, f.dampf(halb % 2)));
    }
    if (muede) mit.push(gross ? figur(...p.rein(624, 250, 118), f.batterie(halb % 2)) : figur(...p.rein(schlaeft ? 26 : 119, 22, 42), f.batterie(halb % 2)));
    if (spass === "niesen" && bei >= 6 && bei < 10) mit.push(...spritzer(bei - 6, gross, mund, "#D3EEFF", gross ? 24 : 8));
    if (spass === "keks" && bei >= 5 && bei < 14 && halb % 2) mit.push(...spritzer(bei % 2, gross, mund, fig.kruemel ?? "#C98A4B", gross ? 11 : 4));
    if (spass === "rutschen") mit.push(...sausen(n, gross, p, fig.spur ?? "#C3E4F5"));
    if (spass === "eigen" && fig.eigen?.male) mit.push(...fig.eigen.male({ n, bei, gross, p }));
    const blase = ruft ? sprechblase(n, gross, p, beweglich) : null;
    // The red dot goes into the corner without the speech bubble
    if (los.aufnahme && halb % 2) mit.push(gross ? figur(blase?.x > 750 ? 44 : 836, 44, 54, f.aufnahme()) : figur(...p.rein(blase?.x > 72 ? 17 : 127, 17, 24), f.aufnahme()));
    if (froh && !kitzelt) mit.push(...herzen(n, gross, p));
    if (blase) mit.push(blase);
    if (schlaeft) mit.push(...schlafen(n, gross, p));
    const seit = lage.jetzt - los.besuch;
    if (seit >= 0 && seit < freund.dauer) mit.push(...besuch(n, gross, freund, seit, p.sperre[3]));
    mit.push(...besonderes.gemalt({ n, gross, lage, ruhig: himmel && !kitzelt, werkzeug: { figuren: f, figur, punkte }, plaetze: p.besonderes }));
    return mit;
}

// ---- Together ----

// A painted pet cannot slide, it hops and streaks whoosh behind it
const RUTSCHT = { bewegung: "jubel", zu: true };

// Downloaded image packs are stored outside the plugin, otherwise they would be gone after an update. auswahl.json (zeichnung.js) is next to them. Can be changed in tests
const AUSSEN =
    process.env.STREAMDECK_TIERE ||
    (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA, "StreamDeck-Claude", "tiere") : path.join(os.homedir(), ".local/share/streamdeck-claude/tiere"));
// Folder with the images of a character: first the one inside the plugin, if that has none, the one outside. STREAMDECK_<ORDNER> comes before everything
function ordnerVon(ordner) {
    const daheim = path.join(__dirname, "tiere", ordner);
    const eigener = process.env[`STREAMDECK_${ordner.toUpperCase()}`];
    return eigener || [daheim, path.join(AUSSEN, ordner)].find((o) => wetterbild.vorhandene(o).size) || daheim;
}

function maler(fig) {
    const ORDNER = ordnerVon(fig.ordner); // changed in tests
    const szenen = wetterbild.vorhandene(ORDNER);
    const ersatz = { ...ERSATZ, ...fig.ersatz };
    const angaben = { fest: fig.fest, orte: orteLesen(ORDNER) };
    const plaetze = new Map(); // "<scene> <big>" -> calculated positions
    const platz = (szene, gross) => {
        const name = `${szene} ${gross}`;
        if (!plaetze.has(name)) plaetze.set(name, rechnen(angaben, szene, gross));
        return plaetze.get(name);
    };

    function schicht({ n, los, lage, was, gross, besuch: freund, szene, weich }) {
        const kopfTeile = was.zeigtStumm && (los.taub || los.stumm);
        const spiel = was.spass === "rutschen" ? RUTSCHT : was.spass === "eigen" ? fig.eigen?.spielt?.(was.bei) : undefined;
        let bewegt = spiel?.bewegung ?? person.bewegung({ was, los, kopfTeile });
        const groesse = gross ? "gross" : "klein";
        let bilder = paket(ORDNER, `${szene}-${bewegt}-${groesse}`);
        if (!bilder && bewegt !== "ruhe") {
            bewegt = "ruhe";
            bilder = paket(ORDNER, `${szene}-ruhe-${groesse}`);
        }
        // Calm movements only change the image every 500 ms
        const nr = bewegt === "ruhe" || bewegt === "schlaf" ? Math.floor(n / 2) : n;
        // The umbrella is see-through and lies on top of hat and headphones
        const teile = person.teileWaehlen({ n, los, lage, was, bilder, obenauf: los.regen ? ["schirm"] : [], spiel });
        const p = platz(szene, gross);
        const effekte = effekteWaehlen(fig, { n, los, lage, was, gross, szene, teile, freund, p });
        return { kacheln: schichten({ gross, paket: bilder, nr, teile: weich(teile), effekte, augen: p.sperre, ersatz: ersatz[p.art] }), ansicht: groesse };
    }
    const szene = (los, lage) => wetterbild.waehlen(szenen, los, lage, fig.grundszene ? fig.grundszene(los, lage) : wetterbild.naechste(szenen, los, lage));
    const schichtenVon = { name: fig.name, schicht, szene };

    return {
        name: fig.name,
        gemalt: true,
        da: szenen.size > 0, // without images she is skipped when cycling through
        // Little surprises, duration in frames (four per second). With statt, the names of the other pets also work in the tests.
        streiche: fig.streiche ?? { keks: 20, niesen: 14, schmetterling: 28 },
        statt: fig.statt ?? { fisch: "keks", rutschen: "schmetterling", eigen: "schmetterling" },
        eigen: fig.eigen,
        male: (alles) => uebergang.male(schichtenVon, alles),
    };
}

// For the six pets: if there are painted images for one (ordnerVon), the pixel pet becomes a painted one, with the settings from its malen field. Otherwise it stays as it is.
// This is checked once on loading, so restart the Stream Deck app after adding new images.
function gemalteFassung(ordner, tier) {
    if (!tier.malen || !wetterbild.vorhandene(ordnerVon(ordner)).size) return tier;
    return Object.assign(tier, maler({
        name: tier.name, ordner, spur: tier.spur,
        streiche: { rutschen: 12, keks: 20, niesen: 14, schmetterling: 28 },
        statt: { fisch: "keks", ...(tier.malen.eigen ? {} : { eigen: "schmetterling" }) },
        ...tier.malen,
    }));
}

const bausteine = { sterne, schmetterlinge, laub, schweben, spritzer };

module.exports = { maler, gemalteFassung, bausteine, ordnerVon, AUSSEN };
