// Pikachu, Fan-Zeichnung. Was die Felder bedeuten, steht oben in zeichnung.js.
// Der Kopf ist nur 11 Punkte breit (Mitte Spalte 5), damit rechts der Blitzschwanz mit einer Lücke daneben passt.
const { figuren: f, figur, schleier } = require("../gemalt.js");

const farben = { o: "#FFD42E", d: "#E09A1E", b: "#2B2118", r: "#8A4B22", p: "#F0331E", m: "#6B3F1A", n: "#2B2118", e: "#2B1D1A", y: "#FFF6A8", w: "#FFFFFF" };
const OHR = ["bbb______", "_bbbo____", "__booo___", "___oooo__", "____oooo_"];
const SCHWANZ = ["___o", "_ooo", "oooo", "oood", "oo__", "_oo_", "oo__", "_rr_", "rr__"];
// Nur groß: Dort ist an den Seiten Platz für die ganzen Ohren und den breiten Blitz
const OHR_GROSS = ["bbbb_______", "_bbbbo_____", "__bbooo____", "____oooo___", "______oooo_"];
const SCHWANZ_GROSS = ["_______oo", "_____oooo", "___oooooo", "_oooooooo", "ooooooodd", "_ooodd___", "__oooo___", "_oood____", "__oo_____", "_rrr_____", "rrr______"];
const gespiegelt = (zeilen) => zeilen.map((z) => [...z].reverse().join(""));
const BLITZ = ["__y", "_yy", "yyy", "_yy", "yy_", "y__"];

module.exports = {
    name: "Pikachu",
    farben,
    glanz: "#FFFFFF",
    pfote: "#F0B01E",
    mund: "#6B3F1A",
    grund: "#7CC4EA",
    disco: ["#5F3DC4", "#1864AB", "#2B7A3E", "#A61E4D"],
    tanz: [1, 14, 11],
    scheitel: 2, // darüber stehen die langen Ohren
    mundX: -1,
    dinge: { schirm: "#E3342F", schirmHell: "#FFE066", tasse: "#C92A2A" },
    kopf: ["____________", "____________", "__ooooooo___", "_ooooooooo__", "_ooooooooo__", "_ooooooooo__", "_oooonoooo__", "ppomooomopp_", "ppoommmoopp_", "_ooooooooo__"],
    leib: ["_ooooooooo__", "oodooooodor_", "ooddoooddoo_", "oooooooooor_", "_ddd___ddd__"],
    // Rennt, statt zu rutschen: Beine gestreckt und zusammen
    gleiten: ["oo____bbb______", "ooo____booooo__", "_oo______ooooo_", "__r_ooooooooeon", "__rroorooooppo_", "___oooooooopoo_", "_ddd______ddd__"],
    gleiten2: ["_______________", "oo____bbb______", "ooo____booooo__", "_oo______ooooo_", "__r_ooooooooeon", "__rroorooooppo_", "____ddd_ddd____"],
    spur: "#FFE866",
    // Ketchup
    happen: { bild: ["_g_", "_w_", "rrr", "rwr", "rrr"], farben: { g: "#2B8A3E", w: "#FFFFFF", r: "#E3342F" } },
    // Blitzschwanz mit braunem Ansatz. Bei Musik schlägt er den Takt, sonst zuckt er ab und zu.
    hinten(z) {
        const hoch = z.tanzt || z.jubelt ? Math.floor(z.n / 2) % 2 : !z.schlaeft && !z.muede && z.n % 10 < 2 ? 1 : 0;
        if (z.gross) z.male(z.x + 11, z.y - 9 - hoch, SCHWANZ_GROSS, farben);
        else z.male(z.x + 11, z.y - 7 - hoch, SCHWANZ, farben);
        if (hoch) z.setze(z.x + 11, z.y + 2, farben.r);
    },
    ohren(z) {
        const { kx, ky } = z;
        const wippt = !z.schlaeft && z.n % 23 < 3 ? 1 : 0;
        const tief = z.regen ? 3 : z.muede || z.schlaeft ? 1 : 0; // unter dem Schirm angelegt
        const ohr = z.gross ? OHR_GROSS : OHR;
        z.male(z.gross ? kx - 5 : kx - 3, ky - 2 + tief, ohr, farben);
        z.male(kx + 5, ky - 2 + tief + wippt, gespiegelt(ohr), farben);
        if (z.y > ky + 10) z.flaeche(kx + 1, ky + 10, 9, 1, farben.o); // Hals, wenn der Kopf hoch geht
    },
    // Kleine runde Augen, das rechte eine Spalte weiter innen als beim Pinguin
    auge(z, x, y, blick) {
        const ax = x === z.kx + 2 ? x : x - 1;
        const { e, w } = farben;
        if (blick === "offen") {
            z.flaeche(ax, y + 4, 2, 2, e);
            z.setze(ax, y + 4, w);
        } else if (blick === "froh") {
            z.flaeche(ax, y + 4, 2, 1, e);
            z.setze(ax - 1, y + 5, e);
            z.setze(ax + 2, y + 5, e);
        } else {
            if (blick === "muede") z.flaeche(ax, y + 4, 2, 1, farben.d); // schweres Lid
            z.flaeche(ax, y + 5, 2, 1, e);
        }
        return true;
    },
    // Mütze zwischen den Ohren
    hut(z, art) {
        if (art === "weihnacht") z.male(z.kx + 2, z.ky - 2, ["___rr__", "__rrrww", "_rrrrww", "_rrrrr_", "wwwwwww"], { r: "#D6293E", w: "#FFFFFF" });
        else z.male(z.kx + 2, z.ky - 2, ["___y___", "___p___", "__pyp__", "__ppp__", "_pypyp_"], { p: "#CC5DE8", y: "#FFEC99" });
        return true;
    },
    brille(z) {
        const { kx, ky } = z;
        z.flaeche(kx, ky + 4, 11, 1, "#212121");
        z.setze(kx + 5, ky + 5, "#212121");
        for (const x of [kx + 1, kx + 6]) {
            z.flaeche(x, ky + 5, 4, 2, "#212121");
            z.setze(x + 1, ky + 5, "#FF922B");
        }
        return true;
    },
    // Muscheln seitlich unter den Ohren, der Bügel läuft zwischen den Ohren über den Kopf
    kopfhoerer(z, art) {
        const { kx, ky } = z;
        const [muschel, buegel] = art === "headset" ? ["#5865F2", "#5865F2"] : ["#FF8FAB", "#C2255C"];
        if (!z.hut) {
            z.flaeche(kx + 3, ky + 1, 5, 1, buegel);
            for (const x of [kx + 2, kx + 8]) z.setze(x, ky + 2, buegel);
            for (const x of [kx + 1, kx + 9]) z.setze(x, ky + 3, buegel);
        }
        z.flaeche(kx - 1, ky + 3, 2, 4, muschel);
        z.flaeche(kx + 10, ky + 3, 2, 4, muschel);
        if (art !== "headset") for (const x of [kx + 1, kx + 9]) z.flaeche(x, ky + 4, 1, 2, muschel);
        return true;
    },
    vorne(z) {
        const { kx, ky, n } = z;
        // Bei Hitze glühen die Backen über den Rand hinaus.
        if (z.los.heiss) for (const x of [kx - 1, kx + 11]) z.flaeche(x, ky + 7, 1, 2, "#FF8A5C");
        // Vor Freude knistern sie.
        if (z.jubelt || z.kitzelt || z.winkt) {
            const punkte = n % 2 ? [[kx - 1, ky + 6], [kx - 2, ky + 7], [kx + 11, ky + 9]] : [[kx - 1, ky + 9], [kx + 11, ky + 6], [kx + 12, ky + 7]];
            for (const [x, y] of punkte) z.setze(x, y, farben.y);
        }
    },
    // Apfelbaum und Gras
    szene(s) {
        s.male(-6, 6, ["_gggg_", "gggrgg", "grgggg", "ggggrg", "_gggg_", "__bb__", "__bb__", "__bb__", "__bb__", "_bbbb_"], { g: "#37A34A", r: "#E3342F", b: "#8A5A2B" });
        s.male(18, 13, ["_g__g_", "g_gg_g", "gggggg"], { g: "#37A34A" });
    },
    // Lädt sich auf: Bäckchen funkeln, dann blitzt es rundherum
    eigen: {
        dauer: 16,
        augen: "zu",
        male(z, bei) {
            if (bei % 2) for (const x of [z.kx, z.kx + 9]) z.flaeche(x, z.ky + 7, 2, 2, farben.y);
            if (bei < 6) {
                if (bei >= 2) for (const [x, y] of [[z.kx - 1, z.ky + 6], [z.kx + 11, z.ky + 9]]) z.setze(x, y - (bei % 2), farben.w);
                return;
            }
            if (bei >= 14) return;
            const andere = bei % 2;
            const f = { y: andere ? farben.w : farben.y };
            z.male(0, andere ? 5 : 8, BLITZ, f);
            z.male(z.gross ? 21 : 15, andere ? 9 : 6, gespiegelt(BLITZ), f);
            if (z.gross) z.male(-5, andere ? 9 : 2, BLITZ, f);
            for (const [x, y] of andere ? [[8, 0], [1, 3], [16, 3]] : [[7, 1], [10, 0], [1, 14]]) z.setze(x, y, farben.w);
        },
    },
    // Gilt nur, wenn es gemalte Bilder gibt (gemalteFassung in maler.js)
    malen: {
        ersatz: { tag: "#A8D8A0", nacht: "#1F2C52", regen: "#5B7C86" },
        kruemel: "#E3342F", // nascht Ketchup
        // Lädt sich auf: Erst funkelt es neben den Bäckchen, dann blitzt es auf beiden Seiten
        eigen: {
            dauer: 16,
            spielt: () => ({ zu: true }),
            male({ bei, gross, p }) {
                const [x0, , x1] = p.gesicht;
                if (bei < 6) {
                    const g = gross ? [46, 30] : [17, 11];
                    return [[x0, -1], [x1, 1]].flatMap(([x, hin], i) => [0, 1].map((j) => figur(x + hin * g[0] * (j ? 1.25 : 0.7), p.mund[1] - (j ? g[0] * 0.9 : 0), g[(bei + i + j) % 2], f.stern("#FFF6A8", "#FFC93A"))));
                }
                if (bei >= 14) return [];
                const stellen = gross ? [[72, 120, 128], [808, 250, 132], [256, 90, 116], [624, 100, 122], [72, 400, 110], [808, 90, 120]] : [[16, 28, 38], [128, 50, 40], [128, 20, 34], [15, 62, 34]];
                return [schleier("#FFE866", 0.13), ...stellen.filter((_, i) => (i + Math.floor(bei / 2)) % 2).map(([x, y, g], i) => figur(...p.rein(x, y, g), f.blitz("#FFC21A", "#FFE866"), i % 2 ? 14 : -14))];
            },
        },
    },
};
