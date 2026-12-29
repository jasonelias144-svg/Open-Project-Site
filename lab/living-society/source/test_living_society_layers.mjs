import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createSporeStore, encodeSpore, decodeSpore, createBaselineState } from "./spore-store.js";
import { createMycoLinkBus } from "./mycolink-bus.js";
import { createSocietyEngine, deriveMyceliumSeed } from "./organisms.js";

// In-memory mock Storage for pure headless verification
function makeMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

// 1. Spore round-trip & byte cap (< 500 B)
const base = createBaselineState();
const sporeStr = encodeSpore(base);
assert.ok(sporeStr.length < 500, `Spore too large: ${sporeStr.length} B`);
const decoded = decodeSpore(sporeStr);
assert.equal(decoded.v, 1);
assert.equal(decoded.myconet.conductance.length, 9);

// 2. Malformed spore rejected safely
assert.throws(() => decodeSpore("not-valid-base64!!!"));
assert.throws(() => decodeSpore(JSON.stringify({ v: 99, g: [] })));

// 3. Pure Organism Bricks: MycoNet conductance + Glion cadence + NeuroMod curiosity
const storage = makeMockStorage();
const store = createSporeStore(storage);
const bus = createMycoLinkBus(10);
const engine = createSocietyEngine({ store, bus });

const r1 = engine.dispatch({ type: "VOICE_INTERACT", voiceIndex: 0, ts: 1000 }); // Open Jam
assert.ok(r1.state.myconet.conductance[0] > 0.25, "Open Jam conductance must rise");
assert.ok(r1.state.myconet.shuttleU > 0, "Shuttle must move garden-ward for Open Jam");

const r2 = engine.dispatch({ type: "VOICE_INTERACT", voiceIndex: 0, ts: 1800 }); // Rapid repeat -> Glion eFast rises
assert.ok(r2.state.glion.eFast > r1.state.glion.eFast, "Rapid cadence must raise Glion eFast");

const r3 = engine.dispatch({ type: "CURIOSITY_PULSE", ts: 3000 });
assert.equal(r3.directives.exploreMode, true, "Curiosity pulse must switch NeuroMod to explore mode");
assert.notEqual(r3.directives.nextDoorVoice, 0, "Recommended door must not repeat current voice");

// 4. Deterministic mycelium seed updates with conductance
const seedA = deriveMyceliumSeed(base.myconet.conductance);
const seedB = deriveMyceliumSeed(r2.state.myconet.conductance);
assert.notEqual(seedA, seedB, "Mycelium seed must evolve as visitor learns");

// 5. Persistence across reloads + clean Reset + Society Off gate
const engineReloaded = createSocietyEngine({ store, bus });
assert.equal(engineReloaded.getState().sessions, 2, "Session counter must increment on reload");
engineReloaded.dispatch({ type: "TOGGLE_SOCIETY", enabled: false });
const stepsBefore = engineReloaded.getState().steps;
engineReloaded.dispatch({ type: "VOICE_INTERACT", voiceIndex: 2, ts: 5000 });
assert.equal(engineReloaded.getState().steps, stepsBefore, "Disabled society must be a strict no-op");
engineReloaded.dispatch({ type: "RESET_SOCIETY" });
assert.equal(engineReloaded.getState().steps, 0, "Reset must restore baseline state");

// 6. Report exact byte sizes
const dir = "artifacts/file_generation/ttl=63d/intermediate/living_society_layers";
const files = ["spore-store.js", "mycolink-bus.js", "organisms.js", "midpoint-adapter.js"];
let totalBytes = 0;
const sizes = {};
for (const f of files) {
  const b = fs.statSync(path.join(dir, f)).size;
  sizes[f] = b;
  totalBytes += b;
}
console.log(JSON.stringify({ status: "ALL_TESTS_PASSED", tests: 12, spore_bytes: sporeStr.length, module_bytes: sizes, total_bytes: totalBytes }, null, 2));
