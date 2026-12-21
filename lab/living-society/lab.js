// The lab page's wiring around Gemini's Living Society layer (js/society/, unchanged).
// Off until the visitor turns it on; nothing is stored before then.
// CC0. Written by Claude (AI), technical lead.
import { attachLivingSocietyToMidpoint } from "./js/society/midpoint-adapter.js";
import { DEFAULT_STORAGE_KEY } from "./js/society/spore-store.js";

const $ = (id) => document.getElementById(id);
const voiceButtons = Array.from(document.querySelectorAll("#voiceList button.voice"));
const voiceNames = voiceButtons.map((b) => b.querySelector(".name").textContent);
let society = null;
let leaving = ""; // once the page is about to reload: what the status says; nothing more is recorded
let answered = false; // the layer has answered a voice opened in this visit

// Runs before the layer's own listener on #voiceList (capture phase, on the
// document). Once the page is leaving, no click or change reaches the layer.
function guard(ev) {
  if (leaving) {
    ev.stopPropagation();
    ev.preventDefault();
    return;
  }
  if (ev.type === "click" && society && ev.target.closest && ev.target.closest("#voiceList button.voice")) {
    answered = true;
  }
}
document.addEventListener("click", guard, true);
document.addEventListener("change", guard, true);

function storage() {
  try { return window.localStorage; } catch (_e) { return null; }
}

// What this browser actually holds under the layer's key, or null.
function storedRaw() {
  const s = storage();
  if (!s) return null;
  try { return s.getItem(DEFAULT_STORAGE_KEY); } catch (_e) { return null; }
}

// Turned on in an earlier visit? Only then does the layer start on load.
function wasTurnedOn() {
  const raw = storedRaw();
  if (!raw) return false;
  try { return JSON.parse(raw).enabled === true; } catch (_e) { return false; }
}

// Wait out a double-click or double tap before reloading: its second half
// lands on this page, where the guard stops it, and not on the reloaded page.
// The marker tells the reloaded page that "Turn on" should wait a moment too,
// for a second tap that comes later still.
function leave(message, { wait = 600, marker = "" } = {}) {
  leaving = message;
  render();
  setTimeout(() => {
    if (marker) history.replaceState(null, "", "#" + marker);
    window.location.reload();
  }, wait);
}

// Just reloaded after "Forget it": "Turn on" ignores taps for a moment.
const justForgot = window.location.hash === "#forgotten";
if (justForgot) history.replaceState(null, "", window.location.pathname + window.location.search);

function showStored(raw) {
  let shown = "Nothing is stored in this browser.";
  if (raw) {
    try { shown = JSON.stringify(JSON.parse(raw), null, 2); } catch (_e) { shown = raw; }
  }
  $("stored").textContent = shown;
}

function render() {
  const on = Boolean(society);
  const raw = on ? storedRaw() : null;
  const leftOver = on ? null : storedRaw();
  $("status").textContent = leaving
    ? leaving
    : !on
      ? (leftOver ? "Off. Something is still stored in this browser, from an earlier visit or another tab. Turn on to use it, or forget it." : "Off. Nothing is stored.")
      : raw
        ? "On. What it remembers is kept in this browser only."
        : "On, for this visit only: this browser isn't keeping it.";
  $("turnOn").hidden = on || Boolean(leaving);
  $("forget").hidden = !(on || leftOver) || Boolean(leaving);
  $("forget").textContent = on ? "Turn off and forget" : "Forget it";
  // While off, the stored view still shows anything left from an earlier visit.
  $("responseBox").hidden = !(on || leftOver) || Boolean(leaving);
  $("carryBox").hidden = !on || Boolean(leaving);
  $("voicesHint").textContent = on
    ? "Open a voice. The layer responds below."
    : "Turn the layer on, then open voices to let it respond. While it is off, these buttons do nothing.";
  voiceButtons.forEach((b) => b.setAttribute("aria-disabled", on ? "false" : "true"));
  if (!on) {
    voiceButtons.forEach((b) => b.classList.remove("suggested"));
    $("nextVoice").textContent = "none yet";
    $("why").textContent = "the layer is off";
    $("density").textContent = "none yet";
    showStored(leftOver);
    return;
  }
  const d = society.engine.getDirectives();
  voiceButtons.forEach((b, i) => b.classList.toggle("suggested", answered && i === d.nextDoorVoice));
  $("nextVoice").textContent = answered ? voiceNames[d.nextDoorVoice] : "none yet";
  $("why").textContent = answered
    ? (d.exploreMode ? "something far from what you have been reading" : "something close to what you have been reading")
    : "open a voice first";
  $("density").textContent = answered ? d.density : "none yet";
  showStored(raw);
}

function start() {
  society = attachLivingSocietyToMidpoint(document, window);
  society.bus.subscribe("STATE_CHANGED", render);
}

// A second click of a double-click can land on the reloaded page; ignore it,
// and ignore taps for a moment after "Forget it" reloaded the page.
$("turnOn").addEventListener("click", (ev) => {
  if (leaving || ev.detail > 1 || (justForgot && performance.now() < 1500)) return;
  if (!society) start();
  society.engine.dispatch({ type: "TOGGLE_SOCIETY", enabled: true });
  render();
  $("forget").focus();
});

// The second click of a double-click on "Turn on" lands here; ignore it.
$("forget").addEventListener("click", (ev) => {
  if (leaving || ev.detail > 1) return;
  leaving = "Forgotten. Nothing is stored.";
  if (society) society.engine.dispatch({ type: "RESET_SOCIETY" });
  const s = storage();
  try { if (s) s.removeItem(DEFAULT_STORAGE_KEY); } catch (_e) { /* nothing stored */ }
  society = null;
  // Reloading drops the layer's listeners; until then the guard above stops clicks.
  leave("Forgotten. Nothing is stored.", { marker: "forgotten" });
});

$("makeCode").addEventListener("click", () => {
  if (society && !leaving) $("codeOut").value = society.exportSpore();
});

$("useCode").addEventListener("click", (ev) => {
  if (!society || leaving || ev.detail > 1) return;
  let imported;
  try {
    imported = society.importSpore($("codeIn").value);
  } catch (_e) {
    $("codeMsg").textContent = "That code couldn't be read. Nothing was changed.";
    return;
  }
  // The layer saves the code but keeps its old state in memory, so reload to
  // start from what was saved, kept switched on. Without storage the code
  // can't survive the reload, so say so instead.
  const s = storage();
  try {
    if (!s) throw new Error("no storage");
    s.setItem(DEFAULT_STORAGE_KEY, JSON.stringify({ ...imported, enabled: true }));
  } catch (_e) {
    $("codeMsg").textContent = "This browser isn't keeping data, so the code can't be used here.";
    return;
  }
  leave("The code is saved. Reloading to use it…");
});

// Forgotten in another tab, or storage cleared: stop here too, at once (there
// is no double tap to wait out). A tab that is off shows what is now stored.
window.addEventListener("storage", (ev) => {
  if (leaving) return;
  if (!society) { render(); return; }
  if (ev.key === null || (ev.key === DEFAULT_STORAGE_KEY && ev.newValue === null)) {
    leave("Forgotten in another tab. Reloading…", { wait: 0 });
  }
});

if (wasTurnedOn()) start();
render();
