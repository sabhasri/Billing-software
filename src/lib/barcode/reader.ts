// Reads barcodes from a camera picture.
// Uses the browser's own reader when it has one that understands the shop formats (fast, and it
// differs from phone to phone only in what it is able to do, never in how BillMaster treats the
// result). Otherwise it uses the ZXing decoder that BillMaster serves itself. No phone model is
// looked at: only what the browser reports.
import { cleanCode, gtinCheckOk } from "./normalize";

export type ReadMode = "quick" | "deep";

export interface Reading {
  text: string;
  /** Lower-case letters and digits only: ean13, ean8, upca, upce, code128, code39, itf, codabar, qrcode */
  format: string;
}

export interface Reader {
  readonly kind: "built-in" | "standard";
  /** The standard reader needs the picture on a canvas. The built-in one can look at the video directly. */
  readonly wantsCanvas: boolean;
  /** `dark`: the scene is dim, so the standard reader stretches the picture's contrast first. */
  read(source: HTMLVideoElement | HTMLCanvasElement, mode: ReadMode, dark?: boolean): Promise<Reading[]>;
}

/** Average brightness (0 to 255) of a picture, from every 16th pixel. */
export function averageBrightness(data: Uint8ClampedArray): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 64) {
    sum += (data[i] * 77 + data[i + 1] * 151 + data[i + 2] * 28) >> 8;
    count++;
  }
  return count ? sum / count : 0;
}

/**
 * Stretches a dim picture so the darkest part is black and the lightest white. Returns a new picture,
 * or the same one when it already has enough contrast.
 */
export function stretchContrast<T extends { data: Uint8ClampedArray; width: number; height: number }>(picture: T): T {
  const d = picture.data;
  const histogram = new Uint32Array(256);
  let sampled = 0;
  for (let i = 0; i < d.length; i += 16) {
    histogram[(d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8]++;
    sampled++;
  }
  const edge = sampled * 0.02;
  let low = 0;
  let high = 255;
  let seen = 0;
  for (let v = 0; v < 256; v++) {
    seen += histogram[v];
    if (seen >= edge) { low = v; break; }
  }
  seen = 0;
  for (let v = 255; v >= 0; v--) {
    seen += histogram[v];
    if (seen >= edge) { high = v; break; }
  }
  if (high - low < 20 || high - low > 170) return picture;
  const k = 255 / (high - low);
  const out = new Uint8ClampedArray(d.length);
  for (let i = 0; i < d.length; i += 4) {
    out[i] = (d[i] - low) * k;
    out[i + 1] = (d[i + 1] - low) * k;
    out[i + 2] = (d[i + 2] - low) * k;
    out[i + 3] = 255;
  }
  return { ...picture, data: out };
}

// Formats a shop needs. QR is kept because BillMaster's own labels use it.
const WANTED = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "codabar", "qr_code"];
// A built-in reader must know at least these, or the standard reader is used instead.
const REQUIRED = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"];

const ZXING_FORMATS = ["EAN-13", "EAN-8", "UPC-A", "UPC-E", "Code128", "Code39", "ITF", "Codabar", "QRCode"] as const;

const simple = (format: string) => format.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Settings for the standard reader. "quick" is cheap and runs most of the time; "deep" is thorough. */
export function zxingOptions(mode: ReadMode) {
  return {
    formats: [...ZXING_FORMATS],
    tryHarder: mode === "deep",
    tryRotate: mode === "deep",
    tryInvert: false,
    tryDownscale: true,
    maxNumberOfSymbols: 4,
    binarizer: "LocalAverage" as const,
  };
}

/** Keeps only what BillMaster uses from a decoder result. */
export function toReadings(results: { text?: string; format?: string; isValid?: boolean }[]): Reading[] {
  const out: Reading[] = [];
  for (const r of results) {
    if (r.isValid === false || !r.text) continue;
    out.push({ text: r.text, format: simple(r.format ?? "") });
  }
  return out;
}

/** Formats without a check digit that can be read by mistake from a part of another barcode. */
export const needsSecondLook = (format: string) => format === "code39" || format === "itf" || format === "codabar";

/** Cheap sanity check of a reading before it reaches billing. Never changes the text (zeros are kept). */
export function isPlausible(reading: Reading): boolean {
  const code = cleanCode(reading.text);
  if (!code) return false;
  if (reading.format === "itf") {
    // Digits in pairs. A 14-digit one is a carton code (GTIN-14) and has a check digit.
    if (!/^\d{6,18}$/.test(code) || code.length % 2 !== 0) return false;
    return code.length !== 14 || gtinCheckOk(code);
  }
  return true;
}

let loading: Promise<Reader> | null = null;

/** Starts loading the reader. Safe to call many times. Call it early: it does not need the camera. */
export function loadReader(): Promise<Reader> {
  loading ??= create().catch(err => {
    loading = null; // so the next try starts again
    throw err;
  });
  return loading;
}

async function createStandard(): Promise<Reader> {
  const { readBarcodes, prepareZXingModule } = await import("zxing-wasm/reader");
  // The decoder file comes from BillMaster itself, not from the internet.
  await prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/zxing/zxing_reader.wasm" : prefix + path) },
    fireImmediately: true,
  });
  return {
    kind: "standard",
    wantsCanvas: true,
    async read(source, mode, dark) {
      if (typeof HTMLCanvasElement === "undefined" || !(source instanceof HTMLCanvasElement)) return [];
      const canvas = source;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context || !canvas.width || !canvas.height) return [];
      let picture = context.getImageData(0, 0, canvas.width, canvas.height);
      // Costly, so only in the thorough pass and only when the scene is dim.
      if (dark && mode === "deep") picture = stretchContrast(picture);
      return toReadings(await readBarcodes(picture, zxingOptions(mode)));
    },
  };
}

async function create(): Promise<Reader> {
  const Native = typeof globalThis !== "undefined" ? (globalThis as any).BarcodeDetector : undefined;
  if (Native) {
    try {
      const supported: string[] = await Native.getSupportedFormats();
      if (REQUIRED.every(f => supported.includes(f))) {
        const detector = new Native({ formats: WANTED.filter(f => supported.includes(f)) });
        let standard: Promise<Reader> | null = null;
        const reader: { -readonly [K in keyof Reader]: Reader[K] } = {
          kind: "built-in",
          wantsCanvas: false,
          async read(source, mode, dark) {
            if (standard) return (await standard).read(source, mode, dark);
            try {
              const found = await detector.detect(source);
              return toReadings(found.map((f: any) => ({ text: f.rawValue, format: f.format })));
            } catch (err) {
              // The built-in reader stopped working: carry on with the standard one.
              console.warn("Built-in barcode reader failed, using the standard reader:", err);
              standard = createStandard();
              reader.kind = "standard";
              reader.wantsCanvas = true;
              return [];
            }
          },
        };
        return reader;
      }
    } catch {
      // Not usable: the standard reader is used.
    }
  }
  return createStandard();
}
