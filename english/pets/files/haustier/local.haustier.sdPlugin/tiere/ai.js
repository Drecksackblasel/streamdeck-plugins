// Ai (Kizuna AI), an adult anime woman with brown hair, pink strands and a big pink bow, painted. Fan art.
// She is drawn in maler.js, this file only holds what sets her apart from the others. The images are in tiere/ai, their positions in tiere/ai/orte.json.
const { maler, bausteine } = require("../maler.js");
const { figuren: f } = require("../gemalt.js");

// She comes from inside the computer: when nothing is going on, little hearts and pixels rise at the edges
const ROSA = ["#FF8FC0", "#FF6FA8", "#FFB3D6", "#FF8FC0"];
const PIXEL = ["#7FE8E0", "#FFC2DE", "#FFFFFF", "#7FE8E0"];
const pixel = (farbe) => `<g fill="${farbe}" stroke="#2B2F63" stroke-opacity="0.35" stroke-width="5"><path d="M-36-6H6V36H-36Z"/><path d="M14-36H36V-14H14Z"/></g>`;
const umgebung = ({ n, gross, p }) => bausteine.schweben(n, gross, p, (i) => (i % 2 ? pixel(PIXEL[i]) : f.herz(ROSA[i])), 42);

module.exports = maler({
    name: "Ai",
    ordner: "ai",
    ersatz: { tag: "#F4B9CF", nacht: "#3A2A5E", regen: "#5B5F86" },
    umgebung,
});
