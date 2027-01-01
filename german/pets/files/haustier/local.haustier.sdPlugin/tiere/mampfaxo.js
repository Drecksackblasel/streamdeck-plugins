// Mampfaxo, Fan-Zeichnung. Was die Felder bedeuten, steht oben in zeichnung.js.
// Wichtig für die Ähnlichkeit: zwei spitze Ohren dicht beieinander (das linke vorn), weiße Augen mit winzigem Punkt, Augen und Mund nach rechts
// gerückt, offener Mund mit Zunge und zwei Zähnchen, helles Kinn, heller Bauchfleck, ein Fuß mit Krallen und dunkler Sohle, zackiger Fellsaum.
const { figuren: f, figur } = require("../gemalt.js");
const { bausteine } = require("../maler.js");

const farben = { o: "#5B869E", l: "#8097A1", d: "#4C6875", k: "#2C414C", c: "#F6E0BB", p: "#F6E0BB", s: "#B0947A", m: "#765961", q: "#E0B7C5", b: "#786253", v: "#E4E4EA", n: "#2C414C", e: "#1B1D26", w: "#FFFFFF" };
const OHR_LINKS = ["__o_", "_llo", "_llo", "_llo"];
const OHR_RECHTS = ["_o__", "ooo_", "ooo_", "dddd"];
const APFEL = { bild: ["__g_", "rrgr", "rwrr", "rrrr", "_rr_"], farben: { r: "#E3342F", g: "#2B8A3E", w: "#FFC9C9" } };

module.exports = {
    name: "Mampfaxo",
    farben,
    glanz: "#FFFFFF",
    pfote: "#7FA6BC",
    mund: "#765961",
    grund: "#A5D08A",
    // Kein Blau, darin verschwindet das Fell.
    disco: ["#5F3DC4", "#A61E4D", "#2B6E3F", "#A34A00"],
    tanz: [1, 15, 11],
    scheitel: 2, // darüber stehen die Ohren
    mundX: 2,
    dinge: { schirm: "#E8590C", schirmHell: "#FFD8A8", tasse: "#C2255C" },
    kopf: ["____________", "____________", "__loookooo__", "_ooooooooood", "lllooooooood", "lllooooooodd", "oooooooooodd", "cppcccmmmmpp", "_cccccvqqvc_", "__cccccccc__"],
    leib: ["oooooossssdd", "ooooooccccod", "ddooooovovov", "oooodoccccco", "d_dd_dcbbcdd"],
    // Rutscht auf dem dicken Bauch
    gleiten: ["_______l__o____", "______llo_oo___", "__ooo_looooooo_", "doooooloowwowwo", "ooooooooowewweo", "ddoooooccccmmcc", "_d_dd_dccccccc_"],
    gleiten2: ["_______l__o____", "______llo_oo___", "__ooo_looooooo_", "ooooooloowwowwo", "doooooooowewweo", "_dooooocccccccc", "d_dd_d_ccccmmc_"],
    spur: "#F6E0BB",
    // Reisbällchen
    happen: { bild: ["__ww__", "_wwww_", "wwwwww", "wwkkww", "wwkkww"], farben: { w: "#FFFFFF", k: "#2B3A2F" } },
    // Ausgestreckte Arme und der breite, zackige Fellsaum. Tun die Pfoten gerade etwas, fehlt der Arm hier.
    hinten(z) {
        const { x, y, los } = z;
        const beide = z.tanzt || z.jubelt || z.tippt || los.video || z.angelt || (z.morgens && !z.gaehnt);
        const [links, rechts] = z.gross ? [["__oo", "oooo", "ll_l"], ["dd__", "dddd", "o_oo"]] : [["_o", "lo", "l_"], ["d_", "dd", "_o"]];
        if (!beide && !los.aufnahme) z.male(x - links[0].length, y, links, farben);
        if (!beide && !z.winkt && !z.regen && !z.schnee && !z.sommer) z.male(x + 12, y, rechts, farben);
        z.male(x - 2, y + 3, ["_d", "d_"], farben);
        z.male(x + 12, y + 3, ["d_", "_d"], farben);
    },
    ohren(z) {
        const { kx, ky } = z;
        if (z.y > ky + 10) z.flaeche(kx + 1, ky + 10, 10, 1, farben.o); // Hals, wenn der Kopf hoch geht
        const tief = z.regen ? 2 : z.muede || z.schlaeft ? 1 : 0; // unter dem Schirm angelegt
        const zuckt = !tief && z.n % 21 < 2 ? 1 : 0;
        if (!z.hut) z.male(kx + 6, ky - 2 + tief + zuckt, OHR_RECHTS, farben); // sonst steckt es in der Mütze
        z.male(kx + 1, ky - 2 + tief, OHR_LINKS, farben);
        z.flaeche(kx + 5, ky + tief, 1, 2, farben.k); // Linie zwischen den Ohren
    },
    auge(z, x, y, blick) {
        const ax = x === z.kx + 2 ? x + 3 : x + 1;
        const { e, w, d } = farben;
        if (blick === "offen") {
            z.flaeche(ax, y + 4, 2, 3, w);
            z.setze(ax, y + 5, e);
        } else if (blick === "froh") z.male(ax === z.kx + 5 ? ax - 2 : ax - 1, y + 4, ["_ee_", "e__e"], farben);
        else if (blick === "muede") {
            z.flaeche(ax, y + 4, 2, 1, d); // schweres Lid
            z.flaeche(ax, y + 5, 2, 2, w);
            z.setze(ax, y + 6, e);
        } else z.flaeche(ax, y + 5, 2, 1, e);
        return true;
    },
    // Die Mütze steckt auf dem rechten Ohr, das linke schaut daneben heraus.
    hut(z, art) {
        if (art === "weihnacht") z.male(z.kx + 5, z.ky - 2, ["__rrr__", "_rrrrww", "_rrrrww", "_rrrrr_", "wwwwwww"], { r: "#D6293E", w: "#FFFFFF" });
        else z.male(z.kx + 6, z.ky - 2, ["__y__", "__p__", "_pyp_", "_ppp_", "pypyp"], { p: "#CC5DE8", y: "#FFEC99" });
        return true;
    },
    brille(z) {
        const { kx, ky } = z;
        z.flaeche(kx, ky + 4, 12, 1, "#212121");
        for (const x of [kx + 4, kx + 8]) {
            z.flaeche(x, ky + 5, 3, 2, "#212121");
            z.setze(x + 1, ky + 5, "#FF922B");
        }
        return true;
    },
    // Der Bügel läuft vor den Ohren über die Stirn
    kopfhoerer(z, art) {
        const { kx, ky } = z;
        const [muschel, buegel] = art === "headset" ? ["#5865F2", "#5865F2"] : ["#FF8FAB", "#C2255C"];
        if (!z.hut) z.flaeche(kx + 2, ky + 2, 8, 1, buegel);
        for (const x of z.hut ? [kx + 1] : [kx + 1, kx + 10]) z.setze(x, ky + 3, buegel);
        z.flaeche(kx - 1, ky + 3, art === "headset" ? 2 : 3, 4, muschel);
        z.flaeche(kx + 11, ky + 3, 2, 4, muschel);
        return true;
    },
    vorne(z) {
        const { kx, ky, los } = z;
        // Müde und im Schlaf ist der Mund zu, bei Hitze hängt die Zunge heraus
        if ((z.schlaeft || z.muede) && !los.stumm) {
            z.flaeche(kx + 6, ky + 7, 4, 2, farben.c);
            z.flaeche(kx + 7, ky + 8, 2, 1, farben.m);
        }
        if (los.heiss && !los.video && !los.aufnahme && !los.stumm) z.flaeche(kx + 7, ky + 9, 2, 1 + (z.n % 2), farben.q);
    },
    // Picknickkorb und ein Haufen Äpfel
    szene(s) {
        s.male(-6, 9, ["_bbbb_", "b____b", "b_grrb", "rwrwrw", "hbhbhb", "bhbhbh", "hbhbhb"], { b: "#8A5A2B", h: "#C68A4E", r: "#E3342F", w: "#FFFFFF", g: "#2B8A3E" });
        s.male(18, 10, ["___g__", "__rrr_", "__rwr_", "_g_rg_", "rrrrrr", "rwrrwr"], { r: "#E3342F", w: "#FFC9C9", g: "#2B8A3E" });
    },
    // Kramt einen Apfel aus dem Fell, wo es sein Essen versteckt, und verputzt ihn
    eigen: {
        dauer: 20,
        augen: "",
        male(z, bei) {
            const { x, y, kx, ky } = z;
            const pfote = "#7FA6BC";
            if (bei < 5) {
                // wühlt im Saum, Haare fliegen
                z.flaeche(x + 1 + (bei % 2), y + 2, 2, 2, pfote);
                for (const [a, b] of bei % 2 ? [[-1, 1], [4, 0]] : [[-2, 0], [3, 1]]) z.setze(x + a, y + b, farben.d);
            } else if (bei < 9) {
                z.male(x, y - 2, APFEL.bild, APFEL.farben);
                z.flaeche(x + 1, y + 3, 2, 1, pfote);
            } else if (bei < 15) {
                // Bei jedem Bissen fehlt mehr vom Apfel
                const rest = APFEL.bild.map((zeile) => zeile.slice(0, 4 - Math.floor((bei - 9) / 2)));
                z.male(kx + 4, ky + 6, rest, APFEL.farben);
                z.flaeche(kx + 4, ky + 10, 2, 2, pfote);
                if (bei % 2) for (const [a, b] of [[9, 9], [10, 10]]) z.setze(kx + a, ky + b, "#E3342F");
            } else z.flaeche(kx + 6, ky + 7, 4, 2, farben.c), z.flaeche(kx + 7, ky + 7 + (bei % 2), 2, 1, farben.m); // kaut
        },
    },
    // Gilt nur, wenn es gemalte Bilder gibt (gemalteFassung in maler.js)
    malen: {
        ersatz: { tag: "#B5D89A", nacht: "#20304A", regen: "#5E7D72" },
        kruemel: "#E3342F", // nascht Äpfel
        // Kramt einen Apfel aus dem Fell, dass die Haare fliegen, und verputzt ihn. Der Apfel ist das gemalte Ding "keks"
        eigen: {
            dauer: 20,
            spielt: (bei) => (bei < 6 ? {} : bei < 16 ? { ding: "keks", offen: bei >= 8 && Math.floor(bei / 2) % 2 === 1 } : { zu: true }),
            male({ bei, gross, p }) {
                const k = gross ? 1 : 0.28;
                if (bei < 7) return Array.from({ length: 5 }, (_, i) => [i, bei - i]).filter(([, weit]) => weit >= 0 && weit <= 4).map(([i, weit]) => figur(p.mund[0] + ((i * 67) % 150 - 60 + (i % 2 ? 1 : -1) * weit * 26) * k, p.mund[1] + (175 - weit * 34 + weit * weit * 6) * k, gross ? 40 : 15, f.fluse("#7FA6BC", "#2C414C"), weit * 40 + i * 50));
                return bei >= 9 && bei < 16 && bei % 2 ? bausteine.spritzer(1, gross, p.mund, "#E3342F", gross ? 12 : 4) : [];
            },
        },
    },
};
