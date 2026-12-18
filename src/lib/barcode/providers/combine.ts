// Several sources may know the same barcode. Their answers are combined carefully:
// the first source (in order of trust) is the main answer, other sources fill its gaps only when
// they give the SAME name, a different name is shown as an alternative, never merged, and a
// different brand or size from a source that agrees on the name is shown as a conflict.
import type { FieldConflict, ProductInfo } from "./types";

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => squash(a) === squash(b);
// "100g" and "100 g" are the same size.
const sameValue = (a: string, b: string) => squash(a).replace(/\s/g, "") === squash(b).replace(/\s/g, "");

export function combine(answers: ProductInfo[]) {
  if (answers.length === 0) return null;
  const [main, ...others] = answers;
  const info: ProductInfo = { ...main, fieldSources: { ...main.fieldSources } };
  const sources = [main.source];
  const alternatives: { source: string; name: string; brand?: string; quantity?: string }[] = [];
  const agreeing: ProductInfo[] = [main];

  for (const other of others) {
    if (!same(other.name, main.name)) {
      alternatives.push({
        source: other.source,
        name: other.name,
        ...(other.brand && { brand: other.brand }),
        ...(other.quantity && { quantity: other.quantity }),
      });
      continue;
    }
    sources.push(other.source);
    agreeing.push(other);
    for (const key of ["brand", "quantity", "category", "description", "imageUrl", "manufacturer"] as const) {
      if (!info[key] && other[key]) {
        info[key] = other[key];
        if (key === "brand" || key === "quantity") info.fieldSources[key] = other.source;
      }
    }
  }

  // Never silently pick one: the main source's value is shown, with the disagreement beside it.
  const conflicts: FieldConflict[] = [];
  for (const field of ["brand", "quantity"] as const) {
    const values = agreeing.filter(a => a[field]).map(a => ({ source: a.source, value: a[field] }));
    if (values.some(v => !sameValue(v.value, values[0].value))) conflicts.push({ field, values });
  }
  return { info, alternatives, conflicts, sources };
}
