// Weiche Wechsel für alle gemalten Figuren und Tiere, damit kein Bild einfach umspringt.
//
//   Szene      (Tag und Nacht, Wetter, Jahreszeit) 2 bis 3 s: nacht = Abendrot, dann Dunkelblau, tag = Morgenlicht, wolken = eine Wolkenbank zieht durch (Regen, Schnee, Gewitter), sonst wisch.
//              Solange werden beide Szenen gezeichnet, jede mit ihrem Wetter und Licht. Ändert es sich mittendrin noch einmal, läuft der Übergang zu Ende und danach der nächste.
//   Ansicht    (ganz oder nah) und Teile (Laptop, Popcorn, Kopfhörer ...) 0,5 s. Augen und Mund wechseln immer sofort, sonst sähe Blinzeln verschwommen aus.
//   Pose       (liegend oder aufgestützt, nur wenn das Tier eine zweite hat) ebenfalls 0,5 s, dabei blinzelt sie: Zwei Augenpaare übereinander sähen schlimm aus.
//              Aufgestützt hat sie immer etwas in der Hand. Endet die Tätigkeit, behält sie das Ding noch 2 s (nicht beim Streicheln) und legt sich dann hin. Kommt vorher etwas Neues, wechselt sie direkt dorthin. Während eine Überblendung läuft, beginnt keine neue. So flackert nichts.
//   Sofort     beim Streicheln und Kitzeln (auch mitten in einem Übergang), beim ersten Bild, beim Wechsel des Tieres und wenn es eine Weile nicht zu sehen war.
//
// Alles Gemerkte liegt in t.uebergang, also an der Taste: Das große und das kleine Tier laufen unabhängig. Zweimal dasselbe n gibt zweimal dasselbe Bild.
//
// Das Tier gibt mit: name, szene(los, lage) -> Name und
//   schicht({ n, los, lage, was, gross, besuch, szene, ansicht, weich }) -> { kacheln, ansicht }
//   ansicht vorgegeben = genau diese zeichnen, sonst entscheidet das Tier. weich(teile, ansicht) macht aus den Namen der Teile die Liste für schichten() in gemalt.js.
// und freiwillig für eine zweite Pose
//   pose({ los, lage, was, gross, besuch, szene }, haelt) -> was sie aufgestützt in der Hand hat ("popcorn", "hand_winkt" ...) oder "" (sie liegt).
//   haelt = was sie eben noch hatte. Ist nichts Neues zu tun, darf sie das behalten
//   schicht bekommt dasselbe als ding. Aufgestützt hat sie also immer etwas in der Hand. Die Ansicht der zweiten Pose endet auf " auf" ("gross auf", "klein auf").
const { KACHEL, ABSTAND, figur, blass, fertig } = require("./gemalt.js");
const { TREIBGUT, zeit, dunkel } = require("./jahreszeit.js");
const { blinzeln } = require("./person.js");

const PAUSE_MS = 3000; // so lange nicht gezeichnet: beim nächsten Hinsehen gleich das Richtige zeigen, nicht erst den Wechsel von vorhin
const SANFT = [0.35, 0.7]; // Deckkraft des Neuen in den zwei Bildern dazwischen
const POSE = [0.18, 0.85]; // dasselbe für die Pose, steiler: So ist in jedem Bild fast nur ein Kopf zu sehen
const HART = new Set(["augen_zu", "augen_halb", "mund_offen", "mund_zu"]);
const HALTEN = 8; // so viele Bilder nach dem letzten einer Tätigkeit legt sie sich hin, bis dahin behält sie das Ding in der Hand
const WETTER = ["regen", "schnee", "sommer", "gewitter", "nebel", "wolken", "wind"];
const LICHT = ["nacht", "silvester", "monat", "stunde"];

const niederschlag = (los) => (los.gewitter ? "gewitter" : los.regen ? "regen" : los.schnee ? "schnee" : "");
// Sonne, Nebel, Wolken und Wind ändern nicht die Szene, aber das Licht
const himmel = (los) => ["sommer", "nebel", "wolken", "wind"].filter((k) => los[k]).join(" ");
const gleich = (a, b) => ["szene", "nass", "himmel"].every((k) => a[k] === b[k]);

// Welcher Übergang passt von a nach b? "" = keiner
function anlass(a, b) {
    const laesstNach = a.nass === "gewitter" && b.nass === "regen";
    if (a.szene === b.szene && a.himmel === b.himmel && (a.nass === b.nass || laesstNach)) return "";
    if (b.nass && b.nass !== a.nass && !laesstNach) return "wolken";
    if (a.dunkel !== b.dunkel && a.szene !== b.szene) return b.dunkel ? "nacht" : "tag";
    return "wisch";
}

// ---- Farben und Formen der Übergänge ----

const rund = (z) => Math.round(z * 100) / 100;
const zwischen = (von, z, bis) => Math.max(von, Math.min(bis, z));
const mischen = (a, b, f) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, "0")).join("")}`;
// verlauf = [[Stelle 0 bis 1, Farbe, Deckkraft], ...]
function farbeBei(verlauf, p) {
    const i = verlauf.findIndex(([ab]) => p <= ab);
    if (i <= 0) return [verlauf[0][1], 0];
    const [a, b] = [verlauf[i - 1], verlauf[i]];
    const f = (p - a[0]) / (b[0] - a[0]);
    return [mischen(a[1], b[1], f), rund(a[2] + (b[2] - a[2]) * f)];
}
const GLANZ = { fruehling: "#FFD9EA", sommer: "#FFF3C4", herbst: "#FFD9A0", winter: "#EAF4FF" };
// lauf = Bilder, die eine Stelle braucht, spanne = so viele später ist die rechte Seite dran, schraeg = so viele später der untere Rand. tausch = von wo bis wo in diesem Lauf das neue Bild kommt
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
const KLEIN = 0.45; // klein ist alles so viel kürzer und kleiner
// So viele senkrechte Streifen je Kachel machen den Farbverlauf. Klein läuft er steiler und braucht mehr
const STREIFEN = { gross: 12, klein: 24 };

function welle(art, k, gross, z) {
    const w = WELLEN[art];
    const [breit, hoch, spanne, schraeg] = gross ? [880, 512, w.spanne, w.schraeg] : [144, 144, w.spanne * KLEIN, w.schraeg * KLEIN];
    const verlauf = typeof w.verlauf === "function" ? w.verlauf(z) : w.verlauf;
    const frueh = Math.min(0, schraeg);
    const lauf = (x, y) => (k - (x / breit) * spanne - (y / hoch) * schraeg + frueh) / w.lauf;
    const streifen = gross ? STREIFEN.gross : STREIFEN.klein;
    const teil = KACHEL / streifen;
    // Ein paar Blüten, Blätter oder Schneestaub eilen dem Wisch voraus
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
        // Scharfe Kanten, sonst blitzen zwischen den Streifen feine Linien durch
        if (farben) s += `<g shape-rendering="crispEdges">${farben}</g>`;
        return s + inKachel(mit, x0, y0);
    };
}
function inKachel(formen, x0, y0) {
    const s = formen.filter((e) => e.x + e.rx > x0 && e.x - e.rx < x0 + KACHEL && e.y + e.ry > y0 && e.y - e.ry < y0 + KACHEL).map((e) => e.s).join("");
    return s && (x0 || y0) ? `<g transform="translate(${-x0} ${-y0})">${s}</g>` : s;
}

// Wolkenbank: Reihen aus dicken Haufenwolken, von hinten oben nach vorne unten, davor und dahinter duftige Fetzen. In der Mitte ist sie dicht, dort wird dahinter das Bild getauscht.
// Je Schicht ein einziger Pfad aus Kreisen [x, y, r] um die Mitte 0, sonst sähe man, wo sie sich überlappen.
const BANK = (() => {
    const zufall = (i) => Math.abs((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1);
    const reihen = [-30, 60, 150, 240, 330, 420].map((oben, z) => {
        const weit = 330 + 70 * zufall(z * 7 + 3);
        const kreise = [];
        for (let x = -weit, i = 0; x <= weit; x += 62 + 60 * zufall(z * 31 + i), i++) {
            const rand = Math.min(1, (weit - Math.abs(x)) / 130); // zu den Enden hin kleiner und tiefer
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
// Licht, Farbe der obersten und der untersten Reihe
const WOLKENTOENE = { regen: ["#E9EEF7", "#B4C0D4", "#66758F"], gewitter: ["#C3C6DE", "#7C82A3", "#363A58"], schnee: ["#FFFFFF", "#E3EBF6", "#AFC0DA"] };
const WOLKEN_DAUER = 12;
const BANK_HALB = 520; // weiter reicht kein Kreis
const BANK_DICHT = 290; // so weit zu beiden Seiten ist nichts mehr dahinter zu sehen

function wolken(k, gross, nass) {
    const f = gross ? 1 : KLEIN;
    const [breit, hoch] = gross ? [880, 512] : [KACHEL, KACHEL];
    const dauer = gross ? WOLKEN_DAUER : WOLKEN_DAUER - 2;
    const mitte = -BANK_HALB * f + ((k - 0.4) / (dauer - 0.9)) * (breit + 2 * BANK_HALB * f);
    const hinauf = gross ? 0 : -90; // klein ist der mittlere Teil der Bank zu sehen
    const [licht, oben, unten] = WOLKENTOENE[nass];
    // Kreise einer Schicht, die die Kachel berühren, als Pfad. anders verschiebt sie für Schatten und Licht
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
        // Ganz verdeckt? Dann braucht es dahinter gar kein Bild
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
            // Von links oben beschienen, je Haufen in sieben Stufen, damit man keine Ringe sieht
            for (let j = 0; j < 7; j++) s += schicht(kreise, x0, y0, licht, 0.085, (x, y, r) => [x - r * (0.12 + j * 0.03), y - r * (0.14 + j * 0.045), r * (0.86 - j * 0.115)]);
        }
        return s;
    };
}

const dauerVon = (art, gross) => (art === "wolken" ? WOLKEN_DAUER - (gross ? 0 : 2) : Math.ceil(WELLEN[art].lauf + (WELLEN[art].spanne + Math.abs(WELLEN[art].schraeg)) * (gross ? 1 : KLEIN)));

// ---- Ablauf ----

// Wetter und Licht von damals, alles andere von jetzt: Musik oder Claude sind in beiden Szenen dieselben
function vermischt(stand, jetzt) {
    if (stand === jetzt) return jetzt;
    const nimm = (von, namen) => Object.fromEntries(namen.map((k) => [k, von[k]]));
    const { was } = jetzt;
    const ruhig = !was.beschaeftigt && !was.winkt && !was.kitzelt && !was.froh;
    const alt = Object.fromEntries(["schlaeft", "morgens", "gaehnt", "wetter", "frei"].map((k) => [k, ruhig && stand.was[k]]));
    return { los: { ...jetzt.los, ...nimm(stand.los, WETTER) }, lage: { ...jetzt.lage, ...nimm(stand.lage, LICHT) }, was: { ...was, ...alt } };
}

// teile = was zuletzt da war, liste = dasselbe in der richtigen Reihenfolge, sicht = läuft gerade eine Überblendung der Ansicht.
// ding = was sie aufgestützt in der Hand hat ("" = sie liegt), gezeigt = dasselbe im letzten Bild, bis = bis zu welchem Bild sie es ohne Tätigkeit behält
const neueSeite = (stand, vorher) => ({ stand, teile: null, liste: [], blass: new Map(), ansicht: null, sicht: null, ding: vorher?.ding ?? "", gezeigt: "", bis: vorher?.bis ?? 0 });
const istAuf = (ansicht) => ansicht.endsWith(" auf");
const laeuft = (sicht, n) => !!sicht && n - sicht.ab < SANFT.length;

// Merkt sich, welche Teile gerade kommen oder gehen, und gibt sie halb durchsichtig weiter. Was geht, liegt unter allem anderen.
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
        // Neue Pose oder aufgestützt etwas anderes in der Hand: Was sie trägt und hält, ist dort gleich ganz da, überblendet wird das ganze Bild. Das alte behält solange, was es hatte.
        // Einzeln überblendet sähe man zwischen zwei Dingen kurz die Hände am Kinn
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
    // Wechselt gerade die Pose, liegt das neue Bild halb durchsichtig über dem alten
    const mitPose = (seite, bild) => {
        const { sicht } = seite;
        if (!sicht?.teile || !laeuft(sicht, n)) return bild.kacheln;
        const alt = tier.schicht({ ...lageVon(seite), ansicht: sicht.alt, ding: sicht.ding, weich: () => blinzeln(sicht.teile) });
        return alt.kacheln.map((a, i) => a + blass(bild.kacheln[i], POSE[n - sicht.ab]));
    };
    if (s.wechsel) {
        const { art, ab, von, nach } = s.wechsel;
        if (gleich(nach.stand, jetzt)) nach.stand = jetzt;
        // Die alte Szene behält ihre Pose, die neue nimmt gleich die richtige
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
