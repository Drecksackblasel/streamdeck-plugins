// Läuft im Hauptprozess von Legcord. Nimmt Befehle vom Stream-Deck-Plugin über eine
// lokale Pipe an und führt sie im Discord-Fenster aus (seite.js).
// Protokoll: eine JSON-Zeile je Nachricht, {id, befehl, wert} -> {id, ok, code, text}
import { chmodSync, readFileSync, unlinkSync } from "node:fs";
import net from "node:net";
import path from "node:path";

// Tests setzen STREAMDECK_PIPE, damit sie nie mit dem echten Legcord sprechen.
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
        // Der Wert landet im Programmtext, deshalb nur Discord-Kennungen (Ziffern) durchlassen.
        const argument = /^\d{5,25}$/.test(wert ?? "") ? `"${wert}"` : "";
        const fenster = discordFenster();
        if (!fenster) return { ok: false, code: "nicht-bereit", text: "Kein Discord-Fenster" };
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
                // Nicht abwarten: "stop" muss auch ankommen, während "start" noch läuft.
                ausfuehren(anfrage.befehl, anfrage.wert).then((antwort) => {
                    if (!antwort?.ok) api.logger.warn(anfrage.befehl, antwort);
                    if (!socket.destroyed) socket.write(`${JSON.stringify({ id: anfrage.id, ...antwort })}\n`);
                });
            }
        });
        socket.on("error", () => {});
        socket.on("close", () => {
            verbindungen.delete(socket);
            // Stream-Deck-Software weg, während die Taste gehalten wurde: nichts senden.
            if (nimmtAuf) ausfuehren("abbruch");
            // Soundboard weg, während ein Sound lief: Discords Tonfilter wieder an.
            if (ohneFilter) ausfuehren("klangAus");
        });
    });
    server.on("error", (e) => api.logger.error("Pipe:", e));
    server.on("listening", () => chmodSync(PIPE, 0o600));
    // Nach einem Absturz bleibt die Datei liegen. Nur löschen, wenn dort niemand mehr antwortet.
    const probe = net.connect(PIPE);
    probe.on("connect", () => {
        probe.destroy();
        api.logger.error("Pipe: Ein anderes Legcord läuft schon");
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
