// Product details for a barcode BillMaster does not know. Reference information only.
// It is asked only AFTER BillMaster's own database found nothing, and it never changes a price,
// MRP, stock or an existing product.
//
// Order: Open Food Facts first. It says when a product belongs to Open Beauty Facts or Open Products
// Facts, and only that site is asked next. UPCitemdb (optional) is the last fallback. A source that
// is down or busy never stops the others.
import { gtinCheckOk, isBadRead } from "../normalize";
import { combine } from "./combine";
import { askOpenFacts, OPEN_FACTS_SOURCES, resetOpenFactsState, siteForType, type AskOptions } from "./openFacts";
import { LookupBusy } from "./retry";
import { resetLimits } from "./limit";
import { askUpcItemDb, resetUpcItemDbState, upcItemDbCode, upcItemDbEnabled } from "./upcitemdb";
import type { LookupOutcome, ProductInfo } from "./types";

export type { LookupOutcome, ProductInfo, FieldConflict } from "./types";

const FOUND_FOR_MS = 24 * 60 * 60 * 1000;
const MISSING_FOR_MS = 60 * 60 * 1000;
// "Not found" when UPCitemdb could not be asked (its limit, or it was busy): try again sooner.
const MISSING_SHORT_MS = 10 * 60 * 1000;
const cache = new Map<string, { until: number; outcome: Extract<LookupOutcome, { state: "found" | "none" }> }>();
const asking = new Map<string, Promise<LookupOutcome>>();

/** Settings and fakes for the tests. Normal use passes nothing. */
export interface LookupDeps extends AskOptions {
  env?: Record<string, string | undefined>;
}

/** Forgets everything remembered (caches, limits, waiting times). Used by the tests. */
export function resetLookupState() {
  cache.clear();
  asking.clear();
  resetLimits();
  resetOpenFactsState();
  resetUpcItemDbState();
}

type Problem = "busy" | "failed";

/** Open Food Facts, then the one sister site it points to. */
async function askOpenFactsFamily(code: string, deps: LookupDeps): Promise<{ info: ProductInfo | null; problem?: Problem }> {
  try {
    const first = await askOpenFacts(OPEN_FACTS_SOURCES[0], code, deps);
    if (first.kind === "found") return { info: first.info };
    if (first.kind === "other-type") {
      const site = siteForType(first.type);
      if (!site) return { info: null };
      const second = await askOpenFacts(site, code, deps);
      return { info: second.kind === "found" ? second.info : null };
    }
    // "empty" (a record with no name) or "none": no sister site has it either.
    return { info: null };
  } catch (err) {
    return { info: null, problem: err instanceof LookupBusy ? "busy" : "failed" };
  }
}

async function ask(code: string, deps: LookupDeps): Promise<LookupOutcome> {
  const answers: ProductInfo[] = [];
  const open = await askOpenFactsFamily(code, deps);
  if (open.info) answers.push(open.info);

  // The last fallback, only when nothing else knows the barcode.
  const upcCode = !open.info && upcItemDbEnabled(deps.env) ? upcItemDbCode(code) : null;
  let upcAnswered = upcCode === null; // nothing to ask counts as complete
  if (upcCode) {
    try {
      const info = await askUpcItemDb(upcCode, deps);
      upcAnswered = true;
      if (info) answers.push(info);
    } catch (err) {
      // Busy (its limit, asked to wait) or broken: the answer so far stands.
      if (!(err instanceof LookupBusy)) console.warn("UPCitemdb lookup failed:", (err as Error).message);
    }
  }

  const combined = combine(answers);
  if (combined) {
    const outcome = { state: "found" as const, ...combined, fromCache: false };
    cache.set(code, { until: Date.now() + FOUND_FOR_MS, outcome });
    return outcome;
  }

  // A failure is not remembered, so the next scan tries again.
  if (open.problem) return { state: open.problem };

  const outcome = { state: "none" as const, fromCache: false };
  cache.set(code, { until: Date.now() + (upcAnswered ? MISSING_FOR_MS : MISSING_SHORT_MS), outcome });
  return outcome;
}

export async function lookupProduct(rawCode: string, deps: LookupDeps = {}): Promise<LookupOutcome> {
  const code = rawCode.trim();
  // These databases hold EAN and UPC numbers only.
  if (!/^\d{8,14}$/.test(code)) return { state: "none", fromCache: false };
  // Only numbers that can be real barcodes are asked about. A wrong check digit is a misread, and
  // asking would only waste the free requests of the day.
  if (![8, 12, 13, 14].includes(code.length) || isBadRead(code) || (code.length === 14 && !gtinCheckOk(code))) {
    return { state: "none", fromCache: false };
  }

  const hit = cache.get(code);
  if (hit && hit.until > Date.now()) return { ...hit.outcome, fromCache: true };

  // Two scans of the same barcode at once share one lookup.
  let pending = asking.get(code);
  if (!pending) {
    pending = ask(code, deps).finally(() => asking.delete(code));
    asking.set(code, pending);
    if (cache.size > 2000) cache.clear();
  }
  return pending;
}
