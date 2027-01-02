// Jahreszeit und Wetter für alle gemalten Figuren und Tiere: welche Szene gilt und was das Wetter über alle Tasten zeichnet.
//
// Szene: Zuerst kommt der genaueste Wunsch, fehlt sie, der nächste, zuletzt die Grundszene (Miu und Yoru) oder die nächstbeste vorhandene (naechste, alle anderen).
//   <zeit>             tagsüber                 zeit = fruehling (März bis Mai), sommer (Juni bis August), herbst (September bis November), winter
//   <zeit>_regen       es regnet oder gewittert
//   <zeit>_nacht       nachts und an Silvester
//   <zeit>_nachtregen  beides, sonst <zeit>_regen
// Schneit es, gilt immer winter, auch im April.
// <szene>_auf ist keine eigene Szene, sondern dieselbe Szene in der zweiten Pose (aufgestützt, siehe aufgestuetzte und tiere/yoru.js). Sie wird hier nie gewählt.
// Eine Szene ist da, wenn <szene>-ruhe-klein.json und <szene>-ruhe-gross.json im Ordner liegen. Nachgesehen wird einmal beim Laden, nach neuen Bildern also das Plugin neu starten.
const fs = require("node:fs");
const { figuren: f, figur, strich, schleier } = require("./gemalt.js");

const ZEITEN = ["winter", "fruehling", "sommer", "herbst"];
// Monat 12, 1, 2 = Winter, danach je drei
const zeitImMonat = (monat) => ZEITEN[Math.floor((monat % 12) / 3)];
const monatVon = (lage) => lage.monat || new Date(lage.jetzt).getMonth() + 1;
const zeit = (los, lage) => (los.schnee ? "winter" : zeitImMonat(monatVon(lage)));
const dunkel = (lage) => !!(lage.nacht || lage.silvester);

function wuensche(los, lage) {
    const z = zeit(los, lage);
    if (los.regen) return [...(dunkel(lage) ? [`${z}_nachtregen`] : []), `${z}_regen`];
    return [dunkel(lage) ? `${z}_nacht` : z];
}

const AUF = "_auf"; // so enden die Namen der zweiten Pose
function namen(ordner) {
    let dateien = [];
    try {
        dateien = fs.readdirSync(ordner);
    } catch {}
    const da = new Set(dateien);
    return dateien.flatMap((d) => /^(\w+)-ruhe-klein\.json$/.exec(d)?.[1] ?? []).filter((s) => da.has(`${s}-ruhe-gross.json`));
}
// Namen aller Szenen, deren Bilder da sind
const vorhandene = (ordner) => new Set(namen(ordner).filter((s) => !s.endsWith(AUF)));
// Die Szenen, zu denen es auch Bilder der zweiten Pose gibt
const aufgestuetzte = (ordner) => new Set(namen(ordner).filter((s) => s.endsWith(AUF)).map((s) => s.slice(0, -AUF.length)));
const waehlen = (szenen, los, lage, grundszene) => wuensche(los, lage).find((s) => szenen.has(s)) ?? grundszene;

// Für Figuren ohne Grundszenen: Fehlt die gewünschte Szene, eine andere derselben Jahreszeit, sonst dieselbe Lage in einer anderen, sonst irgendeine vorhandene. "" = es gibt gar keine
function naechste(szenen, los, lage) {
    const z = zeit(los, lage);
    const enden = los.regen ? (dunkel(lage) ? ["_nachtregen", "_regen", "_nacht", ""] : ["_regen", "", "_nachtregen", "_nacht"]) : dunkel(lage) ? ["_nacht", "_nachtregen", "", "_regen"] : ["", "_regen", "_nacht", "_nachtregen"];
    const namen = [...enden.map((e) => z + e), ...enden.flatMap((e) => ZEITEN.map((x) => x + e))];
    return namen.find((s) => szenen.has(s)) ?? [...szenen][0] ?? "";
}

// ---- Wetter. gesicht = [x0, y0, x1, y1] im Feld, dort bleibt alles weg. nur = Kacheln, falls es bloß am Fenster zu sehen sein soll ----

// Regen fällt in vier Bildern einmal durch, danach ist alles wieder wie vorher. Den Kacheln mit dem Gesicht (frei) bleibt er fern.
// In den Kacheln in langsam fällt er nur in jedem zweiten Bild weiter, dort wird sonst nichts öfter neu gesendet. Ist viel los (sparsam), gilt das für alle Tasten.
function regen(n, gross, sparsam, frei = [], langsam = []) {
    if (!gross) return [[10, 0], [28, 70], [44, 120], [101, 35], [116, 100], [134, 60]].map(([x, ab]) => strich(x, ((ab + n * 42) % 168) - 22, 20, 1.8, 0.6));
    const alle = [];
    for (let i = 0; i < 15; i++) {
        if (frei.includes(i)) continue;
        const schritt = sparsam || langsam.includes(i) ? n - (n % 2) : n;
        for (const [x, ab, lang, dicke, d] of [[26, 10, 44, 2.6, 0.55], [74, 118, 34, 2, 0.4], [120, 66, 48, 3, 0.6]]) {
            const y = ((ab + i * 53 + schritt * 49) % 196) - 50;
            // Oben und unten an der Kachel endet der Strich in der Lücke, die Nachbarkachel berührt er nie
            alle.push(strich(184 * (i % 5) + ((x + i * 31) % 130) + 10, 184 * Math.floor(i / 5) + Math.max(-18, y), Math.min(lang, y + 50 > 18 ? lang : 26), dicke, d));
        }
    }
    return alle;
}

function schnee(n, gross) {
    const schritt = Math.floor(n / 2);
    const [breit, hoch, anzahl] = gross ? [880, 512, 26] : [144, 144, 9];
    return Array.from({ length: anzahl }, (_, i) => {
        const y = ((i * 197 + schritt * (hoch / 16)) % (hoch + 32)) - 16;
        return figur(((i * 0.618) % 1) * breit + ((schritt + i) % 4 < 2 ? 0 : gross ? 8 : 3), y, (gross ? [16, 24, 11] : [8, 11, 6])[i % 3], f.flocke());
    });
}

// Klein füllt Yorus Kopf fast das ganze Bild, das Wetter hinter ihr sieht man kaum. Deshalb fallen vor ihr ein paar feine Striche oder Flocken: links und rechts vom Gesicht und kurz darüber.
// Alle 500 ms ein Stück, zusammen mit dem Grundbild, dann wird nichts öfter gesendet
function davor(n, [x0, y0, x1], { schnee: flocken }) {
    const schritt = Math.floor(n / 2);
    const rand = [7, 19, 31, 113, 125, 137].filter((x) => x < x0 - 6 || x > x1 + 6);
    const seiten = rand.map((x, i) => {
        const y = (i * 67 + schritt * (flocken ? 13 : 58)) % 170;
        if (!flocken) return strich(x, y - 22, [20, 15, 18][i % 3], 1.7, [0.8, 0.6, 0.7][i % 3]);
        return figur(x + (schritt + i) % 2 * 2 - 1, y - 12, [9, 6, 11][i % 3], f.flocke());
    });
    // Über ihr enden sie, bevor das Gesicht anfängt
    const oben = [50, 72, 94].flatMap((x, i) => {
        const g = flocken ? [7, 10, 6][i] : 15;
        const weit = y0 - g - 5;
        if (weit < 4) return [];
        const y = (i * 0.4 * weit + schritt * (flocken ? 7 : weit * 0.62)) % weit;
        return [flocken ? figur(x, y + g / 2, g, f.flocke()) : strich(x, y, g, 1.5, 0.6)];
    });
    return [...seiten, ...oben];
}

// Gewitter: selten hellt es sanft auf und klingt wieder ab, nie ein Flackern. Alle 11 s einmal, je Runde etwas früher oder später, dazwischen immer mindestens 7,5 s.
const BLITZ_RUNDE = 44;
const BLITZ = [0.1, 0.1, 0.26, 0.26, 0.14, 0.14, 0.05, 0.05];
function blitzStaerke(n) {
    const runde = Math.floor(n / BLITZ_RUNDE);
    return BLITZ[(n % BLITZ_RUNDE) - 4 - 2 * ((runde * 5 + 3) % 8)] ?? 0;
}
// stellen = [[x, y, Größe], ...], dort steht reihum der Blitz. Groß leuchtet der Himmel oben stärker als der Boden. sparsam = nur oben, das spart Daten
function gewitter(n, gross, stellen, sparsam = false) {
    const hell = blitzStaerke(n);
    if (!hell) return [];
    const licht = !gross
        ? [schleier("#DCE4FF", hell)]
        : [1, 0.7, 0.4].slice(0, sparsam ? 1 : 3).map((anteil, zeile) => ({ ...schleier("#DCE4FF", Math.round(hell * anteil * 100) / 100), nur: [0, 1, 2, 3, 4].map((s) => zeile * 5 + s) }));
    const [x, y, g] = stellen[Math.floor(n / BLITZ_RUNDE) % stellen.length];
    return [...licht, ...(hell > 0.2 ? [figur(x, y, g, f.blitz(), x > (gross ? 440 : 72) ? 8 : -8)] : [])];
}

// Nebelschwaden ziehen langsam über und unter dem Gesicht vorbei, alle 500 ms ein Stück, zusammen mit dem Grundbild. sparsam = gröber gezeichnet, wenn viel los ist
function nebel(n, gross, gesicht, sparsam, nur) {
    const [breit, hoch] = gross ? [880, 512] : [144, 144];
    const schritt = Math.floor(n / 2);
    const bahnen = [[0, gesicht[1]], [gesicht[3], hoch]].slice(0, nur ? 1 : 2);
    const mit = nur ? [{ ...schleier("#DDE5EE", 0.22), nur }] : [schleier("#DDE5EE", 0.13)];
    for (const [b, [oben, unten]] of bahnen.entries()) {
        const dick = Math.min((unten - oben) * 0.42, gross ? 78 : 26);
        if (dick < (gross ? 30 : 9)) continue;
        for (let i = 0; i < 3; i++) {
            const rx = (gross ? 210 : 52) * (1 + (i % 2) * 0.35);
            const runde = breit + 2 * rx;
            const x = ((i * runde) / 3 + b * runde * 0.17 + schritt * (gross ? 9 : 2.2) * (b ? 1 : 1.3)) % runde;
            const [mx, my, ry] = [b ? breit + rx - x : x - rx, b ? hoch - dick * (0.7 + (i % 2) * 0.35) : dick * (0.8 + (i % 2) * 0.35), dick * (1 - (i % 2) * 0.2)].map((z) => Math.round(z * 10) / 10);
            const stufen = sparsam ? [1, 0.86, 0.7, 0.5] : [1, 0.94, 0.88, 0.82, 0.75, 0.68, 0.61, 0.53, 0.44, 0.33];
            const s = `<g fill="#F3F7FB" fill-opacity="${0.5 / stufen.length}">${stufen.map((k) => `<ellipse cx="${mx}" cy="${my}" rx="${Math.round(rx * k)}" ry="${Math.round(ry * k * 10) / 10}"/>`).join("")}</g>`;
            mit.push({ x: mx, y: my, rx, ry, s, nur });
        }
    }
    return mit;
}

// Wind: treibt über und unter dem Gesicht vorbei, was die Jahreszeit hergibt
const TREIBGUT = {
    fruehling: [() => f.bluete("#FFB3CF"), () => f.bluete("#FFD3E2"), () => f.bluete("#FF9CC0")],
    sommer: [() => f.halm("#7CC46A"), () => f.bluete("#FFE08A"), () => f.halm("#A5D86B")],
    herbst: [() => f.blatt("#E8622C"), () => f.blatt("#F2A23A"), () => f.blatt("#D23B2E")],
    winter: [f.staub, f.staub, f.staub],
};
function wind(n, gross, gesicht, z, nur) {
    const [breit, hoch] = gross ? [880, 470] : [144, 140];
    const [oben, unten] = [gesicht[1], hoch - gesicht[3]];
    // [über oder unter dem Gesicht, Höhe dort, Vorsprung, Punkte je Bild, Größe]
    const stuecke = gross
        ? [[0, 0.3, 0, 62, 38], [1, 0.62, 0.45, 54, 44], [0, 0.66, 0.6, 50, 30], [1, 0.3, 0.05, 58, 32], [0, 0.45, 0.33, 56, 34]]
        : [[0, 0.35, 0, 15, 17], [1, 0.6, 0.5, 13, 18], [0, 0.6, 0.55, 12, 14]];
    return stuecke.flatMap(([b, h, ab, tempo, g], i) => {
        const platz = b ? unten : oben;
        const groesse = z === "winter" ? g * 1.5 : g;
        if ((b && nur) || platz < groesse * 1.3) return [];
        const schwung = Math.min(gross ? 26 : 7, (platz - groesse) / 2);
        const y = zwischen(groesse / 2 + schwung, platz * h, platz - groesse / 2 - schwung) + schwung * Math.sin(n * 0.55 + i * 2);
        const runde = breit + 2 * groesse;
        const x = ((ab * runde + n * tempo) % runde) - groesse;
        return [{ ...figur(x, b ? gesicht[3] + y : y, groesse, TREIBGUT[z][i % 3](), z === "winter" ? 0 : i * 70 + n * 28), nur }];
    });
}
const zwischen = (von, z, bis) => Math.max(von, Math.min(bis, z));

// Bedeckter Himmel nimmt dem Licht etwas Farbe
const wolkenlicht = () => schleier("#566074", 0.17);

module.exports = { ZEITEN, zeit, zeitImMonat, dunkel, wuensche, vorhandene, aufgestuetzte, AUF, waehlen, naechste, regen, schnee, davor, gewitter, blitzStaerke, nebel, wind, wolkenlicht, TREIBGUT };
