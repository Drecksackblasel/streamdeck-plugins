// Ai (Kizuna AI), eine erwachsene Anime-Frau mit braunen Haaren, rosa Strähnen und großer rosa Schleife, gemalt. Fan-Zeichnung.
// Gezeichnet wird sie in maler.js, hier steht nur, was sie von den anderen unterscheidet. Die Bilder liegen in tiere/ai, ihre Plätze in tiere/ai/orte.json.
const { maler, bausteine } = require("../maler.js");
const { figuren: f } = require("../gemalt.js");

// Sie kommt aus dem Rechner: Ist nichts los, steigen an den Rändern kleine Herzen und Pixel auf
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
