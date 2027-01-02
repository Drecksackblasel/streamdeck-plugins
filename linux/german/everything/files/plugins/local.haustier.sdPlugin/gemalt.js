// Werkzeuge für alle gemalten Figuren und Tiere: lädt die fertigen Bilder und zeichnet weiche Effekte darüber. Was wann zu sehen ist, steht in maler.js (Yoru: tiere/yoru.js),
// Jahreszeiten und Wetter in jahreszeit.js, die weichen Wechsel in uebergang.js.
//
// Die Bilder liegen als Pakete <outfit>-<bewegung>-<gross|klein>.json bereit, gebaut mit bauen.py in werkzeug-gemeinsam, entwurf-miu und entwurf-yoru:
//   { bilder: N, grund: [N mal [Kachel, ...]], lagen: { <teil>: [N mal [Kachel oder null, ...]] } }
//   Kachel = Base64 ohne Vorsatz, grund als JPEG, lagen als PNG mit Durchsichtigkeit. klein hat 1 Kachel, groß 15.
// Fehlt ein Paket oder ein Teil, wird ohne es weitergezeichnet.
//
// Effekte liegen in einem gemeinsamen Feld: klein 144 x 144, groß 880 x 512. Davon zeigt jede Kachel 144 x 144 ab Punkt (184 x Spalte, 184 x Zeile),
// die 40 Punkte dazwischen fallen in die Lücken zwischen den Tasten. Ein Effekt steht nur in den Kacheln, die er berührt. Sonst würden sie unnötig neu gesendet.
//
// Der Zeichner der Stream-Deck-Software (Qt) kann nur einfache Formen: keine Filter, Masken, CSS, <use> oder achtstelligen Farben.
const fs = require("node:fs");
const path = require("node:path");

const HOECHSTENS = 4; // Pakete im Speicher, für alle Figuren zusammen. Reicht auch für Yoru groß: Ruhe und Tanz, dazu nah Ruhe und Kitzeln
const NOCHMAL_MS = 60 * 1000; // so lange gilt ein fehlendes Paket als fehlend
const KACHEL = 144;
const ABSTAND = 184;

// ---- Pakete ----

const pakete = new Map(); // Datei -> Paket, das zuletzt benutzte steht hinten
const fehlt = new Map(); // Datei -> bis wann nicht noch einmal versucht wird

function paket(ordner, name) {
    const datei = path.join(ordner, `${name}.json`);
    let p = pakete.get(datei);
    if (!p) {
        if (Date.now() < (fehlt.get(datei) ?? 0)) return null;
        try {
            p = JSON.parse(fs.readFileSync(datei, "utf8"));
            if (!Array.isArray(p?.grund) || !p.grund.length) throw new Error("leer");
            fehlt.delete(datei);
        } catch {
            fehlt.set(datei, Date.now() + NOCHMAL_MS);
            return null;
        }
    }
    pakete.delete(datei);
    pakete.set(datei, p);
    if (pakete.size > HOECHSTENS) pakete.delete(pakete.keys().next().value);
    return p;
}

// Ein Stück Bild aus einem Paket oder null
function stueck(bilder, nr, kachel) {
    const daten = Array.isArray(bilder) && bilder.length ? bilder[nr % bilder.length]?.[kachel] : null;
    return typeof daten === "string" && daten ? daten : null;
}

// Plätze von Augen, Mund und Dingen aus orte.json, dem ersten Ordner, der eine lesbare hat. {} = keine da
function orteLesen(...ordner) {
    for (const o of new Set(ordner)) {
        try {
            return JSON.parse(fs.readFileSync(path.join(o, "orte.json"), "utf8")) ?? {};
        } catch {}
    }
    return {};
}
const istPunkt = (p) => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite);

// Dieselbe Schreibweise wie coverBild im Medien-Plugin
const eingebettet = (art, daten) => `<image x="0" y="0" width="144" height="144" xlink:href="data:image/${art};base64,${daten}"/>`;

// ---- Effekte ----

const rund = (z) => Math.round(z * 10) / 10;
const linie = (d, farbe, dicke, deckkraft = 1) =>
    `<path fill="none" stroke="${farbe}" stroke-width="${dicke}" stroke-opacity="${deckkraft}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const kreis = (x, y, r, farbe, deckkraft = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${farbe}" fill-opacity="${deckkraft}"/>`;

// Alle Figuren sind um den Punkt 0,0 herum gezeichnet und passen in einen Kreis mit Radius 50.
// Helle Figuren haben einen dunklen Rand, sonst verschwinden sie am Tag vor den weißen Wolken.
const SCHATTEN = "#2B2F63";
const HERZ = "M0 38C-14 25-42 9-42-14C-42-31-29-40-17-40C-9-40-2-36 0-28C2-36 9-40 17-40C29-40 42-31 42-14C42 9 14 25 0 38Z";
const STERN = "M0-46C3-10 10-3 46 0C10 3 3 10 0 46C-3 10-10 3-46 0C-10-3-3-10 0-46Z";
const TROPFEN = "M0-44C16-16 27 0 27 16A27 27 0 0 1-27 16C-27 0-16-16 0-44Z";
const FAHNE = "M-2 28V-38C2-22 26-20 22 4C18-10 6-12-2-14";
const FLUEGEL = "M2-4C8-34 30-46 44-40C46-20 34-4 10 2C26 4 32 18 24 32C14 34 4 18 2 4Z";
const FLUEGEL_INNEN = "M8-6C13-25 27-35 38-33C38-20 28-8 8-2ZM9 6C20 8 25 17 21 26C15 26 10 16 9 6Z";

const figuren = {
    herz: (farbe = "#FF7FA8") =>
        `<path fill="${farbe}" stroke="#fff" stroke-opacity="0.85" stroke-width="5" stroke-linejoin="round" d="${HERZ}"/><ellipse cx="-21" cy="-21" rx="9" ry="6" fill="#fff" fill-opacity="0.65"/>`,
    note: (farbe = "#FFE59A") =>
        [["#3B2F63", 9, 0.55], [farbe, 3, 1]]
            .map(([f, dicke, d]) => `<g fill="${f}" fill-opacity="${d}" stroke="${f}" stroke-opacity="${d}" stroke-width="${dicke}" stroke-linejoin="round"><ellipse cx="-14" cy="29" rx="13" ry="10"/><path d="${FAHNE}"/></g>`)
            .join("") + kreis(-18, 26, 3.5, "#fff", 0.8),
    noten: (farbe = "#FFB8DA") =>
        [["#3B2F63", 9, 0.55], [farbe, 3, 1]]
            .map(([f, dicke, d]) => `<g fill="${f}" fill-opacity="${d}" stroke="${f}" stroke-opacity="${d}" stroke-width="${dicke}" stroke-linejoin="round"><ellipse cx="-26" cy="28" rx="12" ry="9"/><ellipse cx="18" cy="22" rx="12" ry="9"/><path d="M-17 28V-24L30-32V22H26V-18L-13-11V28Z"/></g>`)
            .join("") + kreis(-30, 25, 3.5, "#fff", 0.8),
    stern: (farbe = "#FFFDF2", schein = "#BFD4FF") => kreis(0, 0, 24, schein, 0.25) + `<path fill="${farbe}" d="${STERN}"/>`,
    flocke: () => kreis(0, 0, 47, "#3F5FA8", 0.2) + kreis(0, 0, 39, "#3F5FA8", 0.32) + kreis(0, 0, 32, "#fff", 0.97),
    tropfen: () => `<path fill="#6FC3FF" fill-opacity="0.95" stroke="#2F6FB8" stroke-opacity="0.75" stroke-width="4" d="${TROPFEN}"/>` + kreis(-9, 14, 7, "#fff", 0.8),
    // schlag: 1 = Flügel offen, kleiner = halb zu
    schmetterling: (schlag = 1) =>
        [1, -1]
            .map((s) => `<g transform="scale(${rund(s * schlag)} 1)"><path fill="#1A2E7A" stroke="#101C4E" stroke-width="3" stroke-linejoin="round" d="${FLUEGEL}"/><path fill="#74F0FF" d="${FLUEGEL_INNEN}"/></g>`)
            .join("") + linie("M0-16V20M0-16L-8-32M0-16L8-32", "#142A66", 3.5),
    zett: () => linie("M-26-28H26L-26 28H26", SCHATTEN, 22, 0.55) + linie("M-26-28H26L-26 28H26", "#E4E9FF", 12),
    streifen: (farbe) => `<rect x="-42" y="-20" width="84" height="40" rx="12" fill="${farbe}" fill-opacity="0.95"/><rect x="-34" y="-14" width="68" height="10" rx="5" fill="#fff" fill-opacity="0.45"/>`,
    punkt: (farbe) => kreis(0, 0, 48, SCHATTEN, 0.35) + kreis(0, 0, 38, farbe, 0.97) + kreis(-12, -14, 12, "#fff", 0.55),
    schlange: (farbe) => linie("M-36 10C-24-26-10-26 0 0C10 26 24 26 36-10", farbe, 14, 0.95),
    // Funken eines Feuerwerks, stufe 0 bis 3
    funken: (farbe, stufe) => {
        if (!stufe) return kreis(0, 0, 16, farbe, 0.35) + kreis(0, 0, 8, "#fff", 0.95);
        const [von, bis, d, schein] = [[], [4, 26, 1, 0.3], [18, 44, 0.95, 0], [38, 47, 0.55, 0]][stufe];
        // Außen lange, innen kurze Funken, jeder etwas anders lang
        const strahlen = Array.from({ length: 18 }, (_, i) => [Math.cos((i * Math.PI) / 9), Math.sin((i * Math.PI) / 9), i % 2 ? 0.5 + (i % 3) * 0.06 : 0.88 + (i % 5) * 0.03]);
        return (
            (schein ? kreis(0, 0, 18, farbe, schein) + kreis(0, 0, 9, "#fff", 0.6) : "") +
            linie(strahlen.map(([c, s, w]) => `M${rund(c * von * w)} ${rund(s * von * w)}L${rund(c * bis * w)} ${rund(s * bis * w)}`).join(""), farbe, 2.2, d) +
            strahlen.map(([c, s, w], i) => kreis(rund(c * bis * w), rund(s * bis * w), i % 2 ? 1.5 : 2.3, "#fff", d)).join("")
        );
    },
    blase: () =>
        `<path fill="#fff" fill-opacity="0.96" stroke="#D9541E" stroke-width="4" stroke-linejoin="round" d="M0-44C27-44 43-29 43-8C43 13 27 27 2 27C-3 27-8 26-12 25L-32 38L-26 18C-37 12-43 3-43-8C-43-29-27-44 0-44Z"/>` +
        `<path fill="#F0601C" d="M-7-34C-7-38 7-38 7-34L4-3C3 1-3 1-4-3Z"/>` + kreis(0, 13, 6.5, "#F0601C"),
    batterie: (strich) =>
        // Dunkel hinterlegt, darauf der helle Rahmen
        `<rect x="-48" y="-27" width="87" height="54" rx="15" fill="${SCHATTEN}" fill-opacity="0.85"/><rect x="37" y="-13" width="12" height="26" rx="6" fill="${SCHATTEN}" fill-opacity="0.85"/>` +
        `<rect x="-42" y="-21" width="75" height="42" rx="10" fill="#14172B" stroke="#fff" stroke-width="4.5"/><rect x="38" y="-8" width="7" height="16" rx="3.5" fill="#fff"/>` +
        (strich ? '<rect x="-35" y="-14" width="13" height="28" rx="4" fill="#FF5A67"/>' : ""),
    // Was der Wind mitnimmt, je Jahreszeit
    bluete: (farbe = "#FFB3CF") => `<path fill="${farbe}" stroke="#C65A8A" stroke-opacity="0.6" stroke-width="4" stroke-linejoin="round" d="M0 44C-34 22-36-16-10-44L0-32L10-44C36-16 34 22 0 44Z"/><path fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="4" stroke-linecap="round" d="M0 30V-12"/>`,
    halm: (farbe = "#7CC46A") => `<path fill="${farbe}" stroke="#2F6B3A" stroke-opacity="0.65" stroke-width="4" stroke-linejoin="round" d="M0-46C26-20 24 16 0 46C-24 16-26-20 0-46Z"/><path fill="none" stroke="#E6FFD9" stroke-opacity="0.65" stroke-width="3.5" stroke-linecap="round" d="M0 40V-28M0 14L10 0M0 2L-10-12"/>`,
    blatt: (farbe) =>
        `<path fill="${farbe}" stroke="#7A2F1C" stroke-opacity="0.7" stroke-width="4" stroke-linejoin="round" d="M0-46L9-27L24-34L20-13L42-12L28 4L34 17L7 20L3 45H-3L-7 20L-34 17L-28 4L-42-12L-20-13L-24-34L-9-27Z"/><path fill="none" stroke="#FFE3B0" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round" d="M0 20V-26M0 12L-20-2M0 12L20-2"/>`,
    staub: () => linie("M-44 6C-26-2-8-2 8 6M-18-16C-4-22 14-22 30-14", "#EAF4FF", 5, 0.55) + kreis(22, 10, 7, "#fff", 0.95) + kreis(-6, 20, 5, "#fff", 0.85) + kreis(40, -8, 5, "#fff", 0.9) + kreis(-30, -10, 4, "#fff", 0.8),
    blitz: (schein = "#A9B8FF", farbe = "#C9D4FF") => {
        const d = "M10-48L-12-10L6-6L-14 24L2 26L-10 48";
        return linie(d, schein, 16, 0.25) + linie(d, farbe, 8, 0.5) + linie(d, "#FFFFFF", 3, 0.95);
    },
    aufnahme: () => kreis(0, 0, 46, "#FF2D4A", 0.3) + kreis(0, 0, 28, "#FF2D4A") + kreis(-9, -10, 7, "#fff", 0.6),
    dampf: (welle) => {
        const d = welle ? "M-16 36C-30 22-4 8-16-8C-24-20-12-28-14-34M14 38C2 26 26 12 14-4C6-16 16-24 14-30" : "M-16 36C-4 22-30 8-16-8C-6-20-20-28-16-34M14 38C26 26 2 12 14-4C22-16 10-24 14-30";
        return linie(d, SCHATTEN, 13, 0.28) + linie(d, "#fff", 8, 0.85);
    },
    // Sonne mit weichem Schein. Der Radius 50 ist der äußerste Schein
    sonne: () => [[50, 0.13], [37, 0.17], [26, 0.28], [17, 0.95]].map(([r, d]) => kreis(0, 0, r, r === 17 ? "#FFFBEA" : "#FFF0B8", d)).join(""),
    // Für die eigenen Überraschungen und die Umgebung der einzelnen Figuren
    // Sternschnuppe, fliegt nach links unten
    komet: () => [[16, 0.22, "#4F8DF5"], [10, 0.5, "#6FA4FF"], [5, 0.95, "#FFFFFF"]].map(([dicke, d, farbe], i) => linie(`M-32 22L${[46, 32, 18][i]} ${[-32, -22, -12][i]}`, farbe, dicke, d)).join("") + kreis(-32, 22, 26, "#4F8DF5", 0.35) + `<g transform="translate(-32 22) scale(0.42)"><path fill="#FFFDF2" d="${STERN}"/></g>` + kreis(-32, 22, 6, "#fff"),
    // Weiches Licht, das schwebt (Irrlicht, Funke)
    licht: (farbe) => kreis(0, 0, 48, farbe, 0.16) + kreis(0, 0, 32, farbe, 0.3) + kreis(0, 0, 18, farbe, 0.85) + kreis(-4, -5, 8, "#fff", 0.85),
    flamme: (wechsel) =>
        `<g${wechsel ? ' transform="scale(-1 1)"' : ""}><path fill="#E8452E" stroke="#8F1F1A" stroke-opacity="0.5" stroke-width="3" stroke-linejoin="round" d="M4-48C10-30 32-20 34 8C36 32 20 46 0 46C-20 46-36 32-34 10C-33-4-24-10-22-24C-14-18-10-12-10-4C0-16 4-30 4-48Z"/>` +
        `<path fill="#FF9A2E" d="M4-22C8-8 24-2 24 16C24 32 14 42 0 42C-14 42-24 32-23 16C-22 8-16 4-14-4C-8 0-6 4-5 8C2 0 5-10 4-22Z"/><path fill="#FFE866" d="M1 4C4 12 13 16 13 26C13 35 7 40 0 40C-8 40-13 34-13 26C-12 18-3 14 1 4Z"/></g>`,
    rauch: () => [[-18, 12, 20], [16, 14, 22], [-2, -8, 24], [20, -18, 14], [-20, -22, 11]].map(([x, y, r]) => kreis(x, y, r, "#BCC4CF", 0.62)).join("") + kreis(-8, -14, 9, "#fff", 0.5),
    // Büschel Fell
    fluse: (farbe, rand) => `<path fill="${farbe}" stroke="${rand}" stroke-opacity="0.7" stroke-width="4" stroke-linejoin="round" d="M-40 10C-28-22 8-34 42-22C30-14 26-8 24 0C32 0 36 4 38 12C20 8 8 14-4 26C-8 18-12 16-18 16C-26 20-32 18-40 10Z"/>`,
    // Arm und Hand aus Schatten, unten läuft der Arm aus. oeffnet = gespreizte Finger
    schattenhand: (oeffnet) =>
        linie("M0 46V4", "#4A3A66", 15, 0.75) +
        linie(oeffnet ? "M0-4L-22-30M0-8V-40M0-4L22-30M-4 4L-26-6" : "M0-4L-13-34M0-8V-40M0-4L13-34M-4 4L-22-12", "#2F2448", 13, 0.9) +
        linie(oeffnet ? "M0-4L-22-30M0-8V-40M0-4L22-30M-4 4L-26-6" : "M0-4L-13-34M0-8V-40M0-4L13-34M-4 4L-22-12", "#7D67A8", 7, 0.95) +
        kreis(0, -2, 13, "#7D67A8", 0.95),
    // Streifen, die hinter etwas Schnellem herfliegen
    sausen: (farbe) => [[-46, 30, -26], [-30, 46, -4], [-46, 14, 18], [-12, 42, 34]].map(([a, b, y]) => linie(`M${a} ${y}H${b}`, farbe, 8, 0.8)).join(""),
    // Schwebendes Fenster mit Codezeilen, die nach oben laufen
    code: (schritt) =>
        `<rect x="-38" y="-32" width="76" height="64" rx="8" fill="#12152E" fill-opacity="0.66" stroke="#9DB8FF" stroke-opacity="0.8" stroke-width="1.6"/>` +
        ["#FF7B8A", "#FFD36E", "#7FE3A2"].map((f, i) => kreis(-31 + i * 6, -25.5, 1.9, f)).join("") +
        [0, 1, 2, 3, 4]
            .map((i) => {
                const [ein, lang, farbe] = CODE[(i + schritt) % CODE.length];
                return `<rect x="${-31 + ein}" y="${-17.5 + i * 9.4}" width="${lang}" height="4.6" rx="2.3" fill="${farbe}" fill-opacity="0.95"/>`;
            })
            .join(""),
};
const CODE = [[0, 34, "#E98B6A"], [7, 44, "#F4F6FF"], [7, 28, "#8FE3B0"], [14, 40, "#A9C1FF"], [14, 22, "#FFD98A"], [7, 36, "#F4F6FF"], [0, 14, "#E98B6A"], [0, 0, "#fff"]];

// Eine Figur im Feld: Mitte x, y, Durchmesser, dazu freiwillig Drehung in Grad, Deckkraft
const figur = (x, y, durchmesser, s, drehung = 0, deckkraft = 1) => ({
    x,
    y,
    rx: durchmesser / 2,
    ry: durchmesser / 2,
    s: `<g transform="translate(${rund(x)} ${rund(y)})${drehung ? ` rotate(${rund(drehung)})` : ""} scale(${Math.round(durchmesser * 10) / 1000})"${deckkraft < 1 ? ` opacity="${rund(deckkraft)}"` : ""}>${s}</g>`,
});
// Schräger Regenstrich ab x, y
const strich = (x, y, lang, dicke, deckkraft) => ({
    x: x - lang * 0.06,
    y: y + lang / 2,
    rx: lang * 0.06 + dicke,
    ry: lang / 2 + dicke,
    s: linie(`M${rund(x)} ${rund(y)}L${rund(x - lang * 0.12)} ${rund(y + lang)}`, "#DCEBFF", dicke, deckkraft),
});
// Lichtstrahlen von x, y nach rechts unten, wechsel = zwei Fassungen, damit es flimmert
const strahlen = (x, y, lang, wechsel) => {
    const s = [[14, 5], [31, 8], [49, 5], [68, 7]]
        .map(([grad, b], i) => {
            const [a, c] = [grad - b / 2, grad + b / 2].map((w) => (w * Math.PI) / 180);
            const weit = lang * (i % 2 ? 0.85 : 1);
            return `<path fill="#FFF3C4" fill-opacity="${(i + wechsel) % 2 ? 0.3 : 0.17}" d="M${x} ${y}L${rund(x + weit * Math.cos(a))} ${rund(y + weit * Math.sin(a))}L${rund(x + weit * Math.cos(c))} ${rund(y + weit * Math.sin(c))}Z"/>`;
        })
        .join("");
    return { x: x + lang / 2, y: y + lang / 2, rx: lang / 2, ry: lang / 2, s };
};
// Bild aus Punkten zu je p Pixeln, Ecke oben links
const punkte = (x, y, p, zeilen, farben) => {
    const [b, h] = [zeilen[0].length * p, zeilen.length * p];
    const s = zeilen.flatMap((z, j) => [...z.matchAll(/([a-z])\1*/g)].map((m) => `<path fill="${farben[m[1]]}" d="M${x + m.index * p} ${y + j * p}h${m[0].length * p}v${p}h-${m[0].length * p}z"/>`)).join("");
    return { x: x + b / 2, y: y + h / 2, rx: b / 2, ry: h / 2, s: `<g shape-rendering="crispEdges">${s}</g>` };
};
// Farbiger Schleier über alle Kacheln
const schleier = (farbe, deckkraft) => ({ ueberall: `<rect width="144" height="144" fill="${farbe}" fill-opacity="${deckkraft}"/>` });

const trifft = (e, x0, y0, x1, y1) => e.x + e.rx > x0 && e.x - e.rx < x1 && e.y + e.ry > y0 && e.y - e.ry < y1;

// Links und rechts vertauscht, für Figuren mit einer Richtung
const gespiegelt = (s) => `<g transform="scale(-1 1)">${s}</g>`;

// Halb durchsichtig, für alles, was weich kommt und geht. Bilder und Formen darin werden einzeln blasser
const blass = (s, deckkraft) => (deckkraft >= 1 ? s : `<g opacity="${Math.round(deckkraft * 100) / 100}">${s}</g>`);

// Setzt alles zusammen und gibt je Kachel den Inhalt ohne <svg> zurück. teile = Namen der Lagen von unten nach oben, [Name, Deckkraft] = gerade weich ein- oder ausgeblendet.
// augen = [x0, y0, x1, y1] im Feld, darüber kommt nie ein Effekt. Ein Effekt mit nur = [Kacheln] erscheint nur dort.
function schichten({ gross, paket, nr, teile, effekte, augen, ersatz }) {
    const sichtbar = effekte.filter((e) => e.ueberall || !trifft(e, ...augen));
    return Array.from({ length: gross ? 15 : 1 }, (_, i) => {
        const grund = stueck(paket?.grund, nr, i);
        let bild = grund ? eingebettet("jpeg", grund) : `<rect width="144" height="144" fill="${ersatz}"/>`;
        for (const teil of teile) {
            const [name, deckkraft] = Array.isArray(teil) ? teil : [teil, 1];
            const daten = stueck(paket?.lagen?.[name], nr, i);
            if (daten) bild += blass(eingebettet("png", daten), deckkraft);
        }
        const [x, y] = [ABSTAND * (i % 5), ABSTAND * Math.floor(i / 5)];
        bild += sichtbar.map((e) => (e.ueberall && (!e.nur || e.nur.includes(i)) ? e.ueberall : "")).join("");
        const hier = sichtbar.filter((e) => !e.ueberall && (!e.nur || e.nur.includes(i)) && trifft(e, x, y, x + KACHEL, y + KACHEL)).map((e) => e.s).join("");
        if (hier) bild += x || y ? `<g transform="translate(${-x} ${-y})">${hier}</g>` : hier;
        return bild;
    });
}
// Klein ein ganzes <svg>, groß 15 Teile ohne <svg> drumherum
function fertig(kacheln, gross) {
    if (gross) return kacheln;
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">${kacheln[0]}</svg>`;
}

module.exports = { KACHEL, ABSTAND, paket, orteLesen, istPunkt, figuren, figur, strich, strahlen, punkte, schleier, gespiegelt, blass, schichten, fertig };
