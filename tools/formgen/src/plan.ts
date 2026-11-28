// Which documents a seed produces, with their hard cases. Pure and deterministic: the plan for a seed never
// changes unless this file does.
import { Rng } from "./rng.ts";
import type { Flags, MoneyStyle, ReadType, TrapTag } from "./types.ts";

export interface FormPlan {
  type: ReadType;
  flags: Flags;
  /** 2 = two-up W-2 sheet (Copy B and Copy C on one page). */
  copies: 1 | 2;
}

export interface DocPlan {
  id: string;
  forms: FormPlan[];
  photos: number;
  sample: boolean;
}

/** Documents per form type (single-form documents). Multi-form PDFs come on top. */
export const COUNTS: Record<ReadType, number> = {
  "W-2": 60, "1099-NEC": 30, "1099-INT": 25, "1099-R": 20, "SSA-1099": 20, "1099-DIV": 20, "1098": 15, "1099-G": 15,
  "1099-MISC": 8, "1099-K": 8, "1098-T": 8, "1098-E": 8, "1095-A": 8, ID: 8,
};

/** 20 traps, one inconsistency each. */
export const TRAPS: Partial<Record<ReadType, TrapTag[]>> = {
  "W-2": [
    "box4_not_6_2_percent", "box4_not_6_2_percent", "box4_not_6_2_percent", "box4_not_6_2_percent",
    "box6_not_1_45_percent", "box6_not_1_45_percent", "box6_not_1_45_percent",
    "box3_over_wage_base", "box3_over_wage_base", "box1_implausible", "box1_implausible",
  ],
  "1099-DIV": ["div_1b_exceeds_1a", "div_1b_exceeds_1a"],
  "1099-R": ["r_2a_exceeds_1", "r_2a_exceeds_1"],
  "SSA-1099": ["ssa_box5_not_3_minus_4", "ssa_box5_not_3_minus_4"],
  "1099-K": ["k_months_not_sum_1a"],
  "1095-A": ["1095a_total_not_sum"],
  "1099-INT": ["int_box4_exceeds_income"],
};

/** Multi-page PDFs that mix two forms (the classifier must split them by page). */
export const MULTI: Array<[ReadType, ReadType]> = [
  ["W-2", "1099-NEC"], ["1099-INT", "1099-DIV"], ["1099-R", "SSA-1099"], ["1098", "1098-E"], ["1099-G", "1099-INT"], ["1098-T", "1098-E"],
];

const HAS_STATES: ReadType[] = ["1099-NEC", "1099-INT", "1099-DIV", "1099-MISC", "1099-R", "1099-G", "1099-K"];
const HAS_CORRECTED: ReadType[] = ["1099-NEC", "1099-INT", "1099-DIV", "1099-MISC", "1099-R", "1099-G", "1099-K", "1098", "1098-T", "1098-E", "1095-A"];
const MASKABLE: ReadType[] = ["W-2", ...HAS_CORRECTED.filter((t) => t !== "1095-A"), "SSA-1099"];

export function slug(type: ReadType): string {
  return type.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function flagsFor(rng: Rng, type: ReadType, i: number, trap?: TrapTag): Flags {
  const style: MoneyStyle = type === "W-2" || type === "SSA-1099" || type === "1095-A"
    ? rng.weighted([["comma", 8], ["plain", 2]] as const)
    : rng.weighted([["comma", 13], ["plain", 3], ["whole", 4]] as const);
  const f: Flags = { style };
  if (trap) f.trap = trap;
  if (type === "W-2" && i % 10 === 0) f.rich = true;
  if (HAS_CORRECTED.includes(type) && (i % 9 === 6 || rng.chance(0.04))) f.corrected = true;
  if (HAS_STATES.includes(type)) f.stateLines = i % 10 === 1 ? 2 : rng.weighted([[0, 5], [1, 4], [2, 1]] as const);
  if (i % 15 === 7) f.long = true;
  if (i % 12 === 5 && type !== "1095-A" && type !== "ID") f.poBox = true;
  if (MASKABLE.includes(type) && (i % 9 === 4 || rng.chance(0.05))) f.maskTin = true;
  if (type !== "SSA-1099" && type !== "1095-A" && type !== "ID" && i % 7 === 2) f.zeros = true;
  if (i % 11 === 3) f.spanish = true;
  if (i % 4 === 1) f.extras = true;
  return f;
}

export function buildPlan(seed: number): DocPlan[] {
  const docs: DocPlan[] = [];
  for (const [type, n] of Object.entries(COUNTS) as Array<[ReadType, number]>) {
    const rng = new Rng(`plan/${seed}/${type}`);
    const traps = TRAPS[type] ?? [];
    // Traps take the last indices so the clean documents keep their hard-case positions.
    for (let i = 0; i < n; i++) {
      const trap = i >= n - traps.length ? traps[i - (n - traps.length)] : undefined;
      const twoUp = type === "W-2" && i % 8 === 3;
      docs.push({
        id: `${slug(type)}-${String(i + 1).padStart(3, "0")}`,
        forms: [{ type, flags: flagsFor(rng, type, i, trap), copies: twoUp ? 2 : 1 }],
        photos: rng.chance(0.35) ? 2 : 1,
        sample: false,
      });
    }
  }
  const mrng = new Rng(`plan/${seed}/multi`);
  MULTI.forEach(([a, b], i) => {
    docs.push({
      id: `multi-${String(i + 1).padStart(3, "0")}`,
      forms: [a, b].map((type, j) => ({ type, flags: flagsFor(mrng, type, i * 2 + j + 100), copies: 1 as const })),
      photos: 2,
      sample: false,
    });
  });
  markSamples(docs);
  return docs;
}

/** 30 committed samples: 2 per form type (clean, single-form) and 2 traps of different types. */
function markSamples(docs: DocPlan[]): void {
  const byType = new Map<ReadType, DocPlan[]>();
  for (const d of docs) {
    if (d.forms.length !== 1 || d.forms[0]?.flags.trap) continue;
    const t = d.forms[0]!.type;
    byType.set(t, [...(byType.get(t) ?? []), d]);
  }
  for (const [type, list] of byType) {
    const picks = type === "W-2"
      ? [list.find((d) => d.forms[0]!.flags.rich), list.find((d) => d.forms[0]!.copies === 2)]
      : list.slice(0, 2);
    for (const d of picks) if (d) d.sample = true;
  }
  const trapPicks = [docs.find((d) => d.forms[0]?.flags.trap === "box4_not_6_2_percent"), docs.find((d) => d.forms[0]?.flags.trap === "ssa_box5_not_3_minus_4")];
  for (const d of trapPicks) if (d) d.sample = true;
}
