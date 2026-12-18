// What an outside product database can tell us about a barcode. Reference only: price, MRP, GST and
// stock are never taken from here.

export interface ProductInfo {
  name: string;
  brand: string;
  quantity: string; // pack size, e.g. "180 ml"
  category: string;
  description: string;
  imageUrl: string;
  manufacturer: string;
  source: string; // the main source, e.g. "Open Food Facts"
  retrievedAt: string; // ISO date and time of the lookup
  /** Which source gave the name, the brand and the pack size. A value that is empty has no source. */
  fieldSources: { name: string; brand?: string; quantity?: string };
}

/** Two sources gave different values for the same field. Both are shown, neither is silently chosen. */
export interface FieldConflict {
  field: "brand" | "quantity";
  values: { source: string; value: string }[];
}

export type LookupOutcome =
  /** `alternatives` are other sources that gave a different name: shown to the cashier, never merged. */
  | {
      state: "found";
      info: ProductInfo;
      alternatives: { source: string; name: string; brand?: string; quantity?: string }[];
      conflicts: FieldConflict[];
      sources: string[];
      fromCache: boolean;
    }
  /** Every source answered and none knows this barcode. */
  | { state: "none"; fromCache: boolean }
  /** Our own limit was reached, or a source said "too many requests". */
  | { state: "busy" }
  /** No source could be reached in time. */
  | { state: "failed" };
