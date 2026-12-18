// UPCitemdb: an OPTIONAL last fallback for a barcode that Open Food Facts and its sister projects
// do not know. Free "trial" endpoint only: no key, no sign-up, no paid plan.
//
// Documented free limits (checked on their site): 100 requests a day, 6 a minute, counted per IP
// address; two requests are never sent at the same time here. Only the name, brand and size are
// used. Its prices are US shop prices in dollars, never an Indian MRP, so they are never read.
// Its pictures belong to the shops, so they are never used.
import { expandUpcE, gtinCheckOk } from "../normalize";
import { asRecord, fromUpcItemDb } from "./normalize";
import { allowCall } from "./limit";
import { LookupBusy, TemporaryError, parseRetryAfter, withRetry, type RetryOptions } from "./retry";
import type { ProductInfo } from "./types";

export const UPCITEMDB_NAME = "UPCitemdb";
const ENDPOINT = "https://api.upcitemdb.com/prod/trial/lookup";

const PER_MINUTE = 5; // documented: 6
const DAILY_LIMIT = 100;
const DAILY_RESERVE = 5; // never use the last few requests of the day
const QUEUE_MAX = 2; // one running, at most one waiting. More are skipped, never piled up.
const TOO_FAST_WAIT_MS = 60 * 1000;
const OTHER_429_WAIT_MS = 5 * 60 * 1000;

/** Is UPCitemdb switched on? It is, unless UPCITEMDB_ENABLED says false, 0, off or no. */
export function upcItemDbEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const value = String(env.UPCITEMDB_ENABLED ?? "true").trim().toLowerCase();
  return !["false", "0", "off", "no"].includes(value);
}

/**
 * The barcode in the form UPCitemdb understands (EAN-13 or UPC-A, check digit right), or null.
 * A wrong barcode is never sent: it would still use up one of the day's 100 requests.
 */
export function upcItemDbCode(code: string): string | null {
  if (/^\d{12}$/.test(code) || /^\d{13}$/.test(code)) return gtinCheckOk(code) ? code : null;
  if (/^[01]\d{7}$/.test(code)) {
    if (gtinCheckOk(code)) return null; // a real EAN-8: UPCitemdb does not document it
    const expanded = expandUpcE(code); // a short UPC-E: sent in its long UPC-A form
    return expanded && gtinCheckOk(expanded) ? expanded : null;
  }
  return null;
}

// What the free plan has left today, as far as we know. UPCitemdb's own answer corrects it.
let remaining = DAILY_LIMIT - DAILY_RESERVE;
let resetAt = 0; // when the day's count starts again (ms); 0 = not known yet
let coolUntil = 0; // after a 429
let waiting = 0;
let chain: Promise<unknown> = Promise.resolve();

export function resetUpcItemDbState() {
  remaining = DAILY_LIMIT - DAILY_RESERVE;
  resetAt = 0;
  coolUntil = 0;
  waiting = 0;
  chain = Promise.resolve();
}

/** For the tests and for a status line. */
export function upcItemDbBudget() {
  return { remaining, resetAt, coolUntil };
}

export interface UpcOptions extends RetryOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
}

function readLimitHeaders(res: Response) {
  const left = Number(res.headers?.get?.("x-ratelimit-remaining"));
  const reset = Number(res.headers?.get?.("x-ratelimit-reset"));
  return {
    left: res.headers?.get?.("x-ratelimit-remaining") != null && Number.isFinite(left) ? left : null,
    reset: res.headers?.get?.("x-ratelimit-reset") != null && Number.isFinite(reset) && reset > 0 ? reset * 1000 : null,
  };
}

async function once(code: string, { fetchImpl = fetch, timeoutMs = 4000, now = () => new Date(), ...retry }: UpcOptions): Promise<ProductInfo | null> {
  const clock = Date.now();
  if (clock < coolUntil) throw new LookupBusy("UPCitemdb asked us to wait", coolUntil - clock);
  if (resetAt && clock >= resetAt) {
    remaining = DAILY_LIMIT - DAILY_RESERVE; // a new day for the free plan
    resetAt = 0;
  }
  if (remaining <= 0) throw new LookupBusy("UPCitemdb daily limit", resetAt ? resetAt - clock : OTHER_429_WAIT_MS);

  return withRetry(async () => {
    if (!allowCall("upcitemdb:minute", PER_MINUTE, 60 * 1000)) throw new LookupBusy("UPCitemdb per-minute limit", 10 * 1000);
    remaining -= 1; // counted when sent; corrected by the answer
    const res = await fetchImpl(`${ENDPOINT}?upc=${encodeURIComponent(code)}`, {
      headers: { Accept: "application/json", "User-Agent": "BillMaster/1.0" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });

    if (res.status === 429) {
      const kind = String(asRecord(await res.json().catch(() => null)).code ?? "");
      const { reset } = readLimitHeaders(res);
      let wait = OTHER_429_WAIT_MS;
      if (kind === "EXCEED_LIMIT") {
        // The day's 100 are used up: wait for the reset time it gives.
        remaining = 0;
        if (reset) resetAt = reset;
        wait = reset ? Math.max(0, reset - Date.now()) : 60 * 60 * 1000;
      } else if (kind === "TOO_FAST") {
        wait = parseRetryAfter(res.headers?.get?.("retry-after")) ?? TOO_FAST_WAIT_MS; // the limit headers show the burst limit now
      }
      coolUntil = Date.now() + wait;
      throw new LookupBusy(`UPCitemdb said ${kind || "too many requests"}`, wait);
    }

    // The answers to a good request carry the day's count.
    const { left, reset } = readLimitHeaders(res);
    if (left !== null) remaining = Math.max(0, left - DAILY_RESERVE);
    if (reset) resetAt = reset;

    if (res.status === 404 || res.status === 400) return null; // not known, or not a valid code: nothing to show
    if (res.status >= 500) throw new TemporaryError(`UPCitemdb replied ${res.status}`);
    if (!res.ok) throw new Error(`UPCitemdb replied ${res.status}`);
    return fromUpcItemDb(await res.json(), now().toISOString());
  }, retry);
}

/**
 * One request at a time. Throws LookupBusy when it is not the moment to ask (limit reached,
 * asked to wait, or too many are already waiting) so that billing and the other sources go on.
 */
export function askUpcItemDb(code: string, options: UpcOptions = {}): Promise<ProductInfo | null> {
  if (waiting >= QUEUE_MAX) return Promise.reject(new LookupBusy("UPCitemdb is busy", 5000));
  waiting += 1;
  const run = chain.then(() => once(code, options)).finally(() => {
    waiting -= 1;
  });
  chain = run.catch(() => {});
  return run;
}
