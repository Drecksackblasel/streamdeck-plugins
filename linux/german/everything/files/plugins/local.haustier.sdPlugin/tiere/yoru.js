// Yoru, die zweite gemalte Figur: eine erwachsene Frau mit schwarzen Haaren und Katzenohren, liegend.
// Aufgebaut wie die anderen gemalten Figuren (maler.js), zeichnet sich aber selbst, weil ihr Gesicht überall liegen kann und sie eine zweite Pose hat. Die Bilder liegen fertig in tiere/yoru, je Szene, Bewegung und Ansicht ein Paket (siehe gemalt.js). Hier steht, welche Teile wann
// darüberliegen und welche Effekte dazukommen. Was gerade los ist, kommt aus wasLos() in zeichnung.js.
//
// Grundszenen: bei Regen "regen" (sie liegt drinnen am Fenster), sonst nachts und an Silvester "sterne", sonst bei Schnee und von Dezember bis Februar "fenster",
// März bis August "wiese", September bis November "herbst". Liegen genauere Bilder für die Jahreszeit da (winter_nacht, herbst_regen ...), gehen die vor, siehe jahreszeit.js.
// "fenster" bleibt auch neben den neuen Winterbildern: Schneit es, kommt immer "winter", sonst an geraden Tagen "fenster", an ungeraden "winter".
// Was sie tut und trägt, steht für alle Figuren in person.js. Die weichen Wechsel zwischen Szenen, Ansichten und Dingen macht uebergang.js.
// Ansicht: "klein" für die eine Taste, "gross" über alle 15. Groß gibt es dazu "nah", nur ihr Gesicht: beim Streicheln und Kitzeln, und ab und zu, wenn nichts los ist.
//
// Zweite Pose: Liegend ruht ihr Kopf auf Hand und Arm, da kann sie nichts halten. Tut sie etwas (Popcorn, Tasse, Buch, Winken ...), stützt sie sich auf beide Ellbogen und hat die Hände frei.
// Die Bilder dafür heißen <szene>_auf-<ruhe|tanz|jubel>-<gross|klein>.json, ihre Plätze stehen in orte.json unter <szene>_auf. Jahreszeit, Licht und drinnen gelten von der Szene selbst.
// Am Laptop, beim Kitzeln, im Schlaf und ganz nah bleibt sie liegen. Ebenso, wenn es die Bilder oder das Ding darin nicht gibt.
//
// Das Gesicht liegt je Szene woanders. Deshalb steht hier kein Platz fest, alles wird aus tiere/yoru/orte.json gerechnet (gebaut mit entwurf-yoru\...\orte.py).
// Regen und Schnee sind Lagen in den Paketen (regenfall, schneefall), hinter ihr am Fenster oder am Himmel. Sie bleiben in jeder Lage zu sehen, nur kurz beim Streicheln und Kitzeln (nah) nicht.
const path = require("node:path");
const { paket, orteLesen, istPunkt, figuren: f, figur, strahlen, punkte, schleier, gespiegelt, schichten } = require("../gemalt.js");
const wetterbild = require("../jahreszeit.js");
const uebergang = require("../uebergang.js");
const person = require("../person.js");
const besonderes = require("../besonderes.js");
const { ordnerVon } = require("../maler.js");

const DAHEIM = path.join(__dirname, "yoru");
const ORDNER = ordnerVon("yoru"); // hier, außerhalb des Plugins oder im Test umgestellt
const SZENEN = wetterbild.vorhandene(ORDNER);
const AUFGESTUETZT = wetterbild.aufgestuetzte(ORDNER);

// Dahinter, wenn ein Bild fehlt
const ERSATZ = { regen: "#2A2F4A", sterne: "#1B2348", fenster: "#7E97AC", wiese: "#B9C9EC", herbst: "#8FA6B2" };

const KONFETTI = ["#FF8FB4", "#8FE3B0", "#FFE08A", "#B79CFF", "#8AD4FF"];
const FUNKEN = ["#FFD9A0", "#C9B3FF", "#8FF0D0", "#FFA9C4", "#FFEE9C"];
const FLACKERN = ["#5FA8FF", "#A98BFF", "#FF9FB8", "#7FE6C4"];
const LAUB = ["#E8622C", "#F2A23A", "#D23B2E"];

// Von 40 s zeigt sie sich 8 s lang ganz nah, wenn nichts los ist
const NAH_RUNDE_S = 40;
const NAH_AB_S = 32;

// ---- Szene ----

const JE_ZEIT = { fruehling: "wiese", sommer: "wiese", herbst: "herbst", winter: "fenster" };
const grundszene = (los, lage) => (los.regen ? "regen" : wetterbild.dunkel(lage) ? "sterne" : JE_ZEIT[wetterbild.zeit(los, lage)]);
const kalendertag = (lage) => lage.kalendertag || new Date(lage.jetzt).getDate();
function szeneWaehlen(los, lage) {
    const szene = wetterbild.waehlen(SZENEN, los, lage, grundszene(los, lage));
    return szene === "winter" && !los.schnee && kalendertag(lage) % 2 === 0 ? "fenster" : szene;
}
// Hier liegt sie drinnen oder unter einem Dach. orte.json darf es mit drinnen: true oder false anders sagen
const DRINNEN = new Set(["regen", "fenster", "winter", "winter_nacht", "fruehling_regen", "sommer_regen", "herbst_regen", "winter_regen"]);
// Dieselbe Grundszene nur aus dem Namen, für Farbe und Plätze einer neuen Szene, zu der orte.json nichts sagt
const verwandt = (szene) => (ERSATZ[szene] ? szene : /regen$/.test(szene) ? "regen" : /_nacht$/.test(szene) ? "sterne" : JE_ZEIT[szene] ?? "fenster");

// ---- Plätze ----

// Falls orte.json fehlt oder etwas darin kaputt ist: ungefähr die Szene "fenster"
const NOTPLATZ = {
    gross: { auge_links: [212, 267], auge_rechts: [281, 212], mund: [274, 289], scheitel: [161, 80], ohr_links: [24, 170], ohr_rechts: [224, 0] },
    klein: { auge_links: [73, 116], auge_rechts: [98, 96], mund: [96, 124], scheitel: [53, 46], ohr_links: [2, 80], ohr_rechts: [77, 3] },
    nah: { auge_links: [284, 246], auge_rechts: [444, 118], mund: [428, 296], scheitel: [164, -190], ohr_links: [-156, 20], ohr_rechts: [310, -460] },
};
const orte = orteLesen(ORDNER, DAHEIM);
const zwischen = (von, z, bis) => Math.max(von, Math.min(bis, z));
const mitte = (spalte) => 184 * spalte + 72; // Mitte einer Taste, ebenso für Zeilen

// ansicht = gross, klein oder nah, aufgestützt "gross auf" oder "klein auf"
const teilen = (ansicht) => { const [sicht, auf] = ansicht.split(" "); return { sicht, auf: !!auf }; };
const plaetze = new Map(); // "<szene> <ansicht>" -> gerechnete Plätze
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
    const gesicht = person.gesichtUm(o); // darüber kommt nie ein Effekt
    const dinge = Object.fromEntries(Object.entries(roh?.dinge ?? {}).filter(([, d]) => istPunkt(d)));
    const kopf = [o.scheitel, o.ohr_links, o.ohr_rechts];
    // rein rückt eine Figur klein vom Gesicht weg, groß stimmen die Plätze schon
    const p = { gross, mund, weit, gesicht, dinge, scheitel: o.scheitel, rein: (x, y, g) => (gross ? [x, y, g] : person.ausweichen(gesicht, x, y, g)) };
    if (gross) {
        // Der Körper liegt vom Gesicht aus zur weiteren Seite hin (hin = 1 rechts, -1 links). Dort ist Platz.
        const spalteVon = (x) => zwischen(0, Math.floor(x / 184), 4);
        p.spalte = spalteVon((l[0] + r[0]) / 2);
        p.hin = p.spalte < 2 ? 1 : p.spalte > 2 ? -1 : (l[0] + r[0]) / 2 < 440 ? 1 : -1;
        // Erste Spalte neben Kopf und Ohren
        const rand = kopf.map(([x]) => spalteVon(x)).concat(p.spalte);
        p.neben = zwischen(0, p.hin > 0 ? Math.max(...rand) + 1 : Math.min(...rand) - 1, 4);
        const zeile = zwischen(0, Math.round(((l[1] + r[1]) / 2 - 72) / 184), 2);
        p.kacheln = Array.isArray(roh?.gesicht_kacheln) ? roh.gesicht_kacheln : [zeile * 5 + p.spalte];
    } else {
        // Die obere Ecke neben Ohren und Scheitel: rechts, wenn dort Platz ist, sonst die freiere. In die andere kommt, was gleichzeitig zu sehen ist
        const [links, rechts] = [0, 144].map((ecke) => Math.min(...kopf.map(([x, y]) => Math.hypot(x - ecke, y))));
        p.hin = rechts >= 50 || rechts > links ? 1 : -1;
        const ding = dinge.tasse?.[0] ?? (gesicht[0] > 144 - gesicht[2] ? 0 : 144);
        // Untere Ecke für den Schmuck: wo sie nichts in der Hand hat, außer dort ist das Gesicht im Weg
        const passt = { 1: gesicht[2] < 112, [-1]: gesicht[0] > 32 };
        p.unten = ding > 72 ? -1 : 1;
        if (!passt[p.unten] && passt[-p.unten]) p.unten *= -1;
    }
    return p;
}
// Spalten vom Kopf weg, höchstens bis zum Rand
const spalte = (o, weiter) => o.neben + o.hin * weiter;
const spalten = (o, ...weiter) => weiter.map((w) => spalte(o, w)).filter((s) => s >= 0 && s <= 4);
// Klein: Abstand vom Rand auf der freien Seite (oder mit seite = -1 auf der anderen)
const amRand = (o, abstand, seite = 1) => (o.hin * seite > 0 ? 144 - abstand : abstand);

// ---- Ansicht und Bewegung ----

function istNah({ los, lage, was, freund }) {
    // Hier fehlen Sprechblase, Hände und alles, was vorbeikommt. Dann bleibt das ganze Bild
    const seit = lage.jetzt - los.besuch;
    if (was.ruft || lage.auftritt || (seit >= 0 && seit < freund.dauer)) return false;
    if (was.froh || was.kitzelt) return true;
    if (los.nebel || los.wind) return false;
    // Wetter und Feuerwerk sollen immer zu sehen sein, nah fehlen sie
    const ruhig = was.frei && !los.regen && !los.schnee && !los.sommer && !lage.silvester && !was.spass && !was.morgens && !los.weg && !los.leer && !los.kanal && !was.zeigtStumm && !lage.fest && !lage.regenbogen;
    return ruhig && Math.floor(lage.jetzt / 1000) % NAH_RUNDE_S >= NAH_AB_S;
}

const paketVon = (szene, bewegt, ansicht) => { const { sicht, auf } = teilen(ansicht); return paket(ORDNER, `${szene}${auf ? wetterbild.AUF : ""}-${bewegt}-${sicht}`); };
// Aufgestützt gibt es nur diese Bewegungen, sonst gilt dort Ruhe
const AUF_BEWEGT = new Set(["ruhe", "tanz", "jubel"]);

// Was die Pakete der zweiten Pose enthalten. Gemerkt, damit fürs Nachsehen nicht jedes Mal eines geladen wird
const inhalt = new Map();
function hatDing(szene, bewegt, ansicht, ding) {
    for (const b of new Set([AUF_BEWEGT.has(bewegt) ? bewegt : "ruhe", "ruhe"])) {
        const name = `${szene} ${b} ${ansicht}`;
        if (!inhalt.has(name)) {
            const bilder = paketVon(szene, b, ansicht);
            if (!bilder) continue;
            inhalt.set(name, new Set(typeof bilder.grund?.[0]?.[0] === "string" ? Object.keys(bilder.lagen ?? {}) : [])); // ohne Grundbild taugt es nichts
        }
        return inhalt.get(name).has(ding);
    }
    return false;
}
// Was sie aufgestützt in der Hand hat, "" = sie liegt. haelt = was sie eben noch hatte: Das behält sie kurz, solange nichts Neues zu tun ist (siehe uebergang.js)
function poseWaehlen({ los, lage, was, gross, besuch: freund, szene }, haelt) {
    if (!AUFGESTUETZT.has(szene) || was.kitzelt || (gross && was.froh && istNah({ los, lage, was, freund }))) return "";
    const ding = person.taetigkeit({ los, was }) || haelt;
    return ding && ding !== "laptop" && hatDing(szene, person.bewegung({ was, los }), gross ? "gross auf" : "klein auf", ding) ? ding : "";
}

// Das beste vorhandene Paket. Fehlt eines, das nächstbeste: nah nur Ruhe und Kitzeln, dann das ganze Bild, zuletzt Ruhe. Aufgestützt zählt nur ein Paket, in dem das Ding steckt, sonst liegt sie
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

// ---- Effekte ----

// o sind immer die Plätze aus platz().

// Funkelt an ein paar Stellen: immer nur wenige zugleich, dann ändern sich auch nur deren Kacheln
function funkeln(n, stellen, groesse) {
    const schritt = Math.floor(n / 2);
    return stellen.flatMap(([x, y, platz = groesse], i) => {
        const g = [0.5, 1, 0.6, 0, 0, 0, 0, 0][(schritt + i * 3) % 8];
        return g ? [figur(x, y, platz * g, f.stern())] : [];
    });
}
// Sterne am Himmel links und rechts vom Kopf
function sterne(n, o) {
    if (!o.gross) return funkeln(n, [[amRand(o, 14), 40], [amRand(o, 36), 12], [amRand(o, 36, -1), 14], [amRand(o, 13, -1), 48]].map(([x, y]) => o.rein(x, y, 20)), 20);
    const [davor, daneben] = [mitte(o.spalte - o.hin), mitte(o.neben)];
    return funkeln(n, [[davor - 46, 26], [daneben - 44, 100], [davor + 46, 30], [daneben + 8, 34], [davor - 40, 226]], 44);
}
// Winter am Fenster: ein wenig Glitzern im Sonnenlicht
const glitzern = (n, o) =>
    o.gross
        ? funkeln(n, spalten(o, 0, 1, 2).flatMap((s, i) => [[mitte(s) + 40 - i * 34, 96 - i * 20], ...(i === 1 ? [[mitte(s) - 30, 232]] : [])]), 30)
        : funkeln(n, [[amRand(o, 14), 34], [amRand(o, 32, -1), 13], [amRand(o, 12, -1), 46]].map(([x, y]) => o.rein(x, y, 15)), 15);

function schmetterlinge(n, o) {
    const schlag = [1, 0.7, 0.35, 0.7][n % 4];
    const flug = (x, y, rx, ry, runde, ab, g) => {
        const w = ((n + ab) * 2 * Math.PI) / runde;
        const weit = g + 2 * Math.max(rx, ry);
        const [mx, my, platz] = o.rein(x, y, weit); // die ganze Flugbahn bleibt vom Gesicht weg
        const k = platz / weit;
        return figur(mx + rx * k * Math.sin(w), my + ry * k * Math.sin(2 * w), g * Math.sqrt(k), f.schmetterling(schlag), 20 * Math.cos(w));
    };
    if (!o.gross) return n % 80 < 40 ? [flug(amRand(o, 20), 28, 8, 10, 40, 0, 26)] : [];
    const weitWeg = mitte(zwischen(0, spalte(o, 2), 4));
    return [flug(weitWeg, 130, 40, 76, 56, 0, 68), ...(n % 160 < 80 ? [flug(mitte(zwischen(0, o.spalte - o.hin, 4)), 150, 34, 90, 40, 12, 58)] : [])];
}

// Herbst: Blätter segeln am Himmel herunter. Groß enden sie in der Lücke über der untersten Reihe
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
// Die Sonne steht oben auf der freien Seite, ihre Strahlen flimmern langsam
function sonnenschein(n, o) {
    const [x, y, g, lang, breit] = o.gross ? [34, 26, 150, 330, 880] : [10, 8, ...person.sonnenmass(o.gesicht, o.hin), 144];
    const strahl = strahlen(x, y, lang, Math.floor(n / 4) % 2);
    if (o.hin < 0) return [strahl, figur(x, y, g, f.sonne())];
    return [{ ...strahl, x: breit - strahl.x, s: `<g transform="translate(${breit} 0) scale(-1 1)">${strahl.s}</g>` }, figur(breit - x, y, g, f.sonne())];
}

// Noten steigen in den Spalten neben dem Gesicht auf. Klein werden sie schmaler, wenn daneben wenig Platz ist, oder beginnen erst über ihm, wenn dort mehr ist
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
// Herzen am Rand, nie auf den Tasten mit Augen und Mund. Unten sitzen sie höher, dort liegen die Medienzeichen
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

// Unter freiem Himmel auf beiden Seiten vom Kopf, drinnen nur am Fenster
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

// Zzz steigen vom Kopf zur freien Seite auf und werden dabei größer
function schlafen(n, o) {
    const stellen = o.gross
        ? [[mitte(o.spalte + o.hin) - o.hin * 34, 214, 36], [mitte(o.neben) + o.hin * 20, 92, 54], [mitte(zwischen(0, spalte(o, 1), 4)), 58, 78]]
        : [[amRand(o, 44), 34, 14], [amRand(o, 30), 24, 19], [amRand(o, 14), 13, 25]];
    return stellen.slice(0, Math.floor(n / 4) % 4).map((ort) => figur(...o.rein(...ort), f.zett(), 8));
}

// Ein Tropfen am Haaransatz, einer neben dem Gesicht
function schweiss(n, o, hand) {
    const faellt = Math.floor(n / 2) % 4;
    const s = hand || -o.hin; // aufgestützt hält sie den Fächer neben das Gesicht, dann tropft es auf der anderen Seite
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

// Tröpfchen beim Niesen, Krümel beim Naschen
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

// Wohin Schmuck und Auftritte aus besonderes.js dürfen, damit nichts über dem Gesicht liegt
function plaetzeFuerBesonderes(o) {
    if (o.gross) return { boden: 512, spalten: [0, 1, 2, 3, 4].filter((s) => s !== o.spalte).map((s, i) => mitte(s) + (i % 2 ? 26 : -26)), ecken: [[32, 478, 54], [848, 478, 54]], regenbogen: spalten(o, 1, 2) };
    const ecken = [[17, 125, 30], [127, 125, 30]];
    return { ...person.fuerBesonderes(o.gesicht), spalten: [15, 129], ecken: o.unten > 0 ? ecken : ecken.reverse() };
}

// Drinnen ist das Wetter nur am Fenster zu sehen: in der oberen Reihe neben dem Kopf. Klein gibt es nur eine Kachel, dort heißt es: nur über ihr
const amFenster = (o) => (o.gross ? spalten(o, 0, 1, 2) : [0]);

function effekteWaehlen({ n, los, lage, was, nah, o, teile, auf, freund, bilder }) {
    const { ruft, jubelt, tippt, froh, kitzelt, schlaeft, spass, bei, muede, himmel } = was;
    const { gross } = o;
    const halb = Math.floor(n / 2);
    const mit = [];

    // Licht über dem ganzen Bild. Es wechselt nur zusammen mit dem Grundbild, dann kostet es nichts extra.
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

    // Himmel. Regen und Schnee selbst stecken schon in den Bildern, nur neuen Szenen im Freien fehlen sie vielleicht.
    // Nebel bleibt immer, der Wind weht nur, solange nichts Wichtigeres los ist
    const zeit = wetterbild.zeit(los, lage);
    const nur = o.drinnen ? amFenster(o) : undefined;
    if (los.gewitter && !ruft) mit.push(...wetterbild.gewitter(n, gross, gross ? spalten(o, 0, 1, 2).map((s) => [mitte(s) + 16, 74, 140]) : [o.rein(amRand(o, 20), 25, 42)], !himmel || lage.silvester));
    if (los.nebel) mit.push(...wetterbild.nebel(n, gross, o.gesicht, !himmel, nur));
    if (los.wind && himmel && !kitzelt) mit.push(...wetterbild.wind(n, gross, o.gesicht, zeit, nur));
    if (!gross) {
        // Klein ist neben ihrem Kopf kaum Platz für den Himmel, deshalb fällt auch vor ihr etwas
        if (los.regen || los.schnee) mit.push(...wetterbild.davor(n, o.gesicht, { schnee: !los.regen }));
    } else if (los.regen && bilder && !bilder.lagen?.regenfall) {
        const weg = o.drinnen ? Array.from({ length: 15 }, (_, i) => i).filter((i) => !nur.includes(i)) : o.kacheln; // drinnen nur am Fenster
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
    // Aufgestützt: auf welcher Seite vom Gesicht die gehobene Hand ist, 1 rechts, -1 links, 0 keine
    const gehoben = auf && teile.find((x) => GEHOBEN.has(x));
    const hand = gehoben && o.dinge[gehoben] ? Math.sign(o.dinge[gehoben][0] - o.mund[0]) : 0;
    if (los.heiss) mit.push(...schweiss(n, o, hand));
    if (tippt) mit.push(...code(n, o));
    if (los.musik) mit.push(...noten(n, o));
    if (teile.includes("tasse") && o.dinge.dampf) {
        const [x, y] = o.dinge.dampf;
        const ort = gross && !auf ? [x, y, 116] : person.dampfstelle(o.gesicht, [x, y], gross ? 116 : 28);
        // Aufgestützt ist zwischen Kinn und Tasse wenig Platz. Liegt der Dampf fast nur in der Lücke zwischen den Tasten, blieben zwei Punkte übrig, dann lieber keiner
        const zuSehen = (von, bis) => [0, 184, 368].reduce((s, z) => s + Math.max(0, Math.min(bis, z + 144) - Math.max(von, z)), 0);
        if (ort && (!gross || !auf || zuSehen(ort[1] - ort[2] / 2, ort[1] + ort[2] / 2) > 34)) mit.push(figur(...ort, f.dampf(halb % 2)));
    }
    if (muede) mit.push(gross ? figur(mitte(o.spalte + o.hin), 250, 118, f.batterie(halb % 2)) : figur(...o.rein(amRand(o, 25, schlaeft ? -1 : 1), 22, 42), f.batterie(halb % 2)));
    if (spass === "niesen" && bei >= 6 && bei < 10) mit.push(...spritzer(bei - 6, o, "#D3EEFF", gross ? 24 : 8));
    if (spass === "keks" && bei >= 5 && bei < 14 && halb % 2) mit.push(...spritzer(bei % 2, o, "#C98A4B", gross ? 11 : 4));
    // Der rote Punkt kommt in die Ecke, in der weder Sprechblase noch Codezeilen stehen
    if (aufnahme) mit.push(gross ? figur(o.spalte === 0 || o.hin < 0 ? 836 : 44, 44, 54, f.aufnahme()) : figur(...o.rein(amRand(o, 17, -1), 17, 24), f.aufnahme()));
    if (froh && !kitzelt) mit.push(...herzen(n, o));
    if (ruft) {
        // Die Spitze der Sprechblase zeigt zum Kopf
        const drueben = !gross && hand === o.hin ? -1 : 1; // klein sonst über den Fingern
        const blase = o.hin * drueben > 0 ? f.blase() : gespiegelt(f.blase());
        const hoch = (halb % 2) * 2, oben = gross ? null : o.rein(amRand(o, 27, drueben), 28 - hoch, 48); // füllt das Gesicht die Taste, bliebe neben ihm nur ein Punkt übrig: dann darunter
        mit.push(gross ? figur(mitte(o.neben), 74 - hoch * 3, 136, blase) : figur(...(oben[2] >= 26 ? oben : [amRand(o, 26, drueben), Math.min(116, o.mund[1] + 52) - hoch, 44]), blase));
    }
    if (schlaeft) mit.push(...schlafen(n, o));
    const seit = lage.jetzt - los.besuch;
    if (seit >= 0 && seit < freund.dauer) mit.push(...besuch(n, o, freund, seit));
    mit.push(...besonderes.gemalt({ n, gross, lage, ruhig: himmel && !kitzelt, werkzeug: { figuren: f, figur, punkte }, plaetze: plaetzeFuerBesonderes(o) }));
    return mit;
}

// ---- Zusammen ----

// Aufgestützt hebt sie die Hand neben den Kopf: Sie ist vor Kopfhörer und Mikrofon zu sehen, bleibt aber unter dem Schal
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

// ansicht vorgegeben: bei Übergängen, sonst entscheiden ding (aus poseWaehlen, siehe uebergang.js) und istNah
function schicht({ n, los, lage, was, gross, besuch: freund, szene, ansicht: gewollt, ding, weich }) {
    const kopfTeile = was.zeigtStumm && (los.taub || los.stumm);
    const wunsch = gewollt ?? (ding ? (gross ? "gross auf" : "klein auf") : !gross ? "klein" : istNah({ los, lage, was, freund }) ? "nah" : "gross");
    const { bilder, bewegt, ansicht } = bilderHolen(szene, person.bewegung({ was, los, kopfTeile }), wunsch, ding);
    // Ruhige Bewegungen wechseln nur alle 500 ms das Bild
    const nr = bewegt === "ruhe" || bewegt === "schlaf" ? Math.floor(n / 2) : n;
    const o = platz(szene, ansicht);
    // Das Wetter liegt ganz hinten, draußen
    const hinten = los.regen ? ["regenfall"] : los.schnee ? ["schneefall"] : [];
    let teile = person.teileWaehlen({ n, los, lage, was, bilder, hinten });
    let tut = teile; // was zu ihrer Tätigkeit gehört, wie der Dampf, endet mit ihr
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
    da: SZENEN.size > 0, // ohne Bilder wird sie beim Durchschalten übersprungen
    // Kleine Überraschungen, Dauer in Bildern (vier je Sekunde). Mit statt gehen in den Tests auch die Namen der anderen Tiere.
    streiche: { keks: 20, niesen: 14, schmetterling: 28 },
    statt: { fisch: "keks", rutschen: "schmetterling", eigen: "schmetterling" },
    male: (alles) => uebergang.male(SCHICHTEN, alles),
};
