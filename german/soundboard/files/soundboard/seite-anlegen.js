// Bringt sechs Soundseiten ins Profil und passt alle Pfeile an. Die erste liegt im Kreis zwischen Claude-Seite und Cover-Seite,
// die anderen fünf stehen ganz hinten und sind nur über die Blätterpfeile links und rechts neben Stopp zu erreichen (im Kreis, nach 6 kommt 1).
// Darf mehrfach laufen und kann auch Profile mit drei, vier oder sechs Seiten erneuern: Vorhandene Seiten behalten ihre Tasten, auch selbst
// verschobene. Geändert werden dort nur die beiden Blätterpfeile, und Sound-Tasten ohne Kennung bekommen die ihres Platzes
// (nötig bei Profilen, in denen sie noch fehlt).
// Dazu kommt, was das Merken der zuletzt benutzten Soundseite braucht: Die Stopp-Tasten kennen ihre Seite, und die beiden Pfeile, die von
// Seite 2 und Seite 4 zum Soundboard führen, gehören zum Plugin "Medien" und haben die Einstellung "soundseite".
// Aufruf: node seite-anlegen.js <...\ProfilesV3\<Kennung>.sdProfile>
// Vorher Stream-Deck-Software beenden und das Profil sichern.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const profil = process.argv[2];
const BILDER = path.join(__dirname, "..", "pixelsymbole", "bilder");
const lies = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const ort = (id) => path.join(profil, "Profiles", id.toUpperCase());
const manifest = (id) => path.join(ort(id), "manifest.json");
const stopp = (grund) => { throw new Error(`${grund}, nichts geändert`); };

// Feste Kennungen, damit ein zweiter Lauf die Seiten wiederfindet. "kennung" ist der Anfang der Sound-Kennungen für leere Tasten.
const SOUNDS = [
    { id: "3c9f1c52-7a0e-4a51-9d3b-5b1f0c2e8a77", name: "Soundboard", kennung: 0 },
    { id: "5d2e8b14-6c3f-4b7a-8e21-7a9c4f1d3b52", name: "Sounds 2", kennung: 50 },
    { id: "6e3f9c25-7d40-4c8b-9f32-8bad502e4c63", name: "Sounds 3", kennung: 60 },
    { id: "7f4a0d36-8e51-4d9c-a043-9cbe613f5d74", name: "Sounds 4", kennung: 70 },
    { id: "805b1e47-9f62-4ead-b154-adcf72406e85", name: "Sounds 5", kennung: 80 },
    { id: "916c2f58-a073-4fbe-8265-bed083517f96", name: "Sounds 6", kennung: 90 },
];
const HAUPT = SOUNDS[0].id, WEITERE = SOUNDS.slice(1).map((s) => s.id);
// Seitennummer in der Software: die erste ist Seite 3, die anderen stehen hinter der Cover-Seite (Seite 4).
const seitenNummer = (i) => (i ? i + 4 : 3);

const BILD = "5A1D3C7E9B2F40618C3D7E5F1A2B4C";
const ZURUECK = `${BILD}61.png`, WEITER = `${BILD}62.png`; // die großen Pfeile zu den anderen Seiten
const blaetterBild = (art, i) => `${BILD}${art === "zurueck" ? 8 : 9}${i + 1}.png`;
const BLAETTERN = new RegExp(`${BILD}(7[1-3]|[89][1-6])\\.png$`, "i"); // 71 bis 73 sind die alten Knöpfe "Sounds 1" bis "Sounds 3"

// ---- Einlesen und prüfen, geschrieben wird erst ganz am Ende ----

const kopf = lies(path.join(profil, "manifest.json"));
const kreis = kopf.Pages.Pages.map((s) => s.toLowerCase()).filter((s) => !WEITERE.includes(s));
if (kreis.length !== (kreis.includes(HAUPT) ? 4 : 3)) stopp(`Unerwartet viele Seiten: ${kreis.length}`);
const eins = kreis[0], zwei = kreis[1], cover = kreis.at(-1);
const seiten = new Map([eins, zwei, cover, ...SOUNDS.map((s) => s.id)].filter((s) => fs.existsSync(manifest(s))).map((s) => [s, lies(manifest(s))]));
const vorher = new Map([...seiten].map(([s, inhalt]) => [s, JSON.stringify(inhalt)]));
const tasten = (s) => (seiten.get(s).Controllers[0].Actions ??= {});
const kopien = []; // [Seite, Name im Profil, Name in pixelsymbole\bilder]

const GOTO = "com.elgato.streamdeck.page.goto", KLANG = "local.soundboard.klang", SEITE = "local.medien.seite";
if (tasten(cover)["0,0"]?.UUID !== "local.medien.kachel") stopp("Die letzte Seite ist nicht die Cover-Seite");
if (tasten(cover)["0,2"]?.UUID !== SEITE || tasten(eins)["0,2"]?.UUID !== GOTO || tasten(zwei)["0,2"]?.UUID !== GOTO) stopp("Pfeile sehen anders aus als erwartet");
const hin = tasten(zwei)["4,2"]; // Pfeil von Seite 2 zum Soundboard
if (!["com.elgato.streamdeck.page.next", SEITE].includes(hin?.UUID)) stopp("Der rechte Pfeil auf Seite 2 fehlt");

// Links geht es auf Seite 1 zur Cover-Seite und auf der Cover-Seite zur zuletzt benutzten Soundseite. Alle anderen großen Pfeile stimmen schon.
tasten(eins)["0,2"].Settings.PageIndex = 4;
tasten(cover)["0,2"].Settings = { seite: 3, soundseite: true };
// Ebenso rechts auf Seite 2. "Nächste Seite" ginge immer zur ersten Soundseite. Das Bild zeichnet das Plugin, sonst wäre es fest.
if (hin.UUID !== SEITE) tasten(zwei)["4,2"] = { ...structuredClone(tasten(cover)["0,2"]), ActionID: crypto.randomUUID() };
tasten(zwei)["4,2"].Settings = { seite: 3, soundseite: true, farbe: "#C2603F" };
// Oben links auf der Cover-Seite: wechselt zwischen Cover und großem Haustier.
tasten(cover)["0,0"].Settings = { ansicht: true };

const eigene = (name, art, einstellungen = {}) => ({ ActionID: crypto.randomUUID(), LinkedTitle: true, Name: name, Plugin: { Name: "Soundboard", UUID: "local.soundboard", Version: "1.0.0.0" }, Resources: null, Settings: einstellungen, State: 0, States: [{}], UUID: `local.soundboard.${art}` });
const pfeil = (bild, nummer) => {
    const t = structuredClone(tasten(zwei)["0,2"]);
    t.ActionID = crypto.randomUUID();
    t.Settings = { PageIndex: nummer };
    t.States[0].Image = `Images/${bild}`;
    return t;
};

// ---- Vorhandene Soundseiten: Kennungen ergänzen, alte Knöpfe finden, Sounds neben Stopp aufheben ----

const fehlt = SOUNDS.filter((s) => !seiten.has(s.id));
const umzug = []; // Tasten, die bisher neben Stopp lagen, wo jetzt die Blätterpfeile hinkommen
const benutzt = new Set(SOUNDS.filter((s) => seiten.has(s.id)).flatMap((s) => Object.values(tasten(s.id))).map((x) => x.Settings?.sound));
for (const { id, name } of SOUNDS) {
    if (!seiten.has(id)) continue;
    const t = tasten(id);
    // Ist der Platz schon als Kennung vergeben, bleibt die Taste ohne. Dann vergibt das Plugin eine, sobald sie erscheint.
    for (const [platz, x] of Object.entries(t)) if (x.UUID === KLANG && !x.Settings?.sound && !benutzt.has(platz)) {
        x.Settings = { ...x.Settings, sound: platz };
        benutzt.add(platz);
    }
    const knoepfe = Object.values(t).filter((x) => x.UUID === GOTO && BLAETTERN.test(x.States[0].Image ?? "")).length;
    if (knoepfe === 2) continue;
    if (knoepfe) stopp(`„${name}“ hat nur einen Blätterpfeil`);
    for (const platz of ["1,2", "3,2"]) {
        if (t[platz] && t[platz].UUID !== KLANG) stopp(`Auf ${platz} von „${name}“ liegt kein Sound`);
        if (t[platz]) umzug.push(t[platz]);
        delete t[platz];
    }
}
if (umzug.length > fehlt.length) stopp("Kein Platz für die Sounds neben Stopp");

// ---- Fehlende Soundseiten anlegen ----

const vergeben = new Set([...seiten.keys()].flatMap((s) => Object.values(tasten(s))).concat(umzug).map((x) => x.Settings?.sound));
for (const { id, name, kennung } of fehlt) {
    const t = {};
    for (let zeile = 0; zeile < 2; zeile++) for (let spalte = 0; spalte < 5; spalte++) {
        let y = zeile;
        while (vergeben.has(`${kennung + spalte},${y}`)) y += 2; // sonst zeigten zwei Tasten denselben Sound
        vergeben.add(`${kennung + spalte},${y}`);
        t[`${spalte},${zeile}`] = eigene("Sound", "klang", { sound: `${kennung + spalte},${y}` });
    }
    if (id !== HAUPT && umzug.length) t["0,0"] = umzug.shift();
    t["0,2"] = pfeil(ZURUECK, 2);
    t["2,2"] = eigene("Stopp", "stopp");
    t["4,2"] = pfeil(WEITER, 4); // nicht "nächste Seite", die läge bei Sounds 2 bis 6 außerhalb des Kreises
    kopien.push([id, ZURUECK, "zurueck-violett.png"], [id, WEITER, "weiter-violett.png"]);
    const seite = structuredClone(seiten.get(zwei));
    seite.Name = name;
    seite.Controllers[0].Actions = t;
    seiten.set(id, seite);
}
if (umzug.length) stopp("Kein Platz für die Sounds neben Stopp");

// ---- Blätterpfeile: der vordere geht zurück, der hintere weiter ----

for (const [i, { id }] of SOUNDS.entries()) {
    const t = tasten(id), reihenfolge = (platz) => { const [x, y] = platz.split(",").map(Number); return y * 5 + x; };
    let plaetze = Object.keys(t).filter((p) => t[p].UUID === GOTO && BLAETTERN.test(t[p].States[0].Image ?? "")).sort((a, b) => reihenfolge(a) - reihenfolge(b));
    if (!plaetze.length) plaetze = ["1,2", "3,2"];
    for (const [j, art] of ["zurueck", "weiter"].entries()) {
        const bild = blaetterBild(art, i), ziel = seitenNummer((i + (j ? 1 : SOUNDS.length - 1)) % SOUNDS.length);
        const taste = (t[plaetze[j]] ??= pfeil(bild, ziel));
        taste.Settings = { ...taste.Settings, PageIndex: ziel };
        taste.States[0].Image = `Images/${bild}`;
        kopien.push([id, bild, `sounds-${art}-${i + 1}.png`]);
    }
}
// ---- Jede Stopp-Taste kennt ihre Seite ----

for (const [i, { id }] of SOUNDS.entries()) for (const x of Object.values(tasten(id))) if (x.UUID === "local.soundboard.stopp") x.Settings = { ...x.Settings, seite: seitenNummer(i) };

for (const [, , quelle] of kopien) if (!fs.existsSync(path.join(BILDER, quelle))) stopp(`Bild ${quelle} fehlt`);

// ---- Schreiben ----

for (const [s, name, quelle] of kopien) {
    fs.mkdirSync(path.join(ort(s), "Images"), { recursive: true });
    fs.copyFileSync(path.join(BILDER, quelle), path.join(ort(s), "Images", name));
}
for (const [s, inhalt] of seiten) if (JSON.stringify(inhalt) !== vorher.get(s)) fs.writeFileSync(manifest(s), JSON.stringify(inhalt));
kopf.Pages.Pages = [eins, zwei, HAUPT, cover, ...WEITERE];
fs.writeFileSync(path.join(profil, "manifest.json"), JSON.stringify(kopf));
// Bilder der alten Knöpfe, die keine Taste mehr zeigt
for (const { id } of SOUNDS) {
    const gezeigt = new Set(Object.values(tasten(id)).flatMap((x) => x.States.map((z) => path.basename(z.Image ?? "").toUpperCase())));
    for (const f of fs.readdirSync(path.join(ort(id), "Images"))) if (BLAETTERN.test(f) && !gezeigt.has(f.toUpperCase())) fs.rmSync(path.join(ort(id), "Images", f));
}
// Bild des alten Pfeils auf Seite 2, falls es keine andere Taste dort zeigt
const altesBild = hin.States[0].Image;
if (altesBild && !Object.values(tasten(zwei)).some((x) => x.States.some((z) => z.Image === altesBild))) fs.rmSync(path.join(ort(zwei), altesBild), { force: true });
console.log(`Soundseiten: ${SOUNDS.length}, davon neu angelegt: ${fehlt.length}`);
