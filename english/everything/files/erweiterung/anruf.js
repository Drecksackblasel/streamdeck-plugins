// Presses the voice mode button exactly once per window.
// Waits if you need to sign in first.
const START = /voice mode|voice chat|start voice|voice conversation|sprachmodus|sprachchat|sprachunterhaltung|sprachgespräch/i;
const NICHT = /setting|einstellung|stop|end voice|exit|beenden|verlassen|dictat|diktat|diktier/i;
const VERWANDT = /voice|sprach|sprech|dictat|dikt|mikro|microphone|record|aufnahme|audio/i;
const melde = (text) => console.warn("[claude-anruf] " + text);
const name = (k) => (k.getAttribute("aria-label") || k.title || k.textContent || "").trim();

const MAX_VERSUCHE = 6;
let gemeldet = "", versuche = 0, warteBis = 0, bereitSeit = 0;
melde("active on " + location.pathname.split("/")[1]);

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
    // After a click the start button disappears: voice mode is running.
    if (versuche) return fertig("start button gone after attempt " + versuche);
    if (location.pathname !== "/new") return;
    // Only log buttons related to voice, no chat contents.
    const liste = knoepfe.map(name).filter((n) => VERWANDT.test(n)).join(" | ");
    if (liste !== gemeldet) melde("no start button, similar buttons: " + (gemeldet = liste));
    return;
  }
  if (location.pathname !== "/new" || knopf.disabled) return;
  // After loading, the page needs a moment before its buttons respond.
  if (!bereitSeit) bereitSeit = Date.now();
  if (Date.now() - bereitSeit < 1000) return;
  if (versuche >= MAX_VERSUCHE) return fertig("gave up after " + versuche + " attempts");
  versuche++;
  warteBis = Date.now() + 2500;
  const mikro = await navigator.permissions.query({ name: "microphone" });
  melde("attempt " + versuche + ", microphone: " + mikro.state);
  // Do not click again while the microphone prompt is open.
  if (mikro.state === "prompt") warteBis = Date.now() + 15000;
  knopf.click();
}, 300);
