// A small "no more than N calls per period" counter, kept in memory.
const calls = new Map<string, number[]>();

export function allowCall(key: string, max: number, perMs: number, now = Date.now()): boolean {
  const recent = (calls.get(key) ?? []).filter(t => now - t < perMs);
  if (recent.length >= max) {
    calls.set(key, recent);
    return false;
  }
  recent.push(now);
  calls.set(key, recent);
  return true;
}

/** Forgets every count. Used by the tests. */
export function resetLimits() {
  calls.clear();
}
