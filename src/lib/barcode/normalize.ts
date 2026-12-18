// One reading of a barcode, used by both the billing screen and the server.
// Codes are always text, so leading zeros are never lost.

export type BarcodeType = "EAN13" | "EAN8" | "UPC-A" | "UPC-E" | "Code128" | "Code39" | "QR";

export const BARCODE_TYPES: BarcodeType[] = ["EAN13", "EAN8", "UPC-A", "UPC-E", "Code128", "Code39", "QR"];

/** Scanners may send control characters around the code. */
export function cleanCode(raw: string | null | undefined): string {
  return (raw || "").replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 500);
}

/** The last digit of an EAN or UPC number is calculated from the others. */
export function gtinCheckOk(digits: string): boolean {
  let sum = 0;
  for (let i = digits.length - 2, weight = 3; i >= 0; i--, weight = 4 - weight) {
    sum += Number(digits[i]) * weight;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/** UPC-E (8 digits) is a short way of writing a UPC-A (12 digits) number. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const system = code[0];
  const x = code.slice(1, 7);
  const check = code[7];
  const last = x[5];
  if (last <= "2") return system + x.slice(0, 2) + last + "0000" + x.slice(2, 5) + check;
  if (last === "3") return system + x.slice(0, 3) + "00000" + x.slice(3, 5) + check;
  if (last === "4") return system + x.slice(0, 4) + "00000" + x[4] + check;
  return system + x.slice(0, 5) + "0000" + last + check;
}

export function compressUpcA(code: string): string | null {
  if (!/^[01]\d{11}$/.test(code)) return null;
  const m = code.slice(1, 6);
  const item = code.slice(6, 11);
  let x: string | null = null;
  if (m[2] <= "2" && m.slice(3) === "00" && item.startsWith("00")) x = m.slice(0, 2) + item.slice(2) + m[2];
  else if (m.slice(3) === "00" && item.startsWith("000")) x = m.slice(0, 3) + item.slice(3) + "3";
  else if (m[4] === "0" && item.startsWith("0000")) x = m.slice(0, 4) + item[4] + "4";
  else if (item.startsWith("0000") && item[4] >= "5") x = m + item[4];
  return x ? code[0] + x + code[11] : null;
}

/** Every way the same number can arrive: UPC-A, its 13-digit form, and UPC-E. */
export function codeVariants(raw: string): string[] {
  const code = cleanCode(raw);
  if (!code) return [];
  const found = new Set([code]);
  let upcA: string | null = null;
  if (/^\d{12}$/.test(code)) upcA = code;
  else if (/^0\d{12}$/.test(code)) upcA = code.slice(1);
  else {
    const expanded = expandUpcE(code);
    if (expanded && gtinCheckOk(expanded)) upcA = expanded;
  }
  if (upcA) {
    found.add(upcA);
    found.add("0" + upcA);
    const short = compressUpcA(upcA);
    if (short) found.add(short);
  }
  return [...found];
}

export function detectType(raw: string): BarcodeType {
  const code = cleanCode(raw);
  if (/^\d{13}$/.test(code)) return "EAN13";
  if (/^\d{12}$/.test(code)) return "UPC-A";
  if (/^\d{8}$/.test(code)) {
    const expanded = expandUpcE(code);
    return !gtinCheckOk(code) && expanded && gtinCheckOk(expanded) ? "UPC-E" : "EAN8";
  }
  if (code.length > 48 || code.startsWith("{") || /^https?:/i.test(code)) return "QR";
  return "Code128";
}

/**
 * A number of EAN/UPC length whose check digit is wrong was most likely misread.
 * Only use this for a code that is not registered: some shops register their own numbers.
 */
export function isBadRead(raw: string): boolean {
  const code = cleanCode(raw);
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  if (gtinCheckOk(code)) return false;
  const expanded = code.length === 8 ? expandUpcE(code) : null;
  return !(expanded && gtinCheckOk(expanded));
}

/** QR codes made by BillMaster hold the product's barcode and SKU. */
export function qrParts(raw: string): { barcode?: string; sku?: string } {
  const code = cleanCode(raw);
  if (!code.startsWith("{")) return {};
  try {
    const data = JSON.parse(code);
    return {
      barcode: typeof data.barcode === "string" ? data.barcode : undefined,
      sku: typeof data.sku === "string" ? data.sku : undefined,
    };
  } catch {
    return {};
  }
}

export interface ScannableProduct {
  sku?: string | null;
  barcode?: string | null;
  manufacturerBarcode?: string | null;
  internalBarcode?: string | null;
  barcodes?: { code: string; packSize: number }[];
  status?: string;
}

/** Same search order as the server: extra barcodes, barcode fields, SKU, BillMaster QR. */
export function matchProduct<T extends ScannableProduct>(
  products: T[],
  raw: string
): { product: T; packSize: number } | null {
  const wanted = new Set(codeVariants(raw).map(c => c.toUpperCase()));
  if (wanted.size === 0) return null;
  const is = (value?: string | null) => !!value && wanted.has(value.trim().toUpperCase());

  for (const product of products) {
    const extra = product.barcodes?.find(b => is(b.code));
    if (extra) return { product, packSize: extra.packSize || 1 };
  }
  const byField = products.find(p => is(p.barcode) || is(p.manufacturerBarcode) || is(p.internalBarcode));
  if (byField) return { product: byField, packSize: 1 };
  const bySku = products.find(p => is(p.sku));
  if (bySku) return { product: bySku, packSize: 1 };

  const qr = qrParts(raw);
  const inner = qr.barcode || qr.sku;
  return inner && inner !== cleanCode(raw) ? matchProduct(products, inner) : null;
}
