// Turns a source's answer into our own plain shape. Nothing is invented: a missing value stays "".
// No price of any kind is read here: price and MRP never come from an outside database.
import type { ProductInfo } from "./types";

const clean = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** An answer from the internet is never trusted to have the shape we hope for. */
export const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** Records which source gave the name, brand and size. */
function fieldSources(source: string, info: { brand: string; quantity: string }): ProductInfo["fieldSources"] {
  return { name: source, ...(info.brand && { brand: source }), ...(info.quantity && { quantity: source }) };
}

/** Open Food Facts API v3 answer (also used by Open Beauty Facts and Open Products Facts). */
export function fromOpenFactsV3(answer: unknown, source: string, retrievedAt: string): ProductInfo | null {
  const body = asRecord(answer);
  if (body.status !== "success" || !body.product) return null;
  const p = asRecord(body.product);
  const name = clean(p.product_name_en || p.product_name, 120);
  if (!name) return null;

  const categories = clean(p.categories, 200).split(",").map(c => c.trim()).filter(Boolean);
  const image = String(p.image_front_small_url || "");
  const brand = clean(String(p.brands || "").split(",")[0], 60);
  const quantity = clean(p.quantity, 30);
  return {
    name,
    brand,
    quantity,
    // The last category in the list is the most specific one.
    category: categories.length ? categories[categories.length - 1].slice(0, 60) : "",
    description: clean(p.generic_name, 160),
    imageUrl: image.startsWith("https://") ? image : "",
    manufacturer: clean(p.brand_owner, 80),
    source,
    retrievedAt,
    fieldSources: fieldSources(source, { brand, quantity }),
  };
}

/**
 * UPCitemdb answer. Only the name, brand and size are used.
 * Its offers and prices (US shops, dollars), its lowest/highest prices and its pictures (owned by
 * the shops) are deliberately ignored.
 */
export function fromUpcItemDb(answer: unknown, retrievedAt: string): ProductInfo | null {
  const items = asRecord(answer).items;
  const item = Array.isArray(items) ? asRecord(items[0]) : null;
  if (!item) return null;
  const name = clean(item.title, 120);
  if (!name) return null;
  const brand = clean(item.brand, 60);
  const quantity = clean(item.size, 30);
  return {
    name,
    brand,
    quantity,
    category: "",
    description: "",
    imageUrl: "",
    manufacturer: "",
    source: "UPCitemdb",
    retrievedAt,
    fieldSources: fieldSources("UPCitemdb", { brand, quantity }),
  };
}
