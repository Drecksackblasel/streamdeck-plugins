// Evoli, Fan-Zeichnung. Was die Felder bedeuten, steht oben in zeichnung.js.
// Wichtig für die Ähnlichkeit: lange Ohren innen dunkel (links steil hoch, rechts schräg zur Seite), helle Haarspitzen, große Augen mit braunem
// unteren Rand, winzige Nase, feiner Mund, Kopf schmaler als der cremefarbene Kragen, buschiger dunklerer Schwanz mit heller Spitze.
const { figuren: f, figur } = require("../gemalt.js");

const farben = { o: "#C98B4C", d: "#8E5A2C", i: "#6B4018", k: "#2B1A12", c: "#F6E6C0", s: "#D9C69C", t: "#A3734A", u: "#76594D", p: "#D69A5C", m: "#7A4823", n: "#2B1A12", e: "#2B1A12", w: "#FFFFFF" };
const SCHWANZ = [
    ["____c", "___cc", "__ccc", "_ttcc", "ttttc", "ttttt", "ttttt", "uuttu", "_uuu_"],
    ["___c_", "__cc_", "__ccc", "ttccc", "ttttc", "ttttt", "ttttu", "uuuu_", "_uu__"],
];
const OHR_LINKS = ["oo__", "oio_", "oiio", "oiio", "_oko"];
const OHR_RECHTS = ["____oo", "__oiio", "_oiiio", "okiio_", "ooo___"];
// Nur groß: Dort ist rechts Platz für den ganzen Schwanz und das lange Ohr
const SCHWANZ_GROSS = [
    ["_______c_", "______cc_", "_____cccc", "___ttcccc", "_tttttccc", "tttttttcc", "ttttttttt", "uttttttu_", "_uuuuuu__", "__uuuu___"],
    ["_____c___", "_____cc__", "____cccc_", "__ttcccc_", "_ttttcccc", "ttttttccc", "tttttttt_", "utttttuu_", "_uuuuuu__", "__uuu____"],
];
const OHR_RECHTS_GROSS = ["_______ooo", "____ooiioo", "__ooiiiio_", "_oiiiioo__", "okiioo____", "oooo______"];
// Hängeohren bei leerem Akku und unter dem Schirm
const HAENGT_LINKS = ["__oo", "_oko", "oiio", "oio_", "oio_", "oo__"];
const gespiegelt = (zeilen) => zeilen.map((z) => [...z].reverse().join(""));

module.exports = {
    name: "Evoli",
    farben,
    glanz: "#FFFFFF",
    pfote: "#E0AA6C",
    mund: "#7A4823",
    grund: "#8FD3BE",
    disco: ["#5F3DC4", "#1864AB", "#2B7A3E", "#A61E4D"],
    tanz: [1, 15, 11],
    scheitel: 2, // darüber ist Platz für die langen Ohren
    kopf: ["____________", "____c_c_____", "__cocococo__", "_oooooooooo_", "_oooooooooo_", "_oooooooooo_", "_oooonooooo_", "_poomoomoop_", "coooommooooc", "cccooooooccc"],
    leib: ["cccccccccccc", "_ccccccccccs", "_oosccccsooo", "_ooooccooooo", "_oo_oo__d_oo"],
    gleiten: ["______oo_oo____", "cc____oiooio___", "cctt___ooooooo_", "ctttooccoooweo_", "_ttoooccoooeeon", "___oooccccooo__", "_oo_______oo___"],
    gleiten2: ["cc____oo_oo____", "ccc___oiooio___", "_ttt___ooooooo_", "_tttooccoooweo_", "_ttoooccoooeeon", "___oooccccooo__", "____oo_oo______"],
    spur: "#E9DDBB", // aufgewirbelter Staub
    dinge: { schirm: "#E8743B", schirmHell: "#FFE0B8", tasse: "#2F7D6B", eis: "#C77DFF" },
    // Beere
    happen: { bild: ["_gg__", "rrgr_", "rwrrr", "rrrrr", "_rrr_"], farben: { r: "#E03A5E", g: "#3E9B4F", w: "#FFC2D1" } },
    // Der Schwanz wedelt schneller, wenn es sich freut, und hängt bei leerem Akku
    hinten(z) {
        const tempo = z.froh || z.jubelt || z.tanzt || z.winkt ? 1 : 4;
        const tief = z.muede ? 2 : 0;
        const [schwanz, sx, sy] = z.gross ? [SCHWANZ_GROSS, 11, 6] : [SCHWANZ, 10, 6];
        z.male(z.x + sx, z.y - sy + tief, schwanz[z.schlaeft || z.muede ? 0 : Math.floor(z.n / tempo) % 2], farben);
        z.flaeche(z.x - 1, z.y, 14, 1, farben.c); // der Kragen steht seitlich über
    },
    ohren(z) {
        if (z.y > z.ky + 10) z.flaeche(z.kx, z.ky + 10, 12, 1, farben.c); // Hals, wenn der Kopf hoch geht
        if (z.muede || z.regen) {
            z.male(z.kx - 2, z.ky + 2, HAENGT_LINKS, farben);
            z.male(z.kx + 10, z.ky + 2, gespiegelt(HAENGT_LINKS), farben);
            return;
        }
        const zuckt = !z.schlaeft && z.n % 19 < 2 ? 1 : 0;
        z.male(z.kx - 1, z.ky - 2, OHR_LINKS, farben);
        if (z.gross) z.male(z.kx + 9, z.ky - 2 + zuckt, OHR_RECHTS_GROSS, farben);
        else z.male(z.kx + 9, z.ky - 1 + zuckt, OHR_RECHTS, farben);
    },
    auge(z, x, y, blick) {
        // Geschlossene Augen eine Zeile höher als üblich, sonst bilden sie mit der Nase einen Strich
        if (blick === "zu") return z.flaeche(x, y + 5, 2, 1, farben.e), true;
        if (blick === "froh") return z.male(x - 1, y + 4, ["_ee_", "e__e"], farben), true;
        if (blick !== "offen") return false;
        z.flaeche(x, y + 4, 2, 3, farben.e);
        z.setze(x, y + 4, farben.w);
        z.flaeche(x, y + 6, 2, 1, "#5E3115");
        return true;
    },
    // Die Mütze sitzt zwischen den Ohren
    hut(z, art) {
        if (art === "weihnacht") z.male(z.kx + 2, z.ky - 1, ["___rrww_", "__rrrww_", "_rrrrrr_", "wwwwwwww"], { r: "#D6293E", w: "#FFFFFF" });
        else z.male(z.kx + 3, z.ky - 2, ["__yy__", "__pp__", "_pyyp_", "_pppp_", "pyyyyp"], { p: "#CC5DE8", y: "#FFEC99" });
        return true;
    },
    // Der Bügel liegt zwischen den Ohren auf dem Kopf, die Muscheln neben den Augen
    kopfhoerer(z, art) {
        const dick = art === "schuetzer";
        const [muschel, buegel] = dick ? ["#FF8FAB", "#C2255C"] : ["#5865F2", "#5865F2"];
        if (!z.hut) z.male(z.kx + 1, z.ky + 1, ["__bbbbbb__", "bb______bb"], { b: buegel });
        for (const x of dick ? [-1, 10] : [0, 10]) z.flaeche(z.kx + x, z.ky + 3, dick ? 3 : 2, 4, muschel);
        return true;
    },
    // Bei Hitze hechelt es
    vorne(z) {
        if (z.los.heiss && !z.los.video && !z.los.aufnahme && !z.los.stumm) z.flaeche(z.kx + 5, z.ky + 9, 2, 1 + (z.n % 2), "#F27C8D");
    },
    // Beerenbusch und Blumen
    szene(s) {
        s.male(-6, 11, ["_ggg__", "ggrgg_", "ggggrg", "grgggg", "gggrgg"], { g: "#2F9E44", r: "#E03A5E" });
        s.male(18, 12, ["_r__y_", "ryryry", "_g__g_", "_g_gg_"], { r: "#FF8FAB", y: "#FFD43B", g: "#2F9E44" });
    },
    // Schüttelt den Kragen, dass die Flocken fliegen
    eigen: {
        dauer: 16,
        augen: "froh",
        male(z, bei) {
            if (bei < 10) z.male(z.x + (bei % 2 ? 0 : -2), z.y, ["cccccccccccccc", "_cccccccccccc_", "___cccccccc___"], farben);
            for (let i = 0; i < 6; i++) {
                const weit = bei - i * 1.5;
                if (weit < 1 || weit > 7) continue;
                const x = Math.round(i % 2 ? 12 + weit : 5 - weit);
                z.flaeche(x, Math.round(12 - weit + (weit * weit) / 7 + (i % 3)), 2, 1, "#FFFFFF");
            }
        },
    },
    // Gilt nur, wenn es gemalte Bilder gibt (gemalteFassung in maler.js)
    malen: {
        ersatz: { tag: "#BFD9A0", nacht: "#22304F", regen: "#63806F" },
        kruemel: "#E03A5E", // nascht Beeren
        // Schüttelt sich, dass die Flocken aus dem Kragen fliegen
        eigen: {
            dauer: 16,
            spielt: () => ({ bewegung: "kitzel", zu: true }),
            male({ bei, gross, p }) {
                const k = gross ? 1 : 0.28;
                return Array.from({ length: 8 }, (_, i) => [i, bei - i * 1.1]).filter(([, weit]) => weit >= 1 && weit <= 8).map(([i, weit]) => {
                    const hin = i % 2 ? 1 : -1;
                    const x = p.mund[0] + hin * (110 + weit * (34 + (i % 3) * 9)) * k;
                    const y = p.mund[1] + (90 - weit * (38 - (i % 4) * 9) + weit * weit * 4.4) * k;
                    return figur(x, y, (gross ? 46 : 17) * (i % 3 ? 1 : 0.75), f.fluse(i % 4 === 3 ? "#D69A5C" : "#FBF0D4", "#8E5A2C"), weit * 35 * hin);
                });
            },
        },
    },
};
