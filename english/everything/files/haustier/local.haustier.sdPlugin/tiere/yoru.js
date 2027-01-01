// Yoru, the second painted character: an adult woman with black hair and cat ears, lying down.
// Built like the other painted characters (maler.js), but she draws herself, because her face can be anywhere and she has a second pose. The finished images are in tiere/yoru, one pack per scene, movement and view (see gemalt.js). This file decides which parts
// lie on top when and which effects are added. What is going on comes from wasLos() in zeichnung.js.
//
// Base scenes: "regen" when it rains (she lies indoors at the window), otherwise "sterne" at night and on New Year's Eve, otherwise "fenster" in the snow and from December to February,
// "wiese" from March to August, "herbst" from September to November. If there are more precise images for the season (winter_nacht, herbst_regen ...), they come first, see jahreszeit.js.
// "fenster" also stays alongside the new winter images: if it snows it is always "winter", otherwise "fenster" on even days and "winter" on odd days.
// What she does and wears is in person.js for all characters. uebergang.js does the soft transitions between scenes, views and things.
// View: "klein" for the single button, "gross" across all 15. Big also has "nah", only her face: when petting and tickling, and now and then when nothing is going on.
//
// Second pose: lying down, her head rests on her hand and arm, so she cannot hold anything. If she does something (popcorn, cup, book, waving ...), she props herself up on both elbows and has her hands free.
// The images for it are called <szene>_auf-<ruhe|tanz|jubel>-<gross|klein>.json, their positions are in orte.json under <szene>_auf. Season, light and drinnen (indoors) come from the scene itself.
// At the laptop, while being tickled, asleep and in the close-up she stays lying down. Same if the images or the thing in them do not exist.
//
// The face is somewhere else in each scene. So no position is fixed here, everything is calculated from tiere/yoru/orte.json (built with entwurf-yoru\...\orte.py, not part of this repository).
// Rain and snow are layers in the packs (regenfall, schneefall), behind her at the window or in the sky. They stay visible in every situation, except briefly when petting and tickling (nah).
const path = require("node:path");
const { paket, orteLesen, istPunkt, figuren: f, figur, strahlen, punkte, schleier, gespiegelt, schichten } = require("../gemalt.js");
const wetterbild = require("../jahreszeit.js");
const uebergang = require("../uebergang.js");
const person = require("../person.js");
const besonderes = require("../besonderes.js");
const { ordnerVon } = require("../maler.js");

const DAHEIM = path.join(__dirname, "yoru");
const ORDNER = ordnerVon("yoru"); // next to this file, outside the plugin or changed in tests
const SZENEN = wetterbild.vorhandene(ORDNER);
const AUFGESTUETZT = wetterbild.aufgestuetzte(ORDNER);

// Behind it, when an image is missing
const ERSATZ = { regen: "#2A2F4A", sterne: "#1B2348", fenster: "#7E97AC", wiese: "#B9C9EC", herbst: "#8FA6B2" };

const KONFETTI = ["#FF8FB4", "#8FE3B0", "#FFE08A", "#B79CFF", "#8AD4FF"];
const FUNKEN = ["#FFD9A0", "#C9B3FF", "#8FF0D0", "#FFA9C4", "#FFEE9C"];
const FLACKERN = ["#5FA8FF", "#A98BFF", "#FF9FB8", "#7FE6C4"];
const LAUB = ["#E8622C", "#F2A23A", "#D23B2E"];

// Out of every 40 s she shows a close-up for 8 s when nothing is going on
const NAH_RUNDE_S = 40;
const NAH_AB_S = 32;

// ---- Scene ----

const JE_ZEIT = { fruehling: "wiese", sommer: "wiese", herbst: "herbst", winter: "fenster" };
const grundszene = (los, lage) => (los.regen ? "regen" : wetterbild.dunkel(lage) ? "sterne" : JE_ZEIT[wetterbild.zeit(los, lage)]);
const kalendertag = (lage) => lage.kalendertag || new Date(lage.jetzt).getDate();
function szeneWaehlen(los, lage) {
    const szene = wetterbild.waehlen(SZENEN, los, lage, grundszene(los, lage));
    return szene === "winter" && !los.schnee && kalendertag(lage) % 2 === 0 ? "fenster" : szene;
}
// Here she lies indoors or under a roof. orte.json may override it with drinnen: true or false
const DRINNEN = new Set(["regen", "fenster", "winter", "winter_nacht", "fruehling_regen", "sommer_regen", "herbst_regen", "winter_regen"]);
// The same base scene, only from the name, for color and positions of a new scene that orte.json says nothing about
const verwandt = (szene) => (ERSATZ[szene] ? szene : /regen$/.test(szene) ? "regen" : /_nacht$/.test(szene) ? "sterne" : JE_ZEIT[szene] ?? "fenster");

// ---- Positions ----

// In case orte.json is missing or something in it is broken: roughly the scene "fenster"
const NOTPLATZ = {
    gross: { auge_links: [212, 267], auge_rechts: [281, 212], mund: [274, 289], scheitel: [161, 80], ohr_links: [24, 170], ohr_rechts: [224, 0] },
    klein: { auge_links: [73, 116], auge_rechts: [98, 96], mund: [96, 124], scheitel: [53, 46], ohr_links: [2, 80], ohr_rechts: [77, 3] },
    nah: { auge_links: [284, 246], auge_rechts: [444, 118], mund: [428, 296], scheitel: [164, -190], ohr_links: [-156, 20], ohr_rechts: [310, -460] },
};
const orte = orteLesen(ORDNER, DAHEIM);
const zwischen = (von, z, bis) => Math.max(von, Math.min(bis, z));
const mitte = (spalte) => 184 * spalte + 72; // center of a button, same for rows

// ansicht = gross, klein or nah, propped up "gross auf" or "klein auf"
const teilen = (ansicht) => { const [sicht, auf] = ansicht.split(" "); return { sicht, auf: !!auf }; };
const plaetze = new Map(); // "<szene> <ansicht>" -> calculated positions
function platz(szene, ansicht) {
    const name = `${szene} ${ansicht}`;
    const { sicht, auf } = teilen(ansicht);
    const roh = (auf && orte?.[szene + wetterbild.AUF]?.[sicht]) || (orte?.[szene] ?? orte?.[verwandt(szene)])?.[sicht];
    if (!plaetze.has(name)) plaetze.set(name, { ...rechnen(roh, sicht), drinnen: orte?.[szene]?.drinnen ?? DRINNEN.has(szene) });
    return plaetze.get(name);
}

function rechnen(roh, ansicht) {
    const gross = ansicht !== "klein";
    const not = NOTPLATZ[ansicht];
    const o = Object.keys(not).every((k) => istPunkt(roh?.[k])) ? roh : not;
    const [l, r, mund] = [o.auge_links, o.auge_rechts, o.mund];
    const weit = Math.hypot(l[0] - r[0], l[1] - r[1]);
    const gesicht = person.gesichtUm(o); // no effect ever covers this
    const dinge = Object.fromEntries(Object.entries(roh?.dinge ?? {}).filter(([, d]) => istPunkt(d)));
    const kopf = [o.scheitel, o.ohr_links, o.ohr_rechts];
    // rein moves a figure away from the face when small, when big the positions are already right
    const p = { gross, mund, weit, gesicht, dinge, scheitel: o.scheitel, rein: (x, y, g) => (gross ? [x, y, g] : person.ausweichen(gesicht, x, y, g)) };
    if (gross) {
        // Seen from the face, the body lies towards the wider side (hin = 1 right, -1 left). There is room there.
        const spalteVon = (x) => zwischen(0, Math.floor(x / 184), 4);
        p.spalte = spalteVon((l[0] + r[0]) / 2);
        p.hin = p.spalte < 2 ? 1 : p.spalte > 2 ? -1 : (l[0] + r[0]) / 2 < 440 ? 1 : -1;
        // First column beside head and ears
        const rand = kopf.map(([x]) => spalteVon(x)).concat(p.spalte);
        p.neben = zwischen(0, p.hin > 0 ? Math.max(...rand) + 1 : Math.min(...rand) - 1, 4);
        const zeile = zwischen(0, Math.round(((l[1] + r[1]) / 2 - 72) / 184), 2);
        p.kacheln = Array.isArray(roh?.gesicht_kacheln) ? roh.gesicht_kacheln : [zeile * 5 + p.spalte];
    } else {
        // The upper corner beside the ears and the top of the head: right if there is room, otherwise the freer one. The other one takes whatever is visible at the same time
        const [links, rechts] = [0, 144].map((ecke) => Math.min(...kopf.map(([x, y]) => Math.hypot(x - ecke, y))));
        p.hin = rechts >= 50 || rechts > links ? 1 : -1;
        const ding = dinge.tasse?.[0] ?? (gesicht[0] > 144 - gesicht[2] ? 0 : 144);
        // Lower corner for the decoration: where she has nothing in her hand, unless the face is in the way there
        const passt = { 1: gesicht[2] < 112, [-1]: gesicht[0] > 32 };
        p.unten = ding > 72 ? -1 : 1;
        if (!passt[p.unten] && passt[-p.unten]) p.unten *= -1;
    }
    return p;
}
// Columns away from the head, at most up to the edge
const spalte = (o, weiter) => o.neben + o.hin * weiter;
const spalten = (o, ...weiter) => weiter.map((w) => spalte(o, w)).filter((s) => s >= 0 && s <= 4);
// Small: distance from the edge on the free side (or on the other one with seite: -1)
const amRand = (o, abstand, seite = 1) => (o.hin * seite > 0 ? 144 - abstand : abstand);

// ---- View and movement ----

function istNah({ los, lage, was, freund }) {
    // Speech bubble, hands and everything that comes by are missing here. Then the whole picture stays
    const seit = lage.jetzt - los.besuch;
    if (was.ruft || lage.auftritt || (seit >= 0 && seit < freund.dauer)) return false;
    if (was.froh || was.kitzelt) return true;
    if (los.nebel || los.wind) return false;
    // Weather and fireworks should always be visible, the close-up does not have them
    const ruhig = was.frei && !los.regen && !los.schnee && !los.sommer && !lage.silvester && !was.spass && !was.morgens && !los.weg && !los.leer && !los.kanal && !was.zeigtStumm && !lage.fest && !lage.regenbogen;
    return ruhig && Math.floor(lage.jetzt / 1000) % NAH_RUNDE_S >= NAH_AB_S;
}

const paketVon = (szene, bewegt, ansicht) => { const { sicht, auf } = teilen(ansicht); return paket(ORDNER, `${szene}${auf ? wetterbild.AUF : ""}-${bewegt}-${sicht}`); };
// Propped up there are only these movements, otherwise rest applies
const AUF_BEWEGT = new Set(["ruhe", "tanz", "jubel"]);

// What the packs of the second pose contain. Remembered, so that checking does not load one every time
const inhalt = new Map();
function hatDing(szene, bewegt, ansicht, ding) {
    for (const b of new Set([AUF_BEWEGT.has(bewegt) ? bewegt : "ruhe", "ruhe"])) {
        const name = `${szene} ${b} ${ansicht}`;
        if (!inhalt.has(name)) {
            const bilder = paketVon(szene, b, ansicht);
            if (!bilder) continue;
            inhalt.set(name, new Set(typeof bilder.grund?.[0]?.[0] === "string" ? Object.keys(bilder.lagen ?? {}) : [])); // useless without a base image
        }
        return inhalt.get(name).has(ding);
    }
    return false;
}
// What she has in her hand when propped up, "" = she is lying down. haelt = what she had just now: she keeps it briefly as long as there is nothing new to do (see uebergang.js)
function poseWaehlen({ los, lage, was, gross, besuch: freund, szene }, haelt) {
    if (!AUFGESTUETZT.has(szene) || was.kitzelt || (gross && was.froh && istNah({ los, lage, was, freund }))) return "";
    const ding = person.taetigkeit({ los, was }) || haelt;
    return ding && ding !== "laptop" && hatDing(szene, person.bewegung({ was, los }), gross ? "gross auf" : "klein auf", ding) ? ding : "";
}

// The best available pack. If one is missing, the next best: close-up only rest and tickling, then the whole picture, last rest. Propped up, only a pack that contains the thing counts, otherwise she lies down
function bilderHolen(szene, bewegt, ansicht, ding) {
    if (teilen(ansicht).auf) {
        for (const b of new Set([AUF_BEWEGT.has(bewegt) ? bewegt : "ruhe", "ruhe", ...AUF_BEWEGT])) {
            const bilder = paketVon(szene, b, ansicht);
            if (bilder?.lagen?.[ding]) return { bilder, bewegt: b, ansicht };
        }
        return bilderHolen(szene, bewegt, teilen(ansicht).sicht);
    }
    const versuche = [[bewegt, ansicht]];
    if (ansicht === "nah") versuche.splice(0, 1, ...(bewegt === "kitzel" ? [["kitzel", "nah"]] : []), ["ruhe", "nah"], [bewegt, "gross"]);
    if (bewegt !== "ruhe") versuche.push(["ruhe", ansicht === "klein" ? "klein" : "gross"]);
    for (const [b, a] of versuche) {
        const bilder = paketVon(szene, b, a);
        if (bilder) return { bilder, bewegt: b, ansicht: a };
    }
    return { bilder: null, bewegt: "ruhe", ansicht: ansicht === "klein" ? "klein" : "gross" };
}

// ---- Effects ----

// o is always the positions from platz().

// Twinkles in a few spots: only a few at a time, then only their tiles change
function funkeln(n, stellen, groesse) {
    const schritt = Math.floor(n / 2);
    return stellen.flatMap(([x, y, platz = groesse], i) => {
        const g = [0.5, 1, 0.6, 0, 0, 0, 0, 0][(schritt + i * 3) % 8];
        return g ? [figur(x, y, platz * g, f.stern())] : [];
    });
}
// Stars in the sky left and right of the head
function sterne(n, o) {
    if (!o.gross) return funkeln(n, [[amRand(o, 14), 40], [amRand(o, 36), 12], [amRand(o, 36, -1), 14], [amRand(o, 13, -1), 48]].map(([x, y]) => o.rein(x, y, 20)), 20);
    const [davor, daneben] = [mitte(o.spalte - o.hin), mitte(o.neben)];
    return funkeln(n, [[davor - 46, 26], [daneben - 44, 100], [davor + 46, 30], [daneben + 8, 34], [davor - 40, 226]], 44);
}
// Winter at the window: a little glitter in the sunlight
const glitzern = (n, o) =>
    o.gross
        ? funkeln(n, spalten(o, 0, 1, 2).flatMap((s, i) => [[mitte(s) + 40 - i * 34, 96 - i * 20], ...(i === 1 ? [[mitte(s) - 30, 232]] : [])]), 30)
        : funkeln(n, [[amRand(o, 14), 34], [amRand(o, 32, -1), 13], [amRand(o, 12, -1), 46]].map(([x, y]) => o.rein(x, y, 15)), 15);

function schmetterlinge(n, o) {
    const schlag = [1, 0.7, 0.35, 0.7][n % 4];
    const flug = (x, y, rx, ry, runde, ab, g) => {
        const w = ((n + ab) * 2 * Math.PI) / runde;
        const weit = g + 2 * Math.max(rx, ry);
        const [mx, my, platz] = o.rein(x, y, weit); // the whole flight path stays away from the face
        const k = platz / weit;
        return figur(mx + rx * k * Math.sin(w), my + ry * k * Math.sin(2 * w), g * Math.sqrt(k), f.schmetterling(schlag), 20 * Math.cos(w));
    };
    if (!o.gross) return n % 80 < 40 ? [flug(amRand(o, 20), 28, 8, 10, 40, 0, 26)] : [];
    const weitWeg = mitte(zwischen(0, spalte(o, 2), 4));
    return [flug(weitWeg, 130, 40, 76, 56, 0, 68), ...(n % 160 < 80 ? [flug(mitte(zwischen(0, o.spalte - o.hin, 4)), 150, 34, 90, 40, 12, 58)] : [])];
}

// Fall: leaves drift down from the sky. Big, they end in the gap above the bottom row
function laub(n, o) {
    const schritt = Math.floor(n / 2);
    const [hoch, tempo] = o.gross ? [368, 23] : [168, 12];
    const bahnen = o.gross
        ? spalten(o, 0, 1, 2).map((s) => ({ x: mitte(s), g: 40, schwung: 34 }))
        : [o.hin, -o.hin].map((seite) => person.randspalte(o.gesicht, seite, { abstand: 13, g: 20, schwung: 3, mindestens: 12 }));
    return bahnen.flatMap((b, i) => {
        if (!b) return [];
        const y = (schritt * tempo + i * hoch * 0.37) % hoch;
        const schwingt = Math.sin(schritt * 0.7 + i * 2);
        return [figur(b.x + b.schwung * schwingt, y - b.g / 2, b.g, f.blatt(LAUB[i % 3]), 35 * schwingt + i * 40)];
    });
}
// The sun is at the top on the free side, its rays shimmer slowly
function sonnenschein(n, o) {
    const [x, y, g, lang, breit] = o.gross ? [34, 26, 150, 330, 880] : [10, 8, ...person.sonnenmass(o.gesicht, o.hin), 144];
    const strahl = strahlen(x, y, lang, Math.floor(n / 4) % 2);
    if (o.hin < 0) return [strahl, figur(x, y, g, f.sonne())];
    return [{ ...strahl, x: breit - strahl.x, s: `<g transform="translate(${breit} 0) scale(-1 1)">${strahl.s}</g>` }, figur(breit - x, y, g, f.sonne())];
}

// Notes rise in the columns beside the face. Small, they get narrower if there is little room beside it, or only start above it if there is more there
function noten(n, o) {
    const farben = ["#FFE59A", "#FFB8DA", "#A8E6FF", "#CDBBFF"];
    const [x0, y0, x1] = o.gesicht;
    const bahnen = o.gross
        ? [0, 1, 2, 3, 4].filter((s) => s !== o.spalte).map((s) => ({ x: mitte(s), g: 72, schwung: 12, start: 430 }))
        : [-1, 1].map((seite) => {
              const x = seite < 0 ? 19 : 125;
              const schmal = y0 < 60 ? person.randspalte(o.gesicht, seite, { abstand: 19, g: 28, schwung: 4, mindestens: 15 }) : null;
              return schmal ? { ...schmal, start: 128 } : { x, g: 28, schwung: 4, start: x + 18 > x0 && x - 18 < x1 ? y0 - 14 : 128 };
          });
    return bahnen.map(({ x, g, schwung, start }, i) => {
        const weit = (n + i * 5) % 12;
        const rand = Math.min(weit, 11 - weit);
        return figur(x + schwung * Math.sin(weit), start - (weit * start) / 12, g, i % 2 ? f.noten(farben[i]) : f.note(farben[i]), 12 * Math.sin(weit * 0.9), rand ? 1 : 0.5);
    });
}
// Hearts at the edge, never on the buttons with eyes and mouth. At the bottom they sit higher, because of the media symbols there
function herzen(n, o) {
    const hebt = Math.floor(n / 2) % 2;
    const stellen = o.gross
        ? [[0, 80], [4, 86], [9, 66], [5, 70], [14, 52], [10, 48]].filter(([k]) => !o.kacheln.includes(k)).map(([k, g]) => [mitte(k % 5), mitte(Math.floor(k / 5)) - (k > 9 ? 30 : 0), g])
        : [[amRand(o, 22), 30, 32], [amRand(o, 20, -1), 24, 27], [amRand(o, 14, -1), 58, 17]].map((ort) => o.rein(...ort));
    return stellen.map(([x, y, g], i) => figur(x, y - ((hebt + i) % 2) * (o.gross ? 12 : 5), g, f.herz(i % 2 ? "#FF9CC0" : "#FF6F9C"), i % 2 ? 10 : -10));
}

function konfetti(n, o) {
    const [breit, hoch, anzahl] = o.gross ? [880, 512, 34] : [144, 144, 14];
    return Array.from({ length: anzahl }, (_, i) => {
        const y = ((i * 233 + n * (hoch / 14)) % (hoch + 40)) - 20;
        const s = [f.streifen, f.punkt, f.schlange][i % 3](KONFETTI[i % 5]);
        return figur(((i * 0.618 + 0.09) % 1) * breit, y, (o.gross ? [30, 17, 34] : [13, 8, 15])[i % 3], s, (i * 67 + n * 40) % 360);
    });
}

// Outdoors on both sides of the head, indoors only at the window
function feuerwerk(n, o, drinnen) {
    const davor = o.spalte - (o.hin ?? 0);
    const stellen = !o.gross
        ? [[amRand(o, 24), 27, 46], [amRand(o, 22, -1), 24, 42]]
        : drinnen
          ? spalten(o, 0, 1, 2).map((s, i) => [mitte(s), 66 + (i % 2) * 12, [120, 134, 112][i]])
          : [[mitte(davor), 74, 134], [mitte(o.neben), 68, 128], [mitte(davor), 250, 108]];
    return stellen.flatMap(([x, y, g], i) => {
        const stufe = (n + i * 5) % 12;
        return stufe < 4 ? [figur(...o.rein(x, y, g), f.funken(FUNKEN[i % 5], stufe))] : [];
    });
}

// Zzz rise from the head to the free side and grow on the way
function schlafen(n, o) {
    const stellen = o.gross
        ? [[mitte(o.spalte + o.hin) - o.hin * 34, 214, 36], [mitte(o.neben) + o.hin * 20, 92, 54], [mitte(zwischen(0, spalte(o, 1), 4)), 58, 78]]
        : [[amRand(o, 44), 34, 14], [amRand(o, 30), 24, 19], [amRand(o, 14), 13, 25]];
    return stellen.slice(0, Math.floor(n / 4) % 4).map((ort) => figur(...o.rein(...ort), f.zett(), 8));
}

// One drop at the hairline, one beside the face
function schweiss(n, o, hand) {
    const faellt = Math.floor(n / 2) % 4;
    const s = hand || -o.hin; // propped up she holds the fan beside her face, then it drips on the other side
    const stellen = o.gross
        ? [[mitte(o.spalte) + o.hin * 44, 38, 34], [mitte(o.spalte - s) + s * 50, 206, 32]].filter(([x]) => x > 0 && x < 880)
        : person.tropfenstellen(o.gesicht).filter(([x]) => !hand || (x - o.mund[0]) * hand < 0);
    return stellen.map(([x, y, g], i) => figur(x, y + ((faellt + i * 2) % 4) * (o.gross ? 21 : 8), g, f.tropfen()));
}

function code(n, o) {
    const schritt = Math.floor(n / 2);
    if (o.gross) return spalten(o, 0, 1).map((s, i) => figur(mitte(s), 70, 132, f.code(schritt + i * 4)));
    return [figur(...o.rein(amRand(o, 25), 24, 48), f.code(schritt))];
}

// Droplets when sneezing, crumbs when nibbling
function spritzer(weit, o, farbe, g) {
    return [-12, 14, 40, 65, 90, 115, 140, 166, 192].map((grad, i) => {
        const w = (grad * Math.PI) / 180;
        const abstand = ((o.gross ? 48 : 10) + weit * (o.gross ? 34 : 9)) * (i % 2 ? 1 : 0.7);
        return figur(o.mund[0] + abstand * Math.cos(w), o.mund[1] + abstand * Math.sin(w) * 0.8, g * (i % 2 ? 0.7 : 1), f.punkt(farbe));
    });
}

const boden = (o) => (o.gross ? 512 : person.boden(o.gesicht));
function besuch(n, o, { bild, farben, dauer }, seit) {
    const p = o.gross ? 14 : 5;
    const x = Math.round((o.gross ? 880 : 144) - (seit / dauer) * ((o.gross ? 880 : 144) + 8 * p));
    const y = boden(o) - 8 * p - (n % 2 ? p : 0);
    const fluegel = punkte(x + (Math.floor(n / 2) % 2 ? -p : 0), y + 2 * p, p, ["f", "f", "f"], { f: "#9775FA" });
    return [punkte(x, y, p, bild, farben), fluegel];
}

// Where decorations and appearances from besonderes.js may go, so that nothing covers the face
function plaetzeFuerBesonderes(o) {
    if (o.gross) return { boden: 512, spalten: [0, 1, 2, 3, 4].filter((s) => s !== o.spalte).map((s, i) => mitte(s) + (i % 2 ? 26 : -26)), ecken: [[32, 478, 54], [848, 478, 54]], regenbogen: spalten(o, 1, 2) };
    const ecken = [[17, 125, 30], [127, 125, 30]];
    return { ...person.fuerBesonderes(o.gesicht), spalten: [15, 129], ecken: o.unten > 0 ? ecken : ecken.reverse() };
}

// Indoors the weather is only visible at the window: in the top row beside the head. Small has just one tile, there it means: only above her
const amFenster = (o) => (o.gross ? spalten(o, 0, 1, 2) : [0]);

function effekteWaehlen({ n, los, lage, was, nah, o, teile, auf, freund, bilder }) {
    const { ruft, jubelt, tippt, froh, kitzelt, schlaeft, spass, bei, muede, himmel } = was;
    const { gross } = o;
    const halb = Math.floor(n / 2);
    const mit = [];

    // Light over the whole picture. It only changes together with the base image, then it costs nothing extra.
    if (ruft) mit.push(schleier("#FF7414", halb % 2 ? 0.42 : 0.1));
    else if (los.video) mit.push(schleier(FLACKERN[Math.floor(n / 4) % 4], 0.2));
    else if (los.heiss) mit.push(schleier("#FF5A1F", 0.17));
    if (los.wolken && !ruft) mit.push(wetterbild.wolkenlicht());

    const aufnahme = los.aufnahme && halb % 2;
    if (nah) {
        if (froh && !kitzelt) mit.push(...herzen(n, o));
        if (aufnahme) mit.push(figur(o.hin > 0 ? 836 : 44, 44, 54, f.aufnahme()));
        return mit;
    }

    // Sky. Rain and snow themselves are already in the images, only new outdoor scenes may lack them.
    // Fog always stays, the wind only blows while nothing more important is going on
    const zeit = wetterbild.zeit(los, lage);
    const nur = o.drinnen ? amFenster(o) : undefined;
    if (los.gewitter && !ruft) mit.push(...wetterbild.gewitter(n, gross, gross ? spalten(o, 0, 1, 2).map((s) => [mitte(s) + 16, 74, 140]) : [o.rein(amRand(o, 20), 25, 42)], !himmel || lage.silvester));
    if (los.nebel) mit.push(...wetterbild.nebel(n, gross, o.gesicht, !himmel, nur));
    if (los.wind && himmel && !kitzelt) mit.push(...wetterbild.wind(n, gross, o.gesicht, zeit, nur));
    if (!gross) {
        // Small, there is hardly any room for the sky beside her head, so something also falls in front of her
        if (los.regen || los.schnee) mit.push(...wetterbild.davor(n, o.gesicht, { schnee: !los.regen }));
    } else if (los.regen && bilder && !bilder.lagen?.regenfall) {
        const weg = o.drinnen ? Array.from({ length: 15 }, (_, i) => i).filter((i) => !nur.includes(i)) : o.kacheln; // indoors only at the window
        mit.push(...wetterbild.regen(n, gross, true, weg));
    } else if (los.schnee && !los.regen && bilder && !bilder.lagen?.schneefall) mit.push(...wetterbild.schnee(n, gross).map((e) => ({ ...e, nur })));
    if (himmel && lage.silvester) mit.push(...feuerwerk(n, o, o.drinnen));
    if (!los.regen && !los.schnee) {
        if (los.sommer && !lage.nacht) mit.push(...(los.wolken ? [] : sonnenschein(n, o)));
        else if (himmel && !lage.silvester) {
            if (lage.nacht) mit.push(...(los.wolken || los.nebel ? [] : sterne(n, o)));
            else if (!froh && !kitzelt && !tippt && !los.wind && spass !== "schmetterling") mit.push(...{ fruehling: schmetterlinge, sommer: schmetterlinge, herbst: laub, winter: glitzern }[zeit](n, o));
        }
    }

    if (jubelt) mit.push(...konfetti(n, o));
    // Propped up: on which side of the face the raised hand is, 1 right, -1 left, 0 none
    const gehoben = auf && teile.find((x) => GEHOBEN.has(x));
    const hand = gehoben && o.dinge[gehoben] ? Math.sign(o.dinge[gehoben][0] - o.mund[0]) : 0;
    if (los.heiss) mit.push(...schweiss(n, o, hand));
    if (tippt) mit.push(...code(n, o));
    if (los.musik) mit.push(...noten(n, o));
    if (teile.includes("tasse") && o.dinge.dampf) {
        const [x, y] = o.dinge.dampf;
        const ort = gross && !auf ? [x, y, 116] : person.dampfstelle(o.gesicht, [x, y], gross ? 116 : 28);
        // Propped up there is little room between chin and cup. If the steam is almost entirely in the gap between the buttons, only two dots would be left, then better none
        const zuSehen = (von, bis) => [0, 184, 368].reduce((s, z) => s + Math.max(0, Math.min(bis, z + 144) - Math.max(von, z)), 0);
        if (ort && (!gross || !auf || zuSehen(ort[1] - ort[2] / 2, ort[1] + ort[2] / 2) > 34)) mit.push(figur(...ort, f.dampf(halb % 2)));
    }
    if (muede) mit.push(gross ? figur(mitte(o.spalte + o.hin), 250, 118, f.batterie(halb % 2)) : figur(...o.rein(amRand(o, 25, schlaeft ? -1 : 1), 22, 42), f.batterie(halb % 2)));
    if (spass === "niesen" && bei >= 6 && bei < 10) mit.push(...spritzer(bei - 6, o, "#D3EEFF", gross ? 24 : 8));
    if (spass === "keks" && bei >= 5 && bei < 14 && halb % 2) mit.push(...spritzer(bei % 2, o, "#C98A4B", gross ? 11 : 4));
    // The red dot goes into the corner with neither speech bubble nor lines of code
    if (aufnahme) mit.push(gross ? figur(o.spalte === 0 || o.hin < 0 ? 836 : 44, 44, 54, f.aufnahme()) : figur(...o.rein(amRand(o, 17, -1), 17, 24), f.aufnahme()));
    if (froh && !kitzelt) mit.push(...herzen(n, o));
    if (ruft) {
        // The tip of the speech bubble points to the head
        const drueben = !gross && hand === o.hin ? -1 : 1; // small, otherwise above the fingers
        const blase = o.hin * drueben > 0 ? f.blase() : gespiegelt(f.blase());
        const hoch = (halb % 2) * 2, oben = gross ? null : o.rein(amRand(o, 27, drueben), 28 - hoch, 48); // if the face fills the button, only a dot would be left beside it: then below it
        mit.push(gross ? figur(mitte(o.neben), 74 - hoch * 3, 136, blase) : figur(...(oben[2] >= 26 ? oben : [amRand(o, 26, drueben), Math.min(116, o.mund[1] + 52) - hoch, 44]), blase));
    }
    if (schlaeft) mit.push(...schlafen(n, o));
    const seit = lage.jetzt - los.besuch;
    if (seit >= 0 && seit < freund.dauer) mit.push(...besuch(n, o, freund, seit));
    mit.push(...besonderes.gemalt({ n, gross, lage, ruhig: himmel && !kitzelt, werkzeug: { figuren: f, figur, punkte }, plaetze: plaetzeFuerBesonderes(o) }));
    return mit;
}

// ---- Together ----

// Propped up she raises her hand beside her head: it is visible in front of headphones and microphone, but stays below the scarf
const GEHOBEN = new Set(["hand_winkt", "hand_peace", "faecher"]);
const HOERER = new Set(["schuetzer", "headset", "headset_mikro", "kopfhoerer"]);
function handNachVorne(teile) {
    const hand = teile.find((x) => GEHOBEN.has(x));
    if (!hand) return teile;
    const hoerer = teile.filter((x) => HOERER.has(x));
    const rest = teile.filter((x) => x !== hand && !HOERER.has(x));
    const i = rest.findIndex((x) => ["schal", "sonnenbrille", "pflaster", "partyhut", "weihnachtsmuetze"].includes(x));
    return rest.toSpliced(i < 0 ? rest.length : i, 0, ...hoerer, hand);
}

// ansicht given: during transitions, otherwise ding (from poseWaehlen, see uebergang.js) and istNah decide
function schicht({ n, los, lage, was, gross, besuch: freund, szene, ansicht: gewollt, ding, weich }) {
    const kopfTeile = was.zeigtStumm && (los.taub || los.stumm);
    const wunsch = gewollt ?? (ding ? (gross ? "gross auf" : "klein auf") : !gross ? "klein" : istNah({ los, lage, was, freund }) ? "nah" : "gross");
    const { bilder, bewegt, ansicht } = bilderHolen(szene, person.bewegung({ was, los, kopfTeile }), wunsch, ding);
    // Calm movements only change the image every 500 ms
    const nr = bewegt === "ruhe" || bewegt === "schlaf" ? Math.floor(n / 2) : n;
    const o = platz(szene, ansicht);
    // The weather is at the very back, outside
    const hinten = los.regen ? ["regenfall"] : los.schnee ? ["schneefall"] : [];
    let teile = person.teileWaehlen({ n, los, lage, was, bilder, hinten });
    let tut = teile; // what belongs to her activity, like the steam, ends with it
    if (teilen(ansicht).auf) {
        const jetzt = person.taetigkeit({ los, was });
        if (jetzt !== ding) {
            tut = teile.filter((x) => x !== jetzt);
            teile = tut.toSpliced(hinten.length, 0, ding);
        }
        teile = handNachVorne(teile);
    }
    const effekte = effekteWaehlen({ n, los, lage, was, nah: ansicht === "nah", o, auf: teilen(ansicht).auf, teile: tut, freund, bilder });
    return { kacheln: schichten({ gross, paket: bilder, nr, teile: weich(teile, ansicht), effekte, augen: o.gesicht, ersatz: ERSATZ[verwandt(szene)] }), ansicht };
}
const SCHICHTEN = { name: "Yoru", schicht, szene: szeneWaehlen, pose: poseWaehlen };

module.exports = {
    name: "Yoru",
    gemalt: true,
    da: SZENEN.size > 0, // without images she is skipped when cycling through
    // Little surprises, duration in frames (four per second). With statt, the names of the other pets also work in the tests.
    streiche: { keks: 20, niesen: 14, schmetterling: 28 },
    statt: { fisch: "keks", rutschen: "schmetterling", eigen: "schmetterling" },
    male: (alles) => uebergang.male(SCHICHTEN, alles),
};
