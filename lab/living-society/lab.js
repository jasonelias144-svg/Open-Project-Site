// The lab page's wiring around Gemini's Living Society layer (js/society/, unchanged).
// Off until the visitor turns it on; nothing is stored before then.
// CC0. Written by Claude (AI), technical lead.
import { attachLivingSocietyToMidpoint } from "./js/society/midpoint-adapter.js";
import { DEFAULT_STORAGE_KEY } from "./js/society/spore-store.js";

const $ = (id) => document.getElementById(id);
const voiceButtons = Array.from(document.querySelectorAll("#voiceList button.voice"));
const voiceNames = voiceButtons.map((b) => b.querySelector(".name").textContent);
let society = null;
let leaving = ""; // once a forget has begun or the page is about to reload: what the status says; nothing more is recorded
let usingCode = false; // that reload is to use a pasted code: the boxes stay where they are
let turnedOnAt = -Infinity; // when "Turn on" was last pressed, on performance.now()'s clock
let answered = false; // the layer has answered a voice opened in this visit
let notConfirmed = false; // a forget that reading storage back didn't confirm: no reload, "Try again" offered
let forgetTries = 0; // how many times this page has tried to forget, so each failed retry reads differently

// Runs before the layer's own listener on #voiceList (capture phase, on the
// document). Once the page is leaving, no click or change reaches the layer,
// or any other listener. While a forget isn't confirmed, the page stays
// here, so the guard stays up, and "Try again" is the one press it answers.
function guard(ev) {
  if (leaving) {
    ev.stopPropagation();
    ev.preventDefault();
    if (notConfirmed && ev.type === "click" && ev.detail <= 1 && ev.target.closest && ev.target.closest("#retryForget")) {
      forgetAndCheck();
    }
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

// After a forget: "gone" only when a read succeeds and finds nothing under
// the layer's key, "kept" when it finds something, and "unknown" when storage
// can't be reached or read. storedRaw() reads those last as nothing stored,
// so it can't confirm a forget.
function readBack() {
  const s = storage();
  if (!s) return "unknown";
  try { return s.getItem(DEFAULT_STORAGE_KEY) === null ? "gone" : "kept"; } catch (_e) { return "unknown"; }
}

// Turned on in an earlier visit? Only then does the layer start on load.
function wasTurnedOn() {
  const raw = storedRaw();
  if (!raw) return false;
  try { return JSON.parse(raw).enabled === true; } catch (_e) { return false; }
}

// Wait out a double-click or double tap before reloading: its second half
// lands on this page, where the guard stops it, and not on the reloaded page.
// The marker tells the reloaded page why it was reloaded.
function leave(message, { wait = 600, marker = "" } = {}) {
  leaving = message;
  render();
  setTimeout(() => {
    if (marker) history.replaceState(null, "", "#" + marker);
    window.location.reload();
  }, wait);
}

// Why this page was just reloaded, if it was. The marker comes off the address.
const justForgot = window.location.hash === "#forgotten";
const justUsedCode = window.location.hash === "#code-used";
if (justForgot || justUsedCode) {
  history.replaceState(null, "", window.location.pathname + window.location.search);
}

// A press from the keyboard has a click count of 0.
const byPointer = (ev) => ev.detail !== 0;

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
  const clearing = Boolean(leaving) && !usingCode;
  $("status").textContent = leaving
    ? leaving
    : !on
      ? (leftOver ? "Off. Something is still stored in this browser, from an earlier visit or another tab. Turn on to use it, or forget it." : "Off. Nothing is stored.")
      : raw
        ? "On. What it remembers is kept in this browser only."
        : "On, for this visit only: this browser isn't keeping it.";
  $("turnOn").hidden = on || Boolean(leaving);
  $("forget").hidden = !(on || leftOver) || clearing;
  $("forget").disabled = Boolean(leaving);
  $("forget").textContent = on ? "Turn off and forget" : "Forget it";
  $("retryForget").hidden = !notConfirmed;
  // While off, the stored view still shows anything left from an earlier visit.
  $("responseBox").hidden = !(on || leftOver) || clearing;
  $("carryBox").hidden = !on || clearing;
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

// The second click of a double-click on "forget" can land on the reloaded page;
// ignore it, and ignore taps until 1.5 s after that reload began. The keyboard
// needs no such wait: focus starts at the top of a reloaded page.
$("turnOn").addEventListener("click", (ev) => {
  if (leaving || ev.detail > 1) return;
  if (justForgot && byPointer(ev) && performance.now() < 1500) return;
  turnedOnAt = performance.now();
  if (!society) start();
  society.engine.dispatch({ type: "TOGGLE_SOCIETY", enabled: true });
  render();
  // "Turn on" is now hidden. Focus goes to the status, not to "Turn off and
  // forget", so pressing Enter twice doesn't forget.
  $("status").focus({ preventScroll: true });
});

// The second click of a double-click on "Turn on", or a second tap within a
// second, lands here; ignore it.
$("forget").addEventListener("click", (ev) => {
  if (leaving || ev.detail > 1) return;
  if (byPointer(ev) && performance.now() - turnedOnAt < 1000) return;
  // From here the guard above stops every click and change: nothing more is recorded.
  leaving = "Forgetting…";
  if (society) society.engine.dispatch({ type: "RESET_SOCIETY" });
  society = null;
  forgetAndCheck();
});

// Remove what is stored, then read it back. Only a read that finds nothing
// is announced as forgotten; then the page reloads, which drops the layer's
// listeners. Otherwise it says so, offers "Try again" (the guard runs it) and
// doesn't reload, since a reload would start the layer from what is still
// stored; the guard stays up until the visitor reloads.
function forgetAndCheck() {
  const s = storage();
  try { if (s) s.removeItem(DEFAULT_STORAGE_KEY); } catch (_e) { /* the read below decides */ }
  const found = readBack();
  if (found === "gone") {
    notConfirmed = false;
    leave("Forgotten. Nothing is stored.", { marker: "forgotten" });
    return;
  }
  forgetTries += 1;
  leaving = (forgetTries === 2 ? "Tried again. " : forgetTries > 2 ? `Tried again (${forgetTries - 1} times). ` : "")
    + (found === "kept"
      ? "Not forgotten: this browser still holds the layer's data."
      : "Not confirmed: the page couldn't read this browser's storage to check that the layer's data is gone.")
    + " Reloading this page could turn the layer back on; until then, nothing more is recorded."
    + " Try again, or clear this site's data in the browser's settings.";
  notConfirmed = true;
  render();
  // "Turn off and forget" is now hidden; keep the keyboard's place.
  if (document.activeElement !== $("retryForget")) $("status").focus({ preventScroll: true });
}

$("makeCode").addEventListener("click", () => {
  if (society && !leaving) $("codeOut").value = society.exportSpore();
});

$("useCode").addEventListener("click", (ev) => {
  if (!society || leaving || ev.detail > 1) return;
  const code = $("codeIn").value;
  if (!code.trim()) {
    // A late second tap lands on the reloaded page, where the box is empty
    // (autocomplete="off" stops the browser refilling it); stay quiet then.
    const lateTap = justUsedCode && performance.now() < 1500;
    if (!lateTap) $("codeMsg").textContent = "Paste a code first.";
    return;
  }
  let imported;
  try {
    imported = society.importSpore(code);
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
  // Say so beside the button too: the status can be out of view.
  usingCode = true;
  $("codeMsg").textContent = "The code is saved. Reloading to use it…";
  leave("The code is saved. Reloading to use it…", { marker: "code-used" });
});

// Forgotten in another tab, or storage cleared: stop here too, at once (there
// is no double tap to wait out). "Forgotten" is said only when this tab's own
// read finds nothing; if it can't read, it still stops and reloads, without
// saying so. Only when the data is still there does it stay. A tab that is
// off shows what is now stored.
window.addEventListener("storage", (ev) => {
  if (leaving) return;
  if (!society) { render(); return; }
  if (ev.key === null || (ev.key === DEFAULT_STORAGE_KEY && ev.newValue === null)) {
    // The layer's state in this tab's memory is now out of date whatever the
    // read finds, so stop and reload from what is stored; say "Forgotten" only
    // when the read finds nothing.
    leave(readBack() === "gone" ? "Forgotten in another tab. Reloading…"
      : "Another tab changed the layer's data. Reloading…", { wait: 0 });
  }
});

// A page restored from the browser's back-forward cache missed any storage
// event while it was away. If the layer is on, its data was stored when the
// page was hidden, and what is stored now differs (forgotten, or forgotten and
// started again, elsewhere), the state in memory is out of date: stop and
// reload the same way, so it can't write old data over new. A page whose data
// was never stored (a browser refusing writes) isn't mistaken for changed.
let keptWhenHidden = false;
let rawWhenHidden = null;
window.addEventListener("pagehide", () => {
  keptWhenHidden = readBack() === "kept";
  rawWhenHidden = storedRaw();
});
window.addEventListener("pageshow", (ev) => {
  if (!ev.persisted || leaving) return;
  if (society && keptWhenHidden && storedRaw() !== rawWhenHidden) {
    leave(readBack() === "gone" ? "Forgotten in another tab. Reloading…"
      : "Another tab changed the layer's data. Reloading…", { wait: 0 });
    return;
  }
  render();
});

if (wasTurnedOn()) start();
if (justUsedCode && society) $("codeMsg").textContent = "The code is in use.";
render();
