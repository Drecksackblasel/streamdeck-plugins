// Suisei (Hoshimachi Suisei), eine erwachsene Anime-Frau mit blauen Haaren und Zopf an der Seite, gemalt. Fan-Zeichnung.
// Gezeichnet wird sie in maler.js, hier steht nur, was sie von den anderen unterscheidet. Die Bilder liegen in tiere/suisei, ihre Plätze in tiere/suisei/orte.json.
const { maler, bausteine } = require("../maler.js");
const { figuren: f, figur } = require("../gemalt.js");

// Ihr Name heißt Komet: Ist nichts los, funkeln am Tag wie nachts Sterne, und alle 24 s fliegt eine Sternschnuppe schräg durch die obere Reihe, abwechselnd links und rechts
const RUNDE = 96;
const FLUG = 7;
function schnuppe(n, gross, p) {
    const k = n % RUNDE;
    if (k < 40 || k >= 40 + FLUG) return [];
    const [weit, rechts] = [(k - 40) / (FLUG - 1), Math.floor(n / RUNDE) % 2];
    const d = Math.sin(Math.PI * (0.15 + 0.7 * weit)); // taucht auf und verglüht
    if (!gross) {
        const [x, y, g] = p.rein((rechts ? 136 : 46) - weit * 30, 10 + weit * 21, 34);
        return [figur(x, y, g, f.komet(), 0, d)];
    }
    return [figur((rechts ? 850 : 330) - weit * 250, 30 + weit * 170, 110, f.komet(), 0, d)];
}
const umgebung = ({ n, gross, p, lage }) => [...bausteine.sterne(n, gross, p, ...(lage.nacht ? ["#FFFDF2", "#9CC4FF"] : ["#FFF3B8", "#5E9BFF"])), ...schnuppe(n, gross, p)];

module.exports = maler({
    name: "Suisei",
    ordner: "suisei",
    ersatz: { tag: "#9CC3EE", nacht: "#17204F", regen: "#43587F" },
    umgebung,
});
