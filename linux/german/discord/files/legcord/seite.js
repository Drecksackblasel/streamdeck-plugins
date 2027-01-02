// Läuft im Discord-Fenster. Nutzt die Discord-Bausteine, die Equicord unter
// Vencord.Webpack.Common bereitstellt (wie dessen Plugin "VoiceMessages").
window.__sdSprachnachricht ??= (() => {
    const MIN_MS = 1000;
    const MAX_MS = 10 * 60 * 1000;
    const UPLOAD_MS = 60 * 1000;
    const IST_SPRACHNACHRICHT = 1 << 13;
    // Forum-, Medien-, Kategorie- und Bühnenkanäle fehlen hier absichtlich.
    const THREADS = [10, 11, 12];
    const CHATS = [0, 1, 2, 3, 5, ...THREADS];

    let aktiv = null;

    class Abbruch extends Error {
        constructor(code, text) {
            super(text);
            this.code = code;
        }
    }

    function common() {
        const c = window.Vencord?.Webpack?.Common;
        if (!c?.SelectedChannelStore?.getChannelId) throw new Abbruch("nicht-bereit", "Equicord ist nicht geladen");
        return c;
    }

    async function melden(fn) {
        try {
            return { ok: true, ...(await fn()) };
        } catch (e) {
            const text = e?.body?.message ?? e?.message ?? String(e);
            return { ok: false, code: e instanceof Abbruch ? e.code : "fehler", text };
        }
    }

    function offenerChat(c) {
        const id = c.SelectedChannelStore.getChannelId();
        const kanal = id && c.ChannelStore.getChannel(id);
        if (!kanal || !CHATS.includes(kanal.type)) throw new Abbruch("kein-chat", "Kein Chat offen");
        if (kanal.guild_id) {
            const bits = c.PermissionsBits;
            const senden = THREADS.includes(kanal.type) ? bits.SEND_MESSAGES_IN_THREADS : bits.SEND_MESSAGES;
            const darf = [senden, bits.SEND_VOICE_MESSAGES].every((b) => b != null && c.PermissionStore.can(b, kanal));
            if (!darf) throw new Abbruch("kein-recht", "Sprachnachrichten sind hier nicht erlaubt");
        }
        return id;
    }

    // ---- WebM -> Ogg ----------------------------------------------------------
    // Chromium nimmt Opus nur in WebM auf, Discord erwartet Ogg. Die Opus-Pakete
    // werden unverändert umgepackt.

    function ebmlZahl(b, pos, mitMarke) {
        const laenge = Math.clz32(b[pos]) - 23;
        if (laenge > 8) throw new Error("WebM-Daten beschädigt");
        let wert = mitMarke ? b[pos] : b[pos] & (0xff >> laenge);
        for (let i = 1; i < laenge; i++) wert = wert * 256 + b[pos + i];
        return { wert, laenge };
    }

    function webmLesen(b) {
        // Segment, Cluster, Tracks, TrackEntry, BlockGroup: hineingehen statt überspringen
        const behaelter = new Set([0x18538067, 0x1f43b675, 0x1654ae6b, 0xae, 0xa0]);
        let kopf = null;
        const pakete = [];
        let pos = 0;
        while (pos < b.length) {
            const id = ebmlZahl(b, pos, true);
            pos += id.laenge;
            if (pos >= b.length) break;
            const groesse = ebmlZahl(b, pos, false);
            pos += groesse.laenge;
            if (behaelter.has(id.wert)) continue;
            const inhalt = b.subarray(pos, pos + groesse.wert);
            pos += groesse.wert;
            if (id.wert === 0x63a2) kopf = inhalt;
            // SimpleBlock und Block: Spurnummer, 2 Byte Zeit, 1 Byte Flags, dann das Paket
            else if (id.wert === 0xa3 || id.wert === 0xa1) pakete.push(inhalt.subarray(ebmlZahl(inhalt, 0, false).laenge + 3));
        }
        if (!kopf || !pakete.length) throw new Error("Aufnahme enthält keinen Ton");
        return { kopf, pakete };
    }

    // Länge eines Opus-Pakets in Abtastwerten bei 48 kHz (RFC 6716, Abschnitt 3.1)
    function paketLaenge(p) {
        const konfig = p[0] >> 3;
        const rahmen =
            konfig < 12 ? [480, 960, 1920, 2880][konfig & 3] : konfig < 16 ? [480, 960][konfig & 1] : [120, 240, 480, 960][konfig & 3];
        return rahmen * [1, 2, 2, p[1] & 63][p[0] & 3];
    }

    const crcTabelle = Uint32Array.from({ length: 256 }, (_, n) => {
        let r = n << 24;
        for (let i = 0; i < 8; i++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
        return r >>> 0;
    });

    function oggSeite(pakete, position, strom, nummer, flags) {
        const segmente = [];
        let summe = 0;
        for (const p of pakete) {
            let rest = p.length;
            for (; rest >= 255; rest -= 255) segmente.push(255);
            segmente.push(rest);
            summe += p.length;
        }
        const s = new Uint8Array(27 + segmente.length + summe);
        const v = new DataView(s.buffer);
        s.set([0x4f, 0x67, 0x67, 0x53, 0, flags]);
        v.setBigUint64(6, BigInt(position), true);
        v.setUint32(14, strom, true);
        v.setUint32(18, nummer, true);
        s[26] = segmente.length;
        s.set(segmente, 27);
        let pos = 27 + segmente.length;
        for (const p of pakete) {
            s.set(p, pos);
            pos += p.length;
        }
        let crc = 0;
        for (const x of s) crc = (crc << 8) ^ crcTabelle[(crc >>> 24) ^ x];
        v.setUint32(22, crc >>> 0, true);
        return s;
    }

    function webmZuOgg(webm) {
        const { kopf, pakete } = webmLesen(webm);
        const strom = Math.floor(Math.random() * 0xffffffff);
        const text = (t) => new TextEncoder().encode(t);
        const tags = new Uint8Array(8 + 4 + 5 + 4);
        tags.set(text("OpusTags"));
        tags[8] = 5;
        tags.set(text("lokal"), 12);

        const seiten = [oggSeite([kopf], 0, strom, 0, 2), oggSeite([tags], 0, strom, 1, 0)];
        let stapel = [];
        let segmente = 0;
        let position = 0;
        for (const p of pakete) {
            const braucht = Math.floor(p.length / 255) + 1;
            if (segmente + braucht > 255) {
                seiten.push(oggSeite(stapel, position, strom, seiten.length, 0));
                stapel = [];
                segmente = 0;
            }
            stapel.push(p);
            segmente += braucht;
            position += paketLaenge(p);
        }
        seiten.push(oggSeite(stapel, position, strom, seiten.length, 4));
        return new Blob(seiten, { type: "audio/ogg; codecs=opus" });
    }

    // ---- Aufnahme ---------------------------------------------------------------

    function wellenform(werte, dauer) {
        const anzahl = Math.min(256, Math.max(1, Math.min(werte.length, Math.max(32, Math.floor(dauer * 10)))));
        const breite = Math.floor(werte.length / anzahl);
        const pegel = Array.from({ length: anzahl }, (_, i) => {
            let summe = 0;
            for (let k = i * breite; k < (i + 1) * breite; k++) summe += werte[k] * werte[k];
            return Math.sqrt(summe / breite);
        });
        const spitze = Math.max(...pegel);
        // Komplett stumm heißt: Mikro aus oder falsches Gerät. Das soll niemand bekommen.
        if (!(spitze > 0.0001)) throw new Abbruch("kein-ton", "Das Mikrofon liefert keinen Ton");
        return btoa(String.fromCharCode(...pegel.map((p) => Math.round((p / spitze) * 255))));
    }

    function aufnehmen(stream) {
        const stuecke = [];
        const rekorder = new MediaRecorder(stream, { mimeType: "audio/webm; codecs=opus", audioBitsPerSecond: 64000 });
        const fertig = new Promise((ja, nein) => {
            rekorder.addEventListener("dataavailable", (e) => stuecke.push(e.data));
            rekorder.addEventListener("error", (e) => nein(e.error ?? new Error("Aufnahme fehlgeschlagen")));
            rekorder.addEventListener("stop", () => ja(new Blob(stuecke)));
        });
        fertig.catch(() => {});
        const beginn = performance.now();
        let ende = null;
        const halt = () => {
            clearTimeout(grenze);
            ende ??= performance.now();
            if (rekorder.state !== "inactive") rekorder.stop();
            for (const spur of stream.getTracks()) spur.stop();
            return ende - beginn;
        };
        const grenze = setTimeout(halt, MAX_MS);
        rekorder.start();
        return { halt, fertig };
    }

    async function aufbereiten(webm) {
        const ogg = webmZuOgg(new Uint8Array(await webm.arrayBuffer()));
        const kontext = new AudioContext();
        try {
            const ton = await kontext.decodeAudioData(await ogg.arrayBuffer());
            return { ogg, dauer: ton.duration, wellen: wellenform(ton.getChannelData(0), ton.duration) };
        } finally {
            kontext.close();
        }
    }

    async function hochladen(c, ogg, kanalId) {
        const datei = new File([ogg], "voice-message.ogg", { type: "audio/ogg; codecs=opus" });
        const upload = new c.CloudUploader({ file: datei, isThumbnail: false, platform: 1 }, kanalId);
        let uhr;
        try {
            await new Promise((ja, nein) => {
                uhr = setTimeout(() => nein(new Abbruch("fehler", "Hochladen dauert zu lange")), UPLOAD_MS);
                upload.on("complete", ja);
                upload.on("error", () => nein(new Abbruch("fehler", "Hochladen fehlgeschlagen")));
                upload.upload();
            });
        } finally {
            clearTimeout(uhr);
        }
        return upload;
    }

    async function senden(c, kanalId, { ogg, dauer, wellen }) {
        const upload = await hochladen(c, ogg, kanalId);
        const antwortAuf = c.PendingReplyStore.getPendingReply(kanalId);
        await c.RestAPI.post({
            url: c.Constants.Endpoints.MESSAGES(kanalId),
            body: {
                flags: IST_SPRACHNACHRICHT,
                channel_id: kanalId,
                content: "",
                nonce: c.SnowflakeUtils.fromTimestamp(Date.now()),
                sticker_ids: [],
                type: 0,
                attachments: [
                    {
                        id: "0",
                        filename: upload.filename,
                        uploaded_filename: upload.uploadedFilename,
                        waveform: wellen,
                        duration_secs: dauer,
                    },
                ],
                message_reference: antwortAuf ? c.MessageActions.getSendMessageOptionsForReply(antwortAuf)?.messageReference : null,
            },
        });
        if (antwortAuf) c.FluxDispatcher.dispatch({ type: "DELETE_PENDING_REPLY", channelId: kanalId });
    }

    // ---- Befehle ------------------------------------------------------------------

    function start() {
        return melden(async () => {
            const c = common();
            if (aktiv) throw new Abbruch("fehler", "Aufnahme läuft schon");
            const kanalId = offenerChat(c);
            const sitzung = { kanalId };
            aktiv = sitzung;
            sitzung.bereit = navigator.mediaDevices
                .getUserMedia({
                    audio: { echoCancellation: true, noiseSuppression: true, deviceId: c.MediaEngineStore.getInputDeviceId() },
                })
                .then(aufnehmen, (e) => {
                    throw new Abbruch("kein-mikro", `Mikrofon nicht verfügbar: ${e?.message ?? e}`);
                });
            try {
                await sitzung.bereit;
            } catch (e) {
                if (aktiv === sitzung) aktiv = null;
                throw e;
            }
            return { code: "laeuft" };
        });
    }

    function stop() {
        const sitzung = aktiv;
        aktiv = null;
        return melden(async () => {
            if (!sitzung) return { code: "nichts" };
            const aufnahme = await sitzung.bereit;
            if (aufnahme.halt() < MIN_MS) return { code: "zu-kurz" };
            await senden(common(), sitzung.kanalId, await aufbereiten(await aufnahme.fertig));
            return { code: "gesendet" };
        });
    }

    function abbruch() {
        const sitzung = aktiv;
        aktiv = null;
        return melden(async () => {
            if (sitzung) (await sitzung.bereit).halt();
            return { code: "verworfen" };
        });
    }

    // ---- Stammkanal ----------------------------------------------------------------

    // Nur Sprachkanäle auf Servern: Bei Privatchats würde Beitreten die andere Person anrufen.
    function sprachkanal(c, id) {
        const kanal = id && c.ChannelStore.getChannel(id);
        return kanal?.type === 2 ? kanal : null;
    }

    // Adresse des Profilbilds. Ohne eigenes Bild das bunte Standardbild von Discord, unbekannte Person: null.
    const GESICHTER = 8; // mehr passen nicht auf die Taste
    function gesicht(c, id) {
        const person = c.UserStore.getUser(id);
        if (!person) return null;
        if (person.avatar) return new URL(c.IconUtils.getUserAvatarURL(person, false, 64), "https://discord.com").href;
        const alt = Number(person.discriminator); // Bots haben noch eine Nummer hinter dem Namen
        return `https://cdn.discordapp.com/embed/avatars/${alt ? alt % 5 : Number((BigInt(id) >> 22n) % 6n)}.png`;
    }

    function kanalInfo(c, id) {
        const kanal = sprachkanal(c, id);
        if (!kanal) return { code: "unbekannt" };
        // Feste Reihenfolge, damit die Bilder nicht springen
        const leute = Object.keys(c.VoiceStateStore.getVoiceStatesForChannel(id) ?? {}).sort();
        return {
            code: "kanal",
            kanal: id,
            name: kanal.name,
            leute: leute.length,
            gesichter: leute.slice(0, GESICHTER).map((person) => gesicht(c, person)),
            drin: c.SelectedChannelStore.getVoiceChannelId() === id,
        };
    }

    const kanalStatus = (id) => melden(async () => kanalInfo(common(), id));

    const kanalMerken = () =>
        melden(async () => {
            const c = common();
            const info = kanalInfo(c, c.SelectedChannelStore.getVoiceChannelId());
            if (info.code !== "kanal") throw new Abbruch("nicht-drin", "Gerade in keinem Sprachkanal eines Servers");
            return info;
        });

    // Drin: auflegen. Sonst beitreten, auch aus einem anderen Kanal heraus.
    const kanalDruck = (id) =>
        melden(async () => {
            const c = common();
            const vorher = kanalInfo(c, id);
            if (vorher.code !== "kanal") throw new Abbruch("unbekannt", "Kanal nicht gefunden");
            if (!vorher.drin && !c.PermissionStore.can(c.PermissionsBits.CONNECT, sprachkanal(c, id))) throw new Abbruch("kein-recht", "Beitreten nicht erlaubt");
            window.Vencord.Webpack.findByProps("selectVoiceChannel", "selectChannel").selectVoiceChannel(vorher.drin ? null : id);
            for (let i = 0; i < 30; i++) {
                await new Promise((r) => setTimeout(r, 100));
                const jetzt = kanalInfo(c, id);
                if (jetzt.drin !== vorher.drin) return jetzt;
            }
            throw new Abbruch("fehler", vorher.drin ? "Auflegen hat nicht geklappt" : "Beitreten hat nicht geklappt");
        });

    // ---- Eigener Status --------------------------------------------------------------

    const einstellungen = (c) => c.UserSettingsActionCreators.PreloadedUserSettingsActionCreators;

    function ichInfo(c) {
        const ich = c.UserStore.getCurrentUser();
        if (!ich) throw new Abbruch("nicht-bereit", "Noch nicht angemeldet");
        return {
            code: "ich",
            // Der selbst gewählte Status. PresenceStore meldet "invisible" als "offline".
            status: einstellungen(c).getCurrentValue()?.status?.status?.value || c.PresenceStore.getStatus(ich.id),
            bild: new URL(c.IconUtils.getUserAvatarURL(ich, false, 128), "https://discord.com").href,
        };
    }

    const ichStatus = () => melden(async () => ichInfo(common()));

    // Schaltet den genannten Status ein, oder zurück auf online, wenn er schon gilt.
    const ichUmschalten = (ziel) =>
        melden(async () => {
            const c = common();
            const neu = ichInfo(c).status === ziel ? "online" : ziel;
            await einstellungen(c).updateAsync("status", (s) => void (s.status = Object.assign(s.status ?? {}, { value: neu })), 0);
            for (let i = 0; i < 20; i++) {
                const jetzt = ichInfo(c);
                if (jetzt.status === neu) return jetzt;
                await new Promise((r) => setTimeout(r, 100));
            }
            throw new Abbruch("fehler", "Status hat sich nicht geändert");
        });
    const ichDruck = () => ichUmschalten("idle");
    const ichUnsichtbar = () => ichUmschalten("invisible");

    // Im Sprachkanal, Mikro stumm, alles stumm
    const lageInfo = (c) => ({
        code: "lage",
        kanal: !!c.SelectedChannelStore.getVoiceChannelId?.(),
        stumm: !!c.MediaEngineStore?.isSelfMute?.(),
        taub: !!c.MediaEngineStore?.isSelfDeaf?.(),
    });
    const lage = () => melden(async () => lageInfo(common()));

    const schalter = () => window.Vencord.Webpack.findByProps("toggleSelfMute", "toggleSelfDeaf");
    const umschalten = (name) =>
        melden(async () => {
            const c = common();
            await schalter()[name]();
            return lageInfo(c);
        });
    const mikroDruck = () => umschalten("toggleSelfMute");
    const taubDruck = () => umschalten("toggleSelfDeaf");

    // ---- Soundboard: Discords Tonfilter aus, solange ein Sound läuft --------------------
    // Krisp und die anderen Filter halten Sounds für Störgeräusche. Umgestellt wird nur die laufende Verbindung, nie die
    // Einstellungen des Nutzers: Geht etwas schief, gelten sie nach dem nächsten Beitreten einfach wieder.

    const FILTER_AUS_MS = 6 * 60 * 1000; // Sounds dauern höchstens 5 Minuten, danach geht es auf jeden Fall zurück
    const MIKRO_MS = 3000;
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    let ohneFilter = []; // Verbindungen, bei denen die Filter gerade aus sind
    let filterUhr = null;
    let filterReihe = Promise.resolve();

    function gespraeche(c) {
        const alle = [];
        c.MediaEngineStore.getMediaEngine().eachConnection((v) => alle.push(v), "default");
        return alle;
    }

    async function filterStellen(c, v, aus) {
        const s = c.MediaEngineStore;
        const ton = v.input?.audio;
        const [strom, krisp] = [ton?.stream, ton?._audioFilter];
        // Alles in einem Zug: Discord öffnet das Mikrofon bei der ersten Änderung neu und übernimmt dabei auch die übrigen.
        v.setNoiseCancellation(!aus && s.getNoiseCancellation());
        v.setNoiseSuppression(!aus && s.getNoiseSuppression());
        v.setEchoCancellation(!aus && s.getEchoCancellation());
        v.setAutomaticGainControl({ enabled: !aus && s.getAutomaticGainControl() });
        // Bei Sprachaktivität durchgehend senden. Push-to-Talk bleibt, wie es ist: Da entscheidet die Taste.
        const o = s.getModeOptions();
        if (s.getMode() === "VOICE_ACTIVITY") v.setInputMode("VOICE_ACTIVITY", { vadThreshold: aus ? -200 : o.threshold, pttReleaseDelay: o.delay });
        if (!ton) return pause(400);
        if (!strom) return;
        for (const ende = performance.now() + MIKRO_MS; !ton.stream && performance.now() < ende; ) await pause(20);
        if (!ton.stream) await ton.enable(); // sonst bliebe das Mikrofon weg
        // Discord lässt den alten Krisp-Filter samt offenem Mikrofon liegen. Bei jedem Sound käme einer dazu.
        if (krisp && ton.stream !== strom) {
            if (ton._audioFilter === krisp) ton._audioFilter = undefined;
            krisp.dispose();
        }
        await pause(100); // bis der neue Ton wirklich gesendet wird
    }

    // Nacheinander, sonst überholt das Einschalten ein noch laufendes Ausschalten.
    function filterSetzen(aus) {
        const lauf = filterReihe.then(async () => {
            const c = common();
            const alle = gespraeche(c);
            clearTimeout(filterUhr);
            if (aus) {
                filterUhr = setTimeout(klangAus, FILTER_AUS_MS);
                if (c.MediaEngineStore.isSelfMute()) return { code: "stumm" };
                const neu = alle.filter((v) => !ohneFilter.includes(v));
                ohneFilter = alle;
                await Promise.all(neu.map((v) => filterStellen(c, v, true)));
                return { code: alle.length ? "filter-aus" : "kein-gespraech" };
            }
            const zurueck = ohneFilter.filter((v) => alle.includes(v)); // aufgelegte Gespräche gibt es nicht mehr
            ohneFilter = [];
            await Promise.all(zurueck.map((v) => filterStellen(c, v, false)));
            return { code: "filter-an" };
        });
        filterReihe = lauf.catch(() => {});
        return melden(() => lauf);
    }
    const klangAn = () => filterSetzen(true);
    const klangAus = () => filterSetzen(false);

    // ---- Freunde, die gerade online sind ------------------------------------------------

    const REIHENFOLGE = ["online", "idle", "dnd"];
    const freunde = () =>
        melden(async () => {
            const c = common();
            if (!c.UserStore.getCurrentUser()) throw new Abbruch("nicht-bereit", "Noch nicht angemeldet");
            const da = [];
            for (const id of c.RelationshipStore.getFriendIDs()) {
                const status = c.PresenceStore.getStatus(id) ?? "offline";
                if (status === "offline" || status === "invisible") continue;
                const person = c.UserStore.getUser(id);
                da.push({
                    name: c.RelationshipStore.getNickname?.(id) || person?.globalName || person?.username || "?",
                    benutzer: person?.username ?? "?",
                    status: REIHENFOLGE.includes(status) ? status : "online",
                    // Zahl aus der Kennung, damit jeder immer dieselbe Farbe behält
                    farbe: Number((BigInt(id) >> 22n) % 997n),
                });
            }
            da.sort((a, b) => REIHENFOLGE.indexOf(a.status) - REIHENFOLGE.indexOf(b.status) || a.name.localeCompare(b.name));
            return { code: "freunde", da };
        });

    // Prüft, ob alle Discord-Bausteine da sind. Nimmt nichts auf und sendet nichts.
    function pruefen() {
        return melden(async () => {
            const c = common();
            const teile = {
                CloudUploader: typeof c.CloudUploader === "function" && typeof c.CloudUploader.prototype?.upload === "function",
                RestAPI: typeof c.RestAPI?.post === "function",
                Endpoint: typeof c.Constants?.Endpoints?.MESSAGES === "function",
                Nonce: typeof c.SnowflakeUtils?.fromTimestamp === "function",
                Antwort: typeof c.PendingReplyStore?.getPendingReply === "function",
                AntwortOptionen: typeof c.MessageActions?.getSendMessageOptionsForReply === "function",
                Dispatcher: typeof c.FluxDispatcher?.dispatch === "function",
                Kanal: typeof c.ChannelStore?.getChannel === "function",
                Rechte: typeof c.PermissionStore?.can === "function",
                RechteBits: [c.PermissionsBits?.SEND_MESSAGES, c.PermissionsBits?.SEND_VOICE_MESSAGES, c.PermissionsBits?.SEND_MESSAGES_IN_THREADS].every((b) => b != null),
                Sprachkanal: typeof window.Vencord.Webpack.findByProps("selectVoiceChannel", "selectChannel")?.selectVoiceChannel === "function",
                Teilnehmer: typeof c.VoiceStateStore?.getVoiceStatesForChannel === "function" && typeof c.SelectedChannelStore.getVoiceChannelId === "function",
                Status: typeof c.UserSettingsActionCreators?.PreloadedUserSettingsActionCreators?.updateAsync === "function",
                Profilbild: typeof c.IconUtils?.getUserAvatarURL === "function" && typeof c.UserStore?.getCurrentUser === "function",
                Freunde: typeof c.RelationshipStore?.getFriendIDs === "function" && typeof c.PresenceStore?.getStatus === "function" && typeof c.UserStore?.getUser === "function",
                Stumm: typeof c.MediaEngineStore?.isSelfMute === "function" && typeof c.MediaEngineStore?.isSelfDeaf === "function",
                Stummschalter: typeof schalter()?.toggleSelfMute === "function" && typeof schalter()?.toggleSelfDeaf === "function",
                Tonfilter: ["getMediaEngine", "getNoiseCancellation", "getNoiseSuppression", "getEchoCancellation", "getAutomaticGainControl", "getMode", "getModeOptions"].every((f) => typeof c.MediaEngineStore?.[f] === "function"),
                Mikrofonwahl: typeof c.MediaEngineStore?.getInputDeviceId === "function",
            };
            const fehlt = Object.keys(teile).filter((k) => !teile[k]);
            if (fehlt.length) throw new Abbruch("fehler", `Fehlt: ${fehlt.join(", ")}`);
            return { code: "bereit" };
        });
    }

    // Nimmt zwei Sekunden eines erzeugten Tons auf und bereitet ihn auf. Kein Mikrofon, kein Senden.
    function selbsttest() {
        return melden(async () => {
            const kontext = new AudioContext();
            try {
                const ziel = kontext.createMediaStreamDestination();
                const ton = kontext.createOscillator();
                ton.connect(ziel);
                ton.start();
                const aufnahme = aufnehmen(ziel.stream);
                await new Promise((r) => setTimeout(r, 2000));
                aufnahme.halt();
                const { ogg, dauer, wellen } = await aufbereiten(await aufnahme.fertig);
                return { code: "bereit", dauer, bytes: ogg.size, wellen: wellen.length };
            } finally {
                kontext.close();
            }
        });
    }

    return { start, stop, abbruch, pruefen, selbsttest, kanalStatus, kanalDruck, kanalMerken, ichStatus, ichDruck, ichUnsichtbar, freunde, lage, mikroDruck, taubDruck, klangAn, klangAus, _test: { webmZuOgg, wellenform } };
})();
