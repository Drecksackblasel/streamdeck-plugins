// Zeichnet das Haustier: 18 x 18 Punkte zu je 8 Pixeln. Alles, was es tut, steht hier und gilt für jedes Tier.
// Je Tier gibt es eine Datei in "tiere", die Reihenfolge in TIERE ist die beim Halten der Taste (Einstellung "fell").
//
// Damit Brille, Headset, Hut, Kakao usw. bei jedem Tier passen, sitzt alles an festen Stellen:
//   kopf     10 Zeilen zu 12 Zeichen, normal ab Punkt (3, 2). Augen in Zeile 4 bis 6, Spalte 2-3 und 8-9 (werden hier gezeichnet),
//            Mund in Zeile 7 und 8, Spalte 5-6. "_" = durchsichtig, sonst ein Buchstabe aus farben. "p" (Bäckchen) wird bei Hitze rot.
//   leib     5 Zeilen zu 12 Zeichen, normal ab Punkt (3, 12), die Füße stehen in der letzten Zeile.
//   gleiten  7 Zeilen zu 15 Zeichen: rutscht nach rechts durchs Bild.
//   farben   Buchstabe -> Farbe, sechsstellig. "e" ist die Augenfarbe, "n" Nase oder Schnabel.
//   glanz, pfote, mund (Farbe des geschlossenen Mundes), grund (Hintergrund am Tag), disco (vier Hintergründe bei Musik)
//   tanz     [x links, x rechts, y] der gehobenen Pfote bei Musik
//   scheitel (freiwillig) so viele Zeilen tiefer beginnt der Kopf, Hut und Bügel rutschen mit. Augen und Mund bleiben an ihrem Platz
// Freiwillig, z siehe unten in bild():
//   hinten(z)               hinter dem Leib, z. B. der Schwanz. Leib beginnt bei z.x, z.y
//   ohren(z)                hinter dem Kopf. Kopf beginnt bei z.kx, z.ky, darüber sind normal zwei Zeilen Platz
//   auge(z, x, y, blick)    eigenes Auge ab Spalte x, Kopfanfang y. blick: offen, zu, froh, muede. true = selbst gezeichnet
//   mundX                   so viele Spalten sitzt der Mund neben der Mitte (Pflaster, Gähnen, Kauen)
//   hut(z, art)             eigene Mütze, art: weihnacht oder party. Die nächsten drei ebenso: true = selbst gezeichnet, sonst kommt die vom Pinguin
//   brille(z)               eigene Sonnenbrille
//   kopfhoerer(z, art)      eigene Kopfhörer, art: headset (blau, #5865F2) oder schuetzer (Ohrenschützer, #FF8FAB, Bügel #C2255C). Bei z.hut keinen Bügel
//   happen: { bild, farben }  Leckerbissen statt Fisch, höchstens 6 Zeichen breit und 5 Zeilen hoch
//   gleiten2, spur          zweites Bild zum Laufen (wechselt mit gleiten), Farbe der Streifen dahinter
//   dinge: { schirm, schirmHell, tasse, eis }  eigene Farben
//   szene(s)                nur groß: Umgebung hinter dem Tier, links ab Spalte -6, rechts ab Spalte 18, je 6 breit, unten bis Zeile 15
//   vorne(z)                ganz zum Schluss über alles, für eigene Kleinigkeiten je Lage
//   eigen: { dauer, augen, male(z, bei) }  eigene kleine Überraschung, dauer in Bildern (vier je Sekunde), augen: "", "zu" oder "froh"
//
//   malen                   Angaben für die gemalte Fassung, siehe maler.js. Gibt es Bildpakete zu dem Tier, gilt sie statt der Punkte, klein und groß
//
// Ausnahme Miu, Yoru, Ai, Suisei, Lucia und Nagi: Sie sind immer gemalt statt aus Punkten (gemalt: true) und zeichnen sich mit male(alles) ganz selbst, siehe maler.js und tiere/yoru.js. Was gerade los ist,
// entscheidet auch für sie wasLos(). Haben sie keine Bildpakete (da: false), werden sie übersprungen, siehe vorhandenes(). Freiwillig dazu streiche: { Name: Dauer } statt STREICHE und statt: { Name aus STREICHE: eigener Name } für die Tests.
const besonderes = require("./besonderes.js"); // Feiertage und seltene Überraschungen
const fs = require("node:fs");
const path = require("node:path");
const { gemalteFassung, AUSSEN } = require("./maler.js");
// Neue immer ganz ans Ende, sonst verschieben sich die gespeicherten Werte von "fell"
const NAMEN = ["pinguin", "mimigma", "panflam", "evoli", "pikachu", "mampfaxo", "miu", "yoru", "ai", "suisei", "lucia", "nagi"];
const TIERE = NAMEN.map((name) => gemalteFassung(name, require(`./tiere/${name}.js`)));

// Nummern, durch die geschaltet wird: alle mit Bildpaketen. Wer nur eine Figur geladen hat, sieht also nur diese. Gibt es gar keine Pakete, sind es die sechs Tiere, gepixelt.
// Nennt auswahl.json welche, die da sind (die sechs Tiere sind es immer), zum Beispiel ["miu","pinguin"], nur diese. Die Reihenfolge bleibt die von TIERE. Gelesen wird einmal beim Laden, wie die Bilder.
function auswaehlen() {
    const da = [...TIERE.keys()].filter((i) => TIERE[i].da !== false);
    let namen = [];
    try {
        // Windows PowerShell schreibt ein BOM davor und macht aus einer Liste mit einem Namen gern nur den Namen
        namen = [].concat(JSON.parse(fs.readFileSync(path.join(AUSSEN, "auswahl.json"), "utf8").replace(/^\uFEFF/, ""))).map((n) => String(n).trim().toLowerCase());
    } catch {}
    const gewaehlt = da.filter((i) => namen.includes(NAMEN[i]));
    const gemalt = da.filter((i) => TIERE[i].gemalt);
    return gewaehlt.length ? gewaehlt : gemalt.length ? gemalt : da;
}
const AUSWAHL = auswaehlen();
// Dieses Tier, wenn es dabei ist, sonst das nächste, nach dem letzten wieder das erste
const vorhandenes = (fell) => AUSWAHL.find((i) => i >= fell % TIERE.length) ?? AUSWAHL[0];

const STREICHELN_MS = 2500;
const KITZELN_MS = 3000;
const BESUCH_MS = 7000; // so lange läuft ein Freund vorbei, der gerade online gekommen ist
const WACH_MS = 10 * 1000; // so lange bleibt das Tier nachts nach dem Streicheln wach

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
// Nur groß, neben dem Tier: Wolke, Mond, Sonne, Lautsprecher, Fernseher
const WOLKE = ["__www__", "wwwwwww"];
const MOND = ["_mm_", "mm__", "mm__", "_mm_"];
const SONNE = ["s_s_s", "_sss_", "sssss", "_sss_", "s_s_s"];
const BOX = ["kkkkk", "kgggk", "kgsgk", "kgggk", "kkkkk", "kgggk", "kgsgk", "kgggk", "kkkkk"];
const FERNSEHER = ["_a__a_", "__aa__", "rrrrrr", "rbbbbr", "rbbbbr", "rbbbbr", "rrrrrr", "_r__r_"];
const RAND = "#00000080"; // um das Tier herum, wenn es auf dem Albumcover steht
const halbDunkel = (farbe) => `#${[1, 3, 5].map((i) => Math.round(parseInt(farbe.slice(i, i + 2), 16) * 0.5).toString(16).padStart(2, "0")).join("")}`;
// Spazieren im großen Bild: [bis zu diesem Bild, Ziel]. Eine Runde dauert 50 s.
const WEGE = [[40, 0], [80, -5], [110, 0], [150, 5], [200, 0]];
const KONFETTI = ["#FF8787", "#69DB7C", "#FFD43B", "#9775FA"];

// Kleine Überraschungen, wenn sonst nichts los ist. Dauer in Bildern (vier je Sekunde).
const STREICHE = { rutschen: 12, niesen: 14, fisch: 18 };
const dauer = (tier, art) => (art === "eigen" && tier.eigen ? tier.eigen.dauer : (tier.streiche ?? STREICHE)[art]);
const streichPause = () => (process.env.STREAMDECK_STREICH ? 1500 : (3 + Math.random() * 5) * 60 * 1000);
function streich(t, n, frei, tier, daheim = true) {
    if (!frei) {
        t.streich = null;
        t.streichAb = Date.now() + streichPause();
        return ["", 0];
    }
    // Auch vorbei, wenn mittendrin zu einem Tier gewechselt wurde, das diese Überraschung nicht kennt (dauer ist dann undefined)
    if (t.streich && !(n - t.streich.ab < dauer(tier, t.streich.art))) {
        t.streich = null;
        t.streichAb = Date.now() + streichPause();
    }
    if (!t.streich && Date.now() >= (t.streichAb ??= Date.now() + streichPause())) {
        if (!daheim) return ["", 0]; // geht erst zurück in die Mitte
        const arten = [...Object.keys(tier.streiche ?? STREICHE), ...(tier.eigen ? ["eigen", "eigen"] : [])];
        const wunsch = process.env.STREAMDECK_STREICH;
        t.streich = { art: tier.statt?.[wunsch] || wunsch || arten[Math.floor(Math.random() * arten.length)], ab: n };
    }
    return t.streich ? [t.streich.art, n - t.streich.ab] : ["", 0];
}

// Was das Tier gerade tut: immer nur eins, das Wichtigste zuerst. Gilt für jedes Tier, auch für die gemalten.
// Merkt sich in t, wann die nächste kleine Überraschung kommt. Je Bild also genau einmal aufrufen.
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

// t = Taste, n = laufende Nummer des Bildes, los = was am Rechner los ist, lage = Zeit und Datum (beides aus umsehen.js)
// gross: über alle 15 Tasten der Cover-Seite. Das Tier bleibt gleich, links und rechts kommen je 6 Punkte Umgebung dazu (30 x 18).
// Je Taste sind das genau 6 x 6 Punkte, so fällt nichts in die Lücken dazwischen. Zurück kommen dann 15 Bilder ohne <svg> drumherum.
// aufCover: nur groß. Hintergrund und Boxen fallen weg, weil das Medien-Plugin das Albumcover darunterlegt. Ein dunkler Rand hebt das Tier davon ab.
function bild(t, n, los, lage, gross = false, aufCover = false) {
    const b = zeichnen(t, n, los, lage, gross, aufCover);
    return lage.auftritt?.art === "kopfstand" ? besonderes.kopfueber(b, gross) : b;
}
function zeichnen(t, n, los, lage, gross, aufCover) {
    const tier = TIERE[t.fell % TIERE.length];
    const was = wasLos(t, n, los, lage, tier, gross);
    if (tier.gemalt) return tier.male({ t, n, los, lage, was, gross, besuch: { bild: KUMPEL, farben: KUMPELFARBEN, dauer: BESUCH_MS } });

    const [L, R] = gross ? [-6, 24] : [0, 18]; // erster Punkt und erster Punkt dahinter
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

    // Hintergrund und Boden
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
        // Drei Raketen, die versetzt aufgehen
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

    // Groß spaziert es hin und her, wenn sonst nichts los ist. Alles andere passiert in der Mitte, dorthin geht es Schritt für Schritt zurück.
    let geht = false;
    if (gross && !kitzelt && !froh) {
        const ruhig = frei && !spass && !los.weg && !los.leer && !los.regen && !los.schnee && !los.sommer && !morgens && Date.now() < t.streichAb;
        const ziel = ruhig ? WEGE.find(([bis]) => n % 200 < bis)[1] : 0;
        const weit = ziel - (t.gang ?? 0);
        geht = weit !== 0;
        // Zu einer Aufgabe eilt es, sonst schlendert es
        if (geht && (!ruhig || n % 2)) t.gang = (t.gang ?? 0) + Math.sign(weit) * (ruhig ? 1 : Math.min(2, Math.abs(weit)));
    }
    const gang = gross ? (t.gang ?? 0) : 0;

    // Bewegung: Musik wiegt den Kopf hin und her, im Schlaf hebt er sich langsam
    const seite = gang + (angelt ? -3 : muede ? -2 : 0);
    const hoch = jubelt && !kitzelt ? -(halb % 2) : geht ? -(halb % 2) : 0;
    const wiegen = los.musik ? [0, 1, 0, -1][halb % 4] : 0;
    const niest = spass === "niesen" ? (bei < 6 ? -1 : bei < 9 ? 1 : 0) : 0;
    const nicken = los.musik ? halb % 2 : schlaeft ? 1 + (Math.floor(n / 6) % 2) : muede ? 1 : niest;
    const [kx, ky] = [3 + seite + wiegen, 2 + hoch + nicken];
    const pfote = tier.pfote;
    const mx = kx + 5 + (tier.mundX ?? 0); // linke Spalte des Mundes
    const dinge = { schirm: "#E64980", schirmHell: "#FCC2D7", tasse: "#D9480F", eis: "#FF99C8", ...tier.dinge };
    const kopfbedeckung = schirm ? "" : hut;
    // Neben den Maßen steht in z alles, was gerade los ist, damit ein Tier darauf eigen reagieren kann.
    const z = {
        male, setze, flaeche, n, gross, los, farben: f, kx, ky, x: 3 + seite, y: 12 + hoch, hut: kopfbedeckung,
        schlaeft, froh, tanzt: los.musik, jubelt, muede, ruft, tippt, winkt, gaehnt, angelt, kitzelt, spass, bei,
        regen: schirm, schnee: wetter && los.schnee, sommer: wetter && los.sommer, morgens,
    };

    if (spass === "rutschen") {
        // Auf dem Bauch einmal quer durchs Bild
        const x = L - 15 + bei * (gross ? 4 : 3);
        male(x, 9, tier.gleiten2 && bei % 2 ? tier.gleiten2 : tier.gleiten, f);
        for (const [y, weit] of [[10, 5], [13, 8], [15, 6]]) flaeche(x - weit, y, 3, 1, tier.spur ?? "#C3E4F5");
    } else {
        tier.hinten?.(z);
        male(3 + seite, 12 + hoch, tier.leib, f);
        if (los.musik && !tippt) {
            // Pfoten abwechselnd hoch
            const links = halb % 2;
            flaeche(links ? tier.tanz[0] : tier.tanz[1], tier.tanz[2], 2, 2, pfote);
        }
        if (jubelt) for (const x of [1, 15]) flaeche(x, 9 + hoch, 2, 4, pfote);
        if (winkt && !beschaeftigt) flaeche(halb % 2 ? 15 : 14, 8, 2, 5, pfote);
        tier.ohren?.(z);
        male(kx, ky, tier.kopf, los.heiss ? { ...f, p: "#F03E3E" } : f);

        // Augen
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

        // Auf dem Kopf
        const oben = ky + (tier.scheitel ?? 0);
        if (kopfbedeckung && tier.hut?.(z, kopfbedeckung)); // hat seine eigene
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
        // Kugelt sich: das ganze Tier je Bild eine Vierteldrehung, der Boden kommt erst danach
        // Groß steht der Schwanz über das Quadrat hinaus. Er dreht sich mit, sonst bliebe er in der Luft stehen.
        const alt = punkte;
        const von = [(x, y) => [x, y], (x, y) => [y, 17 - x], (x, y) => [17 - x, 17 - y], (x, y) => [17 - y, x]][n % 4];
        punkte = alt.map((zeile, y) => zeile.map((_, i) => {
            const [x, z] = von(i + L - gang, y);
            return alt[z]?.[x + gang - L] ?? null;
        }));
        for (const y of [16, 17]) for (let x = L; x < R; x++) if (!punkte[y][x - L]) setze(x, y, boden);
    }

    if (tippt && !kitzelt) {
        // Laptop von hinten, die Pfoten schauen abwechselnd darüber
        flaeche(4, 13, 10, 4, "#CED4DA");
        flaeche(4, 16, 10, 1, "#868E96");
        flaeche(8, 14, 2, 1, "#D97757");
        flaeche(5, n % 2 ? 11 : 12, 2, n % 2 ? 2 : 1, pfote);
        flaeche(11, n % 2 ? 12 : 11, 2, n % 2 ? 1 : 2, pfote);
    }
    if (los.video) {
        // Greifen, zum Mund, kauen, kauen. Mit Laptop sind die Pfoten beschäftigt, dann steht die Tüte nur da.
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
        // Mikrofon vor dem Schnabel, rechts blinkt der Aufnahmepunkt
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
            // Fängt eine Flocke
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
        // Kakao: meistens dampft er, ab und zu ein Schluck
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
        // Leere Batterie, der letzte Strich blinkt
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
        // Springt von rechts in hohem Bogen ins Maul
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
        // Umgebung: eigene Lage, die nur dort zu sehen ist, wo sonst nichts gezeichnet wurde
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
            // Wolken ziehen vorbei, bei Regen dunkler
            for (const [ab, y] of [[4, 1], [22, 3]]) s.male(L - 7 + ((Math.floor(n / 6) + ab) % (B + 7)), y, WOLKE, { w: los.regen ? "#6E7F95" : "#FFFFFF" });
            if (los.sommer) s.male(-6, 1 + (Math.floor(n / 4) % 2), SONNE, { s: "#FFD43B" });
        }
        if (aufCover) {
            for (let y = 0; y < 16; y++) for (let x = 0; x < B; x++) {
                if (!punkte[y][x] && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([a, b]) => punkte[y + b]?.[x + a] && y + b < 16)) dahinter[y][x] = RAND;
            }
        } else if (los.musik) {
            // Boxen, die im Takt wummern
            const an = halb % 2;
            for (const x of [-6, 19]) s.male(x, 7, BOX, { k: "#16181D", g: an ? "#868E96" : "#495057", s: an ? "#FFE066" : "#16181D" });
        } else if (los.video) {
            s.male(-6, 8, FERNSEHER, { a: "#868E96", r: "#5C4433", b: ["#74C0FC", "#B197FC", "#FFA8A8", "#8CE99A"][Math.floor(n / 3) % 4] });
        } else {
            tier.szene?.(s);
            if (los.heiss) for (let x = L; x < R; x++) if (x < 1 || x > 16) s.flaeche(x, 15 - ((x * 5 + n) % 3), 1, 3, (x + n) % 2 ? "#FF922B" : "#FFD43B");
        }
        // Beim Tippen fliegen links und rechts Codezeilen hoch
        if (tippt && !los.musik && !los.video) for (let i = 0; i < 6; i++) s.flaeche((i % 2 ? 19 : -5) + (i % 3), 15 - ((n + i * 3) % 16), 2 + (i % 3), 1, ["#D97757", "#FFFFFF", "#69DB7C"][i % 3]);
        // Beim Rufen blinkt links ein zweites Ausrufezeichen
        if (ruft && halb % 2) for (const [y, h] of [[2, 6], [9, 2]]) for (let i = 0; i < 2 * h; i++) dahinter[y + (i >> 1)][-4 - L + (i % 2)] = "#FFFFFF";
        for (let y = 0; y < 16; y++) for (let x = 0; x < B; x++) punkte[y][x] ??= dahinter[y][x];
    }

    // Nebeneinander liegende gleiche Punkte zusammenfassen, je Farbe ein Pfad. Ausschnitt ab Punkt x0, y0 mit k x k Punkten.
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
