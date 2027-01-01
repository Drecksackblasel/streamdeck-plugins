// Nagi, eine erwachsene Anime-Frau mit mittelblauen Haaren, zwei tiefen Zöpfen und gelbem Rucksack, gemalt. Fan-Zeichnung.
// Neben ihr sitzt ein Pinguin, der gehört zum gemalten Bild. Gezeichnet wird sie in maler.js, hier steht nur, was sie von den anderen unterscheidet.
// Die Bilder liegen in tiere/nagi, ihre Plätze in tiere/nagi/orte.json.
const { maler, bausteine } = require("../maler.js");
const { figur } = require("../gemalt.js");

// Schillernde Seifenblase, geplatzt bleiben nur ein paar Spritzer
const bogen = (d, farbe, dicke, deckkraft) => `<path fill="none" stroke="${farbe}" stroke-width="${dicke}" stroke-opacity="${deckkraft}" stroke-linecap="round" d="${d}"/>`;
const BLASE =
    '<circle cx="0" cy="0" r="43" fill="#CFF4FF" fill-opacity="0.24" stroke="#3E7FA8" stroke-opacity="0.45" stroke-width="7"/><circle cx="0" cy="0" r="43" fill="none" stroke="#F4FDFF" stroke-opacity="0.95" stroke-width="3.5"/>' +
    bogen("M-34 12A36 36 0 0 0 4 36", "#FF9BD2", 6, 0.75) + bogen("M12 34A36 36 0 0 0 35 8", "#FFE58A", 6, 0.7) + bogen("M34-12A36 36 0 0 0 14-33", "#8CF0D0", 6, 0.7) +
    bogen("M-31-14A34 34 0 0 1-14-31", "#FFFFFF", 9, 0.95) + '<circle cx="-4" cy="-33" r="4" fill="#FFFFFF" fill-opacity="0.9"/>';
const GEPLATZT = bogen("M0-24V-42M21-12L36-21M21 12L36 21M0 24V42M-21 12L-36 21M-21-12L-36-21", "#3E7FA8", 9, 0.4) + bogen("M0-24V-42M21-12L36-21M21 12L36 21M0 24V42M-21 12L-36 21M-21-12L-36-21", "#F4FDFF", 5, 0.95);

// Ist nichts los, schweben am Rand Blasen hoch und platzen oben. Groß beginnen sie erst über der untersten Reihe, dort sitzt der Pinguin
const BAHNEN = [[52, 0, 62], [828, 0.5, 70], [112, 0.62, 40], [764, 0.16, 44]]; // x, Beginn, Größe
const STUFEN = 24;
function blasen(n, gross, p) {
    if (!gross) return bausteine.schweben(n, gross, p, () => BLASE, 56);
    const schritt = Math.floor(n / 2); // zusammen mit dem Grundbild, dann wird kaum etwas öfter gesendet
    return BAHNEN.map(([x, ab, g], i) => {
        const stufe = (schritt + Math.round(ab * STUFEN)) % STUFEN;
        const weit = stufe / (STUFEN - 1);
        return figur(x + 12 * Math.sin(schritt * 0.45 + i * 2), 330 - 285 * weit, g * Math.min(1, 0.4 + weit * 4), stufe === STUFEN - 1 ? GEPLATZT : BLASE, 0, Math.min(1, 0.4 + weit * 4));
    });
}

// Alle 24 s pustet jemand einen ganzen Schwung schräg nach oben, abwechselnd von links und von rechts
const RUNDE = 96;
const AB = 48;
const SCHWUNG = [[0, 0, 1], [2, 46, 0.62], [4, -30, 0.8], [6, 24, 0.5], [7, -8, 0.68]]; // Bilder später, Abstand zur Bahn, Größe
const FLIEGT = 15;
function schwung(n, gross, p) {
    const k = (n % RUNDE) - AB;
    const rechts = Math.floor(n / RUNDE) % 2;
    return SCHWUNG.flatMap(([spaeter, daneben, mal]) => {
        const weit = (k - spaeter) / (FLIEGT - 1);
        if (weit < 0 || weit > 1) return [];
        const s = weit === 1 ? GEPLATZT : BLASE;
        const d = Math.min(1, 0.5 + weit * 3);
        const seite = (x, breit) => (rechts ? breit - x : x);
        if (gross) return [figur(seite(30 + 300 * weit, 880), 296 - 236 * weit + daneben, 78 * mal, s, 0, d)];
        const ort = p.rein(seite(12 + 46 * weit, 144), 112 - 98 * weit + daneben * 0.25, 30 * mal);
        return ort[2] < 6 ? [] : [figur(...ort, s, 0, d)];
    });
}
const umgebung = ({ n, gross, p }) => [...blasen(n, gross, p), ...schwung(n, gross, p)];

module.exports = maler({
    name: "Nagi",
    ordner: "nagi",
    ersatz: { tag: "#8FD6D8", nacht: "#173A55", regen: "#4E7282" },
    umgebung,
});
