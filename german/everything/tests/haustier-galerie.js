// Zeichnet ein Tier in allen Lagen, zum Ansehen und Prüfen. Aufruf: node haustier-galerie.js <Ordner local.haustier.sdPlugin> <Name wie in tiere\> <ausgabe.html> [gepixelt|gemalt]
// Je Lage vier Bilder aus der Bewegung. Ohne laufendes Plugin, dauert unter einer Sekunde. Bei Miu, Yoru, Ai, Suisei, Lucia und Nagi (gemalt) kommen die Bilder aus tiere\<name>, fehlen sie, aus einer Attrappe.
// Die sechs Tiere sind gemalt, sobald es echte Pakete gibt. gepixelt zeigt trotzdem die Punkte, gemalt ohne echte Pakete eine Attrappe. STREAMDECK_<NAME>=<Ordner> zeigt einen Bau im Temp-Ordner.
// Die gemalten haben je Jahreszeit eine andere Szene, STREAMDECK_TAG=MM-TT wählt sie (sonst heute). Alle Szenen auf einmal zeigt yoru.js.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert");
const [ordner, name, ausgabe, art] = process.argv.slice(2), Z = path.join(path.resolve(ordner), "zeichnung.js");
// Fehlen andere Tiere noch, springt hier der Pinguin ein.
const Module = require("node:module"), laden = Module._resolveFilename;
Module._resolveFilename = function (f, ...r) { try { return laden.call(this, f, ...r); } catch (e) { if (/tiere\//.test(f) && !f.includes(name)) return laden.call(this, "./tiere/pinguin.js", ...r); throw e; } };
const M = require("./miu-attrappe.js"); const umgebung = M.zwoelf.umgebungFuer(name);
if (["miu", "yoru"].includes(name) && !process.env[umgebung]) { const m = (name === "yoru" ? M.yoru : M).ordnerFuer(path.resolve(ordner)); process.env[umgebung] = m.ordner; process.on("exit", m.weg); }
if (M.zwoelf.NAMEN.includes(name)) {
    const temp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "galerie-")); process.on("exit", () => fs.rmSync(temp, { recursive: true, force: true }));
    if (art === "gepixelt") Object.assign(process.env, M.zwoelf.ohne(temp, [name])); else if (!process.env[umgebung] && !M.zwoelf.echt(path.resolve(ordner), name).pakete.length && (art === "gemalt" || !M.zwoelf.PIXELTIERE.includes(name))) process.env[umgebung] = M.zwoelf.bauen(path.join(temp, name), name);
}
const { TIERE, bild } = require(Z), tier = require(path.join(path.resolve(ordner), "tiere", `${name}.js`)), fell = TIERE.indexOf(tier), T = 1e12;
assert.ok(fell >= 0, "Tier steht nicht in TIERE"); if (art) assert.equal(!!tier.gemalt, art === "gemalt", `soll ${art} sein`);

// Name: [los, lage, taste, Bildnummern]
const G = { musik: false, video: false, heiss: false, claude: "", leer: false, weg: false, besuch: 0, kanal: false, stumm: false, taub: false, aufnahme: false, regen: false, schnee: false, sommer: false };
const LAGEN = {
    Normal: [{}, {}, {}, [1, 4, 7, 17]], Streicheln: [{}, {}, { gestreichelt: T }, [1, 2, 3, 4]], Kitzeln: [{}, {}, { gestreichelt: T, gekitzelt: T }, [4, 5, 6, 7]], Musik: [{ musik: true }, {}, {}, [2, 4, 6, 8]],
    Video: [{ video: true }, {}, {}, [2, 4, 6, 8]], Hitze: [{ heiss: true }, {}, {}, [1, 2, 3, 4]], Tippt: [{ claude: "arbeitet" }, {}, {}, [1, 2, 3, 4]], Ruft: [{ claude: "wartet" }, {}, {}, [1, 2, 3, 4]],
    Jubelt: [{ claude: "fertig" }, {}, {}, [1, 2, 3, 4]], Schläft: [{}, { stunde: 2, nacht: true }, {}, [1, 7, 13, 19]], Müde: [{ leer: true }, {}, {}, [1, 2, 3, 17]], Winkt: [{}, { winktBis: T + 9 }, {}, [1, 2, 3, 4]],
    Regen: [{ regen: true }, {}, {}, [1, 2, 3, 4]], Schnee: [{ schnee: true }, {}, {}, [2, 6, 10, 14]], Sommer: [{ sommer: true }, {}, {}, [1, 5, 9, 13]], Morgens: [{}, { stunde: 8 }, {}, [3, 12, 14, 28]],
    Angelt: [{ weg: true }, {}, {}, [1, 3, 49, 50]], Headset: [{ kanal: true }, {}, {}, [1, 2, 3, 4]], Stumm: [{ kanal: true, stumm: true }, {}, {}, [1, 2, 3, 4]], Taub: [{ kanal: true, stumm: true, taub: true }, {}, {}, [1, 2, 3, 4]],
    Aufnahme: [{ aufnahme: true, kanal: true }, {}, {}, [1, 2, 3, 4]], Besuch: [{ besuch: T - 3500 }, {}, {}, [1, 2, 3, 4]], Weihnacht: [{}, { hut: "weihnacht" }, {}, [1, 4, 7, 10]], Party: [{}, { hut: "party", silvester: true, nacht: true, stunde: 23 }, {}, [1, 4, 7, 10]],
    MusikHut: [{ musik: true, kanal: true }, { hut: "weihnacht" }, {}, [2, 4, 6, 8]], TaubHut: [{ kanal: true, taub: true }, { hut: "party" }, {}, [1, 2, 3, 4]], HutFroh: [{ claude: "fertig" }, { hut: "weihnacht" }, {}, [1, 2, 3, 4]], HutSchlaf: [{}, { hut: "weihnacht", stunde: 2, nacht: true }, {}, [1, 7, 13, 19]], AllesAufEinmal: [{ musik: true, video: true, heiss: true, claude: "arbeitet" }, {}, {}, [1, 2, 3, 4]],
    Rutschen: [{}, {}, { streich: { art: "rutschen", ab: 0 } }, [2, 3, 4, 7]], Niesen: [{}, {}, { streich: { art: "niesen", ab: 0 } }, [2, 6, 7, 9]], Fisch: [{}, {}, { streich: { art: "fisch", ab: 0 } }, [2, 4, 6, 9]],
};
for (const [, , taste] of Object.values(LAGEN)) if (taste.streich) taste.streich.art = tier.statt?.[taste.streich.art] ?? taste.streich.art; // die gemalten haben eigene Überraschungen
if (tier.eigen) { const d = tier.eigen.dauer; assert.ok(d >= 8 && d <= 24, "eigen.dauer"); for (let i = 0; i < d; i += 4) LAGEN[`Eigen ab ${i}`] = [{}, {}, { streich: { art: "eigen", ab: 0 } }, [i, i + 1, i + 2, i + 3].filter((x) => x < d)]; }

const mass = (z, h, b, was) => { assert.equal(z.length, h, `${was}: Zeilen`); z.forEach((s, i) => { assert.equal(s.length, b, `${was}, Zeile ${i}`); for (const c of s) assert.ok(c === "_" || tier.farben[c], `${was}: Farbe ${c} fehlt`); }); };
if (!tier.gemalt) { // die gemalten bestehen aus Bildern, nicht aus Punkten. Ihre Pakete prüfen miu.js, yoru.js und gemalt.js
mass(tier.kopf, 10, 12, "kopf"); mass(tier.leib, 5, 12, "leib"); mass(tier.gleiten, 7, 15, "gleiten"); if (tier.gleiten2) mass(tier.gleiten2, 7, 15, "gleiten2"); if (tier.happen) assert.ok(tier.happen.bild.length <= 5 && tier.happen.bild.every((s) => s.length <= 6 && [...s].every((c) => c === "_" || tier.happen.farben[c])), "happen"); assert.ok(tier.name && tier.farben.e && tier.disco.length === 4 && tier.tanz.length === 3);
for (const f of [...Object.values(tier.farben), tier.glanz, tier.pfote, tier.mund, tier.grund, ...tier.disco]) assert.match(f, /^#[0-9A-F]{6}$/i);
}
const farbe = tier.gemalt ? /^(#[0-9A-F]{6}|#[0-9A-F]{3}|none)$/i : /^#[0-9A-F]{6}$/i;

const kaputt = (b) => /undefined|NaN/.test(b.replace(/base64,[A-Za-z0-9+/=]+/g, "")); // in Bilddaten steht zufällig auch mal NaN
const zeilen = [];
const monat = Number(process.env.STREAMDECK_TAG?.slice(0, 2)) || new Date().getMonth() + 1; // Jahreszeit für die gemalten
for (const [lagenName, [los, lage, taste, nr]] of Object.entries(LAGEN)) {
    const bilder = nr.map((n) => bild({ fell, gestreichelt: -Infinity, ...structuredClone(taste) }, n, { ...G, ...los }, { jetzt: T, stunde: 12, monat, nacht: false, silvester: false, hut: "", winktBis: 0, stummBis: 0, ...lage }));
    for (const b of bilder) { assert.ok(!kaputt(b), `${lagenName}: undefined im Bild`); for (const [, f] of b.matchAll(/fill="([^"]+)"/g)) assert.match(f, farbe, lagenName); if (tier.gemalt) assert.ok(b.includes("data:image/jpeg"), `${lagenName}: ohne Bild`); }
    zeilen.push(`<div><b>${lagenName}</b>${bilder.join("")}</div>`);
}
// Dasselbe groß, wie auf der Cover-Seite: 15 Tasten zu je 6 x 6 Punkten
LAGEN["Geht links"] = [{}, {}, { gang: -4, streichAb: Infinity }, [70, 71]]; LAGEN["Geht rechts"] = [{}, {}, { gang: 5, streichAb: Infinity }, [140, 141]]; LAGEN["Kitzeln rechts"] = [{}, {}, { gang: 5, gestreichelt: T, gekitzelt: T }, [5, 6]]; if (tier.eigen) LAGEN.Eigen = [{}, {}, { streich: { art: "eigen", ab: 0 } }, [7, 8]];
const breit = ["Normal", "Geht links", "Geht rechts", "Musik", "Video", "Hitze", "AllesAufEinmal", "Tippt", "Ruft", "Regen", "Schnee", "Sommer", "Jubelt", "Schläft", "Party", "Streicheln", "Kitzeln", "Kitzeln rechts", "Müde", "Angelt", "Headset", "Weihnacht", "Winkt", "Fisch", ...(tier.eigen ? ["Eigen"] : [])].map((l) => {
    const [los, lage, taste, nr] = LAGEN[l], teile = bild({ fell, gestreichelt: -Infinity, ...structuredClone(taste) }, nr[1], { ...G, ...los }, { jetzt: T, stunde: 12, monat, nacht: false, silvester: false, hut: "", winktBis: 0, stummBis: 0, ...lage }, true);
    assert.equal(teile.length, 15); for (const b of teile) assert.ok(!kaputt(b), `${l} groß`);
    return `<section><b>${l}</b><p>${teile.map((b) => `<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 144 144">${b}</svg>`).join("")}</p></section>`;
});
fs.writeFileSync(ausgabe.replace(/\.html$/, "-gross.html"), `<meta charset="utf-8"><style>body{margin:8px;background:#111;color:#fff;font:14px sans-serif;display:grid;grid-template-columns:repeat(3,max-content);gap:12px 24px}p{display:grid;grid-template-columns:repeat(5,72px);gap:20px;margin:4px 0}svg{width:72px;height:72px;border-radius:8px}</style>${breit.join("")}`);
fs.writeFileSync(ausgabe, `<meta charset="utf-8"><style>body{margin:8px;background:#111;color:#fff;font:14px sans-serif;display:grid;grid-template-columns:repeat(3,max-content);gap:6px 18px}div{display:flex;gap:4px;align-items:center}b{width:90px}svg{width:96px;height:96px}</style>${zeilen.join("")}`);
console.log(`${tier.name}${tier.gemalt ? " (gemalt)" : ""}: ${zeilen.length} Lagen, ALLES OK`);
