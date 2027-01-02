// Dawn (ID "lucia"), an adult anime woman with long dark blue hair, a white knitted hat and yellow hair clips, painted. Fan art.
// She is drawn in maler.js, this file only holds what sets her apart from the others. The images are in tiere/lucia, their positions in tiere/lucia/orte.json.
const { maler, bausteine } = require("../maler.js");
const { figur } = require("../gemalt.js");

const BALL =
    '<circle cx="0" cy="0" r="44" fill="#F7F8FC"/><path fill="#E5383B" d="M-44 0A44 44 0 0 1 44 0Z"/><path fill="#FF8A84" fill-opacity="0.75" d="M-32-10C-30-24-20-33-8-35C-16-28-22-20-24-9Z"/>' +
    '<path fill="none" stroke="#262A3D" stroke-width="9" d="M-44 0H44"/><circle cx="0" cy="0" r="44" fill="none" stroke="#262A3D" stroke-width="6"/>' +
    '<circle cx="0" cy="0" r="13" fill="#FFFFFF" stroke="#262A3D" stroke-width="7"/>';

// When nothing is going on, stars twinkle, and every 28 s a ball rolls through the picture at the very bottom, alternating from the right and from the left
const RUNDE = 112;
const ROLLT = 28;
function ball(n, gross, p) {
    const k = (n % RUNDE) - 30;
    if (k < 0 || k >= ROLLT) return [];
    const [breit, hoch] = gross ? [880, 512] : [144, 144];
    // Small, it always fits below the mouth, otherwise it would be hidden in front of the face
    const g = gross ? 104 : Math.min(30, 142 - p.sperre[3]);
    if (g < 12) return [];
    const weit = (k / (ROLLT - 1)) * (breit + g);
    const hin = Math.floor(n / RUNDE) % 2 ? 1 : -1;
    // It turns exactly as far as it rolls
    return [figur(hin > 0 ? weit - g / 2 : breit + g / 2 - weit, hoch - g / 2 - 1, g, BALL, ((hin * weit * 360) / (Math.PI * g)) % 360)];
}
const umgebung = ({ n, gross, p, lage }) => [...bausteine.sterne(n, gross, p, ...(lage.nacht ? ["#FFFDF2", "#FFB3D1"] : ["#FFF6C9", "#FF9EBB"])), ...ball(n, gross, p)];

module.exports = maler({
    name: "Lucia",
    ordner: "lucia",
    ersatz: { tag: "#F0B9C8", nacht: "#232A5C", regen: "#56607F" },
    umgebung,
});
