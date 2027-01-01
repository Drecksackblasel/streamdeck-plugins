// Hilfe für die Tests von Miu und Yoru: Liegt etwas Gezeichnetes über den Augen? Rechnet jede Form eines Bildes in Punkte um, statt sich auf die Grenzen im Plugin zu verlassen.
// Kein eigener Test, benutzt von yoru.js und szenen.js. Die Rechnung selbst prüft yoru.js.
const { BILD } = require("./miu-attrappe.js");
const mal = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f], punkt = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f];
function matrix(text = "") {
    let m = [1, 0, 0, 1, 0, 0];
    for (const [, art, werte] of text.matchAll(/(\w+)\(([^)]*)\)/g)) {
        const w = werte.split(/[\s,]+/).filter(Boolean).map(Number), dreh = (g) => { const r = (g * Math.PI) / 180; return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]; };
        if (art === "translate") m = mal(m, [1, 0, 0, 1, w[0], w[1] ?? 0]); else if (art === "scale") m = mal(m, [w[0], 0, 0, w[1] ?? w[0], 0, 0]); else if (art === "rotate") m = mal(mal(mal(m, [1, 0, 0, 1, w[1] ?? 0, w[2] ?? 0]), dreh(w[0])), [1, 0, 0, 1, -(w[1] ?? 0), -(w[2] ?? 0)]); else if (art === "matrix") m = mal(m, w); else throw new Error(`transform ${art}`);
    }
    return m;
}
const pfade = new Map(); // d -> Linienzüge
function pfad(d) {
    if (pfade.has(d)) return pfade.get(d);
    const zuege = []; let zug = null, x = 0, y = 0, x0 = 0, y0 = 0, letzte = null;
    for (const [, c, werte] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
        const w = (werte.match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? []).map(Number), C = c.toUpperCase(), r = c !== C, je = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[C]; if (je === undefined) throw new Error(`Pfad ${c}`);
        if (C === "Z") { if (zug) zug.push([x0, y0]); x = x0; y = y0; letzte = null; zug = null; continue; }
        for (let i = 0; i < w.length; i += je) {
            const a = w.slice(i, i + je), p = (k) => [a[k] + (r ? x : 0), a[k + 1] + (r ? y : 0)]; let ziel, stuetz = null;
            if (C === "M" && i === 0) { [x, y] = p(0); [x0, y0] = [x, y]; zug = [[x, y]]; zuege.push(zug); continue; }
            if (!zug) { zug = [[x, y]]; zuege.push(zug); }
            if (C === "H") ziel = [a[0] + (r ? x : 0), y]; else if (C === "V") ziel = [x, a[0] + (r ? y : 0)]; else ziel = p(je - 2);
            if ("CSQT".includes(C)) {
                let [p1, p2] = C === "C" ? [p(0), p(2)] : C === "S" ? [letzte ? [2 * x - letzte[0], 2 * y - letzte[1]] : [x, y], p(0)] : [null, null]; stuetz = p2;
                if (!p1) { const q = C === "Q" ? p(0) : letzte ? [2 * x - letzte[0], 2 * y - letzte[1]] : [x, y]; stuetz = q; p1 = [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y)]; p2 = [ziel[0] + (2 / 3) * (q[0] - ziel[0]), ziel[1] + (2 / 3) * (q[1] - ziel[1])]; }
                for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; zug.push([0, 1].map((j) => u ** 3 * [x, y][j] + 3 * u * u * t * p1[j] + 3 * u * t * t * p2[j] + t ** 3 * ziel[j])); }
            } else if (C === "A") { // nur Kreise und ungedrehte Ellipsen
                const [rx0, ry0] = a, gross = a[3], hin = a[4], dx = (x - ziel[0]) / 2, dy = (y - ziel[1]) / 2, s = Math.max(1, Math.sqrt((dx / rx0) ** 2 + (dy / ry0) ** 2)), rx = rx0 * s, ry = ry0 * s, q = (dx / rx) ** 2 + (dy / ry) ** 2, k = Math.sqrt(Math.max(0, 1 - q) / q) * (gross === hin ? -1 : 1), cx = (k * rx * dy) / ry + (x + ziel[0]) / 2, cy = (-k * ry * dx) / rx + (y + ziel[1]) / 2;
                const w0 = Math.atan2((y - cy) / ry, (x - cx) / rx); let w1 = Math.atan2((ziel[1] - cy) / ry, (ziel[0] - cx) / rx) - w0; if (hin && w1 < 0) w1 += 2 * Math.PI; if (!hin && w1 > 0) w1 -= 2 * Math.PI; for (let j = 1; j <= 24; j++) zug.push([cx + rx * Math.cos(w0 + (w1 * j) / 24), cy + ry * Math.sin(w0 + (w1 * j) / 24)]);
            } else zug.push(ziel);
            [x, y] = ziel; letzte = stuetz;
        }
    }
    if (pfade.size > 3000) pfade.clear(); pfade.set(d, zuege); return zuege;
}
const abstand = ([x, y], [a, b], [c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2, t = l ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0; return Math.hypot(x - a - t * (c - a), y - b - t * (d - b)); };
// Ein Kreis (im Feld) gegen alle Formen einer Kachel ab Punkt ox, oy. Ganze Kacheln (Schleier, Ersatzfarbe) zählen nicht. Gibt die erste Form darüber zurück
function darueber(svg, ox, oy, augen) {
    const kurz = svg.replace(BILD, ""), stapel = [{ m: [1, 0, 0, 1, ox, oy], fill: "#000", stroke: "none", dicke: 1 }];
    for (const [ganz, zu, name, werte, leer] of kurz.matchAll(/<(\/?)([\w:]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g)) {
        if (zu) { stapel.pop(); continue; }
        const w = Object.fromEntries([...werte.matchAll(/([\w:-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]])), o = stapel.at(-1), n = { m: w.transform ? mal(o.m, matrix(w.transform)) : o.m, fill: w.fill ?? o.fill, stroke: w.stroke ?? o.stroke, dicke: Number(w["stroke-width"] ?? o.dicke) }; if (!leer) stapel.push(n);
        const z = (k) => Number(w[k] ?? 0); let zuege;
        if (name === "rect") { if (z("width") >= 144 && z("height") >= 144) continue; const [x, y, b, h] = [z("x"), z("y"), z("width"), z("height")]; zuege = [[[x, y], [x + b, y], [x + b, y + h], [x, y + h], [x, y]]]; }
        else if (name === "circle" || name === "ellipse") { const [rx, ry] = name === "circle" ? [z("r"), z("r")] : [z("rx"), z("ry")]; zuege = [Array.from({ length: 25 }, (_, i) => [z("cx") + rx * Math.cos((i * Math.PI) / 12), z("cy") + ry * Math.sin((i * Math.PI) / 12)])]; }
        else if (name === "path") zuege = pfad(w.d ?? ""); else continue;
        const linie = n.stroke !== "none" ? (n.dicke / 2) * Math.sqrt(Math.abs(n.m[0] * n.m[3] - n.m[1] * n.m[2])) : 0, voll = n.fill !== "none"; if (!linie && !voll) continue;
        for (const auge of augen) {
            let innen = 0;
            for (const zug of zuege) { let vor = null; for (const roh of zug) { const p = punkt(n.m, ...roh); if (vor) { if (abstand([auge.x, auge.y], vor, p) < auge.r + linie) return ganz.slice(0, 90); if (vor[1] > auge.y !== p[1] > auge.y && auge.x < vor[0] + ((auge.y - vor[1]) / (p[1] - vor[1])) * (p[0] - vor[0])) innen += p[1] > vor[1] ? 1 : -1; } vor = p; } }
            if (voll && innen) return ganz.slice(0, 90);
        }
    }
    return null;
}
module.exports = { darueber };
