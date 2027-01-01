// Draws the pet: 18 x 18 dots of 8 pixels each. Everything it does is in here and applies to every pet.
// There is one file per pet in "tiere", the order in TIERE is the one you get when holding the button (setting "fell").
//
// Everything sits at fixed positions, so that glasses, headset, hat, cocoa and so on fit every pet:
//   kopf     10 rows of 12 characters, normally starting at dot (3, 2). Eyes in rows 4 to 6, columns 2-3 and 8-9 (drawn here),
//            mouth in rows 7 and 8, columns 5-6. "_" = transparent, otherwise a letter from farben. "p" (cheeks) turns red in the heat.
//   leib     5 rows of 12 characters, normally starting at dot (3, 12), the feet are in the last row.
//   gleiten  7 rows of 15 characters: slides through the picture to the right.
//   farben   letter -> color, six digits. "e" is the eye color, "n" the nose or beak.
//   glanz, pfote, mund (color of the closed mouth), grund (background during the day), disco (four backgrounds with music)
//   tanz     [x left, x right, y] of the raised paw with music
//   scheitel (optional) the head starts this many rows lower, hat and headband move along. Eyes and mouth stay in place
// Optional, for z see bild() below:
//   hinten(z)               behind the body, e.g. the tail. The body starts at z.x, z.y
//   ohren(z)                behind the head. The head starts at z.kx, z.ky, normally there is room for two rows above it
//   auge(z, x, y, blick)    its own eye starting at column x, top of the head y. blick: offen, zu, froh, muede. true = drawn by the pet itself
//   mundX                   the mouth sits this many columns off center (band-aid, yawning, chewing)
//   hut(z, art)             its own hat, art: weihnacht or party. Same for the next three: true = drawn by the pet itself, otherwise it gets the penguin's
//   brille(z)               its own sunglasses
//   kopfhoerer(z, art)      its own headphones, art: headset (blue, #5865F2) or schuetzer (earmuffs, #FF8FAB, headband #C2255C). No headband with z.hut
//   happen: { bild, farben }  treat instead of a fish, at most 6 characters wide and 5 rows high
//   gleiten2, spur          second image for running (alternates with gleiten), color of the streaks behind it
//   dinge: { schirm, schirmHell, tasse, eis }  its own colors
//   szene(s)                big only: surroundings behind the pet, left from column -6, right from column 18, each 6 wide, down to row 15
//   vorne(z)                at the very end on top of everything, for its own little extras per situation
//   eigen: { dauer, augen, male(z, bei) }  its own little surprise, dauer in frames (four per second), augen: "", "zu" or "froh"
//
//   malen                   settings for the painted version, see maler.js. If there are image packs for the pet, it replaces the dots, small and big
//
// Exception Miu, Yoru, Ai, Suisei, Dawn and Nagi: they are always painted instead of made of dots (gemalt: true) and draw themselves completely with male(alles), see maler.js and tiere/yoru.js. What is going on
// is decided by wasLos() for them too. If they have no image packs (da: false), they are skipped, see vorhandenes(). Optional extras: streiche: { name: duration } instead of STREICHE, and statt: { name from STREICHE: own name } for the tests.
const besonderes = require("./besonderes.js"); // holidays and rare surprises
const fs = require("node:fs");
const path = require("node:path");
const { gemalteFassung, AUSSEN } = require("./maler.js");
// Always add new ones at the very end, otherwise the saved values of "fell" shift
const NAMEN = ["pinguin", "mimigma", "panflam", "evoli", "pikachu", "mampfaxo", "miu", "yoru", "ai", "suisei", "lucia", "nagi"];
const TIERE = NAMEN.map((name) => gemalteFassung(name, require(`./tiere/${name}.js`)));

// Numbers to cycle through: all that have image packs. If you only downloaded one character, you only see that one. Without any packs it is the six pets in their pixel version.
// If auswahl.json names some that are available (the six pets always are), for example ["miu","pinguin"], only those. The order stays that of TIERE. It is read once on loading, like the images.
function auswaehlen() {
    const da = [...TIERE.keys()].filter((i) => TIERE[i].da !== false);
    let namen = [];
    try {
        // Windows PowerShell puts a BOM in front and likes to turn a list with one name into just the name
        namen = [].concat(JSON.parse(fs.readFileSync(path.join(AUSSEN, "auswahl.json"), "utf8").replace(/^\uFEFF/, ""))).map((n) => String(n).trim().toLowerCase());
    } catch {}
    const gewaehlt = da.filter((i) => namen.includes(NAMEN[i]));
    const gemalt = da.filter((i) => TIERE[i].gemalt);
    return gewaehlt.length ? gewaehlt : gemalt.length ? gemalt : da;
}
const AUSWAHL = auswaehlen();
// This pet if it is included, otherwise the next one, after the last one the first again
const vorhandenes = (fell) => AUSWAHL.find((i) => i >= fell % TIERE.length) ?? AUSWAHL[0];

const STREICHELN_MS = 2500;
const KITZELN_MS = 3000;
const BESUCH_MS = 7000; // how long a friend who just came online walks by
const WACH_MS = 10 * 1000; // how long the pet stays awake at night after being petted

const POPCORN = ["_y_y_", "yyyyy", "rwrwr", "rwrwr", "rwrwr", "rwrwr"];
const HERZ = ["_r_r_", "rrrrr", "_rrr_", "__r__"];
const NOTE = ["_bbb", "_b_b", "_b_b", "bbbb"];
const ZETT = ["zzzz", "__z_", "_z__", "zzzz"];
const WEIHNACHT = ["____rrrr__", "__rrrrrrww", "_rrrrrrrww", "wwwwwwwwww"];
const PARTY = ["__yy__", "__pp__", "_pyyp_", "pppppp"];
const SCHIRM = ["_____aaaaaa_____", "__aaabbaabbaaa__", "aaabbbbaabbbbaaa"];
const FISCH = ["f_fff_", "fffeff", "f_fff_"];
const KUMPEL = ["_ooooo_", "ooooooo", "owewewo", "owwnwwo", "_sssss_", "oowwwoo", "_owwwo_", "_n___n_"];
const KUMPELFARBEN = { o: "#7048E8", w: "#FFFFFF", e: "#1B2145", n: "#FFC928", s: "#23A55A" };
// Big only, next to the pet: cloud, moon, sun, speaker, TV
const WOLKE = ["__www__", "wwwwwww"];
const MOND = ["_mm_", "mm__", "mm__", "_mm_"];
const SONNE = ["s_s_s", "_sss_", "sssss", "_sss_", "s_s_s"];
const BOX = ["kkkkk", "kgggk", "kgsgk", "kgggk", "kkkkk", "kgggk", "kgsgk", "kgggk", "kkkkk"];
const FERNSEHER = ["_a__a_", "__aa__", "rrrrrr", "rbbbbr", "rbbbbr", "rbbbbr", "rrrrrr", "_r__r_"];
const RAND = "#00000080"; // around the pet when it stands on the album cover
const halbDunkel = (farbe) => `#${[1, 3, 5].map((i) => Math.round(parseInt(farbe.slice(i, i + 2), 16) * 0.5).toString(16).padStart(2, "0")).join("")}`;
// Strolling in the big picture: [up to this frame, destination]. One round takes 50 s.
const WEGE = [[40, 0], [80, -5], [110, 0], [150, 5], [200, 0]];
const KONFETTI = ["#FF8787", "#69DB7C", "#FFD43B", "#9775FA"];

// Little surprises when nothing else is going on. Duration in frames (four per second).
const STREICHE = { rutschen: 12, niesen: 14, fisch: 18 };
const dauer = (tier, art) => (art === "eigen" && tier.eigen ? tier.eigen.dauer : (tier.streiche ?? STREICHE)[art]);
const streichPause = () => (process.env.STREAMDECK_STREICH ? 1500 : (3 + Math.random() * 5) * 60 * 1000);
function streich(t, n, frei, tier, daheim = true) {
    if (!frei) {
        t.streich = null;
        t.streichAb = Date.now() + streichPause();
        return ["", 0];
    }
    // Also over if you switched halfway to a pet that does not know this surprise (dauer is then undefined)
    if (t.streich && !(n - t.streich.ab < dauer(tier, t.streich.art))) {
        t.streich = null;
        t.streichAb = Date.now() + streichPause();
    }
    if (!t.streich && Date.now() >= (t.streichAb ??= Date.now() + streichPause())) {
        if (!daheim) return ["", 0]; // first walks back to the middle
        const arten = [...Object.keys(tier.streiche ?? STREICHE), ...(tier.eigen ? ["eigen", "eigen"] : [])];
        const wunsch = process.env.STREAMDECK_STREICH;
        t.streich = { art: tier.statt?.[wunsch] || wunsch || arten[Math.floor(Math.random() * arten.length)], ab: n };
    }
    return t.streich ? [t.streich.art, n - t.streich.ab] : ["", 0];
}

// What the pet is doing: only ever one thing, the most important first. Applies to every pet, including the painted ones.
// Remembers in t when the next little surprise is due. So call it exactly once per frame.
function wasLos(t, n, los, lage, tier, gross) {
    const { jetzt, stunde, nacht, silvester: feuerwerk, winktBis, stummBis } = lage;
    const tippt = los.claude === "arbeitet";
    const ruft = los.claude === "wartet";
    const jubelt = los.claude === "fertig";
    const kitzelt = jetzt < (t.gekitzelt ?? 0) + KITZELN_MS;
    const winkt = jetzt < winktBis;
    const froh = jetzt < t.gestreichelt + STREICHELN_MS;
    const beschaeftigt = los.musik || los.video || los.heiss || tippt || ruft || jubelt || los.aufnahme;
    const schlaeft = nacht && !beschaeftigt && !los.kanal && !feuerwerk && !winkt && jetzt > t.gestreichelt + WACH_MS;
    const frei = !beschaeftigt && !schlaeft && !froh && !winkt && !kitzelt;
    const [spass, bei] = streich(t, n, frei && !los.weg && !los.leer, tier, !gross || !t.gang);
    const wetter = !beschaeftigt && !schlaeft && !spass && !winkt && !kitzelt && !los.leer && !los.weg;
    const morgens = frei && !spass && !los.leer && !los.weg && !los.regen && !los.schnee && !los.sommer && stunde >= 7 && stunde < 9;
    const angelt = frei && los.weg;
    const muede = !beschaeftigt && !froh && !winkt && !kitzelt && !angelt && los.leer;
    const gaehnt = morgens && n % 48 < 10;
    const himmel = !los.musik && !los.video && !los.heiss && !ruft && !jubelt;
    const zeigtStumm = los.kanal || jetzt < stummBis;
    return { tippt, ruft, jubelt, kitzelt, winkt, froh, beschaeftigt, schlaeft, frei, spass, bei, wetter, morgens, angelt, muede, gaehnt, himmel, zeigtStumm };
}

// t = button, n = running frame number, los = what is going on on the computer, lage = time and date (both from umsehen.js)
// gross: across all 15 buttons of the cover page. The pet stays the same, 6 dots of surroundings are added on each side (30 x 18).
// That is exactly 6 x 6 dots per button, so nothing falls into the gaps between them. It then returns 15 images without the surrounding <svg>.
// aufCover: big only. Background and speakers are left out, because the Media plugin puts the album cover underneath. A dark outline sets the pet apart from it.
function bild(t, n, los, lage, gross = false, aufCover = false) {
    const b = zeichnen(t, n, los, lage, gross, aufCover);
    return lage.auftritt?.art === "kopfstand" ? besonderes.kopfueber(b, gross) : b;
}
function zeichnen(t, n, los, lage, gross, aufCover) {
    const tier = TIERE[t.fell % TIERE.length];
    const was = wasLos(t, n, los, lage, tier, gross);
    if (tier.gemalt) return tier.male({ t, n, los, lage, was, gross, besuch: { bild: KUMPEL, farben: KUMPELFARBEN, dauer: BESUCH_MS } });

    const [L, R] = gross ? [-6, 24] : [0, 18]; // first dot and first dot past the end
    const B = R - L;
    let punkte = Array.from({ length: 18 }, () => Array(B).fill(null));
    const setze = (x, y, farbe) => punkte[y]?.[x - L] !== undefined && (punkte[y][x - L] = farbe);
    const flaeche = (x, y, b, h, farbe) => {
        for (let i = 0; i < b * h; i++) setze(x + (i % b), y + Math.floor(i / b), farbe);
    };
    const male = (x, y, zeilen, farben) => zeilen.forEach((z, j) => [...z].forEach((c, i) => c !== "_" && setze(x + i, y + j, farben[c])));

    const f = tier.farben;
    const { jetzt, nacht, silvester: feuerwerk, hut } = lage;
    const halb = Math.floor(n / 2);
    const { tippt, ruft, jubelt, kitzelt, winkt, froh, beschaeftigt, schlaeft, frei, spass, bei, wetter, morgens, angelt, muede, gaehnt, himmel, zeigtStumm } = was;
    const schirm = wetter && los.regen;

    // Background and ground
    const disco = tier.disco[Math.floor(n / 4) % 4];
    const grund = ruft
        ? halb % 2 ? "#E8590C" : "#B84508"
        : los.musik ? disco
        : jubelt ? "#2F9E44"
        : los.video ? ["#22304F", "#2C3F69"][Math.floor(n / 3) % 2]
        : los.heiss ? "#A33A2C"
        : feuerwerk ? "#10163A"
        : nacht ? "#1B2244"
        : los.regen ? "#8A9BB0"
        : los.schnee ? "#7F97B8"
        : tier.grund;
    if (himmel && feuerwerk) {
        // Three rockets that burst one after another
        [[2, 4, "#FFD8A8"], [15, 5, "#B197FC"], [9, 1, "#63E6BE"], ...(gross ? [[-3, 8, "#FFA8A8"], [21, 3, "#FFE066"]] : [])].forEach(([x, y, farbe], i) => {
            const weite = (n + i * 3) % 9;
            if (weite === 0) setze(x, y, farbe);
            else if (weite < 4) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) setze(x + a * weite, y + b * weite, farbe);
        });
    } else if (himmel && los.regen) for (let i = 0; i < B / 2; i++) flaeche(L + ((i * 7) % B), (i * 5 + n * 2) % 18, 1, 2, "#4C8FD6");
    else if (himmel && los.schnee) for (let i = 0; i < B / 2; i++) setze(L + ((i * 7 + (Math.floor(n / 4 + i) % 2)) % B), (i * 5 + halb) % 18, "#FFFFFE");
    else if (himmel && nacht) for (const [x, y] of [[1, 2], [5, 0], [11, 1], [16, 6], [-5, 5], [-2, 1], [-3, 10], [20, 2], [22, 9]]) setze(x, y, "#C5CEF5");
    if (jubelt) for (let i = 0; i < (gross ? 24 : 12); i++) setze(L + ((i * (gross ? 7 : 5) + 1) % B), (i * 7 + n) % 18, KONFETTI[i % 4]);
    const boden = aufCover ? "#00000040" : nacht || feuerwerk ? "#141A36" : los.schnee && himmel ? "#F1F6FB" : "#00000040";
    if (!kitzelt) flaeche(L, 16, B, 2, boden);
    if (!kitzelt && himmel && !angelt && !aufCover) besonderes.schmuecken({ male, setze, L, R, n, gross, lage });

    // Big, it strolls back and forth when nothing else is going on. Everything else happens in the middle, it walks back there step by step.
    let geht = false;
    if (gross && !kitzelt && !froh) {
        const ruhig = frei && !spass && !los.weg && !los.leer && !los.regen && !los.schnee && !los.sommer && !morgens && Date.now() < t.streichAb;
        const ziel = ruhig ? WEGE.find(([bis]) => n % 200 < bis)[1] : 0;
        const weit = ziel - (t.gang ?? 0);
        geht = weit !== 0;
        // It hurries to a task, otherwise it strolls
        if (geht && (!ruhig || n % 2)) t.gang = (t.gang ?? 0) + Math.sign(weit) * (ruhig ? 1 : Math.min(2, Math.abs(weit)));
    }
    const gang = gross ? (t.gang ?? 0) : 0;

    // Movement: music sways the head from side to side, during sleep it rises slowly
    const seite = gang + (angelt ? -3 : muede ? -2 : 0);
    const hoch = jubelt && !kitzelt ? -(halb % 2) : geht ? -(halb % 2) : 0;
    const wiegen = los.musik ? [0, 1, 0, -1][halb % 4] : 0;
    const niest = spass === "niesen" ? (bei < 6 ? -1 : bei < 9 ? 1 : 0) : 0;
    const nicken = los.musik ? halb % 2 : schlaeft ? 1 + (Math.floor(n / 6) % 2) : muede ? 1 : niest;
    const [kx, ky] = [3 + seite + wiegen, 2 + hoch + nicken];
    const pfote = tier.pfote;
    const mx = kx + 5 + (tier.mundX ?? 0); // left column of the mouth
    const dinge = { schirm: "#E64980", schirmHell: "#FCC2D7", tasse: "#D9480F", eis: "#FF99C8", ...tier.dinge };
    const kopfbedeckung = schirm ? "" : hut;
    // Besides the measurements, z holds everything that is going on, so that a pet can react to it in its own way.
    const z = {
        male, setze, flaeche, n, gross, los, farben: f, kx, ky, x: 3 + seite, y: 12 + hoch, hut: kopfbedeckung,
        schlaeft, froh, tanzt: los.musik, jubelt, muede, ruft, tippt, winkt, gaehnt, angelt, kitzelt, spass, bei,
        regen: schirm, schnee: wetter && los.schnee, sommer: wetter && los.sommer, morgens,
    };

    if (spass === "rutschen") {
        // On its belly, once across the picture
        const x = L - 15 + bei * (gross ? 4 : 3);
        male(x, 9, tier.gleiten2 && bei % 2 ? tier.gleiten2 : tier.gleiten, f);
        for (const [y, weit] of [[10, 5], [13, 8], [15, 6]]) flaeche(x - weit, y, 3, 1, tier.spur ?? "#C3E4F5");
    } else {
        tier.hinten?.(z);
        male(3 + seite, 12 + hoch, tier.leib, f);
        if (los.musik && !tippt) {
            // Paws up in turns
            const links = halb % 2;
            flaeche(links ? tier.tanz[0] : tier.tanz[1], tier.tanz[2], 2, 2, pfote);
        }
        if (jubelt) for (const x of [1, 15]) flaeche(x, 9 + hoch, 2, 4, pfote);
        if (winkt && !beschaeftigt) flaeche(halb % 2 ? 15 : 14, 8, 2, 5, pfote);
        tier.ohren?.(z);
        male(kx, ky, tier.kopf, los.heiss ? { ...f, p: "#F03E3E" } : f);

        // Eyes
        const blinzelt = n % 17 === 0;
        const brille = wetter && los.sommer && !froh;
        const eigen = spass === "eigen" ? tier.eigen.augen : "";
        const lacht = froh || jubelt || winkt || kitzelt || eigen === "froh" || (spass === "fisch" && bei >= 7);
        const zu = schlaeft || blinzelt || gaehnt || eigen === "zu" || (spass === "niesen" && bei < 10);
        const blick = lacht ? "froh" : brille ? "" : zu ? "zu" : muede ? "muede" : "offen";
        for (const x of [kx + 2, kx + 8]) {
            if (blick && tier.auge?.(z, x, ky, blick)) continue;
            if (lacht) {
                flaeche(x, ky + 5, 2, 1, f.e);
                setze(x - 1, ky + 6, f.e);
                setze(x + 2, ky + 6, f.e);
            } else if (brille) continue;
            else if (zu) flaeche(x, ky + 6, 2, 1, f.e);
            else if (muede) flaeche(x, ky + 5, 2, 2, f.e);
            else {
                const oben = 4;
                flaeche(x, ky + oben, 2, 7 - oben, f.e);
                setze(x, ky + oben, tier.glanz);
            }
        }
        if (brille && !tier.brille?.(z)) {
            flaeche(kx + 1, ky + 4, 10, 1, "#212121");
            for (const x of [kx + 1, kx + 7]) {
                flaeche(x, ky + 5, 4, 2, "#212121");
                setze(x + 1, ky + 5, "#FF922B");
            }
        }
        if (gaehnt && n % 48 > 1) flaeche(mx, ky + 7, 2, 2, "#7A3B2E");

        // On the head
        const oben = ky + (tier.scheitel ?? 0);
        if (kopfbedeckung && tier.hut?.(z, kopfbedeckung)); // has its own
        else if (kopfbedeckung === "weihnacht") male(kx + 1, oben - 2, WEIHNACHT, { r: "#D6293E", w: "#FFFFFF" });
        else if (kopfbedeckung) male(kx + 3, oben - 2, PARTY, { p: "#CC5DE8", y: "#FFEC99" });
        const [taub, headset] = [los.taub && zeigtStumm, los.kanal];
        const eigene = (taub || headset) && tier.kopfhoerer?.(z, taub ? "schuetzer" : "headset");
        if (taub && !eigene) {
            if (!kopfbedeckung) flaeche(kx + 2, oben - 1, 8, 1, "#C2255C");
            for (const x of [kx - 1, kx + 10]) flaeche(x, ky + 3, 3, 4, "#FF8FAB");
        } else if (headset && !taub) {
            if (!eigene) {
                if (!kopfbedeckung) flaeche(kx + 2, oben - 1, 8, 1, "#5865F2");
                for (const x of [kx - 1, kx + 11]) flaeche(x, ky + 3, 2, 4, "#5865F2");
            }
            if (!los.stumm) {
                setze(kx, ky + 7, "#343A40");
                flaeche(kx + 1, ky + 8, 2, 1, "#343A40");
            }
        }
        if (los.stumm && zeigtStumm && !los.aufnahme) {
            flaeche(mx - 2, ky + 7, 6, 2, "#F2C9A0");
            flaeche(mx, ky + 7, 2, 2, "#D9A06B");
        }
    }

    if (kitzelt) {
        // Rolls around: the whole pet makes a quarter turn per frame, the ground is added afterwards
        // Big, the tail sticks out of the square. It turns along, otherwise it would hang in the air.
        const alt = punkte;
        const von = [(x, y) => [x, y], (x, y) => [y, 17 - x], (x, y) => [17 - x, 17 - y], (x, y) => [17 - y, x]][n % 4];
        punkte = alt.map((zeile, y) => zeile.map((_, i) => {
            const [x, z] = von(i + L - gang, y);
            return alt[z]?.[x + gang - L] ?? null;
        }));
        for (const y of [16, 17]) for (let x = L; x < R; x++) if (!punkte[y][x - L]) setze(x, y, boden);
    }

    if (tippt && !kitzelt) {
        // Laptop from behind, the paws show above it in turns
        flaeche(4, 13, 10, 4, "#CED4DA");
        flaeche(4, 16, 10, 1, "#868E96");
        flaeche(8, 14, 2, 1, "#D97757");
        flaeche(5, n % 2 ? 11 : 12, 2, n % 2 ? 2 : 1, pfote);
        flaeche(11, n % 2 ? 12 : 11, 2, n % 2 ? 1 : 2, pfote);
    }
    if (los.video) {
        // Grab, to the mouth, chew, chew. With the laptop the paws are busy, then the bag just stands there.
        const biss = halb % 4;
        male(0, 11, POPCORN, { y: "#FFF3BF", r: "#E03131", w: "#FFFFFF" });
        if (!tippt && biss < 2) flaeche(biss ? 6 : 3, biss ? 11 : 12, 2, 2, pfote);
        if (!tippt && biss === 1) flaeche(7, 10, 2, 1, "#FFF3BF");
        if (!tippt && biss >= 2) flaeche(mx, ky + 8, 2, 1, n % 2 ? "#7A3B2E" : tier.mund);
        setze(biss % 2 ? 1 : 3, biss % 2 ? 9 : 10, "#FFF3BF");
    }
    if (los.heiss) {
        const fall = n % 4;
        for (const [x, y] of [[1, 5 + fall], [16, 5 + ((fall + 2) % 4)]]) {
            setze(x, y, "#74C0FC");
            setze(x, y + 1, "#74C0FC");
        }
    }
    if (los.aufnahme) {
        // Microphone in front of the beak, the recording dot blinks on the right
        flaeche(mx, ky + 8, 2, 1, n % 2 ? "#7A3B2E" : tier.mund);
        flaeche(4, 9, 3, 3, "#495066");
        setze(4, 9, "#ADB5BD");
        flaeche(5, 12, 1, 4, "#212529");
        flaeche(4, 13, 3, 2, pfote);
        if (halb % 2) flaeche(15, 1, 2, 2, "#FF2D3D");
    }
    if (schirm) {
        male(1, 0, SCHIRM, { a: dinge.schirm, b: dinge.schirmHell });
        flaeche(16, 3, 1, 10, "#5C4433");
        flaeche(15, 11, 2, 2, pfote);
    }
    if (wetter && los.schnee) {
        flaeche(4, 11, 10, 2, "#C92A2A");
        flaeche(11, 13, 2, 2, "#C92A2A");
        flaeche(4, 12, 10, 1, "#A51111");
        if (n % 24 < 12) {
            // Catches a snowflake
            const y = Math.min(8, n % 12);
            flaeche(15, 9, 2, 3, pfote);
            setze(15, y, "#FFFFFE");
        }
    }
    if (wetter && los.sommer) {
        const leckt = n % 12 < 4;
        const [x, y] = leckt ? [11, 7] : [14, 8];
        flaeche(x, y, 3, 2, dinge.eis);
        flaeche(x, y + 2, 3, 1, "#FFF0C2");
        flaeche(x + 1, y + 3, 1, 2, "#E0A458");
        flaeche(x, y + 4, 2, 2, pfote);
    }
    if (morgens && !gaehnt) {
        // Cocoa: mostly it steams, now and then a sip
        const y = n % 48 >= 26 && n % 48 < 32 ? 9 : 12;
        flaeche(6, y, 6, 4, dinge.tasse);
        flaeche(6, y, 6, 1, "#5C3A21");
        flaeche(4, y + 1, 2, 2, pfote);
        flaeche(12, y + 1, 2, 2, pfote);
        if (y === 12) for (const x of [7, 10]) setze(x + (halb % 2), 11, "#ADB9C4");
    }
    if (angelt) {
        const beisst = n % 60 >= 48;
        [[10, 12], [11, 11], [12, 10], [13, 9], [14, 8], [15, 7]].forEach(([x, y]) => setze(x, y, "#8D5A2B"));
        flaeche(9, 12, 2, 2, pfote);
        flaeche(13, 16, R - 13, 2, "#1864AB");
        flaeche(16, 8, 1, beisst ? 3 : 7, "#DEE2E6");
        if (beisst) male(12, 11 + (n % 2), FISCH, { f: "#66D9E8", e: "#1B2145" });
        else setze(16, 15 + (halb % 2), "#F03E3E");
    }
    if (muede) {
        // Empty battery, the last bar blinks
        flaeche(14, 9, 2, 1, "#CED4DB");
        flaeche(13, 10, 4, 6, "#CED4DB");
        flaeche(14, 11, 2, 4, "#343A40");
        if (halb % 2) flaeche(14, 14, 2, 1, "#FA5252");
    }
    if (spass === "niesen" && bei >= 6 && bei < 10) {
        const weit = bei - 6;
        for (const [x, y] of [[6, 12], [11, 12], [8, 13], [4, 14], [13, 14]]) setze(x + (x < 8 ? -weit : x > 8 ? weit : 0), y + (weit >> 1), "#D0EBFF");
    }
    if (spass === "fisch") {
        // Jumps from the right in a high arc into the mouth
        const [x, y] = [[15, 12], [15, 8], [14, 4], [13, 1], [11, 2], [9, 5]][bei] ?? [6, 9];
        const happen = tier.happen ?? { bild: FISCH, farben: { f: "#66D9E8", e: "#1B2145" } };
        if (bei < 14) male(x, y, happen.bild, happen.farben);
    }
    if (spass === "eigen") tier.eigen.male(z, bei);
    if (!kitzelt && spass !== "rutschen") tier.vorne?.(z);
    if (jetzt - los.besuch < BESUCH_MS) {
        const x = R - Math.round(((jetzt - los.besuch) / BESUCH_MS) * (B + 8));
        male(x, 9 - (n % 2), KUMPEL, KUMPELFARBEN);
        flaeche(x + (halb % 2 ? -1 : 0), 11 - (n % 2), 1, 3, "#9775FA");
    }
    besonderes.auftreten({ male, L, B, lage, abdunkeln: (x, y) => setze(x, y, punkte[y]?.[x - L]?.length === 7 ? halbDunkel(punkte[y][x - L]) : "#00000080") });
    if (froh && !kitzelt) {
        male(0, 1 - (halb % 2), HERZ, { r: "#FF6B81" });
        male(13, halb % 2, HERZ, { r: "#FF6B81" });
        if (gross) for (const x of [-6, 19]) male(x, 5 + (halb % 2), HERZ, { r: "#FF6B81" });
    } else if (ruft) {
        flaeche(14, 0, 4, 6, "#FFFFFF");
        setze(14, 6, "#FFFFFF");
        flaeche(15, 1, 2, 2, "#E8590C");
        flaeche(15, 4, 2, 1, "#E8590C");
    } else if (los.musik) {
        male(halb % 2 ? 0 : 14, Math.floor(n / 4) % 2, NOTE, { b: "#FFE066" });
        if (gross) male(halb % 2 ? 19 : -5, 6 + (Math.floor(n / 4) % 2), NOTE, { b: "#FFE066" });
    } else if (schlaeft) {
        male(14, 1, ZETT, { z: "#C5CEF5" });
        if (Math.floor(n / 6) % 2) setze(12, 1, "#C5CEF5");
    }

    if (gross) {
        // Surroundings: a layer of its own that is only visible where nothing else was drawn
        const dahinter = Array.from({ length: 16 }, () => Array(B).fill(null));
        const dunkel = nacht || feuerwerk;
        const s = { n, nacht: dunkel, schnee: los.schnee };
        s.setze = (x, y, farbe) => dahinter[y]?.[x - L] !== undefined && (dahinter[y][x - L] = dunkel && himmel ? halbDunkel(farbe) : farbe);
        s.flaeche = (x, y, b, h, farbe) => {
            for (let i = 0; i < b * h; i++) s.setze(x + (i % b), y + Math.floor(i / b), farbe);
        };
        s.male = (x, y, zeilen, farben) => zeilen.forEach((z, j) => [...z].forEach((c, i) => c !== "_" && s.setze(x + i, y + j, farben[c])));
        if (himmel && dunkel) {
            if (!feuerwerk) MOND.forEach((z, j) => [...z].forEach((c, i) => c === "m" && (dahinter[1 + j][20 + i - L - (schlaeft ? 25 : 0)] = "#FFF3BF")));
        } else if (himmel) {
            // Clouds drift by, darker in the rain
            for (const [ab, y] of [[4, 1], [22, 3]]) s.male(L - 7 + ((Math.floor(n / 6) + ab) % (B + 7)), y, WOLKE, { w: los.regen ? "#6E7F95" : "#FFFFFF" });
            if (los.sommer) s.male(-6, 1 + (Math.floor(n / 4) % 2), SONNE, { s: "#FFD43B" });
        }
        if (aufCover) {
            for (let y = 0; y < 16; y++) for (let x = 0; x < B; x++) {
                if (!punkte[y][x] && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([a, b]) => punkte[y + b]?.[x + a] && y + b < 16)) dahinter[y][x] = RAND;
            }
        } else if (los.musik) {
            // Speakers that thump to the beat
            const an = halb % 2;
            for (const x of [-6, 19]) s.male(x, 7, BOX, { k: "#16181D", g: an ? "#868E96" : "#495057", s: an ? "#FFE066" : "#16181D" });
        } else if (los.video) {
            s.male(-6, 8, FERNSEHER, { a: "#868E96", r: "#5C4433", b: ["#74C0FC", "#B197FC", "#FFA8A8", "#8CE99A"][Math.floor(n / 3) % 4] });
        } else {
            tier.szene?.(s);
            if (los.heiss) for (let x = L; x < R; x++) if (x < 1 || x > 16) s.flaeche(x, 15 - ((x * 5 + n) % 3), 1, 3, (x + n) % 2 ? "#FF922B" : "#FFD43B");
        }
        // While typing, lines of code fly up on the left and right
        if (tippt && !los.musik && !los.video) for (let i = 0; i < 6; i++) s.flaeche((i % 2 ? 19 : -5) + (i % 3), 15 - ((n + i * 3) % 16), 2 + (i % 3), 1, ["#D97757", "#FFFFFF", "#69DB7C"][i % 3]);
        // While calling, a second exclamation mark blinks on the left
        if (ruft && halb % 2) for (const [y, h] of [[2, 6], [9, 2]]) for (let i = 0; i < 2 * h; i++) dahinter[y + (i >> 1)][-4 - L + (i % 2)] = "#FFFFFF";
        for (let y = 0; y < 16; y++) for (let x = 0; x < B; x++) punkte[y][x] ??= dahinter[y][x];
    }

    // Merge equal dots that lie next to each other, one path per color. Section starting at dot x0, y0 with k x k dots.
    const ausschnitt = (x0, y0, k) => {
        const p = 144 / k;
        const pfade = new Map();
        for (let y = 0; y < k; y++) {
            const zeile = punkte[y0 + y];
            for (let x = 0; x < k; ) {
                const farbe = zeile[x0 + x];
                let ende = x + 1;
                while (ende < k && zeile[x0 + ende] === farbe) ende++;
                if (farbe) pfade.set(farbe, `${pfade.get(farbe) ?? ""}M${x * p} ${y * p}h${(ende - x) * p}v${p}h-${(ende - x) * p}z`);
                x = ende;
            }
        }
        const fuellung = (farbe) => (farbe.length === 9 ? `${farbe.slice(0, 7)}" fill-opacity="${(parseInt(farbe.slice(7), 16) / 255).toFixed(2)}` : farbe);
        return `${aufCover ? "" : `<rect width="144" height="144" fill="${grund}"/>`}${[...pfade].map(([farbe, d]) => `<path fill="${fuellung(farbe)}" d="${d}"/>`).join("")}`;
    };
    if (gross) return Array.from({ length: 15 }, (_, i) => `<g shape-rendering="crispEdges">${ausschnitt((i % 5) * 6, Math.floor(i / 5) * 6, 6)}</g>`);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144" shape-rendering="crispEdges">${ausschnitt(0, 0, 18)}</svg>`;
}

module.exports = { TIERE, bild, vorhandenes };
