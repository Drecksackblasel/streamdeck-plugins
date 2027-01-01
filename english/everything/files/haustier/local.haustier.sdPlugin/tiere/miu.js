// Miu, an adult anime woman with cat ears, painted instead of made of dots.
// She is drawn in maler.js, this file only holds what sets her apart from the others. The images are in tiere/miu, their positions in tiere/miu/orte.json.
//
// Scene: the base scenes are her first three outfits, "regen" when it rains, otherwise "nacht" at night and on New Year's Eve, otherwise "tag". If there are images for the season (herbst, winter_nacht ...), they come first.
const { maler } = require("../maler.js");
const { dunkel } = require("../jahreszeit.js");

module.exports = maler({
    name: "Miu",
    ordner: "miu",
    grundszene: (los, lage) => (los.regen ? "regen" : dunkel(lage) ? "nacht" : "tag"),
    ersatz: { regen: "#1C2350", nacht: "#1E2458", tag: "#7FB2EE" },
    // Fixed positions as long as orte.json says nothing about a scene. Big, her face is in the same spot everywhere.
    fest: {
        augen: { gross: { alle: [380, 208, 500, 304] }, klein: { regen: [54, 35, 90, 58], nacht: [54, 49, 90, 73], tag: [54, 44, 90, 67] } },
        mund: { gross: { regen: [427, 294], nacht: [458, 304], tag: [447, 294] }, klein: { regen: [69, 54], nacht: [76, 72], tag: [74, 65] } },
        dampf: { gross: [620, 282, 116], klein: [106, 78, 26] },
    },
});
