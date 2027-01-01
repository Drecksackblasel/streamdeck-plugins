// Mimikyu, fan art. What the fields mean is explained at the top of zeichnung.js.
// Colors taken from the picture, a little stronger. Important for the likeness: tilted head (left eye higher), one ear stands up, one bends over,
// mouth as a single zigzag line slanting down, scribbled cheeks, two dots on the cloth, jagged hem, wooden tail shaped like a lightning bolt.
const { figuren: f, figur } = require("../gemalt.js");
const { bausteine } = require("../maler.js");

const farben = { o: "#A89878", d: "#8A7B5E", c: "#E6DCB4", b: "#252525", p: "#D07A22", q: "#5A4030", t: "#8A6A50", h: "#5D4A78", n: "#252525", e: "#252525" };

const KRALLE = ["h_h", "hhh"]; // fingers of the shadow hands
const WEIHNACHT = ["__rrr__", "_rrrrww", "rrrrrww", "wwwwww_", "____ww_"];
const PARTY = ["___yy", "___pp", "__pyp", "_pypp", "ppppp"];
const SCHATTEN = "#6F5A90";

module.exports = {
    name: "Mimigma",
    farben,
    glanz: "#E6DCB4",
    pfote: "#5D4A78",
    mund: "#252525",
    grund: "#A9C7E8",
    disco: ["#5F3DC4", "#1864AB", "#2B7A3E", "#A61E4D"],
    tanz: [1, 15, 11],
    scheitel: 2, // the head starts two rows lower, above it there is room for the long ear
    mundX: -1,
    dinge: { schirm: "#7B5EA7", schirmHell: "#CDB8EA", tasse: "#8E5BC2", eis: "#B79AF0" },
    // ghost candy instead of a fish
    happen: { bild: ["w_vv_w", "wvllvw", "w_vv_w"], farben: { w: "#E9D8FF", v: "#8E44D6", l: "#FFD84D" } },
    spur: "#8E7AB5",
    kopf: ["____________", "____________", "__ooooooo___", "_ooooooooo__", "poooooooooo_", "ppoooooooooo", "occccoooooo_", "_cbbcbccooo_", "_cccbcbbppp_", "__ccccccpp__"],
    leib: ["___oooooo___", "__oooooooo__", "__cbccbccc__", "_ccbccbcccc_", "cccbbccccbbc"],
    // Flits by as a ghost, the hem flutters
    gleiten: ["____bb___oooo__", "_____boobboobb_", "qt__oooobcoobc_", "_qqoooooooooop_", "__cccccbbcbcpp_", "_ccccccccbcbb__", "cc_cc_bcc_cb___"],
    gleiten2: ["___bb____oooo__", "qt___boobboobb_", "_qq_oooobcoobc_", "__qoooooooooop_", "_ccccccbbcbcpp_", "cccccccccbcbb__", "_cc_bcc_cc_b___"],
    // The wooden tail: thick with a cut surface at the top, a thin zigzag at the bottom
    hinten(z) {
        const hoch = !z.schlaeft && Math.floor(z.n / 5) % 2;
        z.setze(z.x - 1, z.y + 4, farben.b); // foot on the left below the hem
        if (z.gross) {
            // There is room on the right for the whole wooden tail
            z.male(z.x + 13, z.y - 5 - hoch, ["____qq_", "___qqtt", "__qqqtt", "_qqqqq_", "_qqqq__", "__qq___"], farben);
            return z.male(z.x + 10, z.y + 1 - hoch, ["___tttt", "__ttt__", "_ttt___", "tt_____"], farben);
        }
        z.male(z.x + 10, z.y - 3 - hoch, ["___qt", "__qqt", "_qqq_", "_qq__"], farben);
        z.male(z.x + 10, z.y + 1 - hoch, ["__tt_", "_tt__", "tt___"], farben);
    },
    // The left ear stands up long, the right one goes to the side and droops at the tip. Both tips are black.
    ohren(z) {
        const wippt = !z.schlaeft && z.n % 21 < 3 ? 1 : 0;
        // On a dark background the tips are lighter, otherwise they vanish
        const f = z.schlaeft || z.los.video || z.hut === "party" ? { ...farben, b: "#514A5E" } : farben;
        z.male(z.kx + 3, z.ky - 2, ["___b", "__bb", "_bbb", "_ooo", "ooo_"], f);
        if (z.gross) {
            z.male(z.kx + 9, z.ky + 2, ["____ooo", "_oooooo", "ooooo__"], farben);
            z.male(z.kx + 15, z.ky + 1 - wippt, ["bbb_", "bbbb", "_bbb", "__bb", "___b"], f);
        } else z.male(z.kx + 9, z.ky + 3, ["_ooo_", "oooo_"], farben);
        if (!z.gross) z.male(z.kx + 12, z.ky + 2 - wippt, ["bb_", "bbb", "_bb", "__b"], f);
        if (z.y > z.ky + 10) z.flaeche(z.kx + 3, z.ky + 10, 6, 1, farben.o); // neck when the head goes up
    },
    // Scribbled circles with a light spot. The left eye is higher because the head is tilted.
    auge(z, x, y, blick) {
        const links = x === z.kx + 2;
        const [ax, ay] = links ? [x, y + 3] : [x - 1, y + 4];
        if (blick === "zu") z.flaeche(ax, ay + 1, 3, 1, farben.b);
        else if (blick === "froh") z.male(ax, ay, ["_b_", "b_b"], farben);
        else {
            const oben = blick === "muede" ? 1 : 0;
            z.flaeche(ax, ay + oben, 3, 3 - oben, farben.b);
            z.setze(ax + 1, ay + 1, farben.c);
        }
        return true;
    },
    // The hat sits crooked next to the long ear, the ear stays free
    hut(z, art) {
        if (art === "weihnacht") z.male(z.kx + 6, z.ky - 1, WEIHNACHT, { r: "#D6293E", w: "#FFFFFF" });
        else z.male(z.kx + 6, z.ky - 2, PARTY, { p: "#CC5DE8", y: "#FFEC99" });
        return true;
    },
    // As tilted as the eyes
    brille(z) {
        const { kx, ky } = z;
        z.flaeche(kx + 1, ky + 3, 4, 3, "#212121");
        z.flaeche(kx + 7, ky + 4, 4, 3, "#212121");
        z.flaeche(kx + 5, ky + 4, 2, 1, "#212121");
        z.setze(kx + 2, ky + 4, "#FF922B");
        z.setze(kx + 8, ky + 5, "#FF922B");
        return true;
    },
    // The headband passes behind the long ear, the ear cup on the right sits lower
    kopfhoerer(z, art) {
        const { kx, ky } = z;
        const taub = art === "schuetzer";
        const [buegel, muschel] = taub ? ["#C2255C", "#FF8FAB"] : ["#5865F2", "#5865F2"];
        if (!z.hut) for (const [x, y, b] of [[2, 1, 2], [7, 1, 2], [1, 2, 1], [9, 2, 1], [0, 3, 1], [10, 3, 1]]) z.flaeche(kx + x, ky + y, b, 1, buegel);
        z.flaeche(kx - 1, ky + 3, taub ? 3 : 2, 4, muschel);
        z.flaeche(kx + 10, ky + 4, taub ? 3 : 2, 4, muschel);
        return true;
    },
    // Shadow hands: fingers when cheering, waving and dancing, one reaches up when calling
    vorne(z) {
        const f = { h: farben.h };
        const halb = Math.floor(z.n / 2);
        if (z.jubelt) for (const x of [0, 15]) z.male(x, z.y - 5, KRALLE, f);
        else if (z.winkt) z.male(halb % 2 ? 15 : 14, 6, KRALLE, f);
        else if (z.ruft) {
            z.flaeche(1, 10, 2, 6, SCHATTEN);
            z.male(z.n % 2 ? 0 : 1, 8, KRALLE, { h: SCHATTEN });
        }
    },
    // Bare tree and purple mushrooms
    szene(s) {
        s.male(-6, 5, ["b____b", "_b__b_", "bbb_b_", "__bbb_", "___bb_", "___b__", "__bb__", "__bb__", "__bb__", "__bb__", "_bbbb_"], { b: "#5C4A5E" });
        s.male(18, 12, ["_vvv__", "vvwvv_", "__c_vv", "__c_cc"], { v: "#8E5BC2", w: "#E9D8FF", c: "#F1E8D0" });
    },
    // A shadow hand comes out from under the cloth and waves
    eigen: {
        dauer: 18,
        augen: "",
        male(z, bei) {
            const lang = Math.min(6, bei, 17 - bei);
            if (lang < 1) return;
            const winkt = lang === 6 && bei % 2 ? -1 : 0;
            z.flaeche(1, 16 - lang, 2, lang, farben.h);
            z.setze(3, 15, farben.h);
            z.male(1 + winkt, 14 - lang, ["h_h_", "hhhh", "_hh_"], farben);
        },
    },
    // Only applies if there are painted images (gemalteFassung in maler.js)
    malen: {
        ersatz: { tag: "#A9A3C4", nacht: "#2A2342", regen: "#565470" },
        kruemel: "#B98AE8", // nibbles ghost candy
        umgebung: ({ n, gross, p }) => bausteine.schweben(n, gross, p, (i) => f.licht(["#B79AF0", "#8FD8C8", "#CDB8EA", "#9CB8FF"][i]), 38), // will-o'-the-wisps
        // A shadow hand comes up from below and waves. The arm always reaches down to the lower edge
        eigen: {
            dauer: 18,
            male({ n, bei, gross, p }) {
                const hoch = Math.min(1, bei / 5, (17 - bei) / 5);
                if (hoch <= 0) return [];
                const winkt = hoch === 1 ? (bei % 2 ? 12 : -8) : 0;
                const [x, y, g] = gross ? p.rein(624, 560 - 134 * hoch, 190) : p.rein(118, 158 - 42 * hoch, 60);
                return [figur(x, y, g, f.schattenhand(Math.floor(n / 2) % 2), winkt)];
            },
        },
    },
};
