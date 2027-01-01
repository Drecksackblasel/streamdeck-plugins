// Sets up Claude Code so that dictated text is sent automatically on release (from three words on).
// Usage: node diktat-abschicken.js [settings.json]. Backs up the file first, everything else in it stays the same.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const datei = process.argv[2] ?? path.join(os.homedir(), ".claude", "settings.json");
const da = fs.existsSync(datei);
const e = da ? JSON.parse(fs.readFileSync(datei, "utf8").replace(/^\uFEFF/, "")) : {};
const soll = { enabled: true, mode: "hold", autoSubmit: true };
if (Object.entries(soll).every(([k, v]) => e.voice?.[k] === v)) return console.log("Send on release is already on.");
if (da) fs.copyFileSync(datei, `${datei}.sicherung-${Date.now()}`);
e.voice = { ...e.voice, ...soll };
fs.mkdirSync(path.dirname(datei), { recursive: true });
fs.writeFileSync(datei, JSON.stringify(e, null, 2) + "\n");
console.log("Send on release is now on.");
