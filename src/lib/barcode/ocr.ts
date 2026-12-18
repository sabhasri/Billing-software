// Reads text from a picture inside the browser (Tesseract.js). The picture never leaves this device,
// and every file it needs is served by BillMaster itself (public/tesseract/), not by the internet.
import type { OcrLine } from "./mrpParser";

type Progress = (status: string, fraction: number) => void;

let worker: Promise<import("tesseract.js").Worker> | null = null;
let listener: Progress | null = null;

async function start() {
  const { createWorker } = await import("tesseract.js");
  const created = await createWorker("eng", 1 /* LSTM only */, {
    workerPath: "/tesseract/worker.min.js",
    corePath: "/tesseract/core",
    langPath: "/tesseract/lang",
    workerBlobURL: false,
    logger: m => listener?.(m.status, m.progress),
  });
  // 11 = find text wherever it is on the label (sparse text), as labels are not like a page of a book.
  await created.setParameters({ tessedit_pageseg_mode: "11" as never, user_defined_dpi: "300", preserve_interword_spaces: "1" });
  return created;
}

/** The first call loads the reader (about 6 MB, then it is remembered by the browser). */
export function loadReader(onProgress?: Progress) {
  listener = onProgress ?? null;
  worker ??= start().catch(err => {
    worker = null;
    throw err;
  });
  return worker;
}

export async function stopReader() {
  const current = worker;
  worker = null;
  listener = null;
  if (current) await (await current).terminate().catch(() => {});
}

/** Makes a picture easier to read: cut out the part we want, enlarge it, grey, and stretch the contrast. */
export function prepare(
  source: CanvasImageSource & { videoWidth?: number; videoHeight?: number; width?: number; height?: number },
  crop?: { x: number; y: number; w: number; h: number }
): HTMLCanvasElement {
  const sw = (source.videoWidth ?? source.width) as number;
  const sh = (source.videoHeight ?? source.height) as number;
  const c = crop ?? { x: 0, y: 0, w: sw, h: sh };
  // Small print reads best when it is about 1600 pixels wide.
  const scale = Math.min(2.5, Math.max(1, 1600 / c.w));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(c.w * scale);
  canvas.height = Math.round(c.h * scale);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(source, c.x, c.y, c.w, c.h, 0, 0, canvas.width, canvas.height);

  const image = g.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const grey = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
    d[i] = d[i + 1] = d[i + 2] = grey;
    histogram[grey]++;
  }
  // Spread the darkest 1% and the lightest 1% over the full range.
  const total = canvas.width * canvas.height;
  let low = 0, high = 255, seen = 0;
  for (; low < 255 && seen + histogram[low] < total * 0.01; low++) seen += histogram[low];
  seen = 0;
  for (; high > 0 && seen + histogram[high] < total * 0.01; high--) seen += histogram[high];
  const range = Math.max(1, high - low);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - low) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

/** Reads the text of a picture, line by line, with how sure the reader is about each line. */
export async function readText(canvas: HTMLCanvasElement, onProgress?: Progress): Promise<OcrLine[]> {
  const reader = await loadReader(onProgress);
  listener = onProgress ?? null;
  const { data } = await reader.recognize(canvas, {}, { text: true, blocks: true });

  const lines: OcrLine[] = [];
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) lines.push({ text: line.text, confidence: line.confidence });
    }
  }
  // If the reader gave only plain text, use its lines.
  if (lines.length === 0 && data.text) {
    for (const text of data.text.split(/\n+/)) lines.push({ text, confidence: data.confidence ?? 0 });
  }
  return lines;
}
