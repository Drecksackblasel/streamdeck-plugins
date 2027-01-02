// Runs in Legcord's main process. Takes commands from the Stream Deck plugin over a
// local pipe and runs them in the Discord window (seite.js).
// Protocol: one JSON line per message, {id, befehl, wert} -> {id, ok, code, text}
import { chmodSync, readFileSync, unlinkSync } from "node:fs";
import net from "node:net";
import path from "node:path";

// Tests set STREAMDECK_PIPE so that they never talk to the real Legcord.
const PIPE = process.env.STREAMDECK_PIPE || path.join(process.env.XDG_RUNTIME_DIR, "streamdeck-sprachnachricht.sock");
const BEFEHLE = new Set(["start", "stop", "abbruch", "pruefen", "selbsttest", "kanalStatus", "kanalDruck", "kanalMerken", "ichStatus", "ichDruck", "ichUnsichtbar", "freunde", "lage", "mikroDruck", "taubDruck", "klangAn", "klangAus"]);
const seite = readFileSync(new URL("./seite.js", import.meta.url), "utf8");

export function activate(api) {
    const { BrowserWindow } = api.electron;
    const verbindungen = new Set();
    let beendet = false;

    function discordFenster() {
        return BrowserWindow.getAllWindows().find((f) => {
            if (f.isDestroyed()) return false;
            try {
                const url = new URL(f.webContents.getURL());
                return /(^|\.)discord\.com$/.test(url.hostname) && !url.pathname.startsWith("/popout");
            } catch {
                return false;
            }
        });
    }

    async function ausfuehren(befehl, wert) {
        if (!BEFEHLE.has(befehl)) return { ok: false, code: "fehler", text: "Unbekannter Befehl" };
        // The value ends up in program code, so let only Discord IDs (digits) through.
        const argument = /^\d{5,25}$/.test(wert ?? "") ? `"${wert}"` : "";
        const fenster = discordFenster();
        if (!fenster) return { ok: false, code: "nicht-bereit", text: "No Discord window" };
        try {
            return await fenster.webContents.executeJavaScript(`${seite}\n;window.__sdSprachnachricht.${befehl}(${argument})`, true);
        } catch (e) {
            return { ok: false, code: "fehler", text: String(e?.message ?? e) };
        }
    }

    const server = net.createServer((socket) => {
        verbindungen.add(socket);
        socket.setEncoding("utf8");
        let puffer = "";
        let nimmtAuf = false;
        let ohneFilter = false;
        socket.on("data", async (daten) => {
            puffer += daten;
            const zeilen = puffer.split("\n");
            puffer = zeilen.pop();
            for (const zeile of zeilen) {
                let anfrage;
                try {
                    anfrage = JSON.parse(zeile);
                } catch {
                    continue;
                }
                if (anfrage.befehl === "start") nimmtAuf = true;
                if (anfrage.befehl === "stop" || anfrage.befehl === "abbruch") nimmtAuf = false;
                if (anfrage.befehl === "klangAn") ohneFilter = true;
                if (anfrage.befehl === "klangAus") ohneFilter = false;
                // Do not wait: "stop" has to get through even while "start" is still running.
                ausfuehren(anfrage.befehl, anfrage.wert).then((antwort) => {
                    if (!antwort?.ok) api.logger.warn(anfrage.befehl, antwort);
                    if (!socket.destroyed) socket.write(`${JSON.stringify({ id: anfrage.id, ...antwort })}\n`);
                });
            }
        });
        socket.on("error", () => {});
        socket.on("close", () => {
            verbindungen.delete(socket);
            // Stream Deck app gone while the button was held: send nothing.
            if (nimmtAuf) ausfuehren("abbruch");
            // Soundboard gone while a sound was playing: turn Discord's audio filters back on.
            if (ohneFilter) ausfuehren("klangAus");
        });
    });
    server.on("error", (e) => api.logger.error("Pipe:", e));
    server.on("listening", () => chmodSync(PIPE, 0o600));
    // After a crash the file stays behind. Only delete it if nobody answers there anymore.
    const probe = net.connect(PIPE);
    probe.on("connect", () => {
        probe.destroy();
        api.logger.error("Pipe: another Legcord is already running");
    });
    probe.on("error", (e) => {
        if (e.code === "ECONNREFUSED") unlinkSync(PIPE);
        if (!beendet) server.listen(PIPE);
    });

    api.onCleanup(() => {
        beendet = true;
        for (const s of verbindungen) s.destroy();
        server.close();
    });
}
