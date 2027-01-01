// What all painted characters and pets have in common: how they move, what they are doing and wearing, and where the effects may go on the small button.
//
// Layers from bottom to top: weather behind her (Yoru only), the activity, face, scarf, glasses, headphones, band-aid, hat, umbrella (not for Yoru), butterfly.
// The activity (laptop, popcorn, book ...) is painted into the picture with arm and hand, so it lies directly on top of the base image. There is never more than one.

function bewegung({ was, los, kopfTeile }) {
    if (was.kitzelt) return "kitzel";
    // The cheering pack has no microphone
    if (was.jubelt && !los.aufnahme) return "jubel";
    if (los.musik) return "tanz";
    // The sleeping pack has no headphones and no band-aid
    if (was.schlaeft && !kopfTeile) return "schlaf";
    return "ruhe";
}

// Most important first. While recording she holds the microphone and nothing else, speech bubble and light then say that Claude is waiting
function taetigkeit({ los, was }) {
    if (was.kitzelt) return "";
    if (los.aufnahme) return "mikrofon";
    if (was.ruft) return "hand_winkt";
    if (was.jubelt) return "hand_peace";
    if (was.tippt) return "laptop";
    if (los.video) return "popcorn";
    if (los.heiss) return "faecher";
    if (was.winkt) return "hand_winkt";
    if (was.angelt) return "buch";
    if (was.spass === "keks") return was.bei < 14 ? "keks" : "";
    if (was.spass) return "";
    if (was.wetter && los.sommer) return "eis";
    return was.morgens ? "tasse" : "";
}

// hinten = weather behind her, obenauf = umbrella. spiel = { ding, zu, offen }, what an own surprise (maler.js) currently needs: something in the hand, eyes closed, mouth open. Whatever the pack lacks (ice cream in winter, sunglasses indoors) is not shown there
function teileWaehlen({ n, los, lage, was, bilder, hinten = [], obenauf = [], spiel }) {
    const { froh, jubelt, kitzelt, schlaeft, spass, bei, muede, gaehnt, zeigtStumm } = was;
    const halb = Math.floor(n / 2);
    const da = (teil) => !!bilder?.lagen?.[teil];
    const ding = taetigkeit({ los, was }) || spiel?.ding || "";
    const teile = [...hinten, ...(ding ? [ding] : [])];

    // Face
    const brille = los.sommer && !lage.nacht && !froh && !kitzelt && da("sonnenbrille");
    const pflaster = los.stumm && zeigtStumm && !los.aufnahme;
    const zu =
        spiel?.zu || froh || jubelt || kitzelt || schlaeft || gaehnt || n % 17 === 0 || (los.musik && n % 32 >= 18) ||
        (spass === "niesen" && bei < 10) || (spass === "keks" && bei >= 14) || (spass === "schmetterling" && bei >= 18);
    const offen =
        spiel?.offen || kitzelt || (gaehnt && n % 48 > 1) || (los.aufnahme && n % 4 < 2) || (los.musik && !los.video && [2, 3, 6].includes(n % 16)) || (ding === "popcorn" && halb % 4 === 1) ||
        (spass === "niesen" && bei >= 2 && bei < 8) || (ding === "keks" && bei >= 4 && halb % 2) || (ding === "eis" && da("eis") && n % 12 < 4);
    if (los.heiss) teile.push("backen_rot");
    // Only those who laugh with an open mouth in the base image (Munchlax) have this part: the mouth is closed when tired, asleep and under the band-aid, while blinking it keeps laughing
    if (da("mund_zu") && (pflaster || ((muede || schlaeft) && !offen))) teile.push("mund_zu");
    if (!brille) {
        if (zu) teile.push("augen_zu");
        else if (muede) teile.push("augen_halb");
    }
    if (offen && !pflaster) teile.push("mund_offen");
    if (los.schnee) teile.push("schal");
    if (brille) teile.push("sonnenbrille");

    // Ears and head
    if (los.taub && zeigtStumm) teile.push("schuetzer");
    else if (los.kanal) teile.push("headset", ...(los.stumm ? [] : ["headset_mikro"]));
    else if (los.musik) teile.push("kopfhoerer");
    if (pflaster) teile.push("pflaster");
    if (lage.hut) teile.push(lage.hut === "party" ? "partyhut" : "weihnachtsmuetze");
    teile.push(...obenauf);
    if (!ding && spass === "schmetterling" && bei >= 2 && bei < 26) teile.push("schmetterling");
    return teile;
}

// The same parts, but with closed eyes and closed mouth: this is how she blinks while changing her pose
const UEBER_DEM_GESICHT = new Set(["schal", "sonnenbrille", "schuetzer", "headset", "headset_mikro", "kopfhoerer", "pflaster", "partyhut", "weihnachtsmuetze", "schirm", "schmetterling"]);
function blinzeln(teile) {
    const rest = teile.filter((x) => !["augen_zu", "augen_halb", "mund_offen"].includes(x));
    if (rest.includes("sonnenbrille")) return rest;
    const i = rest.findIndex((x) => UEBER_DEM_GESICHT.has(x));
    return i < 0 ? [...rest, "augen_zu"] : rest.toSpliced(i, 0, "augen_zu");
}

// ---- Positions on the small button (144 x 144). gesicht = [x0, y0, x1, y1], eyes and mouth with a small margin ----

// From the points in orte.json
function gesichtUm({ auge_links: l, auge_rechts: r, mund }) {
    const weit = Math.hypot(l[0] - r[0], l[1] - r[1]);
    const [xs, ys] = [0, 1].map((i) => [l[i], r[i], mund[i]]);
    return [Math.min(...xs) - weit * 0.33, Math.min(...ys) - weit * 0.28, Math.max(...xs) + weit * 0.33, Math.max(...ys) + weit * 0.2];
}

// Center x, y and diameter g of a figure. If it would touch the face, it moves beside, above or below it, wherever there is more room, and only gets as small as necessary
function ausweichen([x0, y0, x1, y1], x, y, g) {
    const r = g / 2;
    if (!(x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1)) return [x, y, g];
    const [links, oben] = [x < 72, y < (y0 + y1) / 2];
    const daneben = Math.min(g, (links ? x0 : 144 - x1) - 2);
    const drueber = Math.min(g, (oben ? y0 : 144 - y1) - 2);
    if (daneben >= drueber) return [links ? Math.min(x, x0 - 1 - daneben / 2) : Math.max(x, x1 + 1 + daneben / 2), y, Math.max(daneben, 4)];
    return [x, oben ? Math.min(y, y0 - 1 - drueber / 2) : Math.max(y, y1 + 1 + drueber / 2), Math.max(drueber, 4)];
}

// Free width to the left (-1) or right (1) of the face
const frei = (gesicht, seite) => (seite < 0 ? gesicht[0] : 144 - gesicht[2]);

// A column at the edge in which something rises or falls: { x, g, schwung }. If there is little room beside the face, everything gets narrower, null = nothing fits there
function randspalte(gesicht, seite, { abstand, g, schwung, mindestens }) {
    const platz = frei(gesicht, seite);
    let s = { abstand, g, schwung };
    if (platz < abstand + schwung + g / 2) {
        const enger = Math.min(schwung, 2);
        s = { abstand: platz / 2, g: platz - 2 - 2 * enger, schwung: enger };
        if (s.g < mindestens) return null;
    }
    return { ...s, x: seite < 0 ? s.abstand : 144 - s.abstand };
}

// One drop of sweat on each side of the face: [x, y, g]
function tropfenstellen(gesicht) {
    return [[-1, 16, 2, 16], [1, 15, 2.5, 22]].flatMap(([seite, breit, luft, hinauf]) => {
        const g = Math.min(breit, frei(gesicht, seite) - luft - 1);
        return g < 8 ? [] : [[seite < 0 ? gesicht[0] - luft - g / 2 : gesicht[2] + luft + g / 2, gesicht[1] - hinauf, g]];
    });
}

// Steam above the cup ends below the face instead of drifting over it: [x, y, g] or null
function dampfstelle([x0, , x1, y1], [x, y], g) {
    if (x + g / 2 <= x0 || x - g / 2 >= x1 || y - g / 2 >= y1) return [x, y, g];
    const hoch = Math.min(g, y + g / 2 - y1 - 1);
    return hoch < 9 ? null : [x, y + (g - hoch) / 2, hoch];
}

// How far the sun may shine in its corner. breit = free width on its side: [diameter, length of the rays]
function sonnenmass(gesicht, seite) {
    const weit = Math.max(frei(gesicht, seite) - 10, gesicht[1] - 8) - 1;
    return [Math.min(50, 2 * weit), Math.min(42, weit)];
}

// Bottom edge for everything that walks by (up to 45 points high): at the lower border, or above her head if the face is there
const boden = (gesicht) => (144 - gesicht[3] >= 45 ? 144 : Math.floor(gesicht[1]));
// What besonderes.js needs to know about the small button
const fuerBesonderes = (gesicht) => ({ boden: boden(gesicht), hoch: boden(gesicht) === 144 ? 144 - gesicht[3] : boden(gesicht), frei: [-1, 1].map((seite) => frei(gesicht, seite)) });

module.exports = { bewegung, taetigkeit, teileWaehlen, blinzeln, gesichtUm, ausweichen, frei, randspalte, tropfenstellen, dampfstelle, sonnenmass, boden, fuerBesonderes };