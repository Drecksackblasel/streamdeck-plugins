// Panflam, das Feueräffchen, Fan-Zeichnung. Was die Felder bedeuten, steht oben in zeichnung.js.
// Wichtig für die Ähnlichkeit: Flammenlocke, Haare mit Zacken in der Stirn, rote Lider, weiße Augen mit Blick nach links,
// große Ohren mit hellem Rand und rotem Inneren, Kringel auf dem Bauch, Flamme als Schwanz. Farben aus dem Bild abgelesen.
const { figuren: f, figur, schleier } = require("../gemalt.js");
const { bausteine } = require("../maler.js");

const farben = { o: "#DE7A2C", d: "#A9541B", c: "#FBE0AA", s: "#DDB27A", i: "#E2625A", p: "#FBE0AA", m: "#7A3B1E", n: "#7A3B1E", e: "#2A1A1E", r: "#DB3A35", f: "#FF9A2E", y: "#FFE866", g: "#ADB5BD", w: "#FFFFFF" };
const HOERER = { headset: ["#5865F2", "#3C45A5"], schuetzer: ["#FF8FAB", "#C2255C"] };

// Schwanzflamme, 5 x 6 Punkte. Vier Bilder reihum, im Schlaf und bei Regen eine kleine, die nur glimmt.
const FLAMMEN = [
    ["__r__", "_rr_r", "rrfrr", "rfyfr", "rfyyr", "_ryr_"],
    ["___r_", "r_rr_", "rrffr", "rfyfr", "ryyfr", "_ryr_"],
    ["_r___", "_rr_r", "rffrr", "rfyfr", "rfyyr", "_ryr_"],
    ["r__r_", "rr_rr", "rfrfr", "rfyfr", "ryyfr", "_ryr_"],
];
const GLUT = [["_r_", "rfr", "ryr"], ["___", "_r_", "ryr"]];
// Lodert auf (Hitze, Jubel und die eigene Überraschung), 6 Punkte breit
const LODERN = [
    ["___r__", "_r_rr_", "_rrrr_", "rrffrr", "rffyfr", "rfyyfr", "rfyyfr", "rfyyfr", "_ryyr_"],
    ["__r___", "__rr_r", "r_rfrr", "rrffrr", "rfyffr", "rfyyfr", "rfyyfr", "rfyyfr", "_ryyr_"],
];
const LOCKE = [["__o_", "ooo_"], ["__o_", "_oo_"], ["___o", "_ooo"], ["__o_", "_oo_"]];

module.exports = {
    name: "Panflam",
    farben,
    glanz: "#FFFFFF",
    pfote: "#F0C98C",
    mund: "#7A3B1E",
    grund: "#8CCFDD",
    // Nur kühle Farben, sonst verschwinden Fell und Flamme.
    disco: ["#1864AB", "#5F3DC4", "#0B7285", "#2B6E3F"],
    dinge: { schirm: "#1C7ED6", schirmHell: "#A5D8FF", tasse: "#2B8A3E" },
    tanz: [1, 15, 11],
    kopf: ["_____oo_____", "__oooooooo__", "_oooooooooo_", "oocccoooccoo", "occccoocccco", "cccccccccccc", "cccccccccccc", "ccccdccdcccc", "_ccccmmcccc_", "__cccccccc__"],
    leib: ["__oooooooo__", "_ooooccoooo_", "_ooocsccooo_", "_cooccccooc_", "__ccc__ccc__"],
    // Läuft auf allen vieren
    gleiten: ["_r________oo___", "_rr______ooooo_", "rfr_____cooocco", "rfyr_ooociccrcc", "_ryooooociccecm", "___ooccooocccc_", "__cc_oo__oo__cc"],
    gleiten2: ["r_________oo___", "rr_______ooooo_", "rfrr____cooocco", "_ryroooociccrcc", "__yooooociccecm", "___ooccooocccc_", "____cooco______"],
    spur: "#FFC078",
    happen: { bild: ["____b_", "____yy", "y__yyy", "yyyyd_", "_ddd__"], farben: { b: "#6B4A21", y: "#FFD93B", d: "#E0A81C" } },
    hinten(z) {
        // Groß ist rechts Platz: Der Schwanz ist länger, die Flamme steht frei
        const x = z.x + (z.gross ? 13 : 10);
        if (z.gross) z.male(z.x + 10, z.y + 2, ["__oo", "ooo_"], farben);
        z.setze(z.x + 10, z.y + 3, farben.d);
        if (z.schlaeft || z.regen) return z.male(x + 1, z.y + 1, GLUT[Math.floor(z.n / 6) % 2], farben);
        if (z.muede) return z.male(x, z.y + 1, GLUT[Math.floor(z.n / 2) % 2], farben);
        if (z.los.heiss || z.jubelt) return z.male(z.gross ? x : 12, z.y - 5, LODERN[z.n % 2], farben);
        z.male(x, z.y - 2, FLAMMEN[z.n % 4], farben);
    },
    ohren(z) {
        const { kx, ky } = z;
        // Der Hals schließt die Lücke, wenn sich der Kopf beim Niesen hebt. Am Bildrand rutschen die Ohren hinter den Kopf, statt abgeschnitten zu werden.
        z.flaeche(z.x + 4, z.y - 1, 4, 1, farben.c);
        z.male(z.gross ? kx - 3 : Math.max(0, kx - 3), ky + 2, ["_cc_", "cccc", "ciic", "ciic", "ccic", "_ccc"], farben);
        z.male(z.gross ? kx + 11 : Math.min(14, kx + 11), ky + 2, ["_cc_", "cccc", "ciic", "ciic", "cicc", "ccc_"], farben);
        if (!z.hut) z.male(kx + 4, ky - 2, LOCKE[z.schlaeft ? 0 : Math.floor(z.n / 2) % 4], farben);
    },
    // Rote Lider, daneben das Weiße im Auge. Es schaut nach links wie auf dem Bild.
    auge(z, x, y, blick) {
        const { e, r, w } = farben;
        const aussen = x < z.kx + 5 ? x - 1 : x + 2;
        if (blick === "offen") {
            z.flaeche(x, y + 3, 2, 1, r);
            z.flaeche(aussen, y + 4, 1, 2, r);
            z.flaeche(x, y + 4, 2, 3, e);
            z.setze(x, y + 4, w);
            z.flaeche(x + 2, y + 5, 1, 2, w);
        } else {
            z.flaeche(x, y + 4, 2, 1, r);
            for (const i of [x - 1, x + 2]) z.setze(i, y + 5, r);
            if (blick === "froh") {
                z.flaeche(x, y + 5, 2, 1, e);
                for (const i of [x - 1, x + 2]) z.setze(i, y + 6, e);
            } else {
                z.flaeche(x, y + 5, 2, 1, blick === "zu" ? r : e); // geschlossen: das ganze Lid ist rot
                z.flaeche(x, y + 6, 2, 1, e);
            }
        }
        return true;
    },
    // Die Mütze sitzt zwischen den Ohren, der Bommel hängt über das rechte. Aus dem Partyhut schaut oben die Flammenlocke heraus.
    hut(z, art) {
        const { kx, ky } = z;
        if (art === "weihnacht") z.male(kx + 1, ky - 2, ["___rrrr____", "__rrrrrrr__", "_rrrrrrrrww", "wwwwwwwwwww"], { r: "#D6293E", w: "#FFFFFF" });
        else z.male(kx + 3, ky - 2, [z.n % 2 ? "__fo__" : "__of__", "__pp__", "_yppy_", "pppppp"], { p: "#CC5DE8", y: "#FFEC99", o: farben.o, f: farben.f });
        return true;
    },
    // Muscheln auf den großen Ohren, der Bügel folgt dem Kopf unter der Locke
    kopfhoerer(z, art) {
        const { kx, ky } = z;
        const [muschel, buegel] = HOERER[art];
        if (!z.hut) {
            z.flaeche(kx + 2, ky, 8, 1, buegel);
            for (const x of [kx + 1, kx + 10]) z.setze(x, ky + 1, buegel);
        }
        for (const x of [kx, kx + 11]) z.setze(x, ky + 2, buegel);
        for (const x of [kx - 2, kx + 11]) z.flaeche(x, ky + 3, 3, 4, muschel);
        return true;
    },
    brille(z) {
        const { kx, ky } = z;
        z.flaeche(kx, ky + 4, 12, 1, "#212121");
        for (const x of [kx + 1, kx + 7]) {
            z.flaeche(x, ky + 5, 4, 2, "#212121");
            z.setze(x + 1, ky + 5, "#FF922B");
            z.setze(x + 2, ky + 5, "#FFD43B");
        }
        return true;
    },
    vorne(z) {
        // Bei Schnee schmelzen die Flocken über der Flamme zu Dampf, im Sommer tropft das Eis
        if (z.schnee) z.setze((z.gross ? 19 : 16) + (z.n % 2), 8 - (Math.floor(z.n / 2) % 4), "#DEE2E6");
        if (z.sommer && z.n % 12 >= 4 && z.n % 4) z.setze(17, 10 + (z.n % 4), "#FF99C8");
    },
    // Palme und Felsen
    szene(s) {
        const weht = Math.floor(s.n / 8) % 2;
        s.male(-6 - weht, 4, ["_gg_gg_", "gghgghg", "g_ghg_g", "g__b__g"], { g: "#2F9E44", h: "#51CF66", b: "#8A5A2B" });
        s.male(-6, 8, ["___b__", "___b__", "__bb__", "__b___", "__b___", "__b___", "__bb__", "_bbb__"], { b: "#8A5A2B" });
        s.male(18, 13, ["__gg__", "_gggd_", "gggddd"], { g: "#9AA5AD", d: "#76828B" });
    },
    // Die Schwanzflamme lodert auf, es erschrickt, danach bleibt nur ein Rauchwölkchen
    eigen: {
        dauer: 16,
        augen: "",
        male(z, bei) {
            const { kx, ky } = z;
            if (bei >= 2 && bei < 10) z.male(z.gross ? 16 : 12, 7, LODERN[bei % 2], farben);
            if (bei >= 3 && bei < 11) {
                for (const x of [kx + 2, kx + 8]) {
                    z.flaeche(x, ky + 2, 2, 1, farben.r);
                    z.flaeche(x - 1, ky + 3, 4, 4, farben.w);
                    z.flaeche(x, ky + 4, 2, 2, farben.e);
                }
                z.flaeche(kx + 4, ky + 7, 4, 1, farben.c);
                z.flaeche(kx + 5, ky + 7, 2, 2, farben.m);
            }
            if (bei >= 3 && bei < 10) for (const [x, y] of [[13, 5], [16, 4], [17, 6]]) z.setze(z.gross ? x + 4 : x, y - (bei % 3), bei % 2 ? farben.y : farben.f);
            if (bei >= 10) z.male(z.gross ? 18 : 14, 9 - (bei - 10), bei % 2 ? ["_gg", "ggg"] : ["gg_", "ggg"], farben);
        },
    },
    // Gilt nur, wenn es gemalte Bilder gibt (gemalteFassung in maler.js)
    malen: {
        ersatz: { tag: "#9CD0A8", nacht: "#23324F", regen: "#557A70" },
        kruemel: "#FFE27A", // nascht Bananen
        umgebung: ({ n, gross, p }) => bausteine.schweben(n, gross, p, (i) => f.licht(["#FF9A3E", "#FFC94A", "#FF7A3E", "#FFB347"][i]), 26), // Funken von seiner Flamme
        // Die Flamme lodert auf, es erschrickt, danach bleiben nur Rauchwölkchen
        eigen: {
            dauer: 16,
            spielt: (bei) => ({ offen: bei >= 3 && bei < 11 }),
            male({ bei, gross, p }) {
                const stellen = gross ? [[72, 420, 130], [808, 420, 150], [624, 456, 96]] : [[18, 118, 40], [126, 114, 46]];
                if (bei >= 2 && bei < 10) return [schleier("#FF8A2A", 0.14), ...stellen.map(([x, y, g], i) => figur(...p.rein(x, y, g * Math.min(1, 0.55 + bei * 0.1)), f.flamme((bei + i) % 2)))];
                if (bei < 10) return [];
                const weit = (bei - 10) / 5;
                return stellen.slice(0, 2).map(([x, y, g]) => figur(...p.rein(x, y - weit * (gross ? 150 : 50), g * (0.55 + weit * 0.25)), f.rauch(), 0, 1 - weit * 0.7));
            },
        },
    },
};
