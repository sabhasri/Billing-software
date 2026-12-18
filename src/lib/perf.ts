// Timing for the scanner. OFF unless switched on: add ?perf=1 to the page address, or tap the
// title of the phone scanner page 5 times. While it is off every call here returns at once.
// Nothing is sent anywhere: the numbers stay in this browser until someone copies them.

const KEY = "bm_perf";
const KEEP = 100; // the last 100 numbers of each kind

let enabled: boolean | null = null;
let version = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const samples = new Map<string, number[]>();
const info = new Map<string, string>();

export function perfOn(): boolean {
  if (typeof window === "undefined") return false;
  if (enabled === null) {
    try {
      const flag = new URLSearchParams(window.location.search).get("perf");
      if (flag === "1") localStorage.setItem(KEY, "1");
      if (flag === "0") localStorage.removeItem(KEY);
      enabled = localStorage.getItem(KEY) === "1";
    } catch {
      enabled = false;
    }
  }
  return enabled;
}

function changed() {
  if (timer) return;
  // The panel redraws at most twice a second, so measuring does not slow the scanner.
  timer = setTimeout(() => {
    timer = null;
    version++;
    listeners.forEach(l => l());
  }, 500);
}

export function setPerf(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {}
  enabled = on;
  if (!on) {
    samples.clear();
    info.clear();
  }
  version++;
  listeners.forEach(l => l());
}

/** The time now, or 0 when timing is off. Pass it to perfSample later. */
export const perfNow = () => (perfOn() ? performance.now() : 0);

/** Records how long it has been since `since` (a perfNow() value), in milliseconds. */
export function perfSample(kind: string, since: number) {
  if (!since || !perfOn()) return;
  const list = samples.get(kind) ?? [];
  list.push(performance.now() - since);
  if (list.length > KEEP) list.shift();
  samples.set(kind, list);
  changed();
}

/** Like perfSample, but stops the clock after the screen has been redrawn. */
export function perfAfterPaint(kind: string, since: number) {
  if (!since || !perfOn() || typeof requestAnimationFrame === "undefined") return;
  requestAnimationFrame(() => requestAnimationFrame(() => perfSample(kind, since)));
}

/** A fact about this device or run (picture size, browser features...). */
export function perfInfo(key: string, value: string) {
  if (!perfOn()) return;
  if (info.get(key) === value) return;
  info.set(key, value);
  changed();
}

export function perfClear() {
  samples.clear();
  info.clear();
  version++;
  listeners.forEach(l => l());
}

export const perfSubscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
export const perfVersion = () => version;

export interface PerfRow {
  kind: string;
  count: number;
  median: number;
  min: number;
  max: number;
  last: number;
}

export function perfRows(): PerfRow[] {
  return [...samples.entries()].map(([kind, list]) => {
    const sorted = [...list].sort((a, b) => a - b);
    return {
      kind,
      count: list.length,
      median: sorted[Math.floor(sorted.length / 2)],
      min: sorted[0],
      max: sorted[sorted.length - 1],
      last: list[list.length - 1],
    };
  });
}

export const perfFacts = () => [...info.entries()];

const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1));

/** Plain text of everything measured, to paste into a message. */
export function perfReport(): string {
  const lines = [`BillMaster scanner timings (ms) - ${new Date().toISOString()}`, navigator.userAgent, ""];
  for (const [k, v] of perfFacts()) lines.push(`${k}: ${v}`);
  lines.push("", "what | tries | median | fastest | slowest | last");
  for (const r of perfRows()) lines.push(`${r.kind} | ${r.count} | ${fmt(r.median)} | ${fmt(r.min)} | ${fmt(r.max)} | ${fmt(r.last)}`);
  return lines.join("\n");
}
