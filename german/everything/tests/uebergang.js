// Weiche Übergänge, neues Wetter und Szenenwahl von Miu und Yoru. Aufruf: node uebergang.js <Ordner dateien> <ausgabe.html> [1|2|3|4] [figur]
// 1 = Szenenwahl und Zustandsdatei, 2 = Übergänge mit nachgebauten Paketen, 3 = Wetter, 4 = Datenmenge mit den echten Paketen (dazu die Ausgabe). Ohne Zahl alles. Berührt nichts Echtes.
// figur = ai, suisei, lucia, nagi oder eines der sechs Tiere (pinguin ...): dann geht es in Teil 2 bis 4 nur um diese, mit ihren zwölf Szenen. So ruft es gemalt.js auf. Ohne echte Pakete gibt es für sie keinen Teil 4.
// Teil 2 läuft zuerst ganz ohne Yorus zweite Pose (<szene>_auf), danach prüft posen() den Wechsel zwischen liegend und aufgestützt.
// In allen Teilen prüft handVoll() jedes gezeichnete Bild: Aufgestützt hat sie immer genau ein Ding ganz in der Hand, auch mitten in einer Überblendung oder beim Wechsel der Szene.
// Der wichtigste Maßstab in Teil 2: Nach einem Übergang muss jedes Bild genau so aussehen, als wäre die neue Lage schon immer gewesen. Dann hängt nirgends etwas fest.
process.env.STREAMDECK_AUFTRITT = "aus";
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const [dateien, ausgabe, teil, figur] = process.argv.slice(2), dran = (n) => !teil || teil === String(n);
const P = path.resolve(dateien, "haustier", "local.haustier.sdPlugin"), M = require("./miu-attrappe.js"), temp = fs.mkdtempSync(path.join(os.tmpdir(), "uebergang-"));
process.env.STREAMDECK_ZUSTAND = path.join(temp, "zustand"); fs.mkdirSync(process.env.STREAMDECK_ZUSTAND);
const ECHT = figur && (process.env[M.zwoelf.umgebungFuer(figur)] || path.join(P, "tiere", figur)); // deren echte Pakete für Teil 4, mit der Umgebungsvariablen ein fertig gebauter Ordner im Temp-Ordner
const fehler = new Map(), melde = (gut, was) => { if (!gut) fehler.set(was, (fehler.get(was) ?? 0) + 1); return gut; };
const T = 1e12; let WER = ["Miu", "Yoru"]; // bei einer einzelnen Figur ihr Name, siehe laden()
const LOS = { musik: false, video: false, heiss: false, claude: "", leer: false, weg: false, besuch: 0, kanal: false, stumm: false, taub: false, aufnahme: false, regen: false, schnee: false, sommer: false, gewitter: false, nebel: false, wolken: false, wind: false };
const LAGE = { stunde: 12, nacht: false, silvester: false, hut: "", winktBis: 0, stummBis: 0, monat: 5 }, NACHT = { nacht: true, stunde: 23 };
const LAGEN = { tag: [{}, {}], nacht: [{}, NACHT], regen: [{ regen: true }, {}], gewitter: [{ regen: true, gewitter: true }, {}], schnee: [{ schnee: true }, {}], herbst: [{}, { monat: 10 }], winter: [{}, { monat: 1 }], regennacht: [{ regen: true }, NACHT], nebel: [{ nebel: true, wolken: true }, {}], windig: [{ wind: true }, { monat: 10 }], sommer: [{ sommer: true }, { monat: 7 }] };
// Hört beim Zeichnen mit, also vor jedem Überblenden: kein Bild der zweiten Pose ohne Ding. gehalten = was sie zuletzt darin hatte
let aufBilder = 0, gehalten = [];
function handVoll() {
    const G = require(path.join(P, "gemalt.js")), namen = new WeakMap(), { paket, schichten } = G;
    G.paket = (ordner, name) => { const p = paket(ordner, name); if (p) namen.set(p, name); return p; };
    G.schichten = (alles) => {
        const name = namen.get(alles.paket) ?? "";
        if (name.includes(`${M.yoru.AUF}-`)) { aufBilder++; const da = alles.teile.filter((x) => M.TAETIGKEITEN.includes([].concat(x)[0])); gehalten.push(String(da[0])); melde(da.length === 1 && typeof da[0] === "string" && !!alles.paket.lagen?.[da[0]], `${name}: aufgestützt mit [${da}] in der Hand`); }
        return schichten(alles);
    };
}
// Nachgebaute Pakete der einzelnen Figur
const bauen = (name, pakete) => figur && M.zwoelf.bauen(path.join(temp, `${name}-${figur}`), figur, pakete);
// Das Plugin frisch laden, mit eigenen Bilderordnern. Die Szenen werden beim Laden nachgesehen
function laden(miu, yoru, eigene) {
    Object.assign(process.env, { STREAMDECK_MIU: miu, STREAMDECK_YORU: yoru, ...M.zwoelf.ohne(temp), ...(figur && { [M.zwoelf.umgebungFuer(figur)]: eigene }) }); for (const k of Object.keys(require.cache)) if (k.startsWith(P)) delete require.cache[k];
    handVoll();
    const Z = require(path.join(P, "zeichnung.js")), nr = (wer) => Z.TIERE.findIndex((t) => t.name === wer);
    if (figur) { const t = Z.TIERE[M.zwoelf.FELL[figur]]; if (!t?.gemalt) throw new Error(`${figur} ist trotz Paketen nicht gemalt`); WER = [t.name]; }
    return { bild: (t, n, [l, g], gross, ms = 0) => [].concat(Z.bild(t, n, { ...LOS, ...l }, { ...LAGE, ...g, jetzt: T + n * 250 + ms }, gross)), taste: (wer, dazu) => ({ fell: nr(wer), gestreichelt: -Infinity, streichAb: Infinity, ...dazu }), nr };
}
const gleich = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const pruefen = (b, was, gross) => { melde(b.length === (gross ? 15 : 1), `${was}: ${b.length} Kacheln`); for (const s of b) M.svgPruefen(s, was, !gross, melde); };
// Welche Szenen stecken in einer Kachel?
const szenenIn = (s, karte) => new Set([...s.matchAll(M.BILD)].filter(([, art]) => art === "jpeg").flatMap(([, , d]) => (karte.get(d) ?? [{ outfit: "?" }]).map((e) => e.outfit)));

// ---- 1: Szenenwahl und Zustandsdatei ----
function szenenwahl() {
    const J = require(path.join(P, "jahreszeit.js")), je = { fruehling: [3, 4, 5], sommer: [6, 7, 8], herbst: [9, 10, 11], winter: [12, 1, 2] };
    const alle = new Set(M.ZEITSZENEN), wahl = (los, lage, da = alle) => J.waehlen(da, { ...LOS, ...los }, { ...LAGE, ...lage }, "grund");
    for (const [z, monate] of Object.entries(je)) for (const monat of monate) {
        for (const [los, lage, soll] of [[{}, {}, z], [{}, NACHT, `${z}_nacht`], [{}, { silvester: true }, `${z}_nacht`], [{ regen: true }, {}, `${z}_regen`], [{ regen: true, gewitter: true }, {}, `${z}_regen`], [{ regen: true }, NACHT, `${z}_nachtregen`], [{ schnee: true }, {}, "winter"], [{ schnee: true }, NACHT, "winter_nacht"], [{ nebel: true, wind: true, wolken: true }, {}, z]]) melde(wahl(los, { ...lage, monat }) === soll, `Szene im Monat ${monat} bei ${JSON.stringify(los)}: ${wahl(los, { ...lage, monat })} statt ${soll}`);
        melde(wahl({ regen: true }, { ...NACHT, monat }, new Set([`${z}_regen`, z, `${z}_nacht`])) === `${z}_regen`, `${z}: Nachtregen fällt nicht auf Regen zurück`);
        melde(wahl({}, { ...NACHT, monat }, new Set([z, `${z}_regen`])) === "grund" && wahl({ regen: true }, { ...NACHT, monat }, new Set([z, `${z}_nacht`])) === "grund", `${z}: ohne passendes Bild muss die Grundszene kommen`);
    }
    melde(J.zeit(LOS, { jetzt: new Date(2026, 9, 5).getTime() }) === "herbst", "ohne Monat zählt das Datum");
    const ordner = path.join(temp, "da"); fs.mkdirSync(ordner); for (const n of ["herbst-ruhe-klein", "herbst-ruhe-gross", "winter-ruhe-klein", "sommer_regen-ruhe-klein", "sommer_regen-ruhe-gross", "a-b-ruhe-klein"]) fs.writeFileSync(path.join(ordner, `${n}.json`), "{}");
    melde([...J.vorhandene(ordner)].sort().join() === "herbst,sommer_regen", `vorhandene Szenen: ${[...J.vorhandene(ordner)]}`); melde(J.vorhandene(path.join(temp, "fehlt")).size === 0, "fehlender Ordner");
    // Die zweite Pose ist nie eine eigene Szene. Sie zählt nur, wenn es sie klein und groß gibt
    for (const n of ["herbst_auf-ruhe-klein", "herbst_auf-ruhe-gross", "herbst_auf-tanz-klein", "winter_auf-ruhe-klein", "sommer_regen_auf-ruhe-gross", "sommer_regen_auf-ruhe-klein"]) fs.writeFileSync(path.join(ordner, `${n}.json`), "{}");
    melde([...J.vorhandene(ordner)].sort().join() === "herbst,sommer_regen", `zweite Pose als Szene: ${[...J.vorhandene(ordner)]}`); melde([...J.aufgestuetzte(ordner)].sort().join() === "herbst,sommer_regen", `aufgestützte: ${[...J.aufgestuetzte(ordner)]}`); melde(J.aufgestuetzte(path.join(temp, "fehlt")).size === 0, "aufgestützte ohne Ordner");

    // Dieselbe Wahl durch die ganzen Figuren: ohne neue Bilder wie immer, mit neuen Bildern die neuen
    const [m0, y0] = [M.bauen(path.join(temp, "m0")), M.yoru.bauen(path.join(temp, "y0"))], neu = M.ZEITSZENEN.flatMap((s) => [`${s}-ruhe-klein`, `${s}-ruhe-gross`]);
    const [m1, y1] = [M.bauen(path.join(temp, "m1"), [...M.ALLE_PAKETE, ...neu]), M.yoru.bauen(path.join(temp, "y1"), [...M.yoru.ALLE_PAKETE, ...neu])];
    const grund = { Miu: (z, r, n) => (r ? "regen" : n ? "nacht" : "tag"), Yoru: (z, r, n) => (r ? "regen" : n ? "sterne" : { fruehling: "wiese", sommer: "wiese", herbst: "herbst", winter: "fenster" }[z]) };
    for (const [ordner, mitNeuen] of [[[m0, y0], false], [[m1, y1], true]]) {
        const H = laden(...ordner), karte = new Map([...M.verzeichnis(ordner[0]), ...M.verzeichnis(ordner[1])]);
        for (const wer of WER) for (const gross of [false, true]) for (const [z, [, monat]] of Object.entries(je)) for (const r of [false, true]) for (const nachts of [false, true]) {
            const b = H.bild(H.taste(wer), 41, [{ regen: r, musik: true }, { ...(nachts && NACHT), monat }], gross), soll = mitNeuen ? `${z}${r ? (nachts ? "_nachtregen" : "_regen") : nachts ? "_nacht" : ""}` : grund[wer](z, r, nachts), was = `${wer} ${gross ? "groß" : "klein"} ${z}${r ? " Regen" : ""}${nachts ? " Nacht" : ""}${mitNeuen ? " mit neuen Bildern" : ""}`;
            pruefen(b, was, gross); const ist = new Set(b.flatMap((s) => [...szenenIn(s, karte)])); melde(ist.size === 1 && ist.has(soll), `${was}: ${[...ist]} statt ${soll}`);
        }
    }
    // Miu mit eigener orte.json: Der Dampf steht dort, wo die Datei es sagt, sonst wie immer. Unsinn darin stört nicht
    const dampf = (inhalt) => { const o = path.join(temp, `orte${Math.random()}`); M.bauen(o, ["tag-ruhe-klein", "tag-ruhe-gross"]); if (inhalt) fs.writeFileSync(path.join(o, "orte.json"), inhalt); const H = laden(o, y0), b = H.bild(H.taste("Miu"), 40, [{}, { stunde: 8 }], false); pruefen(b, "Miu mit orte.json", false); return b[0]; };
    const immer = dampf(); melde(dampf('{"tag":{"klein":{"dinge":{"dampf":[60,20]}}}}') !== immer, "Miu: orte.json wird nicht gelesen"); for (const x of ["{", "[]", "null", '{"tag":5}', '{"tag":{"klein":{"dinge":{"dampf":["a",1]},"auge_links":[1]}}}']) melde(dampf(x) === immer, `Miu: orte.json ${x} ändert etwas`);

    // Zustandsdatei: alte Form ohne dazu, neue mit, Unsinn darin
    const U = require(path.join(P, "umsehen.js")), lies = (inhalt) => { fs.writeFileSync(path.join(process.env.STREAMDECK_ZUSTAND, "wetter.json"), JSON.stringify({ pid: process.pid, ...inhalt })); U.umsehen(); const l = U.los(); return ["regen", "schnee", "sommer", "gewitter", "nebel", "wolken", "wind"].filter((k) => l[k] === true).join(" "); };
    for (const [ein, aus] of [[{ wert: "regen" }, "regen"], [{ wert: "schnee" }, "schnee"], [{ wert: "ruhig" }, ""], [{ wert: "regen", dazu: "gewitter wind" }, "regen gewitter wind"], [{ wert: "ruhig", dazu: "nebel" }, "nebel"], [{ wert: "sommer", dazu: "" }, "sommer"], [{ wert: "schnee", dazu: "wolken wind" }, "schnee wolken wind"], [{ wert: "ruhig", dazu: null }, ""], [{ wert: "ruhig", dazu: 7 }, ""], [{}, ""]]) melde(lies(ein) === aus, `Zustand ${JSON.stringify(ein)}: ${lies(ein)} statt ${aus}`);
    process.env.STREAMDECK_STUNDE = "2"; process.env.STREAMDECK_TAG = "10-15"; lies({ wert: "regen", dazu: "gewitter" }); const l = U.lage(); melde(U.los().regen && U.los().gewitter && l.nacht && l.monat === 10, "Regen, Gewitter, Nacht und Oktober müssen zugleich bekannt sein"); delete process.env.STREAMDECK_STUNDE; delete process.env.STREAMDECK_TAG;
    console.log("Szenenwahl, orte.json und Zustandsdatei geprüft");
}

// ---- 2: Übergänge ----
function uebergaenge() {
    const [miu, yoru] = [M.bauen(path.join(temp, "m2")), M.yoru.bauen(path.join(temp, "y2"), M.yoru.ALLE_PAKETE)], eigene = bauen("z2"), H = laden(miu, yoru, eigene), karte = new Map([miu, yoru, ...(figur ? [eigene] : [])].flatMap((o) => [...M.verzeichnis(o)]));
    const { anlass, dauerVon } = require(path.join(P, "uebergang.js")); let anzahl = 0, wechsel = 0; const arten = {};
    const frisch = (wer, n, l, gross, dazu) => H.bild(H.taste(wer, dazu), n, l, gross);
    // Bis Bild 40 + vor in a, danach in b. Gibt alle Bilder ab dem Wechsel zurück
    for (const wer of WER) for (const gross of [false, true]) for (const [na, a] of Object.entries(LAGEN)) {
        const erstes = H.taste(wer); pruefen(H.bild(erstes, 40, a, gross), `${wer} ${na}`, gross); melde(!erstes.uebergang.wechsel, `${wer} ${na}: Übergang beim ersten Bild`);
        for (const [nb, b] of Object.entries(LAGEN)) {
            const was = `${wer} ${gross ? "groß" : "klein"} ${na} -> ${nb}`, t = H.taste(wer), szene = (l) => [...szenenIn(frisch(wer, 40, l, gross)[0], karte)][0], [sa, sb] = [szene(a), szene(b)]; let n = 40;
            for (; n < 44; n++) melde(gleich(H.bild(t, n, a, gross), frisch(wer, n, a, gross)), `${was}: schon vorher anders`);
            const eins = H.bild(t, n, b, gross), art = t.uebergang.wechsel?.art; anzahl++;
            melde(gleich(eins, H.bild(t, n, b, gross)), `${was}: dasselbe Bild zweimal gezeichnet ist verschieden`);
            if (na === nb) { melde(!art, `${was}: Übergang ohne Grund`); continue; }
            if (sa !== sb) melde(art, `${was}: Szene springt um`);
            // Sieht die Szene gleich aus, braucht es keinen: etwa Regen und Regennacht, oder wenn der Regen nach dem Gewitter bleibt
            if (!art) { const wie = ([l]) => ["regen", "schnee", "sommer", "nebel", "wolken", "wind"].map((k) => !!l[k]).join(); melde(sa === sb && wie(a) === wie(b) && nb !== "gewitter", `${was}: kein Übergang`); continue; }
            wechsel++; arten[art] = (arten[art] ?? 0) + 1; const dauer = dauerVon(art, gross); melde(dauer >= 6 && dauer <= 12, `${was}: dauert ${dauer} Bilder`);
            // Groß läuft es über die Tasten: Je Spalte kommt die neue Szene nie früher als weiter links. Klein wie groß sind mittendrin beide Szenen oder dichte Wolken zu sehen
            const ab = Array(15).fill(Infinity); let gemischt = false, davor = eins;
            for (let k = 0; k <= dauer; k++, n++) {
                const s = H.bild(t, n, b, gross); pruefen(s, was, gross);
                const da = s.map((x) => szenenIn(x, karte)); da.forEach((x, i) => { if (x.has(sb) && ab[i] === Infinity) ab[i] = k; }); if (da.some((x) => x.has(sa)) && da.some((x) => x.has(sb))) gemischt = true; if (da.some((x) => !x.size)) gemischt = true;
                if (k < dauer - 2) melde(!gleich(s, frisch(wer, n, b, gross)), `${was}: nach ${k} Bildern schon fertig`); davor = s;
            }
            if (sa !== sb) { melde(gemischt, `${was}: springt um`); if (gross) for (let i = 0; i < 15; i++) if (i % 5) melde(ab[i] >= ab[i - 1], `${was}: Spalte ${i % 5} ist vor Spalte ${(i % 5) - 1} dran`); if (gross) melde(ab[4] > ab[0], `${was}: alle Tasten wechseln zugleich`); }
            for (let k = 0; k < 6; k++, n++) melde(gleich(H.bild(t, n, b, gross), frisch(wer, n, b, gross)), `${was}: danach bleibt etwas hängen`);
        }
    }
    const [tag, nacht, regen] = [LAGEN.tag, LAGEN.nacht, LAGEN.regen];
    for (const wer of WER) for (const gross of [false, true]) for (const [a, b] of [[tag, nacht], [nacht, tag], [tag, regen], [regen, tag], [tag, LAGEN.herbst]]) for (let k = 1; k <= 12; k++) {
        const wo = `${wer} ${gross ? "groß" : "klein"}, nach ${k} Bildern`, bisMitte = (ziel = b) => { const t = H.taste(wer); let n = 40; for (; n < 44; n++) H.bild(t, n, a, gross); for (let j = 0; j < k; j++, n++) H.bild(t, n, ziel, gross); return [t, n]; };
        // Mittendrin zurück, und mittendrin etwas Drittes
        for (const ziel of [a, LAGEN.gewitter]) { let [t, n] = bisMitte(); for (let j = 0; j < 26; j++, n++) pruefen(H.bild(t, n, ziel, gross), wo, gross); for (let j = 0; j < 4; j++, n++) melde(gleich(H.bild(t, n, ziel, gross), frisch(wer, n, ziel, gross)), `${wo} zurück oder weiter: bleibt hängen`); }
        // Streicheln und Kitzeln wirken im nächsten Bild
        for (const kitzeln of [false, true]) { const [t, n] = bisMitte(), dazu = { gestreichelt: T + n * 250 - 10, ...(kitzeln && { kitzelBis: T + n * 250 + 2000, gekitzelt: T + n * 250 - 10 }) }; Object.assign(t, dazu); melde(gleich(H.bild(t, n, b, gross), frisch(wer, n, b, gross, dazu)), `${wo}: ${kitzeln ? "Kitzeln" : "Streicheln"} wirkt nicht sofort`); }
        // Anderes Tier, Lücke in n, lange nicht zu sehen: sofort richtig
        { const [t, n] = bisMitte(), wen = ["Miu", "Yoru"].find((x) => x !== wer); t.fell = H.nr(wen); melde(gleich(H.bild(t, n, b, gross), frisch(wen, n, b, gross)), `${wo}: anderes Tier kommt nicht sofort`); }
        { const [t] = bisMitte(); melde(gleich(H.bild(t, 3, b, gross), frisch(wer, 3, b, gross)), `${wo}: nach dem Blättern nicht sofort richtig`); }
        { const [t, n] = bisMitte(), x = H.bild(t, n, a, gross, 60000); melde(gleich(x, H.bild(H.taste(wer), n, a, gross, 60000)), `${wo}: nach einer Pause nicht sofort richtig`); }
    }
    // Klein und groß zugleich, jedes für sich: Keines darf das andere stören
    for (const wer of WER) { const allein = (gross, um) => { const t = H.taste(wer), r = []; for (let n = 40; n < 70; n++) r.push(H.bild(t, n, n < um ? tag : regen, gross)); return r; }, [k, g] = [allein(false, 44), allein(true, 47)], [tk, tg] = [H.taste(wer), H.taste(wer)]; for (let n = 40; n < 70; n++) melde(gleich(H.bild(tk, n, n < 44 ? tag : regen, false), k[n - 40]) && gleich(H.bild(tg, n, n < 47 ? tag : regen, true), g[n - 40]), `${wer}: großes und kleines Tier stören sich`); }
    // Dinge kommen und gehen in zwei halb durchsichtigen Bildern, Augen und Mund nie
    for (const wer of WER) for (const gross of [false, true]) for (const [name, l, ding] of [["Laptop", { claude: "arbeitet" }, "laptop"], ["Popcorn", { video: true }, "popcorn"], ["Headset", { kanal: true }, "headset"]]) {
        const t = H.taste(wer), hell = (b) => [...b.join("").matchAll(/(<g opacity="([\d.]+)">)?<image [^>]*data:image\/png;base64,([^"]*)/g)].filter(([, , , d]) => karte.get(d)?.some((e) => e.teil === ding)).map(([, , d]) => Number(d ?? 1))[0] ?? 0; let n = 40; const folge = [];
        for (; n < 60; n++) { const b = H.bild(t, n, [n >= 44 && n < 52 ? l : {}, {}], gross); pruefen(b, `${wer} ${name}`, gross); folge.push(hell(b)); melde(![...b.join("").matchAll(/<g opacity="[\d.]+"><image [^>]*data:image\/png;base64,([^"]*)/g)].some(([, d]) => karte.get(d)?.some((e) => /^(augen_|mund_)/.test(e.teil))), `${wer}: Augen oder Mund halb durchsichtig`); }
        melde(folge.map((x) => Math.round(x * 100)).join() === [0, 0, 0, 0, 35, 70, 100, 100, 100, 100, 100, 100, 65, 30, 0, 0, 0, 0, 0, 0].join(), `${wer} ${gross ? "groß" : "klein"} ${name}: ${folge}`);
    }
    // Neue Szene, deren Pakete kaputt sind oder fehlen: kein Absturz, danach geht es normal weiter
    const kaputt = { leer: "", unsinn: "{", null: "null", ohne: '{"bilder":12}', falsch: '{"bilder":12,"grund":[[1]],"lagen":5}', weg: null };
    for (const [name, inhalt] of Object.entries(kaputt)) {
        const ziele = [M.bauen(path.join(temp, `k-m-${name}`)), M.yoru.bauen(path.join(temp, `k-y-${name}`)), ...(figur ? [bauen(`k-${name}`)] : [])]; for (const o of ziele) for (const [i, b] of ["ruhe", "tanz"].entries()) for (const g of ["klein", "gross"]) if (inhalt !== null) fs.writeFileSync(path.join(o, `herbst-${b}-${g}.json`), inhalt); else if (!i) fs.writeFileSync(path.join(o, `herbst-ruhe-${g}.json`), "");
        const K = laden(...ziele); if (inhalt === null) for (const o of ziele) for (const g of ["klein", "gross"]) fs.rmSync(path.join(o, `herbst-ruhe-${g}.json`));
        for (const wer of WER) for (const gross of [false, true]) { const t = K.taste(wer); try { for (let n = 40; n < 90; n++) pruefen(K.bild(t, n, n < 44 || n >= 66 ? tag : [{ musik: n % 20 > 9 }, { monat: 10 }], gross), `${wer} ${name}`, gross); for (let n = 90; n < 94; n++) melde(gleich(K.bild(t, n, tag, gross), K.bild(K.taste(wer), n, tag, gross)), `${wer}: nach kaputtem Paket (${name}) bleibt etwas hängen`); } catch (e) { melde(false, `${wer}, Paket ${name}: ${e.stack.split("\n").slice(0, 3).join(" ")}`); } }
    }
    // Welcher Anlass?
    const st = (szene, nass, dunkel, himmel = "") => ({ szene, nass, dunkel, himmel }); for (const [a, b, soll] of [[st("tag", "", false), st("nacht", "", true), "nacht"], [st("nacht", "", true), st("tag", "", false), "tag"], [st("tag", "", false), st("regen", "regen", false), "wolken"], [st("nacht", "", true), st("nacht", "schnee", true), "wolken"], [st("regen", "regen", false), st("regen", "gewitter", false), "wolken"], [st("regen", "gewitter", false), st("regen", "regen", false), ""], [st("regen", "regen", false), st("tag", "", false), "wisch"], [st("regen", "regen", false), st("nacht", "", true), "nacht"], [st("tag", "", false), st("herbst", "", false), "wisch"], [st("tag", "", false), st("tag", "", false, "nebel"), "wisch"], [st("regen", "regen", false), st("regen", "regen", true), ""]]) melde(anlass(a, b) === soll, `Anlass ${JSON.stringify([a, b])}: ${anlass(a, b)} statt ${soll}`);
    console.log(`${anzahl} Paare geprüft, ${wechsel} mit Übergang: ${JSON.stringify(arten)}`);
}

// ---- 2, zweite Pose ----
function posen() {
    const yoru = M.yoru.bauen(path.join(temp, "y-auf")), H = laden(M.bauen(path.join(temp, "m-auf"), ["tag-ruhe-klein", "tag-ruhe-gross"]), yoru), karte = M.verzeichnis(yoru), AUF = M.yoru.AUF, { HALTEN } = require(path.join(P, "uebergang.js")), wer = "Yoru"; let wechsel = 0;
    const video = { video: true }, frisch = (n, l, gross, dazu) => H.bild(H.taste(wer, dazu), n, l, gross);
    // Alle Grundbilder einer Kachel mit Deckkraft, von unten nach oben, dazu was jeweils darüberliegt
    const ebenen = (s) => { const r = []; let d = 1; for (const m of s.matchAll(/<g opacity="([\d.]+)">(?=<image [^>]*data:image\/jpeg)|data:image\/(jpeg|png);base64,([^"]*)/g)) if (m[1]) d = Number(m[1]); else { const e = karte.get(m[3])?.[0]; if (m[2] === "jpeg") { r.push({ szene: e?.outfit, d, teile: new Set() }); d = 1; } else r.at(-1)?.teile.add(e?.teil); } return r; };
    // Wie viel von der zweiten Pose zu sehen ist, 0 bis 1
    const anteil = (b) => { let a = 0; for (const e of ebenen(b[0])) a = a * (1 - e.d) + (e.szene?.endsWith(AUF) ? e.d : 0); return Math.round(a * 100); };
    for (const gross of [false, true]) for (const [szene, l0, g0] of [["wiese", {}, {}], ["regen", { regen: true }, {}], ["herbst", {}, { monat: 10 }]]) for (const [name, l, g] of [["Video", video, {}], ["Hitze und Musik", { heiss: true, musik: true }, {}], ["Mikrofon", { aufnahme: true, kanal: true }, {}], ["wartet", { claude: "wartet" }, {}], ["fertig", { claude: "fertig" }, {}], ["winkt", {}, { winktBis: Infinity }], ["Buch", { weg: true }, {}]]) {
        const was = `Pose ${szene} ${gross ? "groß" : "klein"} ${name}`, [ruhig, tut] = [[{ ...l0, kanal: true }, g0], [{ ...l0, kanal: true, ...l }, { ...g0, ...g }]], t = H.taste(wer), folge = []; wechsel += 2;
        for (let n = 40; n < 72; n++) {
            const x = n >= 44 && n < 52 ? tut : ruhig, b = H.bild(t, n, x, gross); pruefen(b, was, gross); folge.push(anteil(b)); melde(gleich(b, H.bild(t, n, x, gross)), `${was}: dasselbe Bild zweimal gezeichnet ist verschieden`);
            if (n < 44 || (n >= 46 && n < 52) || n >= 52 + HALTEN + 1) melde(gleich(b, frisch(n, x, gross)), `${was}: Bild ${n} hängt fest`);
            // Während des Wechsels sind auf jeder Kachel in beiden Bildern die Augen zu, es liegen nie zwei offene Augenpaare übereinander
            const doppelt = b.map(ebenen).filter((e) => e.length > 1); melde(doppelt.length === (n === 44 || n === 45 || n === 51 + HALTEN || n === 52 + HALTEN ? b.length : 0), `${was}: Bild ${n}, ${doppelt.length} Kacheln überblendet`);
            for (const i of [0, 1]) if (doppelt.length) { const alle = new Set(doppelt.flatMap((e) => [...(e[i]?.teile ?? [])])); melde(alle.has("augen_zu") && !alle.has("augen_halb") && !alle.has("mund_offen"), `${was}: Bild ${n}, Augen offen beim Überblenden (${[...alle]})`); }
        }
        const soll = Array.from({ length: 32 }, (_, i) => { const n = 40 + i, bis = 51 + HALTEN; return n < 44 ? 0 : n === 44 ? 18 : n === 45 ? 85 : n < bis ? 100 : n === bis ? 82 : n === bis + 1 ? 15 : 0; }); melde(folge.join() === soll.join(), `${was}: ${folge}`);
    }
    for (const gross of [false, true]) {
        const wo = gross ? "groß" : "klein", lauf = (was, was2, von, bis, t = H.taste(wer)) => { const r = []; for (let n = von; n < bis; n++) { const b = H.bild(t, n, was2(n), gross); pruefen(b, `Pose ${wo} ${was}`, gross); r.push(anteil(b)); } return [r, t]; }, ruhig = [{ kanal: true }, {}], tut = [{ kanal: true, ...video }, {}];
        // Setzt es immer wieder kurz aus, bleibt sie oben: ein Wechsel hinauf, keiner herunter
        for (const [an, aus] of [[1, 1], [3, 3], [2, 6], [1, 7]]) { const [r] = lauf("flackert", (n) => (n >= 44 && (n - 44) % (an + aus) < an ? tut : ruhig), 40, 120); melde(r.slice(6).every((x) => x === 100), `Pose ${wo}: flackert bei ${an} an, ${aus} aus: ${r}`); }
        // Von einem Ding zum anderen ohne Wechsel der Pose, zum Laptop sofort weich hinunter
        { const [r] = lauf("Ding wechselt", (n) => [n < 50 ? { kanal: true, ...video } : { kanal: true, heiss: true }, {}], 40, 60); melde(r.every((x) => x === 100), `Pose ${wo}: Ding wechselt: ${r}`); const [q, t] = lauf("Laptop", (n) => (n < 50 ? tut : [{ kanal: true, claude: "arbeitet" }, {}]), 40, 60); melde(q.join() === [...Array(10).fill(100), 82, 15, ...Array(8).fill(0)].join(), `Pose ${wo}: Laptop: ${q}`); const l = [{ kanal: true, claude: "arbeitet" }, {}]; melde(gleich(H.bild(t, 60, l, gross), frisch(60, l, gross)), `Pose ${wo}: Laptop hängt fest`); }
        // Haltezeit: Sie behält das letzte Ding, seine Effekte (Dampf, Krümel, roter Punkt, offener Mund) enden mit der Tätigkeit
        const DINGE = { popcorn: [video, {}], faecher: [{ heiss: true }, {}], mikrofon: [{ aufnahme: true }, {}], hand_winkt: [{ claude: "wartet" }, {}], hand_peace: [{ claude: "fertig" }, {}], buch: [{ weg: true }, {}], tasse: [{}, { stunde: 8 }] }; // Eis fehlt: Mit ihm endet auch die Sonne, das ist ein Wechsel des Wetters. Unten im Durcheinander kommt es vor
        const zeig = (t, n, x) => { gehalten = []; const b = H.bild(t, n, x, gross); pruefen(b, `Haltezeit ${wo}`, gross); return { b, a: anteil(b), dinge: gehalten.join(), rest: b.join("|").replace(/<g opacity="[\d.]+"><image[^>]*><\/g>|<image[^>]*>/g, "") }; };
        const still = [{}, {}], rest = new Map();
        for (const [ding, x] of Object.entries(DINGE)) {
            const t = H.taste(wer); let dampft = false;
            for (let n = 80; n < 100; n++) {
                const z = zeig(t, n, n < 90 ? x : still), was = `Haltezeit ${wo} ${ding}, Bild ${n}`;
                if (n < 90) { dampft ||= z.rest !== zeig(H.taste(wer), n, still).rest; melde(z.a === 100 && z.dinge === ding, `${was}: ${z.a} % ${z.dinge}`); continue; }
                const bis = 89 + HALTEN, soll = n < bis ? 100 : n === bis ? 82 : n === bis + 1 ? 15 : 0;
                melde(z.a === soll && z.dinge === (soll ? ding : ""), `${was}: ${z.a} % ${z.dinge} statt ${soll} % ${ding}`);
                if (n < bis) { if (!rest.has(n)) rest.set(n, z.rest); melde(z.rest === rest.get(n), `${was}: ein Effekt ist noch da`); melde(!z.b.some((s) => ebenen(s)[0].teile.has("mund_offen")), `${was}: Mund noch offen`); }
                if (!soll) melde(gleich(z.b, frisch(n, still, gross)), `${was}: hängt fest`);
            }
            if (["tasse", "mikrofon", "faecher", "hand_winkt"].includes(ding)) melde(dampft, `Haltezeit ${wo} ${ding}: vorher war gar kein Effekt da, die Prüfung taugt nichts`);
        }
        // Kommt vorher etwas Neues, geht es ohne Hinlegen direkt dorthin: erst das alte, zwei Bilder lang beide ganz da, dann das neue
        for (const [d1, x1] of Object.entries(DINGE)) for (const [d2, x2] of Object.entries(DINGE)) for (let k = 0; k < HALTEN; k++) {
            if (d1 === d2) continue; const t = H.taste(wer), ab = 90 + k, was = `Haltezeit ${wo} ${d1}, nach ${k} Bildern ${d2}`; wechsel++;
            for (let n = 86; n < ab + 4; n++) { const x = n < 90 ? x1 : n < ab ? still : x2, z = zeig(t, n, x), soll = n < ab ? d1 : n < ab + 2 ? [d2, d1].join() : d2; melde(z.a === 100 && z.dinge === soll, `${was}: Bild ${n - ab}, ${z.a} % ${z.dinge} statt ${soll}`); if (n >= ab + 2) melde(gleich(z.b, frisch(n, x, gross)), `${was}: hängt fest`); }
        }
        // Dinge und Musik wild durcheinander, in jedem Bild etwas anderes möglich: handVoll() sieht zu, am Ende hängt nichts fest
        for (let lauf = 0; lauf < 60; lauf++) {
            const alle = [...Object.values(DINGE), still, still, still, [{ musik: true }, {}], [{ musik: true, weg: true }, {}], [{ claude: "arbeitet" }, {}], [{ kanal: true, schnee: true }, {}], [{ regen: true }, {}], [{ sommer: true }, {}], [{}, { monat: 10 }], [{ regen: true, heiss: true }, {}]]; let zufall = lauf * 7919 + 13; const wuerfel = (m) => (zufall = (zufall * 48271) % 2147483647) % m;
            const t = H.taste(wer); let x = still; for (let n = 40; n < 120; n++) { if (!wuerfel(1 + (lauf % 6))) x = alle[wuerfel(alle.length)]; if (!wuerfel(40)) t.gestreichelt = T + n * 250 - 10; zeig(t, n, x); }
            t.gestreichelt = -Infinity; for (let n = 120; n < 170; n++) zeig(t, n, still); melde(gleich(H.bild(t, 170, still, gross), frisch(170, still, gross)), `Haltezeit ${wo}: nach Durcheinander ${lauf} hängt etwas fest`); wechsel++;
        }
        // Streicheln und Kitzeln wirken sofort, vor, in und nach dem Wechsel und solange sie nur noch wartet
        for (let k = 0; k < 24; k++) for (const kitzeln of [false, true]) { const [, t] = lauf("vor dem Streicheln", (n) => (n >= 44 && n < 50 ? tut : ruhig), 40, 41 + k), n = 41 + k, dazu = { gestreichelt: T + n * 250 - 10, ...(kitzeln && { gekitzelt: T + n * 250 - 10 }) }, x = n >= 44 && n < 50 ? tut : ruhig; Object.assign(t, dazu); melde(gleich(H.bild(t, n, x, gross), frisch(n, x, gross, dazu)), `Pose ${wo}: ${kitzeln ? "Kitzeln" : "Streicheln"} nach ${k} Bildern wirkt nicht sofort`); }
        // Zusammen mit einem Wechsel der Szene: Etwas beginnt oder endet mittendrin, vor allem kein Absturz und danach nichts Hängendes. Auch zu Szenen ohne zweite Pose (Winter, Nacht)
        for (const [na, nb] of [["tag", "regen"], ["regen", "tag"], ["tag", "herbst"], ["tag", "winter"], ["winter", "tag"], ["tag", "nacht"], ["nacht", "regen"]]) for (let k = -3; k <= 14; k++) for (const beginnt of [true, false]) {
            const was = `Pose ${wo} ${na} -> ${nb}, ${beginnt ? "beginnt" : "endet"} bei ${k}`, x = (n) => { const [l, g] = LAGEN[n < 50 ? na : nb]; return [{ ...l, kanal: true, ...((n >= 50 + k) === beginnt && video) }, g]; }, t = H.taste(wer); wechsel++;
            for (let n = 40; n < 90; n++) { const b = H.bild(t, n, x(n), gross); if (n > 46 && n < 72) pruefen(b, was, gross); if (n % 3 === 0) melde(gleich(b, H.bild(t, n, x(n), gross)), `${was}: zweimal gezeichnet verschieden`); if (n >= 82) melde(gleich(b, frisch(n, x(n), gross)), `${was}: hängt fest`); }
        }
        // In Szenen ohne zweite Pose bleibt sie immer liegen
        for (const l of ["winter", "nacht"]) { const [a, b] = LAGEN[l], [r] = lauf(`ohne zweite Pose ${l}`, (n) => [{ ...a, ...(n > 44 && video) }, b], 40, 60); melde(r.every((x) => !x), `Pose ${wo} in ${l}: ${r}`); }
        // Blättern und Pause mitten im Wechsel
        { const [, t] = lauf("Pause", (n) => (n >= 44 ? tut : ruhig), 40, 45); melde(gleich(H.bild(t, 45, ruhig, gross, 60000), H.bild(H.taste(wer), 45, ruhig, gross, 60000)), `Pose ${wo}: nach einer Pause nicht sofort richtig`); }
    }
    melde(aufBilder > 10000, `nur ${aufBilder} Bilder der zweiten Pose gesehen`);
    console.log(`Zweite Pose: ${wechsel} Wechsel geprüft, in ${aufBilder} Bildern immer etwas in der Hand`);
}

// ---- 3: Neues Wetter ----
function neuesWetter() {
    const J = require(path.join(P, "jahreszeit.js"));
    // Blitz: höchstens einer in 6 s, sanft herauf und herunter
    const hell = Array.from({ length: 40000 }, (_, n) => J.blitzStaerke(n)); let letzter = null, kurz = Infinity, zahl = 0;
    for (let n = 1; n < hell.length; n++) { if (hell[n] && !hell[n - 1]) { if (letzter !== null) kurz = Math.min(kurz, n - letzter); letzter = n; zahl++; } melde(Math.abs(hell[n] - hell[n - 1]) <= 0.17, `Blitz springt um ${hell[n] - hell[n - 1]}`); }
    melde(kurz >= 24 && zahl > 700, `Blitze nur ${kurz / 4} s auseinander, ${zahl} in 10000 s`); melde(Math.max(...hell) <= 0.3, "Blitz zu hell");
    // Nebel und Wind lassen das Gesicht frei: bei jeder Szene, in jedem Bild
    const orte = M.yoru.orte(), gesichter = [[true, [380, 208, 500, 318]], [false, [54, 35, 90, 63]], [false, [54, 49, 90, 78]], [false, [54, 44, 90, 72]]];
    for (const s of Object.values(orte)) for (const g of ["gross", "klein"]) { const o = s?.[g]; if (!o?.auge_links) continue; const w = Math.hypot(o.auge_links[0] - o.auge_rechts[0], o.auge_links[1] - o.auge_rechts[1]), p = [o.auge_links, o.auge_rechts, o.mund], xs = p.map((x) => x[0]), ys = p.map((x) => x[1]); gesichter.push([g === "gross", [Math.min(...xs) - w * 0.33, Math.min(...ys) - w * 0.28, Math.max(...xs) + w * 0.33, Math.max(...ys) + w * 0.2]]); }
    for (const [gross, g] of gesichter) for (let n = 0; n < 1200; n++) for (const [art, liste] of [["Nebel", J.nebel(n, gross, g)], ...J.ZEITEN.map((z) => [`Wind ${z}`, J.wind(n, gross, g, z)])]) for (const e of liste) { if (e.ueberall) continue; /* der dünne Schleier über allem */ melde([e.x, e.y, e.rx, e.ry].every(Number.isFinite), `${art}: keine Zahl`); melde(e.x + e.rx <= g[0] || e.x - e.rx >= g[2] || e.y + e.ry <= g[1] + 1 || e.y - e.ry >= g[3] - 1, `${art} ${gross ? "groß" : "klein"} über dem Gesicht`); }
    // In den Figuren: Es ist zu sehen, und nur dann. Auch zusammen mit Musik, Laptop und Nacht heil
    const H = laden(M.bauen(path.join(temp, "m3")), M.yoru.bauen(path.join(temp, "y3")), bauen("z3"));
    const zeichen = { wolken: "#566074", nebel: "#DDE5EE", gewitter: "#DCE4FF" }; let bilder = 0;
    for (const wer of WER) for (const gross of [false, true]) for (const monat of [1, 4, 7, 10]) for (const nachts of [false, true]) for (const [name, l] of [["nichts", {}], ["wolken", { wolken: true }], ["nebel", { nebel: true }], ["gewitter", { regen: true, gewitter: true }], ["wind", { wind: true }], ["alles", { regen: true, gewitter: true, nebel: true, wolken: true, wind: true }], ["Schneesturm", { schnee: true, wind: true, wolken: true }]]) for (const dazu of [{}, { musik: true, kanal: true, claude: "arbeitet" }]) {
        const t = H.taste(wer), was = `${wer} ${gross ? "groß" : "klein"} ${name}`; let alles = "", ohne = ""; const [lage, tOhne] = [{ monat, ...(nachts && NACHT) }, H.taste(wer)];
        for (let n = 0; n < 60; n++) { const b = H.bild(t, n, [{ ...l, ...dazu }, lage], gross); bilder++; if (n % 6 === 0) pruefen(b, was, gross); alles += b.join("").replace(M.BILD, ""); if (name === "wind") ohne += H.bild(tOhne, n, [dazu, lage], gross).join("").replace(M.BILD, ""); }
        for (const [w, farbe] of Object.entries(zeichen)) melde(alles.includes(farbe) === !!l[w], `${was}: ${w} ist ${alles.includes(farbe) ? "zu viel" : "nicht zu sehen"}`);
        if (name === "wind" && !dazu.musik) melde(alles !== ohne, `${was}: Wind ist nicht zu sehen`); if (name === "wind" && dazu.musik) melde(alles === ohne, `${was}: Wind stört bei Musik`);
    }
    console.log(`${zahl} Blitze, mindestens ${kurz / 4} s auseinander, ${gesichter.length} Gesichter frei, ${bilder} Bilder mit neuem Wetter`);
}

// ---- 4: Datenmenge, gerechnet wie in miu.js und yoru.js: nur geänderte Kacheln zählen ----
function datenmenge() {
    const H = laden(path.join(P, "tiere", "miu"), path.join(P, "tiere", "yoru"), ECHT), KB = 1024, zeilen = [], html = [];
    const laenge = (s) => JSON.stringify({ event: "setImage", context: "A".repeat(32), payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(s)}`, target: 0 } }).length;
    const voll = { musik: true, kanal: true, claude: "arbeitet" };
    for (const wer of WER) for (const gross of [true, false]) {
        let [spitze, schnitt] = [[0], [0]];
        // ding: Mit dem Wechsel nimmt sie Popcorn in die Hand (an) oder legt es weg (aus) oder hat es die ganze Zeit. Bei Yoru wechselt damit auch die Pose
        for (const ding of ["", "an", "aus", "immer"]) for (const viel of [false, true]) for (const [na, a] of Object.entries(LAGEN)) for (const [nb, b] of Object.entries(LAGEN)) {
            if (ding && na !== nb && !["tag", "regen", "winter", "nacht"].includes(na)) continue;
            const t = H.taste(wer), je = [], tut = { ...voll, ...(ding && { claude: "" }) }; let vor = null;
            for (let n = 40; n < 64; n++) { const [l, g] = n < 44 ? a : b, isst = ding === "immer" || (ding === "an" && n >= 44) || (ding === "aus" && n < 44), x = H.bild(t, n, [{ ...l, ...(viel && tut), ...(isst && { video: true }) }, { ...g, hut: viel ? "weihnacht" : "" }], gross); if (vor) je.push(x.reduce((s, y, i) => s + (y === vor[i] ? 0 : laenge(gross ? `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 144 144">${y}</svg>` : y)), 0) / KB); vor = x; }
            const s = Math.max(...je.map((_, i) => je.slice(i, i + 4).reduce((p, q) => p + q, 0))), d = je.slice(-8).reduce((p, q) => p + q, 0) / 2, name = `${na} -> ${nb}${viel ? ` mit Musik, Headset, ${ding ? "" : "Laptop, "}Mütze` : ""}${ding ? `, Popcorn ${ding}` : ""}`;
            if ((na !== nb || ding) && s > spitze[0]) spitze = [s, name]; if ((na === nb || ding) && d > schnitt[0]) schnitt = [d, name];
        }
        melde(spitze[0] <= 800, `${wer} ${gross ? "groß" : "klein"}: ${spitze[0].toFixed(0)} KB in einer Sekunde bei ${spitze[1]}`); melde(schnitt[0] <= 440, `${wer}: im Schnitt ${schnitt[0].toFixed(0)} KB/s bei ${schnitt[1]}`);
        zeilen.push(`${wer} ${gross ? "groß " : "klein"}: im Übergang höchstens ${spitze[0].toFixed(0)} KB in 1 s (${spitze[1]}), auf Dauer höchstens ${schnitt[0].toFixed(0)} KB/s (${schnitt[1]})`);
    }
    for (const wer of WER) for (const [na, nb] of [["tag", "nacht"], ["nacht", "tag"], ["tag", "regen"], ["tag", "herbst"], ["tag", "schnee"]]) { const t = H.taste(wer); let reihe = ""; for (let n = 40; n < 58; n++) reihe += H.bild(t, n, LAGEN[n < 43 ? na : nb], false)[0].replace("<svg ", '<svg width="92" height="92" '); html.push(`<div><b>${wer}: ${na} -> ${nb}</b><br>${reihe}</div>`); }
    fs.writeFileSync(ausgabe, `<meta charset="utf-8"><body style="margin:8px;background:#111;color:#ccc;font:13px sans-serif">${html.join("")}`); console.log(zeilen.join("\n"));
}

for (const [i, was] of [figur ? () => {} : szenenwahl, () => { uebergaenge(); if (!figur) posen(); }, neuesWetter, datenmenge].entries()) if (dran(i + 1)) try { was(); } catch (e) { melde(false, `Teil ${i + 1}: ${e.stack}`); }
fs.rmSync(temp, { recursive: true, force: true });
for (const [was, n] of [...fehler].slice(0, 60)) console.log("FEHLER", was, n > 1 ? `(${n}-mal)` : "");
console.log(fehler.size ? `${fehler.size} Arten von Fehlern` : "ALLES OK"); process.exit(fehler.size ? 1 : 0);