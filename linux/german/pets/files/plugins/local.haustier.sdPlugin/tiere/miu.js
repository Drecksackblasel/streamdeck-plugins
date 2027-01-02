// Miu, eine erwachsene Anime-Frau mit Katzenohren, gemalt statt aus Punkten.
// Gezeichnet wird sie in maler.js, hier steht nur, was sie von den anderen unterscheidet. Die Bilder liegen in tiere/miu, ihre Plätze in tiere/miu/orte.json.
//
// Szene: Grundszenen sind ihre drei ersten Outfits, bei Regen "regen", sonst nachts und an Silvester "nacht", sonst "tag". Liegen Bilder für die Jahreszeit da (herbst, winter_nacht ...), gehen die vor.
const { maler } = require("../maler.js");
const { dunkel } = require("../jahreszeit.js");

module.exports = maler({
    name: "Miu",
    ordner: "miu",
    grundszene: (los, lage) => (los.regen ? "regen" : dunkel(lage) ? "nacht" : "tag"),
    ersatz: { regen: "#1C2350", nacht: "#1E2458", tag: "#7FB2EE" },
    // Feste Plätze, solange orte.json zu einer Szene nichts sagt. Groß liegt ihr Gesicht überall an derselben Stelle.
    fest: {
        augen: { gross: { alle: [380, 208, 500, 304] }, klein: { regen: [54, 35, 90, 58], nacht: [54, 49, 90, 73], tag: [54, 44, 90, 67] } },
        mund: { gross: { regen: [427, 294], nacht: [458, 304], tag: [447, 294] }, klein: { regen: [69, 54], nacht: [76, 72], tag: [74, 65] } },
        dampf: { gross: [620, 282, 116], klein: [106, 78, 26] },
    },
});
