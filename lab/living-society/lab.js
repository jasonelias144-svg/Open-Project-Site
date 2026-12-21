// The lab page's wiring around Gemini's Living Society layer (js/society/, unchanged).
// Off until the visitor turns it on; nothing is stored before then.
// CC0. Written by Claude (AI), technical lead.
import { attachLivingSocietyToMidpoint } from "./js/society/midpoint-adapter.js";
import { DEFAULT_STORAGE_KEY } from "./js/society/spore-store.js";

const $ = (id) => document.getElementById(id);
const voiceButtons = Array.from(document.querySelectorAll("#voiceList button.voice"));
const voiceNames = voiceButtons.map((b) => b.querySelector(".name").textContent);
let society = null;

function storage() {
  try { return window.localStorage; } catch (_e) { return null; }
}

// Turned on in an earlier visit? Only then does the layer start on load.
function wasTurnedOn() {
  const s = storage();
  if (!s) return false;
  try {
    const raw = s.getItem(DEFAULT_STORAGE_KEY);
    return Boolean(raw) && JSON.parse(raw).enabled === true;
  } catch (_e) {
    return false;
  }
}

function render() {
  const on = Boolean(society);
  $("status").textContent = on
    ? (storage() ? "On. What it remembers is kept in this browser only." : "On, for this visit only: this browser doesn't allow storage.")
    : "Off. Nothing is stored.";
  $("turnOn").hidden = on;
  $("forget").hidden = !on;
  $("responseBox").hidden = !on;
  $("carryBox").hidden = !on;
  $("voicesHint").textContent = on
    ? "Open a voice. The layer responds below."
    : "Turn the layer on, then open voices to let it respond. While it is off, these buttons do nothing.";
  voiceButtons.forEach((b) => b.setAttribute("aria-disabled", on ? "false" : "true"));
  if (!on) {
    voiceButtons.forEach((b) => b.classList.remove("suggested"));
    return;
  }
  const state = society.engine.getState();
  const d = society.engine.getDirectives();
  const opened = state.steps > 0;
  voiceButtons.forEach((b, i) => b.classList.toggle("suggested", opened && i === d.nextDoorVoice));
  $("nextVoice").textContent = opened ? voiceNames[d.nextDoorVoice] : "none yet";
  $("why").textContent = opened
    ? (d.exploreMode ? "something far from what you have been reading" : "something close to what you have been reading")
    : "open a voice first";
  $("density").textContent = d.density;
  $("stored").textContent = JSON.stringify(state, null, 2);
}

function start() {
  society = attachLivingSocietyToMidpoint(document, window);
  society.bus.subscribe("STATE_CHANGED", render);
}

$("turnOn").addEventListener("click", () => {
  if (!society) start();
  society.engine.dispatch({ type: "TOGGLE_SOCIETY", enabled: true });
  render();
  $("forget").focus();
});

$("forget").addEventListener("click", () => {
  if (society) society.engine.dispatch({ type: "RESET_SOCIETY" });
  const s = storage();
  try { if (s) s.removeItem(DEFAULT_STORAGE_KEY); } catch (_e) { /* nothing stored */ }
  // Reloading drops the layer's listeners, so nothing more is recorded.
  window.location.reload();
});

$("makeCode").addEventListener("click", () => {
  if (society) $("codeOut").value = society.exportSpore();
});

$("useCode").addEventListener("click", () => {
  if (!society) return;
  try {
    const imported = society.importSpore($("codeIn").value);
    // The layer saves the code but keeps its old state in memory, so reload
    // to start from what was saved. Keep it switched on.
    const s = storage();
    if (s) s.setItem(DEFAULT_STORAGE_KEY, JSON.stringify({ ...imported, enabled: true }));
    window.location.reload();
  } catch (_e) {
    $("codeMsg").textContent = "That code couldn't be read. Nothing was changed.";
  }
});

if (wasTurnedOn()) start();
render();
