// Packt das installierte Profil "Claude & Co." als mitgeliefertes Profil ins Medien-Plugin.
// Grund: Ein Plugin darf nur in Profilen blättern, die es selbst mitbringt. Die Taste unten rechts auf der
// Cover-Seite wird dabei durch "local.medien.seite" ersetzt, damit auch dort das Cover zu sehen ist.
// Aufruf: node profil-packen.js <...\ProfilesV3\<Kennung>.sdProfile> <Zielordner>
// Zippen und ablegen übernimmt profil-packen.ps1.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const [quelle, ziel] = process.argv.slice(2);
const NAME = "Claude Seiten";
const lies = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const kopf = lies(path.join(quelle, "manifest.json"));
if (kopf.Pages.Pages.length !== 9) throw new Error("Erwartet werden neun Seiten: vier im Kreis, dahinter die fünf weiteren Soundseiten");

const neu = new Map([kopf.Pages.Default, ...kopf.Pages.Pages].map((id) => [id.toLowerCase(), crypto.randomUUID()]));
const profil = path.join(ziel, "Profiles", `${crypto.randomUUID().toUpperCase()}.sdProfile`);
const benutzt = new Set();

for (const [alt, id] of neu) {
    const von = path.join(quelle, "Profiles", alt.toUpperCase());
    const nach = path.join(profil, "Profiles", id.toUpperCase());
    fs.mkdirSync(path.join(nach, "Images"), { recursive: true });
    const seite = lies(path.join(von, "manifest.json"));
    const tasten = seite.Controllers[0].Actions ?? {};
    if (alt === kopf.Pages.Pages[3].toLowerCase()) {
        const kachel = tasten["0,0"];
        if (kachel?.UUID !== "local.medien.kachel") throw new Error("Seite 4 ist nicht die Cover-Seite");
        tasten["4,2"] = { ...structuredClone(kachel), Name: "Seite", UUID: "local.medien.seite", Settings: { seite: 1 } };
    }
    for (const taste of Object.values(tasten)) {
        taste.ActionID = crypto.randomUUID();
        benutzt.add(taste.Plugin.UUID);
        for (const { Image } of taste.States) if (Image) fs.copyFileSync(path.join(von, Image), path.join(nach, Image));
    }
    fs.writeFileSync(path.join(nach, "manifest.json"), JSON.stringify(seite));
}

const seiten = kopf.Pages.Pages.map((id) => neu.get(id.toLowerCase()));
fs.writeFileSync(
    path.join(profil, "manifest.json"),
    JSON.stringify({
        Device: { Model: kopf.Device.Model, UUID: "" },
        Name: NAME,
        Pages: { Current: seiten[0], Default: neu.get(kopf.Pages.Default.toLowerCase()), Pages: seiten },
        Version: kopf.Version,
    }),
);
fs.writeFileSync(
    path.join(ziel, "package.json"),
    JSON.stringify({
        AppVersion: "8.0.0.24582",
        DeviceModel: kopf.Device.Model,
        DeviceSettings: null,
        FormatVersion: 1,
        OSType: "Windows",
        OSVersion: "10.0",
        RequiredPlugins: [...benutzt],
    }),
);
console.log(`Gepackt: ${neu.size} Seiten`);
