// Credit lines for the outside databases. Open Food Facts and its sister projects ask for the
// licence to be named and for a link to them or to the product page.
// Safe to import from the browser: plain data, no secrets.

export interface Attribution {
  name: string;
  /** Home page of the source. */
  url: string;
  /** The licence of the information. */
  licence: string;
  licenceUrl: string;
  /** The licence of the pictures (only the Open Facts projects share pictures). */
  imageLicence?: string;
  imageLicenceUrl?: string;
  /** The page of one product, when the source has such a page. */
  productPage?: (code: string) => string;
}

const ODBL = { licence: "Open Database Licence (ODbL)", licenceUrl: "https://opendatacommons.org/licenses/odbl/1-0/" };
const CC_BY_SA = { imageLicence: "CC BY-SA", imageLicenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/" };

export const ATTRIBUTION: Record<string, Attribution> = {
  "Open Food Facts": {
    name: "Open Food Facts",
    url: "https://world.openfoodfacts.org",
    ...ODBL,
    ...CC_BY_SA,
    productPage: code => `https://world.openfoodfacts.org/product/${encodeURIComponent(code)}`,
  },
  "Open Beauty Facts": {
    name: "Open Beauty Facts",
    url: "https://world.openbeautyfacts.org",
    ...ODBL,
    ...CC_BY_SA,
    productPage: code => `https://world.openbeautyfacts.org/product/${encodeURIComponent(code)}`,
  },
  "Open Products Facts": {
    name: "Open Products Facts",
    url: "https://world.openproductsfacts.org",
    ...ODBL,
    ...CC_BY_SA,
    productPage: code => `https://world.openproductsfacts.org/product/${encodeURIComponent(code)}`,
  },
  // Only the name, brand and size are used. Its prices and pictures are never used.
  UPCitemdb: {
    name: "UPCitemdb",
    url: "https://www.upcitemdb.com",
    licence: "free lookup service, name, brand and size only",
    licenceUrl: "https://www.upcitemdb.com",
  },
};

export function attributionFor(source: string): Attribution | null {
  return ATTRIBUTION[source] ?? null;
}
