// Field-by-field comparison of two independent reads. Any difference flags `reads_disagree` on that field.
// Formatting that cannot change a value is not a difference: "1,200.00" and "1200.00" are the same amount.
import { parseMoneyToCents } from "@agency/core";
import { fields, type Field, type ReadValues, type Value } from "./values.ts";

/** Blank, or the SSA's "NONE" in a money box. */
export function isBlank(kind: Field["kind"], v: Value): boolean {
  if (v == null) return true;
  if (typeof v === "boolean") return false;
  const t = v.trim();
  return t === "" || (kind === "money" && /^none$/i.test(t));
}

export function normalizeText(v: string): string {
  return v.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim().replace(/\s+/g, " ")).filter((l) => l !== "").join("\n");
}

function centsOrNull(v: string): number | null {
  try {
    return parseMoneyToCents(v);
  } catch {
    return null;
  }
}

/** Do two readings of one field say the same thing? */
export function sameValue(kind: Field["kind"], a: Value, b: Value): boolean {
  if (kind === "checkbox" || kind === "corrected") return Boolean(a) === Boolean(b);
  const blankA = isBlank(kind, a);
  const blankB = isBlank(kind, b);
  if (blankA || blankB) return blankA === blankB;
  if (typeof a !== "string" || typeof b !== "string") return a === b;
  switch (kind) {
    case "money": {
      const ca = centsOrNull(a);
      const cb = centsOrNull(b);
      if (ca != null && cb != null) return ca === cb;
      return normalizeText(a) === normalizeText(b);
    }
    case "tin":
      return a.replace(/[\s-]/g, "").toUpperCase() === b.replace(/[\s-]/g, "").toUpperCase();
    case "state":
    case "code":
      return a.trim().toUpperCase() === b.trim().toUpperCase();
    case "count":
      return a.replace(/[\s,]/g, "") === b.replace(/[\s,]/g, "");
    default:
      return normalizeText(a) === normalizeText(b);
  }
}

/** Paths where the two reads differ (a group row only one read has differs in every field). */
export function compareReads(a: ReadValues, b: ReadValues): string[] {
  if (a.formType !== b.formType) throw new Error("compareReads needs two reads of the same form type");
  const fa = new Map(fields(a).map((f) => [f.path, f]));
  const fb = new Map(fields(b).map((f) => [f.path, f]));
  const out: string[] = [];
  for (const path of new Set([...fa.keys(), ...fb.keys()])) {
    const x = fa.get(path);
    const y = fb.get(path);
    const kind = (x ?? y)?.kind ?? "text";
    if (!sameValue(kind, x?.value ?? null, y?.value ?? null)) out.push(path);
  }
  return out;
}
