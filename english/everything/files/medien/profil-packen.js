// Packs the installed profile into the Media plugin as its bundled profile.
// Reason: a plugin may only switch pages in profiles it brings along itself. The bottom right button on the
// cover page is replaced by "local.medien.seite", so the cover is visible there too.
// Usage: node profil-packen.js <...\ProfilesV3\<ID>.sdProfile> <target folder>
// profil-packen.ps1 takes care of zipping and storing it.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const [quelle, ziel] = process.argv.slice(2);
const NAME = "Claude Pages";
const lies = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const kopf = lies(path.join(quelle, "manifest.json"));
if (kopf.Pages.Pages.length !== 9) throw new Error("Expected nine pages: four in a circle, followed by the five additional sound pages");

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
        if (kachel?.UUID !== "local.medien.kachel") throw new Error("Page 4 is not the cover page");
        tasten["4,2"] = { ...structuredClone(kachel), Name: "Page", UUID: "local.medien.seite", Settings: { seite: 1 } };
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
console.log(`Packed: ${neu.size} pages`);
