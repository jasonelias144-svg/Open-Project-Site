/* Layer 0: Persistence & Spore Portability (Repository Pattern)
 * CC0-1.0 · Zero dependencies · Zero DOM access · Schema: spore-v1
 * Shared contract across Open Project Site, Open Jam, and Open Worlds.
 */
export const SPORE_SCHEMA_VERSION = 1;
export const VOICE_COUNT = 9; // Matches Muse's 9 midpoint voices (I..IX)
export const DEFAULT_STORAGE_KEY = "open_project_living_society_v1";

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function createBaselineState() {
  return {
    v: SPORE_SCHEMA_VERSION,
    sessions: 1,
    steps: 0,
    enabled: true,
    axis: 50, // 0..100, matches Muse's #axisSlider (50 = midpoint 1)
    lastVoice: 0,
    lastTs: 0,
    myconet: {
      conductance: Array(VOICE_COUNT).fill(0.25),
      shuttleU: 0.0
    },
    glion: {
      eFast: 0.30,
      gSlow: 0.25,
      densityOverride: "auto" // auto | concise | balanced | deep
    },
    neuromod: {
      tonic: 0.55,
      phasic: 0.35,
      streakVoice: 0,
      streakCount: 0
    }
  };
}

export function sanitizeState(raw) {
  const base = createBaselineState();
  if (!raw || typeof raw !== "object") return base;
  const gIn = raw.myconet && Array.isArray(raw.myconet.conductance) ? raw.myconet.conductance : [];
  const conductance = Array.from({ length: VOICE_COUNT }, (_, i) =>
    clamp(Number.isFinite(Number(gIn[i])) ? Number(gIn[i]) : 0.25, 0.10, 0.99)
  );
  return {
    v: SPORE_SCHEMA_VERSION,
    sessions: Math.max(1, Math.floor(Number(raw.sessions) || 1)),
    steps: Math.max(0, Math.floor(Number(raw.steps) || 0)),
    enabled: raw.enabled !== false,
    axis: clamp(Math.round(Number.isFinite(Number(raw.axis)) ? Number(raw.axis) : 50), 0, 100),
    lastVoice: clamp(Math.floor(Number(raw.lastVoice) || 0), 0, VOICE_COUNT - 1),
    lastTs: Math.max(0, Number(raw.lastTs) || 0),
    myconet: {
      conductance,
      shuttleU: clamp(Number(raw.myconet && raw.myconet.shuttleU) || 0, -1, 1)
    },
    glion: {
      eFast: clamp(Number(raw.glion && raw.glion.eFast) || 0.30, 0.08, 0.98),
      gSlow: clamp(Number(raw.glion && raw.glion.gSlow) || 0.25, 0.12, 0.98),
      densityOverride: ["auto", "concise", "balanced", "deep"].includes(raw.glion && raw.glion.densityOverride)
        ? raw.glion.densityOverride
        : "auto"
    },
    neuromod: {
      tonic: clamp(Number(raw.neuromod && raw.neuromod.tonic) || 0.55, 0.15, 0.95),
      phasic: clamp(Number(raw.neuromod && raw.neuromod.phasic) || 0.35, 0.15, 0.95),
      streakVoice: clamp(Math.floor(Number(raw.neuromod && raw.neuromod.streakVoice) || 0), 0, VOICE_COUNT - 1),
      streakCount: Math.max(0, Math.floor(Number(raw.neuromod && raw.neuromod.streakCount) || 0))
    }
  };
}

function toBase64(str) {
  if (typeof btoa === "function") return btoa(str);
  return Buffer.from(str, "utf8").toString("base64");
}

function fromBase64(b64) {
  if (typeof atob === "function") return atob(b64);
  return Buffer.from(b64, "base64").toString("utf8");
}

export function encodeSpore(state) {
  const s = sanitizeState(state);
  const compact = {
    v: SPORE_SCHEMA_VERSION,
    s: s.sessions,
    a: s.axis,
    u: Math.round(s.myconet.shuttleU * 100),
    e: Math.round(s.glion.eFast * 100),
    gs: Math.round(s.glion.gSlow * 100),
    nt: Math.round(s.neuromod.tonic * 100),
    np: Math.round(s.neuromod.phasic * 100),
    g: s.myconet.conductance.map((x) => Math.round(x * 100))
  };
  return toBase64(JSON.stringify(compact));
}

export function decodeSpore(rawStr) {
  const trimmed = String(rawStr || "").trim();
  if (!trimmed || trimmed.length > 1024) {
    throw new Error("Invalid spore length");
  }
  const jsonText = trimmed.startsWith("{") ? trimmed : fromBase64(trimmed);
  const obj = JSON.parse(jsonText);
  if (!obj || obj.v !== SPORE_SCHEMA_VERSION || !Array.isArray(obj.g) || obj.g.length !== VOICE_COUNT) {
    throw new Error("Unsupported or malformed spore-v1 payload");
  }
  return sanitizeState({
    sessions: obj.s,
    axis: obj.a,
    myconet: {
      conductance: obj.g.map((n) => Number(n) / 100),
      shuttleU: Number(obj.u) / 100
    },
    glion: {
      eFast: Number(obj.e) / 100,
      gSlow: Number(obj.gs) / 100
    },
    neuromod: {
      tonic: Number(obj.nt) / 100,
      phasic: Number(obj.np) / 100
    }
  });
}

export function createSporeStore(storageAdapter, key = DEFAULT_STORAGE_KEY) {
  let memoryFallback = null;
  return {
    load() {
      try {
        const raw = storageAdapter ? storageAdapter.getItem(key) : memoryFallback;
        if (!raw) return createBaselineState();
        const parsed = sanitizeState(JSON.parse(raw));
        parsed.sessions += 1;
        return parsed;
      } catch (_err) {
        return createBaselineState();
      }
    },
    save(state) {
      const clean = sanitizeState(state);
      const serialized = JSON.stringify(clean);
      memoryFallback = serialized;
      try {
        if (storageAdapter) storageAdapter.setItem(key, serialized);
        return true;
      } catch (_err) {
        return false;
      }
    },
    reset() {
      memoryFallback = null;
      try {
        if (storageAdapter) storageAdapter.removeItem(key);
      } catch (_err) {
        // graceful no-op
      }
      return createBaselineState();
    }
  };
}
