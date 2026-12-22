/* Layer 3: Progressive-Enhancement DOM Adapter (Adapter Pattern)
 * CC0-1.0 · Zero dependencies · Strict CSP-safe (no innerHTML with user data)
 * Attaches passively to Muse's existing open-project-homepage-midpoint.html hooks:
 *   #axisSlider, #voiceList .voice, #mycelium, and an opt-in Society drawer.
 * Never modifies Muse's stone CSS tokens or hides/reorders primary navigation.
 */
import { createSporeStore, encodeSpore, decodeSpore } from "./spore-store.js";
import { createMycoLinkBus } from "./mycolink-bus.js";
import { createSocietyEngine } from "./organisms.js";

export function attachLivingSocietyToMidpoint(doc = document, win = window) {
  const storage = (() => {
    try { return win.localStorage; } catch (_e) { return null; }
  })();
  const store = createSporeStore(storage);
  const bus = createMycoLinkBus(24);
  const engine = createSocietyEngine({ store, bus });

  // 1. Passive listener on Muse's existing #axisSlider
  const axisSlider = doc.getElementById("axisSlider");
  if (axisSlider) {
    axisSlider.addEventListener("change", () => {
      engine.dispatch({ type: "AXIS_MOVED", axis: Number(axisSlider.value), ts: Date.now() });
    });
  }

  // 2. Passive listener on Muse's existing #voiceList buttons (I..IX)
  const voiceList = doc.getElementById("voiceList");
  if (voiceList) {
    voiceList.addEventListener("click", (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest("button.voice") : null;
      if (!btn) return;
      const buttons = Array.from(voiceList.querySelectorAll("button.voice"));
      const idx = buttons.indexOf(btn);
      if (idx >= 0) {
        engine.dispatch({ type: "VOICE_INTERACT", voiceIndex: idx, ts: Date.now() });
      }
    });
  }

  // 3. Apply non-invasive data attributes for optional visual highlights (never hides content)
  bus.subscribe("STATE_CHANGED", ({ state, directives }) => {
    const root = doc.documentElement;
    if (!root) return;
    root.dataset.societyEnabled = String(state.enabled);
    root.dataset.societyDensity = directives.density;
    root.dataset.societyNextDoor = String(directives.nextDoorVoice);
    root.dataset.myceliumSeed = String(directives.myceliumSeed);
  });

  return {
    engine,
    bus,
    exportSpore: () => encodeSpore(engine.getState()),
    importSpore: (raw) => {
      const imported = decodeSpore(raw);
      store.save(imported);
      bus.recordPacket("MycoLink", "Mycelia", "IMPORT spore-v1");
      return imported;
    }
  };
}
