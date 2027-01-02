// Suisei (Hoshimachi Suisei), an adult anime woman with blue hair and a side ponytail, painted. Fan art.
// She is drawn in maler.js, this file only holds what sets her apart from the others. The images are in tiere/suisei, their positions in tiere/suisei/orte.json.
const { maler, bausteine } = require("../maler.js");
const { figuren: f, figur } = require("../gemalt.js");

// Her name means comet: when nothing is going on, stars twinkle by day and by night, and every 24 s a shooting star flies diagonally through the top row, alternating left and right
const RUNDE = 96;
const FLUG = 7;
function schnuppe(n, gross, p) {
    const k = n % RUNDE;
    if (k < 40 || k >= 40 + FLUG) return [];
    const [weit, rechts] = [(k - 40) / (FLUG - 1), Math.floor(n / RUNDE) % 2];
    const d = Math.sin(Math.PI * (0.15 + 0.7 * weit)); // appears and burns out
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
