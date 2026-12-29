/* Layer 2: Pure Organism Bricks (Functional Reducer / Strategy Pattern)
 * CC0-1.0 · Zero dependencies · Zero DOM access
 * Mirrors Mycelia's Brick pattern and Open Jam's swappable Seat/Occupant contract.
 * Every organism is a pure function: (state, event) => { patch, directive, packet }
 */
import { clamp, VOICE_COUNT } from "./spore-store.js";

// Pole coordinates for Muse's 9 midpoint voices (I..IX): -1 stone/method, +1 garden/world
export const VOICE_POLES = [
  0.80,  // I.   Open Jam
  0.90,  // II.  Open Worlds
 -0.60,  // III. Glion
 -0.45,  // IV.  NeuroMod
 -0.35,  // V.   Brain
 -0.15,  // VI.  Mycelia
  0.65,  // VII. Melopoetics
 -0.80,  // VIII.Open Inquiry
 -0.95   // IX.  Opposites, Rev. 20
];

// Adjacent voice links in the fugue graph
export const VOICE_LINKS = [
  [1, 6],    // I -> II, VII
  [0, 2, 5], // II -> I, III, VI
  [1, 3, 5], // III -> II, IV, VI
  [2, 4, 7], // IV -> III, V, VIII
  [3, 5],    // V -> IV, VI
  [1, 2, 8], // VI -> II, III, IX
  [0, 8],    // VII -> I, IX
  [3, 8],    // VIII -> IV, IX
  [5, 6, 7]  // IX -> VI, VII, VIII
];

// Deterministic 32-bit seed derived from learned conductance (replaces pure Math.random in #mycelium)
export function deriveMyceliumSeed(conductance) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < conductance.length; i++) {
    const q = Math.round(conductance[i] * 1000);
    h ^= q & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function stepMycoNetBrick(state, event) {
  if (event.type !== "VOICE_INTERACT") return { patch: null, directive: null, packet: null };
  const idx = clamp(Math.floor(event.voiceIndex), 0, VOICE_COUNT - 1);
  const links = VOICE_LINKS[idx] || [];
  const nextG = state.myconet.conductance.map((g, i) => {
    if (i === idx) return clamp(g + 0.14 * (1 - g), 0.10, 0.99);
    if (links.includes(i)) return clamp(g + 0.04 * (1 - g), 0.10, 0.99);
    return clamp(g * 0.965, 0.10, 0.99);
  });
  const nextU = clamp(state.myconet.shuttleU * 0.78 + VOICE_POLES[idx] * 0.22, -1, 1);
  const seed = deriveMyceliumSeed(nextG);
  return {
    patch: { myconet: { conductance: nextG, shuttleU: nextU } },
    directive: { myceliumSeed: seed, topVoice: nextG.indexOf(Math.max(...nextG)) },
    packet: { from: "MycoNet", to: "Mycelia", payload: `G[${idx}]=${nextG[idx].toFixed(2)} u=${nextU.toFixed(2)}` }
  };
}

export function stepGlionBrick(state, event) {
  if (event.type !== "VOICE_INTERACT" && event.type !== "AXIS_MOVED") {
    return { patch: null, directive: null, packet: null };
  }
  const now = event.ts || 0;
  const dtSec = state.lastTs > 0 ? Math.max(0.2, (now - state.lastTs) / 1000) : 3.0;
  const cadenceBoost = dtSec < 2.2 ? 0.14 : -0.05;
  const eFast = clamp(state.glion.eFast * 0.86 + 0.10 + cadenceBoost, 0.08, 0.98);
  const gSlow = clamp(state.glion.gSlow * 0.94 + 0.065, 0.12, 0.98);
  const density = state.glion.densityOverride !== "auto"
    ? state.glion.densityOverride
    : (gSlow >= 0.58 ? "deep" : (eFast >= 0.68 ? "concise" : "balanced"));
  return {
    patch: { glion: { ...state.glion, eFast, gSlow } },
    directive: { density },
    packet: { from: "Glion", to: "Adapter", payload: `e=${eFast.toFixed(2)} g=${gSlow.toFixed(2)} d=${density}` }
  };
}

export function stepNeuroModBrick(state, event) {
  if (event.type !== "VOICE_INTERACT" && event.type !== "CURIOSITY_PULSE") {
    return { patch: null, directive: null, packet: null };
  }
  let { tonic, phasic, streakVoice, streakCount } = state.neuromod;
  const curIdx = event.type === "VOICE_INTERACT"
    ? clamp(Math.floor(event.voiceIndex), 0, VOICE_COUNT - 1)
    : state.lastVoice;

  if (event.type === "CURIOSITY_PULSE") {
    phasic = clamp(phasic + 0.25, 0.15, 0.98);
  } else if (streakVoice === curIdx) {
    streakCount += 1;
    tonic = clamp(tonic + 0.06, 0.15, 0.95);
    phasic = clamp(phasic + 0.09, 0.15, 0.95);
  } else {
    streakVoice = curIdx;
    streakCount = 1;
    tonic = clamp(tonic * 0.92 + 0.05, 0.15, 0.95);
    phasic = clamp(phasic * 0.80 + 0.08, 0.15, 0.95);
  }

  const exploreMode = event.type === "CURIOSITY_PULSE" || phasic > tonic;
  const links = VOICE_LINKS[curIdx] || [];
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < VOICE_COUNT; i++) {
    if (i === curIdx) continue;
    const g = state.myconet.conductance[i];
    const linked = links.includes(i) ? 0.35 : 0.0;
    const poleDist = Math.abs(VOICE_POLES[i] - VOICE_POLES[curIdx]);
    const score = exploreMode ? (1 - g) * 0.65 + poleDist * 0.45 : g * 0.55 + linked + (1 - poleDist) * 0.15;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return {
    patch: { neuromod: { tonic, phasic, streakVoice, streakCount } },
    directive: { nextDoorVoice: bestIdx, exploreMode },
    packet: { from: "NeuroMod", to: "Adapter", payload: `door=${bestIdx} mode=${exploreMode ? "explore" : "focus"}` }
  };
}

export function createSocietyEngine({ store, bus, bricks = [stepMycoNetBrick, stepGlionBrick, stepNeuroModBrick] }) {
  let state = store.load();
  let lastDirectives = { density: "balanced", nextDoorVoice: 1, exploreMode: false, myceliumSeed: deriveMyceliumSeed(state.myconet.conductance) };

  function dispatch(event) {
    if (!state.enabled && event.type !== "TOGGLE_SOCIETY" && event.type !== "RESET_SOCIETY") {
      return { state, directives: lastDirectives };
    }
    if (event.type === "TOGGLE_SOCIETY") {
      state = { ...state, enabled: Boolean(event.enabled) };
      store.save(state);
      bus.emit("STATE_CHANGED", { state, directives: lastDirectives });
      return { state, directives: lastDirectives };
    }
    if (event.type === "RESET_SOCIETY") {
      state = store.reset();
      lastDirectives = { density: "balanced", nextDoorVoice: 1, exploreMode: false, myceliumSeed: deriveMyceliumSeed(state.myconet.conductance) };
      bus.recordPacket("Mycelia", "Society", "RESET baseline");
      bus.emit("STATE_CHANGED", { state, directives: lastDirectives });
      return { state, directives: lastDirectives };
    }

    let nextState = { ...state, steps: state.steps + 1, lastTs: event.ts || Date.now() };
    if (event.type === "VOICE_INTERACT") nextState.lastVoice = clamp(Math.floor(event.voiceIndex), 0, VOICE_COUNT - 1);
    if (event.type === "AXIS_MOVED") nextState.axis = clamp(Math.round(event.axis), 0, 100);

    const directives = { ...lastDirectives };
    for (const brick of bricks) {
      const res = brick(nextState, event);
      if (res.patch) nextState = { ...nextState, ...res.patch };
      if (res.directive) Object.assign(directives, res.directive);
      if (res.packet) bus.recordPacket(res.packet.from, res.packet.to, res.packet.payload, nextState.lastTs);
    }

    state = nextState;
    lastDirectives = directives;
    store.save(state);
    bus.emit("STATE_CHANGED", { state, directives });
    return { state, directives };
  }

  return {
    getState: () => state,
    getDirectives: () => lastDirectives,
    dispatch
  };
}
