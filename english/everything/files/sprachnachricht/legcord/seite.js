// Runs in the Discord window. Uses the Discord building blocks that Equicord provides
// under Vencord.Webpack.Common (like its "VoiceMessages" plugin).
window.__sdSprachnachricht ??= (() => {
    const MIN_MS = 1000;
    const MAX_MS = 10 * 60 * 1000;
    const UPLOAD_MS = 60 * 1000;
    const IST_SPRACHNACHRICHT = 1 << 13;
    // Forum, media, category and stage channels are left out on purpose.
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
        if (!c?.SelectedChannelStore?.getChannelId) throw new Abbruch("nicht-bereit", "Equicord is not loaded");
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
        if (!kanal || !CHATS.includes(kanal.type)) throw new Abbruch("kein-chat", "No chat open");
        if (kanal.guild_id) {
            const bits = c.PermissionsBits;
            const senden = THREADS.includes(kanal.type) ? bits.SEND_MESSAGES_IN_THREADS : bits.SEND_MESSAGES;
            const darf = [senden, bits.SEND_VOICE_MESSAGES].every((b) => b != null && c.PermissionStore.can(b, kanal));
            if (!darf) throw new Abbruch("kein-recht", "Voice messages are not allowed here");
        }
        return id;
    }

    // ---- WebM -> Ogg ----------------------------------------------------------
    // Chromium records Opus only in WebM, Discord expects Ogg. The Opus packets
    // are repacked unchanged.

    function ebmlZahl(b, pos, mitMarke) {
        const laenge = Math.clz32(b[pos]) - 23;
        if (laenge > 8) throw new Error("WebM data is damaged");
        let wert = mitMarke ? b[pos] : b[pos] & (0xff >> laenge);
        for (let i = 1; i < laenge; i++) wert = wert * 256 + b[pos + i];
        return { wert, laenge };
    }

    function webmLesen(b) {
        // Segment, Cluster, Tracks, TrackEntry, BlockGroup: go inside instead of skipping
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
            // SimpleBlock and Block: track number, 2 bytes of time, 1 byte of flags, then the packet
            else if (id.wert === 0xa3 || id.wert === 0xa1) pakete.push(inhalt.subarray(ebmlZahl(inhalt, 0, false).laenge + 3));
        }
        if (!kopf || !pakete.length) throw new Error("Recording contains no sound");
        return { kopf, pakete };
    }

    // Length of an Opus packet in samples at 48 kHz (RFC 6716, section 3.1)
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

    // ---- Recording ---------------------------------------------------------------

    function wellenform(werte, dauer) {
        const anzahl = Math.min(256, Math.max(1, Math.min(werte.length, Math.max(32, Math.floor(dauer * 10)))));
        const breite = Math.floor(werte.length / anzahl);
        const pegel = Array.from({ length: anzahl }, (_, i) => {
            let summe = 0;
            for (let k = i * breite; k < (i + 1) * breite; k++) summe += werte[k] * werte[k];
            return Math.sqrt(summe / breite);
        });
        const spitze = Math.max(...pegel);
        // Completely silent means: mic off or wrong device. Nobody should receive that.
        if (!(spitze > 0.0001)) throw new Abbruch("kein-ton", "The microphone delivers no sound");
        return btoa(String.fromCharCode(...pegel.map((p) => Math.round((p / spitze) * 255))));
    }

    function aufnehmen(stream) {
        const stuecke = [];
        const rekorder = new MediaRecorder(stream, { mimeType: "audio/webm; codecs=opus", audioBitsPerSecond: 64000 });
        const fertig = new Promise((ja, nein) => {
            rekorder.addEventListener("dataavailable", (e) => stuecke.push(e.data));
            rekorder.addEventListener("error", (e) => nein(e.error ?? new Error("Recording failed")));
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
                uhr = setTimeout(() => nein(new Abbruch("fehler", "Upload takes too long")), UPLOAD_MS);
                upload.on("complete", ja);
                upload.on("error", () => nein(new Abbruch("fehler", "Upload failed")));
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

    // ---- Commands ------------------------------------------------------------------

    function start() {
        return melden(async () => {
            const c = common();
            if (aktiv) throw new Abbruch("fehler", "Already recording");
            const kanalId = offenerChat(c);
            const sitzung = { kanalId };
            aktiv = sitzung;
            sitzung.bereit = navigator.mediaDevices
                .getUserMedia({
                    audio: { echoCancellation: true, noiseSuppression: true, deviceId: c.MediaEngineStore.getInputDeviceId() },
                })
                .then(aufnehmen, (e) => {
                    throw new Abbruch("kein-mikro", `Microphone not available: ${e?.message ?? e}`);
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

    // ---- Home channel ----------------------------------------------------------------

    // Only voice channels on servers: in private chats, joining would call the other person.
    function sprachkanal(c, id) {
        const kanal = id && c.ChannelStore.getChannel(id);
        return kanal?.type === 2 ? kanal : null;
    }

    // Address of the avatar. Without a picture of their own, Discord's colorful default picture, unknown person: null.
    const GESICHTER = 8; // no more fit on the button
    function gesicht(c, id) {
        const person = c.UserStore.getUser(id);
        if (!person) return null;
        if (person.avatar) return new URL(c.IconUtils.getUserAvatarURL(person, false, 64), "https://discord.com").href;
        const alt = Number(person.discriminator); // bots still have a number after their name
        return `https://cdn.discordapp.com/embed/avatars/${alt ? alt % 5 : Number((BigInt(id) >> 22n) % 6n)}.png`;
    }

    function kanalInfo(c, id) {
        const kanal = sprachkanal(c, id);
        if (!kanal) return { code: "unbekannt" };
        // Fixed order so that the pictures do not jump around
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
            if (info.code !== "kanal") throw new Abbruch("nicht-drin", "Currently not in a voice channel of a server");
            return info;
        });

    // Inside: hang up. Otherwise join, even from another channel.
    const kanalDruck = (id) =>
        melden(async () => {
            const c = common();
            const vorher = kanalInfo(c, id);
            if (vorher.code !== "kanal") throw new Abbruch("unbekannt", "Channel not found");
            if (!vorher.drin && !c.PermissionStore.can(c.PermissionsBits.CONNECT, sprachkanal(c, id))) throw new Abbruch("kein-recht", "Joining is not allowed");
            window.Vencord.Webpack.findByProps("selectVoiceChannel", "selectChannel").selectVoiceChannel(vorher.drin ? null : id);
            for (let i = 0; i < 30; i++) {
                await new Promise((r) => setTimeout(r, 100));
                const jetzt = kanalInfo(c, id);
                if (jetzt.drin !== vorher.drin) return jetzt;
            }
            throw new Abbruch("fehler", vorher.drin ? "Hanging up did not work" : "Joining did not work");
        });

    // ---- Your own status --------------------------------------------------------------

    const einstellungen = (c) => c.UserSettingsActionCreators.PreloadedUserSettingsActionCreators;

    function ichInfo(c) {
        const ich = c.UserStore.getCurrentUser();
        if (!ich) throw new Abbruch("nicht-bereit", "Not signed in yet");
        return {
            code: "ich",
            // The status you chose yourself. PresenceStore reports "invisible" as "offline".
            status: einstellungen(c).getCurrentValue()?.status?.status?.value || c.PresenceStore.getStatus(ich.id),
            bild: new URL(c.IconUtils.getUserAvatarURL(ich, false, 128), "https://discord.com").href,
        };
    }

    const ichStatus = () => melden(async () => ichInfo(common()));

    // Turns the given status on, or goes back to online if it is already set.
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
            throw new Abbruch("fehler", "Status did not change");
        });
    const ichDruck = () => ichUmschalten("idle");
    const ichUnsichtbar = () => ichUmschalten("invisible");

    // In a voice channel, mic muted, deafened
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

    // ---- Soundboard: Discord's audio filters off while a sound is playing --------------------
    // Krisp and the other filters take sounds for background noise. Only the current connection is changed, never the
    // user's settings: if something goes wrong, they simply apply again the next time you join.

    const FILTER_AUS_MS = 6 * 60 * 1000; // sounds last 5 minutes at most, after that it switches back in any case
    const MIKRO_MS = 3000;
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    let ohneFilter = []; // connections whose filters are currently off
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
        // All in one go: Discord reopens the microphone on the first change and picks up the others along with it.
        v.setNoiseCancellation(!aus && s.getNoiseCancellation());
        v.setNoiseSuppression(!aus && s.getNoiseSuppression());
        v.setEchoCancellation(!aus && s.getEchoCancellation());
        v.setAutomaticGainControl({ enabled: !aus && s.getAutomaticGainControl() });
        // With voice activity, transmit continuously. Push-to-talk stays as it is: there the key decides.
        const o = s.getModeOptions();
        if (s.getMode() === "VOICE_ACTIVITY") v.setInputMode("VOICE_ACTIVITY", { vadThreshold: aus ? -200 : o.threshold, pttReleaseDelay: o.delay });
        if (!ton) return pause(400);
        if (!strom) return;
        for (const ende = performance.now() + MIKRO_MS; !ton.stream && performance.now() < ende; ) await pause(20);
        if (!ton.stream) await ton.enable(); // otherwise the microphone would stay gone
        // Discord leaves the old Krisp filter behind, along with an open microphone. Every sound would add another one.
        if (krisp && ton.stream !== strom) {
            if (ton._audioFilter === krisp) ton._audioFilter = undefined;
            krisp.dispose();
        }
        await pause(100); // until the new audio is really being sent
    }

    // One after the other, otherwise switching on overtakes a switch-off that is still running.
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
            const zurueck = ohneFilter.filter((v) => alle.includes(v)); // calls that were hung up no longer exist
            ohneFilter = [];
            await Promise.all(zurueck.map((v) => filterStellen(c, v, false)));
            return { code: "filter-an" };
        });
        filterReihe = lauf.catch(() => {});
        return melden(() => lauf);
    }
    const klangAn = () => filterSetzen(true);
    const klangAus = () => filterSetzen(false);

    // ---- Friends who are online right now ------------------------------------------------

    const REIHENFOLGE = ["online", "idle", "dnd"];
    const freunde = () =>
        melden(async () => {
            const c = common();
            if (!c.UserStore.getCurrentUser()) throw new Abbruch("nicht-bereit", "Not signed in yet");
            const da = [];
            for (const id of c.RelationshipStore.getFriendIDs()) {
                const status = c.PresenceStore.getStatus(id) ?? "offline";
                if (status === "offline" || status === "invisible") continue;
                const person = c.UserStore.getUser(id);
                da.push({
                    name: c.RelationshipStore.getNickname?.(id) || person?.globalName || person?.username || "?",
                    benutzer: person?.username ?? "?",
                    status: REIHENFOLGE.includes(status) ? status : "online",
                    // number from the ID, so that everyone always keeps the same color
                    farbe: Number((BigInt(id) >> 22n) % 997n),
                });
            }
            da.sort((a, b) => REIHENFOLGE.indexOf(a.status) - REIHENFOLGE.indexOf(b.status) || a.name.localeCompare(b.name));
            return { code: "freunde", da };
        });

    // Checks whether all Discord building blocks are there. Records nothing and sends nothing.
    function pruefen() {
        return melden(async () => {
            const c = common();
            const teile = {
                CloudUploader: typeof c.CloudUploader === "function" && typeof c.CloudUploader.prototype?.upload === "function",
                RestAPI: typeof c.RestAPI?.post === "function",
                Endpoint: typeof c.Constants?.Endpoints?.MESSAGES === "function",
                Nonce: typeof c.SnowflakeUtils?.fromTimestamp === "function",
                Reply: typeof c.PendingReplyStore?.getPendingReply === "function",
                ReplyOptions: typeof c.MessageActions?.getSendMessageOptionsForReply === "function",
                Dispatcher: typeof c.FluxDispatcher?.dispatch === "function",
                Channel: typeof c.ChannelStore?.getChannel === "function",
                Permissions: typeof c.PermissionStore?.can === "function",
                PermissionBits: [c.PermissionsBits?.SEND_MESSAGES, c.PermissionsBits?.SEND_VOICE_MESSAGES, c.PermissionsBits?.SEND_MESSAGES_IN_THREADS].every((b) => b != null),
                VoiceChannel: typeof window.Vencord.Webpack.findByProps("selectVoiceChannel", "selectChannel")?.selectVoiceChannel === "function",
                Members: typeof c.VoiceStateStore?.getVoiceStatesForChannel === "function" && typeof c.SelectedChannelStore.getVoiceChannelId === "function",
                Status: typeof c.UserSettingsActionCreators?.PreloadedUserSettingsActionCreators?.updateAsync === "function",
                Avatar: typeof c.IconUtils?.getUserAvatarURL === "function" && typeof c.UserStore?.getCurrentUser === "function",
                Friends: typeof c.RelationshipStore?.getFriendIDs === "function" && typeof c.PresenceStore?.getStatus === "function" && typeof c.UserStore?.getUser === "function",
                Mute: typeof c.MediaEngineStore?.isSelfMute === "function" && typeof c.MediaEngineStore?.isSelfDeaf === "function",
                MuteSwitch: typeof schalter()?.toggleSelfMute === "function" && typeof schalter()?.toggleSelfDeaf === "function",
                AudioFilters: ["getMediaEngine", "getNoiseCancellation", "getNoiseSuppression", "getEchoCancellation", "getAutomaticGainControl", "getMode", "getModeOptions"].every((f) => typeof c.MediaEngineStore?.[f] === "function"),
                MicSelection: typeof c.MediaEngineStore?.getInputDeviceId === "function",
            };
            const fehlt = Object.keys(teile).filter((k) => !teile[k]);
            if (fehlt.length) throw new Abbruch("fehler", `Missing: ${fehlt.join(", ")}`);
            return { code: "bereit" };
        });
    }

    // Records two seconds of a generated tone and processes it. No microphone, no sending.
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
