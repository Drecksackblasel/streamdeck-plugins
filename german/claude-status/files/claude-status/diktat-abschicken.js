// Stellt Claude Code so ein, dass Diktiertes beim Loslassen von selbst abgeschickt wird (ab drei Wörtern).
// Aufruf: node diktat-abschicken.js [settings.json]. Sichert die Datei vorher, alles andere darin bleibt.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const datei = process.argv[2] ?? path.join(os.homedir(), ".claude", "settings.json");
const da = fs.existsSync(datei);
const e = da ? JSON.parse(fs.readFileSync(datei, "utf8").replace(/^\uFEFF/, "")) : {};
const soll = { enabled: true, mode: "hold", autoSubmit: true };
if (Object.entries(soll).every(([k, v]) => e.voice?.[k] === v)) return console.log("Abschicken beim Loslassen ist schon an.");
if (da) fs.copyFileSync(datei, `${datei}.sicherung-${Date.now()}`);
e.voice = { ...e.voice, ...soll };
fs.mkdirSync(path.dirname(datei), { recursive: true });
fs.writeFileSync(datei, JSON.stringify(e, null, 2) + "\n");
console.log("Abschicken beim Loslassen eingeschaltet.");
