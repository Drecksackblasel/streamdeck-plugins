// Drückt pro Fenster genau einmal den Knopf für den Sprachmodus.
// Wartet, falls vorher noch eine Anmeldung nötig ist.
const START = /voice mode|voice chat|start voice|voice conversation|sprachmodus|sprachchat|sprachunterhaltung|sprachgespräch/i;
const NICHT = /setting|einstellung|stop|end voice|exit|beenden|verlassen|dictat|diktat|diktier/i;
const VERWANDT = /voice|sprach|sprech|dictat|dikt|mikro|microphone|record|aufnahme|audio/i;
const melde = (text) => console.warn("[claude-anruf] " + text);
const name = (k) => (k.getAttribute("aria-label") || k.title || k.textContent || "").trim();

const MAX_VERSUCHE = 6;
let gemeldet = "", versuche = 0, warteBis = 0, bereitSeit = 0;
melde("aktiv auf " + location.pathname.split("/")[1]);

const fertig = (text) => {
  sessionStorage.setItem("claude-anruf", "1");
  clearInterval(takt);
  melde(text);
};

const takt = setInterval(async () => {
  if (sessionStorage.getItem("claude-anruf")) return clearInterval(takt);
  if (Date.now() < warteBis) return;
  const knoepfe = [...document.querySelectorAll("button")]
    .filter((k) => k.offsetParent !== null && name(k).length < 60);
  const knopf = knoepfe.find((k) => START.test(name(k)) && !NICHT.test(name(k)));
  if (!knopf) {
    // Nach einem Klick verschwindet der Startknopf: Der Sprachmodus läuft.
    if (versuche) return fertig("Startknopf weg nach Versuch " + versuche);
    if (location.pathname !== "/new") return;
    // Nur Knöpfe rund um Sprache protokollieren, keine Chat-Inhalte.
    const liste = knoepfe.map(name).filter((n) => VERWANDT.test(n)).join(" | ");
    if (liste !== gemeldet) melde("kein Startknopf, ähnliche Knöpfe: " + (gemeldet = liste));
    return;
  }
  if (location.pathname !== "/new" || knopf.disabled) return;
  // Die Seite braucht nach dem Laden einen Moment, bis Knöpfe reagieren.
  if (!bereitSeit) bereitSeit = Date.now();
  if (Date.now() - bereitSeit < 1000) return;
  if (versuche >= MAX_VERSUCHE) return fertig("aufgegeben nach " + versuche + " Versuchen");
  versuche++;
  warteBis = Date.now() + 2500;
  const mikro = await navigator.permissions.query({ name: "microphone" });
  melde("Versuch " + versuche + ", Mikrofon: " + mikro.state);
  // Solange die Mikrofon-Frage offen ist, nicht noch einmal klicken.
  if (mikro.state === "prompt") warteBis = Date.now() + 15000;
  knopf.click();
}, 300);
