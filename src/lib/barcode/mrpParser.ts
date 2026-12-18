// Finds the MRP (Maximum Retail Price) in the text read from a product label, and the pack size.
// It only suggests: the cashier always checks the result, and nothing here saves anything.
// Written as plain TypeScript with no imports, so it can run in the phone browser and in tests.

export interface OcrLine {
  text: string;
  /** 0-100, how sure the reader was about this line */
  confidence: number;
}

export type Certainty = "high" | "medium" | "low";

export interface MrpCandidate {
  value: number;
  /** The label text this came from, for the cashier to check */
  line: string;
  certainty: Certainty;
  score: number;
  why: string;
}

export interface LabelReading {
  candidates: MrpCandidate[];
  /** Two different prices look equally likely: the cashier must choose */
  ambiguous: boolean;
  packSize: string | null;
  /** Every line that was read */
  lines: string[];
}

const KEYWORD = String.raw`(?:M\.?\s?R\.?\s?P\.?|MAXIMUM\s+RETAIL\s+PRICE|MAX\.?\s*RETAIL\s*PRICE|RETAIL\s+PRICE)`;
const CURRENCY = String.raw`(?:₹|RS\.?|R\.?S\.?|INR|RE\.?)`;
// Readers often take the rupee sign (₹) for one of these. They only count right after "MRP", where a price is expected.
const MISREAD_RUPEE = String.raw`(?:[¥$€£?~]|(?<![A-Za-z])[TtZz](?![A-Za-z]))`;
// 1,299.00   120   120.50   120 .00
const NUMBER = String.raw`(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\s?\.\s?\d{1,2})?`;
const TAX_WORDS = String.raw`(?:\(\s*)?(?:incl(?:usive|\.)?|inc\.?)\s*(?:of\s*)?(?:all\s*)?taxes?(?:\s*\))?`;

/** Letters the reader often mistakes for digits, but only inside a price that has a real digit. */
function fixDigits(token: string): string {
  if (!/\d/.test(token)) return token;
  return token.replace(/[Oo]/g, "0").replace(/[lI|]/g, "1").replace(/S/g, "5");
}

/** "Rs. 1O5.OO" -> "Rs. 105.00". Only a stand-alone token that already has a real digit is changed, never a word. */
function fixLine(text: string): string {
  return text.replace(/(?<![A-Za-z])[0-9OoIl|S][0-9OoIl|S,.]*(?![A-Za-z])/g, token => fixDigits(token));
}

/** Replaces dates, batch numbers, licence numbers and phone numbers with spaces, so their digits are never read as a price. */
function maskNoise(text: string): string {
  const blank = (m: string) => " ".repeat(m.length);
  return text
    // 12/08/2026, 12-08-26, 12.08.2026 (spaces are allowed around / and -, never around a dot: "80.00 . 08" is a price)
    .replace(/\b\d{1,2}(?:\s*[\/\-]\s*|\.)\d{1,2}(?:\s*[\/\-]\s*|\.)\d{2,4}\b/g, blank)
    .replace(/\b\d{1,2}\s*[\/\-]\s*\d{2,4}\b/g, blank) // 08/26, 07/2027
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s.\-\/]*\d{2,4}\b/gi, blank) // AUG 2026
    .replace(/\b(?:b\.?\s*no\.?|batch(?:\s*no\.?)?|lot(?:\s*no\.?)?)\s*[:.\-]?\s*[A-Z0-9\-\/]+/gi, blank) // Batch B2345
    .replace(/\b(?:lic(?:ense|ence)?\.?\s*no\.?|fssai|cin|gstin|customer\s*care|toll\s*free|phone|ph|tel|pin(?:\s*code)?)\b.*$/gi, blank); // numbers after these
}

function toValue(raw: string): number | null {
  const cleaned = fixDigits(raw).replace(/,/g, "").replace(/\s/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  // A price is more than 50 paise and under ten lakh.
  return value >= 0.5 && value < 1_000_000 ? value : null;
}

/** A number that is really a weight, a percentage or a price per unit. */
function isNotAPrice(textAfter: string): boolean {
  return /^\s*(%|per\b|\/\s*(?:ml|g|gm|kg|l|ltr|unit|piece|pc)\b|(?:kg|gm|g|mg|ml|ltr|litre|liter|l|pcs|pc|nos)\b)/i.test(textAfter);
}

function certaintyOf(score: number): Certainty {
  return score >= 80 ? "high" : score >= 55 ? "medium" : "low";
}

export function readLabel(input: OcrLine[]): LabelReading {
  const lines = input.map(l => ({ text: l.text.replace(/\s+/g, " ").trim(), confidence: l.confidence })).filter(l => l.text);
  const found = new Map<number, MrpCandidate>();

  const add = (value: number, line: string, base: number, why: string, confidence: number, taxWords: boolean) => {
    // A line the reader was unsure about counts for less.
    let score = base + (taxWords ? 3 : 0) - (confidence < 50 ? 20 : confidence < 70 ? 10 : 0);
    score = Math.max(0, Math.min(100, score));
    const old = found.get(value);
    if (!old || old.score < score) found.set(value, { value, line, certainty: certaintyOf(score), score, why });
  };

  lines.forEach((line, i) => {
    const text = line.text; // shown to the cashier as read
    const masked = maskNoise(fixLine(text));
    const taxWords = new RegExp(TAX_WORDS, "i").test(masked);
    const keyword = new RegExp(KEYWORD, "gi");
    let hit: RegExpExecArray | null;
    let numberAfterKeyword = false;

    // 1. A number right after "MRP", "M.R.P.", "Maximum Retail Price"
    while ((hit = keyword.exec(masked))) {
      const after = masked
        .slice(hit.index + hit[0].length)
        .replace(new RegExp(TAX_WORDS, "i"), " ")
        .replace(new RegExp(TAX_WORDS, "i"), " ");
      const m = new RegExp(String.raw`^[\s:.\-–—=)]*(${CURRENCY}|${MISREAD_RUPEE})?[\s.:]*(${NUMBER})([\s]*\/?\s*-)?`, "i").exec(after);
      if (!m) continue;
      const rest = after.slice(m[0].length);
      if (isNotAPrice(rest)) continue;
      const value = toValue(m[2]);
      if (value === null) continue;
      numberAfterKeyword = true;
      const hasCurrency = !!m[1] || !!m[3];
      const hasDecimal = /\./.test(m[2]);
      if (hasCurrency) add(value, text, 92, "next to MRP and a rupee sign", line.confidence, taxWords);
      else if (hasDecimal) add(value, text, 85, "next to MRP, with paise", line.confidence, taxWords);
      else add(value, text, 72, "next to MRP, no rupee sign", line.confidence, taxWords);
    }

    // 2. "MRP" alone on a line: the price is on the next line
    if (!numberAfterKeyword && new RegExp(KEYWORD, "i").test(masked) && lines[i + 1]) {
      const next = maskNoise(fixLine(lines[i + 1].text));
      const m = new RegExp(String.raw`^\s*(${CURRENCY}|${MISREAD_RUPEE})?[\s.:]*(${NUMBER})([\s]*\/?\s*-)?`, "i").exec(next);
      if (m && !isNotAPrice(next.slice(m[0].length))) {
        const value = toValue(m[2]);
        if (value !== null) {
          const confidence = Math.min(line.confidence, lines[i + 1].confidence);
          add(value, `${text} / ${lines[i + 1].text}`, m[1] || m[3] ? 62 : 55, "on the line after MRP", confidence, taxWords);
        }
      }
    }

    // 3. A rupee sign and a number, with no "MRP" word near it (weak evidence)
    const money = new RegExp(String.raw`(${CURRENCY}|[¥?~])\s*[.:]?\s*(${NUMBER})([\s]*\/?\s*-)?`, "gi");
    let m: RegExpExecArray | null;
    while ((m = money.exec(masked))) {
      if (isNotAPrice(masked.slice(m.index + m[0].length))) continue;
      const value = toValue(m[2]);
      if (value !== null) add(value, text, 40, "a rupee amount with no MRP word", line.confidence, false);
    }
  });

  const candidates = [...found.values()].sort((a, b) => b.score - a.score).slice(0, 4);
  const [first, second] = candidates;
  const ambiguous = !!first && !!second && first.value !== second.value && second.score >= 55 && first.score - second.score < 10;

  return { candidates, ambiguous, packSize: findPackSize(lines.map(l => l.text)), lines: lines.map(l => l.text) };
}

const UNITS: Record<string, string> = { kg: "kg", g: "g", gm: "g", gms: "g", mg: "mg", ml: "ml", l: "l", ltr: "l", litre: "l", liter: "l", pcs: "pcs", pc: "pcs", nos: "pcs" };

/** "Net Wt 250 g", "Net Qty: 500gm", "Net Volume 180ml" -> "250 g", "500 g", "180 ml". Only lines that say "net". */
export function findPackSize(lines: string[]): string | null {
  // "ml" is often read as "mi" or "m1"
  const net = /\bnet\b[^0-9]{0,24}?(\d+(?:\.\d+)?)\s*(kg|gms?|g|mg|ml|mi|m1|ltr|litre|liter|l|pcs|pc|nos)\b/i;
  for (const line of lines) {
    const m = net.exec(line);
    if (m) {
      const unit = m[2].toLowerCase();
      return `${Number(m[1])} ${unit === "mi" || unit === "m1" ? "ml" : UNITS[unit] ?? unit}`;
    }
  }
  return null;
}
