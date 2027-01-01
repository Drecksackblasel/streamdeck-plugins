// Soft transitions for all painted characters and pets, so that no picture simply jumps.
//
//   Scene      (day and night, weather, season) 2 to 3 s: nacht = sunset glow, then dark blue, tag = morning light, wolken = a bank of clouds passes through (rain, snow, thunderstorm), otherwise wisch.
//              Meanwhile both scenes are drawn, each with its own weather and light. If it changes again halfway, the transition finishes first and then the next one runs.
//   View       (whole or close-up) and parts (laptop, popcorn, headphones ...) 0.5 s. Eyes and mouth always change at once, otherwise blinking would look blurred.
//   Pose       (lying down or propped up, only if the pet has a second one) also 0.5 s, and she blinks during it: two pairs of eyes on top of each other would look awful.
//              Propped up she always has something in her hand. When the activity ends, she keeps the thing for another 2 s (not while being petted) and then lies down. If something new comes up before that, she switches straight to it. While a crossfade is running, no new one starts. That way nothing flickers.
//   At once    when petting and tickling (also in the middle of a transition), for the first frame, when switching pets and when it was not visible for a while.
//
// Everything remembered is in t.uebergang, so it belongs to the button: the big and the small pet run independently. The same n twice gives the same picture twice.
//
// The pet provides: name, szene(los, lage) -> name and
//   schicht({ n, los, lage, was, gross, besuch, szene, ansicht, weich }) -> { kacheln, ansicht }
//   ansicht given = draw exactly this one, otherwise the pet decides. weich(teile, ansicht) turns the names of the parts into the list for schichten() in gemalt.js.
// and optionally for a second pose
//   pose({ los, lage, was, gross, besuch, szene }, haelt) -> what she has in her hand when propped up ("popcorn", "hand_winkt" ...) or "" (she is lying down).
//   haelt = what she had just now. If there is nothing new to do, she may keep it
//   schicht gets the same as ding. So propped up she always has something in her hand. The view of the second pose ends in " auf" ("gross auf", "klein auf").
const { KACHEL, ABSTAND, figur, blass, fertig } = require("./gemalt.js");
const { TREIBGUT, zeit, dunkel } = require("./jahreszeit.js");
const { blinzeln } = require("./person.js");

const PAUSE_MS = 3000; // not drawn for this long: show the right thing straight away next time, not the earlier transition first
const SANFT = [0.35, 0.7]; // opacity of the new one in the two frames in between
const POSE = [0.18, 0.85]; // the same for the pose, steeper: this way almost only one head is visible in each frame
const HART = new Set(["augen_zu", "augen_halb", "mund_offen", "mund_zu"]);
const HALTEN = 8; // she lies down this many frames after the last one of an activity, until then she keeps the thing in her hand
const WETTER = ["regen", "schnee", "sommer", "gewitter", "nebel", "wolken", "wind"];
const LICHT = ["nacht", "silvester", "monat", "stunde"];

const niederschlag = (los) => (los.gewitter ? "gewitter" : los.regen ? "regen" : los.schnee ? "schnee" : "");
// Sun, fog, clouds and wind do not change the scene, but they change the light
const himmel = (los) => ["sommer", "nebel", "wolken", "wind"].filter((k) => los[k]).join(" ");
const gleich = (a, b) => ["szene", "nass", "himmel"].every((k) => a[k] === b[k]);

// Which transition fits from a to b? "" = none
function anlass(a, b) {
    const laesstNach = a.nass === "gewitter" && b.nass === "regen";
    if (a.szene === b.szene && a.himmel === b.himmel && (a.nass === b.nass || laesstNach)) return "";
    if (b.nass && b.nass !== a.nass && !laesstNach) return "wolken";
    if (a.dunkel !== b.dunkel && a.szene !== b.szene) return b.dunkel ? "nacht" : "tag";
    return "wisch";
}

// ---- Colors and shapes of the transitions ----

const rund = (z) => Math.round(z * 100) / 100;
const zwischen = (von, z, bis) => Math.max(von, Math.min(bis, z));
const mischen = (a, b, f) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, "0")).join("")}`;
// verlauf = [[position 0 to 1, color, opacity], ...]
function farbeBei(verlauf, p) {
    const i = verlauf.findIndex(([ab]) => p <= ab);
    if (i <= 0) return [verlauf[0][1], 0];
    const [a, b] = [verlauf[i - 1], verlauf[i]];
    const f = (p - a[0]) / (b[0] - a[0]);
    return [mischen(a[1], b[1], f), rund(a[2] + (b[2] - a[2]) * f)];
}
const GLANZ = { fruehling: "#FFD9EA", sommer: "#FFF3C4", herbst: "#FFD9A0", winter: "#EAF4FF" };
// lauf = frames that one spot needs, spanne = the right side follows this many later, schraeg = the lower edge this many later. tausch = from where to where in this run the new picture comes in
const WELLEN = {
    nacht: {
        lauf: 6.5, spanne: 3.6, schraeg: 0.9, tausch: [0.42, 0.62],
        verlauf: [[0, "#FFA45C", 0], [0.22, "#FF8E4E", 0.5], [0.42, "#DE5A7C", 0.74], [0.58, "#4B3391", 0.84], [0.72, "#18225C", 0.78], [1, "#141C4E", 0]],
    },
    tag: {
        lauf: 6.5, spanne: 3.6, schraeg: -0.9, tausch: [0.42, 0.62],
        verlauf: [[0, "#2C2F78", 0], [0.2, "#6A55A8", 0.5], [0.42, "#FF93A6", 0.72], [0.6, "#FFC582", 0.74], [0.8, "#FFE7AE", 0.42], [1, "#FFF6DC", 0]],
    },
    wisch: { lauf: 4.5, spanne: 5, schraeg: 0.8, tausch: [0.1, 0.9], verlauf: (z) => [[0, GLANZ[z], 0], [0.5, GLANZ[z], 0.34], [1, GLANZ[z], 0]] },
};
const KLEIN = 0.45; // small, everything is this much shorter and smaller
// This many vertical stripes per tile make up the gradient. Small, it is steeper and needs more
const STREIFEN = { gross: 12, klein: 24 };

function welle(art, k, gross, z) {
    const w = WELLEN[art];
    const [breit, hoch, spanne, schraeg] = gross ? [880, 512, w.spanne, w.schraeg] : [144, 144, w.spanne * KLEIN, w.schraeg * KLEIN];
    const verlauf = typeof w.verlauf === "function" ? w.verlauf(z) : w.verlauf;
    const frueh = Math.min(0, schraeg);
    const lauf = (x, y) => (k - (x / breit) * spanne - (y / hoch) * schraeg + frueh) / w.lauf;
    const streifen = gross ? STREIFEN.gross : STREIFEN.klein;
    const teil = KACHEL / streifen;
    // A few blossoms, leaves or powder snow rush ahead of the wipe
    const vorn = ((k - w.lauf * 0.35) / spanne) * breit;
    const mit = art !== "wisch" ? [] : (gross ? [[0, 40, 40], [-80, 118, 32], [30, 392, 44], [-50, 446, 34]] : [[0, 14, 17], [-26, 30, 15]]).map(([x, y, g], i) => figur(vorn + x, y + (k % 2) * (gross ? 14 : 5), g * (z === "winter" ? 1.5 : 1), TREIBGUT[z][i % 3](), z === "winter" ? 0 : i * 80 + k * 35));
    return (i, alt, neu) => {
        const [x0, y0] = [ABSTAND * (i % 5), ABSTAND * Math.floor(i / 5)];
        const p = lauf(x0 + KACHEL / 2, y0 + KACHEL / 2);
        const q = rund(zwischen(0, (p - w.tausch[0]) / (w.tausch[1] - w.tausch[0]), 1));
        let s = q <= 0 ? alt : q >= 1 ? neu : alt + blass(neu, q);
        let farben = "";
        for (let j = 0; j < streifen; j++) {
            const [farbe, d] = farbeBei(verlauf, zwischen(0, lauf(x0 + (j + 0.5) * teil, y0 + KACHEL / 2), 1));
            if (d > 0.01) farben += `<rect x="${j * teil}" y="0" width="${teil}" height="${KACHEL}" fill="${farbe}" fill-opacity="${d}"/>`;
        }
        // Sharp edges, otherwise fine lines flash through between the stripes
        if (farben) s += `<g shape-rendering="crispEdges">${farben}</g>`;
        return s + inKachel(mit, x0, y0);
    };
}
function inKachel(formen, x0, y0) {
    const s = formen.filter((e) => e.x + e.rx > x0 && e.x - e.rx < x0 + KACHEL && e.y + e.ry > y0 && e.y - e.ry < y0 + KACHEL).map((e) => e.s).join("");
    return s && (x0 || y0) ? `<g transform="translate(${-x0} ${-y0})">${s}</g>` : s;
}

// Bank of clouds: rows of thick cumulus clouds, from the back at the top to the front at the bottom, with airy wisps before and after. It is solid in the middle, there the picture is swapped behind it.
// One single path per layer made of circles [x, y, r] around the center 0, otherwise you would see where they overlap.
const BANK = (() => {
    const zufall = (i) => Math.abs((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1);
    const reihen = [-30, 60, 150, 240, 330, 420].map((oben, z) => {
        const weit = 330 + 70 * zufall(z * 7 + 3);
        const kreise = [];
        for (let x = -weit, i = 0; x <= weit; x += 62 + 60 * zufall(z * 31 + i), i++) {
            const rand = Math.min(1, (weit - Math.abs(x)) / 130); // smaller and lower towards the ends
            const r = 40 + 26 * rand + 44 * zufall(z * 17 + i * 5);
            kreise.push([x + (z % 2) * 30, oben + 84 - 34 * rand + 34 * zufall(z * 13 + i * 3), r]);
        }
        return { kreise, unten: oben + 60 };
    });
    const fetzen = [0.32, 0.55].map((d, s) => ({
        d,
        kreise: [-1, 1].flatMap((seite) => Array.from({ length: 7 }, (_, i) => [seite * ((s ? 352 : 408) + 44 * zufall(i * 3 + seite + s * 50)), -10 + i * 88 + 24 * zufall(i + s * 9), (s ? 74 : 64) + 26 * zufall(i * 11 + seite)])),
    }));
    return { reihen, fetzen };
})();
// light, color of the top row and of the bottom row
const WOLKENTOENE = { regen: ["#E9EEF7", "#B4C0D4", "#66758F"], gewitter: ["#C3C6DE", "#7C82A3", "#363A58"], schnee: ["#FFFFFF", "#E3EBF6", "#AFC0DA"] };
const WOLKEN_DAUER = 12;
const BANK_HALB = 520; // no circle reaches further
const BANK_DICHT = 290; // this far to both sides, nothing behind it is visible

function wolken(k, gross, nass) {
    const f = gross ? 1 : KLEIN;
    const [breit, hoch] = gross ? [880, 512] : [KACHEL, KACHEL];
    const dauer = gross ? WOLKEN_DAUER : WOLKEN_DAUER - 2;
    const mitte = -BANK_HALB * f + ((k - 0.4) / (dauer - 0.9)) * (breit + 2 * BANK_HALB * f);
    const hinauf = gross ? 0 : -90; // small, the middle part of the bank is visible
    const [licht, oben, unten] = WOLKENTOENE[nass];
    // Circles of a layer that touch the tile, as a path. anders shifts them for shadow and light
    const schicht = (kreise, x0, y0, farbe, d = 1, anders = (x, y, r) => [x, y, r]) => {
        const pfad = kreise
            .map((c) => anders(...c))
            .map(([x, y, r]) => [mitte + x * f - x0, (y + hinauf) * f - y0, r * f].map(Math.round))
            .filter(([x, y, r]) => x + r > 0 && x - r < KACHEL && y + r > 0 && y - r < KACHEL)
            .map(([x, y, r]) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`)
            .join("");
        return pfad && `<path fill="${farbe}"${d < 1 ? ` fill-opacity="${d}"` : ""} d="${pfad}"/>`;
    };
    return (i, alt, neu) => {
        const [x0, y0] = [ABSTAND * (i % 5), ABSTAND * Math.floor(i / 5)];
        if (mitte + BANK_HALB * f < x0) return alt;
        if (mitte - BANK_HALB * f > x0 + KACHEL) return neu;
        // Completely covered? Then no picture is needed behind it
        const [links, rechts] = [mitte - BANK_DICHT * f, mitte + BANK_DICHT * f];
        const zu = links <= x0 && rechts >= x0 + KACHEL;
        let s = zu ? "" : mitte > x0 + KACHEL / 2 ? neu : alt;
        for (const { d, kreise } of BANK.fetzen) if (!zu) s += schicht(kreise, x0, y0, mischen(licht, oben, 0.4), d);
        const [von, bis] = [Math.max(0, links - x0), Math.min(KACHEL, rechts - x0)].map(Math.round);
        if (bis > von) s += `<rect x="${von}" y="0" width="${bis - von}" height="${KACHEL}" fill="${oben}"/>`;
        for (const [z, { kreise, unten: ab }] of BANK.reihen.entries()) {
            const farbe = mischen(oben, unten, z / 5);
            const y = Math.max(0, Math.round((ab + hinauf) * f - y0));
            s += schicht(kreise, x0, y0, unten, 0.22, (x, y, r) => [x - 3, y - 9, r + 5]);
            s += schicht(kreise, x0, y0, farbe);
            if (bis > von && y < KACHEL) s += `<rect x="${von}" y="${y}" width="${bis - von}" height="${KACHEL - y}" fill="${farbe}"/>`;
            // Lit from the top left, in seven steps per puff, so that no rings are visible
            for (let j = 0; j < 7; j++) s += schicht(kreise, x0, y0, licht, 0.085, (x, y, r) => [x - r * (0.12 + j * 0.03), y - r * (0.14 + j * 0.045), r * (0.86 - j * 0.115)]);
        }
        return s;
    };
}

const dauerVon = (art, gross) => (art === "wolken" ? WOLKEN_DAUER - (gross ? 0 : 2) : Math.ceil(WELLEN[art].lauf + (WELLEN[art].spanne + Math.abs(WELLEN[art].schraeg)) * (gross ? 1 : KLEIN)));

// ---- Sequence ----

// Weather and light from back then, everything else from now: music or Claude are the same in both scenes
function vermischt(stand, jetzt) {
    if (stand === jetzt) return jetzt;
    const nimm = (von, namen) => Object.fromEntries(namen.map((k) => [k, von[k]]));
    const { was } = jetzt;
    const ruhig = !was.beschaeftigt && !was.winkt && !was.kitzelt && !was.froh;
    const alt = Object.fromEntries(["schlaeft", "morgens", "gaehnt", "wetter", "frei"].map((k) => [k, ruhig && stand.was[k]]));
    return { los: { ...jetzt.los, ...nimm(stand.los, WETTER) }, lage: { ...jetzt.lage, ...nimm(stand.lage, LICHT) }, was: { ...was, ...alt } };
}

// teile = what was there last, liste = the same in the right order, sicht = whether a crossfade of the view is running.
// ding = what she has in her hand when propped up ("" = she is lying down), gezeigt = the same in the last frame, "bis" = up to which frame she keeps it without an activity
const neueSeite = (stand, vorher) => ({ stand, teile: null, liste: [], blass: new Map(), ansicht: null, sicht: null, ding: vorher?.ding ?? "", gezeigt: "", bis: vorher?.bis ?? 0 });
const istAuf = (ansicht) => ansicht.endsWith(" auf");
const laeuft = (sicht, n) => !!sicht && n - sicht.ab < SANFT.length;

// Remembers which parts are coming or going and passes them on half transparent. Whatever is leaving lies below everything else.
function weich(seite, teile, n, sofort) {
    const da = new Set(teile.filter((x) => !HART.has(x)));
    if (!seite.teile || sofort) seite.blass.clear();
    else {
        for (const x of da) if (!seite.teile.has(x)) seite.blass.set(x, { ab: n, kommt: true });
        for (const x of seite.teile) if (!da.has(x)) seite.blass.set(x, { ab: n, kommt: false });
    }
    seite.teile = da;
    for (const [x, b] of seite.blass) if (n - b.ab >= SANFT.length) seite.blass.delete(x);
    if (!seite.blass.size) return teile;
    const geht = [...seite.blass].filter(([, b]) => !b.kommt).map(([x, b]) => [x, 1 - SANFT[n - b.ab]]);
    return [...geht, ...teile.map((x) => (seite.blass.has(x) ? [x, SANFT[n - seite.blass.get(x).ab]] : x))];
}

function male(tier, { t = {}, ...alles }) {
    const { n, los, lage, was, gross } = alles;
    const jetzt = { szene: tier.szene(los, lage), nass: niederschlag(los), himmel: himmel(los), dunkel: dunkel(lage), los, lage, was };
    const sofort = was.froh || was.kitzelt;
    let s = t.uebergang;
    if (!s || s.wer !== tier.name || s.gross !== gross || (n !== s.n && n !== s.n + 1) || lage.jetzt - s.zeit > PAUSE_MS) s = t.uebergang = { wer: tier.name, gross, n, seite: neueSeite(jetzt), wechsel: null };
    s.n = n;
    s.zeit = lage.jetzt;

    if (sofort) {
        if (s.wechsel) s.seite = s.wechsel.nach;
        s.wechsel = null;
        s.seite.stand = jetzt;
        s.seite.sicht = null;
    }
    if (s.wechsel && n - s.wechsel.ab + 1 >= dauerVon(s.wechsel.art, gross)) {
        s.seite = s.wechsel.nach;
        s.wechsel = null;
    }
    if (!s.wechsel) {
        const art = anlass(s.seite.stand, jetzt);
        if (art) s.wechsel = { art, ab: n, von: s.seite, nach: neueSeite(jetzt, s.seite) };
        else s.seite.stand = jetzt;
    }

    const lageVon = (seite) => ({ ...alles, ...vermischt(seite.stand, jetzt), szene: seite.stand.szene });
    const poseWaehlen = (seite) => {
        if (!tier.pose || (!sofort && laeuft(seite.sicht, n))) return;
        const lageDort = lageVon(seite);
        const ding = tier.pose(lageDort, "");
        if (ding) seite.bis = n + HALTEN;
        seite.ding = ding || (seite.ding && !sofort && n < seite.bis ? tier.pose(lageDort, seite.ding) : "");
    };
    const teileFuer = (seite) => (teile, ansicht) => {
        // New pose, or something else in her hand while propped up: what she wears and holds is fully there at once, the whole picture is crossfaded. Meanwhile the old one keeps what it had.
        // Faded one by one, you would briefly see her hands at her chin between two things
        const ding = ansicht && istAuf(ansicht) ? seite.ding : "";
        if (ansicht && seite.ansicht && !sofort && (istAuf(ansicht) !== istAuf(seite.ansicht) || ding !== seite.gezeigt)) {
            seite.sicht = { ab: n, alt: seite.ansicht, teile: seite.liste, ding: seite.gezeigt };
            seite.ansicht = ansicht;
            seite.teile = null;
        }
        seite.gezeigt = ding;
        seite.liste = teile;
        return weich(seite, seite.sicht?.teile && laeuft(seite.sicht, n) ? blinzeln(teile) : teile, n, sofort);
    };
    const zeichnen = (seite, ansicht) => tier.schicht({ ...lageVon(seite), ansicht, ding: seite.ding, weich: teileFuer(seite) });
    // While the pose is changing, the new picture lies half transparent on top of the old one
    const mitPose = (seite, bild) => {
        const { sicht } = seite;
        if (!sicht?.teile || !laeuft(sicht, n)) return bild.kacheln;
        const alt = tier.schicht({ ...lageVon(seite), ansicht: sicht.alt, ding: sicht.ding, weich: () => blinzeln(sicht.teile) });
        return alt.kacheln.map((a, i) => a + blass(bild.kacheln[i], POSE[n - sicht.ab]));
    };
    if (s.wechsel) {
        const { art, ab, von, nach } = s.wechsel;
        if (gleich(nach.stand, jetzt)) nach.stand = jetzt;
        // The old scene keeps its pose, the new one takes the right one straight away
        const alt = mitPose(von, zeichnen(von, von.ansicht));
        poseWaehlen(nach);
        const bild = zeichnen(nach, `${gross ? "gross" : "klein"}${nach.ding ? " auf" : ""}`);
        nach.ansicht = bild.ansicht;
        const neu = mitPose(nach, bild);
        const k = n - ab + 1;
        const deckt = art === "wolken" ? wolken(k, gross, nach.stand.nass) : welle(art, k, gross, zeit(nach.stand.los, nach.stand.lage));
        return fertig(alt.map((a, i) => deckt(i, a, neu[i])), gross);
    }

    const { seite } = s;
    poseWaehlen(seite);
    const bild = zeichnen(seite);
    if (sofort) seite.sicht = null;
    else if (seite.ansicht && seite.ansicht !== bild.ansicht) seite.sicht = { ab: n, alt: seite.ansicht };
    seite.ansicht = bild.ansicht;
    if (!laeuft(seite.sicht, n)) seite.sicht = null;
    if (!seite.sicht || seite.sicht.teile) return fertig(mitPose(seite, bild), gross);
    const alt = zeichnen(seite, seite.sicht.alt);
    return fertig(alt.kacheln.map((a, i) => a + blass(bild.kacheln[i], SANFT[n - seite.sicht.ab])), gross);
}

module.exports = { male, anlass, dauerVon, SANFT, HART, HALTEN };
