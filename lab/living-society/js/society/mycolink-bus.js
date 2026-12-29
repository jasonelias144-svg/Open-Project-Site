/* Layer 1: Inter-Organism Event Bus (Pub/Sub Mediator Pattern)
 * CC0-1.0 · Zero dependencies · Zero DOM access · Bounded ring buffer
 */
export function createMycoLinkBus(maxPackets = 24) {
  const listeners = new Map();
  const packets = [];

  function subscribe(eventType, fn) {
    if (!listeners.has(eventType)) listeners.set(eventType, new Set());
    listeners.get(eventType).add(fn);
    return () => listeners.get(eventType).delete(fn);
  }

  function recordPacket(from, to, payload, ts = Date.now()) {
    const pkt = { ts, from, to, payload };
    packets.unshift(pkt);
    if (packets.length > maxPackets) packets.length = maxPackets;
    return pkt;
  }

  function emit(eventType, detail) {
    const set = listeners.get(eventType);
    if (!set) return;
    set.forEach((fn) => fn(detail));
  }

  function getPackets() {
    return packets.slice();
  }

  return { subscribe, emit, recordPacket, getPackets };
}
