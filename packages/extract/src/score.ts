// Scoring the reader against expected values (used by scripts/eval-extract.mjs and its tests). Scores name form
// types, field paths, counts and rates; they never hold a value.
import { isBlank, sameValue } from "./compare.ts";
import type { ExtractResult } from "./pipeline.ts";
import { fields, type FieldFlag, type ReadType, type ReadValues } from "./values.ts";

/** The field each fixture trap breaks, where a caught trap shows `check_failed`. */
export const TRAP_FIELDS: Record<string, string> = {
  box4_not_6_2_percent: "box4",
  box6_not_1_45_percent: "box6",
  box3_over_wage_base: "box3",
  box1_implausible: "box1",
  div_1b_exceeds_1a: "box1b",
  r_2a_exceeds_1: "box2a",
  ssa_box5_not_3_minus_4: "box5",
  k_months_not_sum_1a: "box1a",
  "1095a_total_not_sum": "months",
  int_box4_exceeds_income: "box4",
};

export interface FieldScore {
  formType: ReadType;
  /** Path with row numbers generalized: "states[].box16". */
  field: string;
  match: boolean;
  flagged: boolean;
  /** A wrong final value nobody was told to look at. */
  silent: boolean;
}

export interface PartScore {
  formType: ReadType;
  outcome: "read" | "manual" | "misclassified" | "missing";
  fields: FieldScore[];
  trap: string | null;
  trapCaught: boolean | null;
}

export interface ExpectedPart {
  pages: number[];
  read: ReadValues;
  trap?: string;
}

export const generalize = (path: string) => path.replace(/\.\d+\./g, "[].");

function flagsAt(flags: Record<string, FieldFlag[]>, path: string): FieldFlag[] {
  const group = path.split(".")[0] as string;
  return [...(flags[path] ?? []), ...(path.includes(".") ? flags[group] ?? [] : [])];
}

/**
 * Scores one file's result against the expected forms it shows. `pageOfFile` maps an expected PDF page to the page
 * it is in this file (a photo of PDF page 2 is page 1 of the photo). Only fields printed or read count: a box blank
 * on the form and blank in the read is not scored.
 */
export function scoreFile(parts: ExpectedPart[], result: ExtractResult, pageOfFile: (pdfPage: number) => number | null): PartScore[] {
  const out: PartScore[] = [];
  for (const part of parts) {
    const page = pageOfFile(part.pages[0] as number);
    if (page == null) continue; // this file does not show that form
    const doc = result.documents.find((d) => d.pages.includes(page));
    const expected = fields(part.read).filter((f) => !isBlank(f.kind, f.value));
    const trap = part.trap ?? null;
    if (!doc || doc.status === "manual" || doc.formType !== part.read.formType || !doc.values) {
      const manual = result.status === "manual" || doc?.status === "manual";
      const outcome = manual ? "manual" : doc ? "misclassified" : "missing";
      // Manual entry: a person types every field, so all are flagged. Misread or missing: every field is a silent error.
      out.push({
        formType: part.read.formType, outcome, trap, trapCaught: trap ? manual : null,
        fields: expected.map((f) => ({ formType: part.read.formType, field: generalize(f.path), match: false, flagged: manual, silent: !manual })),
      });
      continue;
    }
    const got = new Map(fields({ ...doc.values, unreadable: [] }).map((f) => [f.path, f]));
    const want = new Map(fields(part.read).map((f) => [f.path, f]));
    const scores: FieldScore[] = [];
    for (const path of new Set([...want.keys(), ...got.keys()])) {
      const e = want.get(path);
      const g = got.get(path);
      const kind = (e ?? g)?.kind ?? "text";
      const ev = e?.value ?? null;
      const gv = g?.value ?? null;
      if (isBlank(kind, ev) && isBlank(kind, gv)) continue;
      const match = sameValue(kind, ev, gv);
      const flagged = flagsAt(doc.flags, path).length > 0;
      scores.push({ formType: part.read.formType, field: generalize(path), match, flagged, silent: !match && !flagged });
    }
    let trapCaught: boolean | null = null;
    if (trap) {
      const target = TRAP_FIELDS[trap];
      trapCaught = Object.entries(doc.flags).some(([p, list]) => list.includes("check_failed") && (target ? p === target || p.startsWith(`${target}.`) : true));
    }
    out.push({ formType: part.read.formType, outcome: "read", fields: scores, trap, trapCaught });
  }
  return out;
}

export interface Tally {
  scored: number;
  match: number;
  flagged: number;
  silent: number;
}

export const emptyTally = (): Tally => ({ scored: 0, match: 0, flagged: 0, silent: 0 });

export function tally(into: Tally, f: FieldScore): void {
  into.scored++;
  if (f.match) into.match++;
  if (f.flagged) into.flagged++;
  if (f.silent) into.silent++;
}
