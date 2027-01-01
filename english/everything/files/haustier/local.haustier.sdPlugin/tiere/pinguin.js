// The penguin, fan art. What the fields mean is explained at the top of zeichnung.js.
const { bausteine } = require("../maler.js");

module.exports = {
    name: "Pinguin",
    farben: { o: "#2F7FC1", h: "#A9DAD9", d: "#4A5D6E", w: "#FFFFFF", p: "#FFFFFF", n: "#FFC928", e: "#1B2145" },
    glanz: "#8FBCFF",
    pfote: "#A9DAD9",
    mund: "#FFC928",
    grund: "#FDE3BC",
    // Green instead of blue, otherwise it vanishes into the background.
    disco: ["#5F3DC4", "#862E9C", "#2B8A3E", "#A61E4D"],
    tanz: [1, 15, 11],
    kopf: ["___oooooo___", "_oooooooooo_", "oooooooooooo", "oowwohhowwoo", "owwwhhhhwwwo", "owwwwhhwwwwo", "owwwwnnwwwwo", "opwwnnnnwwpo", "oowwwnnwwwoo", "_oowwwwwwoo_"],
    leib: ["_oooooooooo_", "hhooohhooohh", "h_hwhhhhwh_h", "__hhhhhhhhdd", "__nnn__nnn__"],
    gleiten: ["________ooooo__", "_______oowwoo__", "h_____ohhwewoo_", "_oooooooowewnnn", "doohhhhhwwwwnn_", "_dhhhhhhwwwww__", "nn_hhhhh_______"],
    // Igloo and piles of snow
    szene(s) {
        s.male(-6, 11, ["_wwww_", "wlwwlw", "wwwwww", "wlddlw", "wwddww"], { w: "#FFFFFF", l: "#BFE3F5", d: "#4A5D6E" });
        s.male(18, 13, ["__ww__", "_wwwl_", "wwwwll"], { w: "#FFFFFF", l: "#BFE3F5" });
    },
    // Only applies if there are painted images (gemalteFassung in maler.js)
    malen: {
        ersatz: { tag: "#BFE3F5", nacht: "#1B2A55", regen: "#6E87A6" },
        kruemel: "#9AD8E8", // nibbles fish
        umgebung: ({ n, gross, p, lage }) => bausteine.sterne(n, gross, p, "#FFFFFF", lage.nacht ? "#BFD4FF" : "#7FC4F0"), // Ice and snow glitter
    },
};
