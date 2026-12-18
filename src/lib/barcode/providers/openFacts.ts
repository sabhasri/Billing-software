// Open Food Facts and its sister projects (same free API, same data licence ODbL; images CC BY-SA).
// API version 3, the one their documentation recommends. Reading needs no key, only a custom
// User-Agent that names the application and a contact address.
// Documented limit: 15 product reads per minute per IP address.
//
// The three sites share one database. Open Food Facts itself says which site holds a product
// ("found with a different product type: beauty"), so only that one site is asked next, and a plain
// "not found" means none of them has it.
import { allowCall } from "./limit";
import { asRecord, fromOpenFactsV3 } from "./normalize";
import { LookupBusy, TemporaryError, parseRetryAfter, withRetry, type RetryOptions } from "./retry";
import type { ProductInfo } from "./types";

export { LookupBusy } from "./retry";

export const OPEN_FACTS_SOURCES = [
  { name: "Open Food Facts", host: "world.openfoodfacts.org" },
  { name: "Open Beauty Facts", host: "world.openbeautyfacts.org" },
  { name: "Open Products Facts", host: "world.openproductsfacts.org" },
] as const;

export type OpenFactsSource = (typeof OPEN_FACTS_SOURCES)[number];

/** The site that holds a product of this type, or null when we do not use that site. */
export function siteForType(type: string): OpenFactsSource | null {
  if (type === "beauty") return OPEN_FACTS_SOURCES[1];
  if (type === "product") return OPEN_FACTS_SOURCES[2];
  return null; // "food" is the first site itself; pet food is not used
}

const FIELDS = "code,product_name,product_name_en,brands,quantity,categories,generic_name,image_front_small_url,brand_owner";
const DEFAULT_COOL_DOWN_MS = 60 * 1000;
// Below the documented 15 per minute, so a busy counter never gets the shop blocked.
const MAX_PER_MINUTE = 10; // each site
const MAX_PER_MINUTE_ALL = 12; // the three sites together (the limit is per IP address)

/**
 * "BillMaster/1.0 (contact address)", as Open Food Facts asks. The address is the shop's own and comes
 * from the OFF_CONTACT_EMAIL setting. When it is missing or not an address, no address is sent.
 */
export function userAgent(env: Record<string, string | undefined> = process.env): string {
  const email = String(env.OFF_CONTACT_EMAIL ?? "").trim();
  return /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+$/.test(email) ? `BillMaster/1.0 (${email})` : "BillMaster/1.0";
}

// After "too many requests" a site is left alone until it is ready again.
const coolUntil = new Map<string, number>();

export function resetOpenFactsState() {
  coolUntil.clear();
}

export interface AskOptions extends RetryOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
  env?: Record<string, string | undefined>;
}

export type OpenFactsAnswer =
  | { kind: "found"; info: ProductInfo }
  /** The database has this barcode but nobody has entered a name for it. */
  | { kind: "empty" }
  /** The barcode belongs to another of the three sites (type: "beauty", "product", "food" ...). */
  | { kind: "other-type"; type: string }
  /** Not in the database. */
  | { kind: "none" };

/** Throws LookupBusy when the source is busy, or an Error when it cannot be reached. */
export async function askOpenFacts(
  source: OpenFactsSource,
  code: string,
  { fetchImpl = fetch, timeoutMs = 4000, now = () => new Date(), env = process.env, ...retry }: AskOptions = {}
): Promise<OpenFactsAnswer> {
  const waitUntil = coolUntil.get(source.host) ?? 0;
  if (Date.now() < waitUntil) throw new LookupBusy(`${source.name} asked us to wait`, waitUntil - Date.now());

  return withRetry(async () => {
    // Every real request counts, including a second try.
    if (!allowCall("open-facts:all", MAX_PER_MINUTE_ALL, 60 * 1000) || !allowCall(`open-facts:${source.host}`, MAX_PER_MINUTE, 60 * 1000)) {
      throw new LookupBusy("our limit", 5000);
    }
    const res = await fetchImpl(`https://${source.host}/api/v3/product/${encodeURIComponent(code)}?fields=${FIELDS}`, {
      headers: { "User-Agent": userAgent(env), Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });

    if (res.status === 429 || res.status === 503) {
      const wait = parseRetryAfter(res.headers?.get?.("retry-after")) ?? DEFAULT_COOL_DOWN_MS;
      coolUntil.set(source.host, Date.now() + wait);
      throw new LookupBusy(`${source.name} is busy`, wait);
    }
    // v3 answers 404 when it does not have the barcode, or has it under another product type.
    if (res.status === 404) {
      const errors = asRecord(await res.json().catch(() => null)).errors;
      const other = Array.isArray(errors)
        ? errors.find(e => asRecord(asRecord(e).message).id === "product_found_with_a_different_product_type")
        : null;
      return other ? { kind: "other-type", type: String(asRecord(asRecord(other).field).value ?? "") } : { kind: "none" };
    }
    if (res.status >= 500) throw new TemporaryError(`${source.name} replied ${res.status}`);
    if (!res.ok) throw new Error(`${source.name} replied ${res.status}`);

    const body = asRecord(await res.json());
    const info = fromOpenFactsV3(body, source.name, now().toISOString());
    if (info) return { kind: "found", info };
    return body.status === "success" && body.product ? { kind: "empty" } : { kind: "none" };
  }, retry);
}
