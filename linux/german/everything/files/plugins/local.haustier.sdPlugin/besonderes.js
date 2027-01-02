// Feiertage und seltene Überraschungen, für alle Tiere gleich. Achtung, hier steht alles: Wer sich überraschen lassen will, liest nicht weiter.
//
// Zwei Dinge gibt es:
//   Schmuck   steht an einem Feiertag den ganzen Tag da (SCHMUCK), hinter dem Tier
//   Auftritt  dauert ein paar Sekunden (AUFTRITTE): Jemand läuft oder fliegt vorbei. Wann, entscheidet umsehen.js und legt { art, bei } in lage.auftritt
// Hier wird nur gerechnet und gezeichnet, nichts gemerkt. Fehlen lage.fest, lage.auftritt und lage.regenbogen, bleibt jedes Bild genau wie ohne diese Datei.

// ---- Kalender ----

function ostersonntag(jahr) {
    const [a, b, c] = [jahr % 19, Math.floor(jahr / 100), jahr % 100];
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const s = h + l - 7 * m + 114;
    return new Date(jahr, Math.floor(s / 31) - 1, (s % 31) + 1, 12);
}
const FESTE = { "02-14": "valentin", "04-01": "april", "05-04": "sternentag", "08-08": "katzentag", "10-31": "halloween", "12-06": "nikolaus", "12-24": "weihnachten", "12-25": "weihnachten", "12-26": "weihnachten" };

// tag = "MM-TT". Leer = kein besonderer Tag
function festAm(tag, jahr) {
    const [monat, t] = tag.split("-").map(Number);
    const datum = new Date(jahr, monat - 1, t, 12);
    const seitOstern = Math.round((datum - ostersonntag(jahr)) / 86400000);
    if (seitOstern >= -2 && seitOstern <= 1) return "ostern"; // Karfreitag bis Ostermontag
    return FESTE[tag] ?? (t === 13 && datum.getDay() === 5 ? "freitag13" : "");
}

// ---- Auftritte ----

// Zwei Bilder je Figur (Beine, Flügel, Lichter), alle schauen nach rechts. Höchstens 8 Zeilen hoch, sonst käme sie bei Miu klein über die Augen.
// weg: boden = läuft, huepft = läuft mit Sprüngen, luft = schwebt oben vorbei, haelt = bleibt in der Mitte kurz stehen
const zweimal = (oben, a, b) => [[...oben, a], [...oben, b]];
const AUFTRITTE = {
    hase: {
        dauer: 28, weg: "huepft",
        bild: zweimal(["___w_w__", "___r_w__", "___wwww_", "___wwewr", "_wwwwww_", "wwwwwww_"], "_ww__ww_", "ww____ww"),
        farben: { w: "#FFFFFF", r: "#FF9FB8", e: "#1B2145" },
    },
    geist: {
        dauer: 32, weg: "luft",
        bild: zweimal(["__www__", "_wwwwl_", "_wewel_", "_wwwwl_", "_wwoll_", "wwwwwll"], "w_w_w_l", "_w_w_l_"),
        farben: { w: "#FFFFFF", l: "#CFC8EE", e: "#1B2145", o: "#1B2145" },
    },
    katze: {
        dauer: 26, weg: "boden",
        bild: zweimal(["k______k_k", "k______kkk", "_k_____kgk", "_kkkkkkkkk", "__kkkkkkk_"], "__k_k_k_k_", "_k__kk___k"),
        farben: { k: "#15151D", g: "#A9E34B" },
        nachts: { k: "#7A7F9E", g: "#D8F5A2" },
    },
    schlitten: {
        dauer: 30, weg: "luft",
        bild: zweimal(["____________b_b_", "__rw________bbb_", "__hw____yyyybben", "s_rrs_yy_bbbbb__", "_sssss___bbbbb__"], "gg_ggg___b___b__", "gg_ggg____b_b___"),
        farben: { r: "#D6293E", w: "#FFFFFF", h: "#F2C9A0", s: "#A61E4D", g: "#FFD43B", y: "#FFD43B", b: "#8D5A2B", e: "#1B2145", n: "#FF2D3D" },
    },
    ufo: {
        dauer: 34, weg: "haelt",
        bild: ["yslsysl", "lsyslsy"].map((lichter) => ["___ggg___", "__gaaag__", "__gaeag__", "_sssssss_", `s${lichter}s`, "__ddddd__"]),
        farben: { g: "#A5D8FF", a: "#69DB7C", e: "#1B2145", s: "#ADB5BD", d: "#868E96", y: "#FFE066", l: "#FF8787" },
    },
    ballon: {
        dauer: 52, weg: "luft",
        bild: [["__rrr__", "_rwrwr_", "rrwrwrr", "rrwrwrr", "_rwrwr_", "__rrr__", "__b_b__", "__bbb__"]],
        farben: { r: "#E8590C", w: "#FFF3BF", b: "#7F4F24" },
    },
    enten: {
        dauer: 44, weg: "boden",
        bild: zweimal(["______________ww_", "______________weo", "_yy__yy__yy_wwww_", "yyy_yyy_yyy_wwww_"], "_o___o___o___oo__", "o___o___o____o_o_"),
        farben: { w: "#FFFFFF", y: "#FFD43B", o: "#F76707", e: "#1B2145" },
    },
    brief: {
        dauer: 30, weg: "luft",
        bild: [["f_wwwww_f", "ffwlwlwff", "_fwrlrwf_", "__wwrww__", "__wwwww__"], ["__wwwww__", "_fwlwlwf_", "ffwrlrwff", "f_wwrww_f", "__wwwww__"]],
        farben: { f: "#FFC9DE", w: "#FFFFFF", l: "#E3C8D4", r: "#E03163" },
    },
    schnuppe: {
        dauer: 9, weg: "faellt",
        bild: [["________tt", "_____ttt__", "_s_mmm____", "sssm______", "_s________"]],
        farben: { s: "#FFFFFF", m: "#FFF3BF", t: "#9FB4F0" },
    },
    kopfstand: { dauer: 24 },
};

// Was an welchem Fest am liebsten kommt, und was an jedem Tag passt
const ZUM_FEST = { valentin: ["brief"], april: ["kopfstand"], ostern: ["hase"], sternentag: ["ufo"], katzentag: ["katze"], freitag13: ["katze"], halloween: ["geist", "geist", "katze"], nikolaus: ["schlitten"], weihnachten: ["schlitten"] };
function passende(los, lage) {
    const trocken = !los.regen && !los.schnee;
    return lage.nacht || lage.stunde >= 21 ? ["ufo", ...(trocken ? ["schnuppe", "schnuppe"] : [])] : ["enten", ...(trocken ? ["ballon"] : [])];
}

// Wo eine Figur gerade ist, in Punkten eines Felds der Breite B, dessen Boden bei Zeile unten aufhört
function platz(a, bei, B, unten) {
    const [b, h] = [a.bild[0][0].length, a.bild[0].length];
    let f = bei / (a.dauer - 1);
    if (a.weg === "haelt") f = f < 0.3 ? f * 1.6 : f < 0.75 ? 0.48 : 0.48 + (f - 0.75) * 2.08;
    const x = Math.round(-b + f * (B + b));
    if (a.weg === "faellt") return [B - 4 - Math.round(f * (B + 4)), Math.round(f * 4) - 1];
    if (a.weg === "luft" || a.weg === "haelt") return [x, h > 7 ? 0 : Math.floor(bei / 4) % 2];
    return [x, unten - h - (a.weg === "huepft" ? [0, 2, 3, 2][bei % 4] : 0)];
}

// Für die Pixeltiere, ganz zum Schluss über alles. abdunkeln(x, y) macht einen Punkt dunkler: der Rand, ohne den eine weiße Figur vor einem hellen Tier untergeht
function auftreten({ male, abdunkeln, L, B, lage }) {
    const a = AUFTRITTE[lage.auftritt?.art];
    if (!a?.bild) return;
    const { bei } = lage.auftritt;
    const [x, y] = platz(a, bei, B, 17);
    const bild = a.bild[Math.floor(bei / 2) % a.bild.length];
    const da = (i, j) => (bild[j]?.[i] ?? "_") !== "_";
    for (let j = -1; j <= bild.length; j++) for (let i = -1; i <= bild[0].length; i++) if (!da(i, j) && (da(i - 1, j) || da(i + 1, j) || da(i, j - 1) || da(i, j + 1))) abdunkeln(L + x + i, y + j);
    male(L + x, y, bild, (lage.nacht && a.nachts) || a.farben);
}

// Das ganze Bild steht auf dem Kopf. Groß tauschen dafür auch die Tasten den Platz.
function kopfueber(bild, gross) {
    const drehen = (s) => `<g transform="rotate(180 72 72)">${s}</g>`;
    if (gross) return bild.map(drehen).reverse();
    const ab = bild.indexOf(">") + 1;
    return bild.slice(0, ab) + drehen(bild.slice(ab, -"</svg>".length)) + "</svg>";
}

// ---- Schmuck ----

const HERZCHEN = ["r_r", "rrr", "_r_"];
const EI = ["_a_", "aba", "bab", "_a_"];
const KUERBIS = ["_g__", "oooo", "yoyo", "oooo"];
const STIEFEL = ["yg__", "www_", "rrr_", "rrr_", "rrrr", "rrrr"];
const GESCHENK = ["y__y", "_yy_", "ryyr", "yyyy", "ryyr"];
const BAUM = ["__s___", "__g___", "_ggg__", "_gag__", "ggggg_", "bggga_", "ggggg_", "__k___", "__k___"];
const EIER = [{ a: "#FF8FB4", b: "#FFFFFF" }, { a: "#4DABF7", b: "#FFE066" }, { a: "#69DB7C", b: "#FFFFFF" }, { a: "#9775FA", b: "#FFD8A8" }];
const REGENBOGEN = ["#FF6B6B", "#FFA94D", "#FFE066", "#69DB7C", "#74C0FC"];

// Für die Pixeltiere, nach dem Boden und vor dem Tier: Es steht also davor
function schmuecken({ male, setze, L, R, n, gross, lage }) {
    const halb = Math.floor(n / 2);
    if (lage.regenbogen) {
        const [mx, my, r] = gross ? [8.5, 17, 16.5] : [8.5, 12, 11.5];
        for (let y = 0; y < 16; y++) for (let x = L; x < R; x++) {
            const band = Math.floor(r - Math.hypot(x - mx, y - my));
            if (band >= 0 && band < REGENBOGEN.length) setze(x, y, REGENBOGEN[band]);
        }
    }
    const rechts = gross ? 20 : 14;
    if (lage.fest === "valentin") {
        for (const [i, x] of (gross ? [-5, -1, 16, 21] : [0, 15]).entries()) {
            const y = 14 - ((Math.floor(n / 3) + i * 9) % 18);
            male(x + (Math.floor(n / 6 + i) % 2), y, HERZCHEN, { r: i % 2 ? "#FF8FB4" : "#E03163" });
        }
    } else if (lage.fest === "ostern") for (const [i, x] of (gross ? [15, 0, -6, 21] : [15, 0]).entries()) male(x, 13, EI, EIER[i]);
    else if (lage.fest === "halloween") for (const x of gross ? [-6, rechts] : [rechts]) male(x, 13, KUERBIS, { g: "#2B8A3E", o: "#F76707", y: halb % 5 ? "#FFE066" : "#FFA94D" });
    else if (lage.fest === "nikolaus") male(rechts, 11, STIEFEL, { y: "#FFD43B", g: "#69DB7C", w: "#FFFFFF", r: "#D6293E" });
    else if (lage.fest === "weihnachten") {
        const an = Math.floor(n / 4) % 2;
        male(rechts, 12, GESCHENK, { y: "#FFD43B", r: "#C2255C" });
        if (gross) male(-6, 8, BAUM, { s: "#FFE066", g: "#2B8A3E", a: an ? "#FF6B6B" : "#FFE066", b: an ? "#74C0FC" : "#FF6B6B", k: "#7F4F24" });
    }
}

// ---- Dasselbe für die gemalten Tiere ----

const kugel = (x, y, rx, ry, farbe, deckkraft = 1) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${farbe}" fill-opacity="${deckkraft}"/>`;
const kante = 'stroke="#2B2F63" stroke-width="4" stroke-linejoin="round"';
// Gezeichnet um 0,0 herum in einen Kreis mit Radius 50, wie die Figuren in gemalt.js
const GEMALT = {
    ei: ({ a, b }) => `<path fill="${a}" ${kante} d="M0-42C20-42 33-10 33 10A33 32 0 0 1-33 10C-33-10-20-42 0-42Z"/><path fill="none" stroke="${b}" stroke-width="7" stroke-linejoin="round" d="M-29 6L-19-4L-9 6L0-4L9 6L19-4L29 6"/>` + kugel(-11, 24, 4.5, 4.5, b) + kugel(11, 24, 4.5, 4.5, b) + kugel(-11, -20, 5, 8, "#FFFFFF", 0.6),
    kuerbis: (hell) =>
        `<path fill="#3F8F4A" ${kante} d="M-5-22C-6-34-2-40 9-43L13-35C6-32 6-28 7-22Z"/>` + kugel(0, 8, 46, 32, "#2B2F63") + kugel(-22, 8, 21, 28, "#E8650A") + kugel(22, 8, 21, 28, "#E8650A") + kugel(0, 8, 21, 29, "#FF8A2A") +
        `<path fill="${hell ? "#FFE98A" : "#FFB84D"}" d="M-26 4L-17-11L-8 4ZM8 4L17-11L26 4ZM-27 14L-15 18L-8 14L0 19L8 14L15 18L27 14C20 32-20 32-27 14Z"/>`,
    stiefel: () => kugel(-12, -34, 9, 9, "#FFD36E") + kugel(8, -36, 9, 9, "#8FE3B0") + `<path fill="#D6293E" ${kante} d="M-24-24H18V6C36 10 44 20 42 38H-24Z"/><rect x="-30" y="-32" width="54" height="17" rx="8" fill="#FFFFFF" ${kante}/>`,
    geschenk: () => `<rect x="-36" y="-12" width="72" height="52" rx="5" fill="#C2355F" ${kante}/><path fill="#FFD36E" d="M-8-12H8V40H-8Z"/><path fill="#FFD36E" ${kante} d="M0-13C-12-40-36-36-28-22C-24-14-10-13 0-13C10-13 24-14 28-22C36-36 12-40 0-13Z"/>`,
};

// Ein Regenbogenstück um mx, my, von Winkel a bis e in Grad, als Liste sich nicht überdeckender Bögen
const bogen = (mx, my, r, dicke, a, e) => REGENBOGEN.map((farbe, i) => {
    const [x0, y0, x1, y1] = [a, e].flatMap((w) => [mx + (r - i * dicke) * Math.cos((w * Math.PI) / 180), my - (r - i * dicke) * Math.sin((w * Math.PI) / 180)]).map((z) => Math.round(z * 10) / 10);
    return `<path fill="none" stroke="${farbe}" stroke-width="${dicke}" stroke-opacity="0.5" d="M${x0} ${y0}A${r - i * dicke} ${r - i * dicke} 0 0 1 ${x1} ${y1}"/>`;
}).join("");

// Gibt Effekte zurück, wie sie gemalt.js zusammensetzt. ruhig = nichts Wichtiges los, nur dann gibt es Schmuck. figuren, figur, punkte kommen aus gemalt.js.
// Die Plätze unten passen zu Miu, deren Gesicht in der Mitte liegt. Bei Yoru liegt es je Szene woanders, sie gibt eigene mit: boden (Unterkante für alles, was läuft), hoch (klein: Platz darüber bis zum Gesicht),
// frei (klein: freie Breite links und rechts vom Gesicht), spalten (x der steigenden Herzen), ecken (links, rechts, bei nur einem Stück gilt rechts), regenbogen (Kacheln, nur groß).
function gemalt({ n, gross, lage, ruhig, werkzeug: { figuren, figur, punkte }, plaetze }) {
    const mit = [];
    if (lage.regenbogen && ruhig) {
        // Er spart die mittlere Spalte aus, also Gesicht und Haare
        const s = gross ? bogen(440, 660, 640, 15, 180, 0) : "";
        if (gross) for (const i of plaetze?.regenbogen ?? [0, 1, 3, 4, 5, 9]) mit.push({ x: 184 * (i % 5) + 72, y: 184 * Math.floor(i / 5) + 72, rx: 71, ry: 71, s });
        else {
            // Er endet so weit außen, dass er neben dem Gesicht bleibt: innerster Bogen Radius 114, höchstens 30 Punkte vom Rand
            const [links, rechts] = (plaetze?.frei ?? [144, 144]).map((frei) => Math.min(30, frei - 2));
            const bis = (breit) => Math.max(112, 180 - (Math.acos((72 - breit) / 114) * 180) / Math.PI);
            mit.push({ x: links / 2, y: 33, rx: links / 2, ry: 33, s: bogen(72, 150, 142, 4, 172, bis(links)) }, { x: 144 - rechts / 2, y: 33, rx: rechts / 2, ry: 33, s: bogen(72, 150, 142, 4, 180 - bis(rechts), 8) });
        }
    }
    if (lage.fest && ruhig) {
        const [links, rechts] = plaetze?.ecken ?? (gross ? [[32, 478, 54], [848, 478, 54]] : [[17, 125, 30], [127, 125, 30]]);
        const hin = ([x, y, g], s, grad = 0) => mit.push(figur(x, y, g, s, grad));
        if (lage.fest === "valentin") {
            for (const [i, x] of (plaetze?.spalten ?? (gross ? [40, 250, 640, 840] : [15, 129])).entries()) {
                const weit = (Math.floor(n / 2) + i * 5) % 16;
                mit.push(figur(x + (weit % 2 ? 4 : 0), (gross ? 500 : 138) - weit * (gross ? 31 : 8.4), gross ? 44 : 17, figuren.herz(i % 2 ? "#FF9CC0" : "#FF6F9C"), weit % 2 ? 8 : -8));
            }
        } else if (lage.fest === "ostern") {
            hin(links, GEMALT.ei(EIER[1]), -12);
            hin(rechts, GEMALT.ei(EIER[0]), 12);
        } else if (lage.fest === "halloween") hin(rechts, GEMALT.kuerbis(Math.floor(n / 2) % 5));
        else if (lage.fest === "nikolaus") hin(rechts, GEMALT.stiefel());
        else if (lage.fest === "weihnachten") hin(rechts, GEMALT.geschenk());
    }
    const a = AUFTRITTE[lage.auftritt?.art];
    if (a?.bild) {
        const { bei } = lage.auftritt;
        const laeuft = a.weg === "boden" || a.weg === "huepft";
        const [breit, hoch] = gross ? [880, 512] : [144, 144];
        const boden = plaetze?.boden ?? hoch;
        // Unterste Zeile. Steht die Figur über dem Gesicht, muss auch ihr Umriss noch darüber bleiben
        const unten = (p) => Math.floor((boden < hoch ? boden - p * 0.35 : boden) / p);
        // Klein nur so groß, wie zwischen Boden und Gesicht Platz ist, beim Hüpfen drei Zeilen mehr
        const zeilen = a.bild[0].length + (a.weg === "huepft" ? 3.35 : 0.35);
        const passt = (p) => !plaetze?.hoch || (unten(p) - zeilen) * p >= boden - plaetze.hoch;
        const p = gross ? 14 : laeuft ? [5, 4].find(passt) ?? 3 : 4;
        const [x, y] = platz(a, bei, Math.floor(breit / p), unten(p));
        const [bild, farben] = [a.bild[Math.floor(bei / 2) % a.bild.length], (lage.nacht && a.nachts) || a.farben];
        const figurBild = punkte(x * p, y * p, p, bild, farben);
        const umriss = punkte(x * p, y * p, p, bild.map((z) => z.replace(/[a-z]/g, "a")), { a: "#2B2F63" }).s;
        // Der Umriss steht ein wenig über
        mit.push({ ...figurBild, rx: figurBild.rx + p * 0.35, ry: figurBild.ry + p * 0.35, s: `<g stroke="#2B2F63" stroke-width="${p * 0.7}">${umriss}</g>${figurBild.s}` });
    }
    return mit;
}

module.exports = { AUFTRITTE, ZUM_FEST, festAm, passende, auftreten, schmuecken, kopfueber, gemalt };
