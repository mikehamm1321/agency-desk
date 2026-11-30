// Demo mode only: turns the reader's reply from /api/demo-read into what the "What the tax office sees" panel shows.
// Pure and browser-safe: fields in box order with labels from FORM_SPECS, money formatted, blanks left out (counted),
// flags per field, which fields the two reads differ on, and which code checks ran and passed.
import { FORM_SPECS, formatCents, parseMoneyToCents, type BoxKind, type FormSpec } from "@agency/core";

export type ReadFlag = "reads_disagree" | "unreadable" | "check_failed" | "not_parsed";
type Value = string | boolean | null;

/** The part of /api/demo-read's reply (lib/upload/demo-read.ts) the panel uses. */
export interface DemoReply {
  sample: string;
  live: boolean;
  why?: "no_key" | "limit" | "live_failed";
  status: "read" | "manual";
  documents: Array<{
    formType: FormSpec["type"];
    status: "needs_check" | "manual";
    values: { formType: FormSpec["type"]; taxYear: string | null; corrected: boolean; boxes: Record<string, Value>; groups: Record<string, Array<Record<string, Value>>> } | null;
    flags: Record<string, ReadFlag[]>;
    failures: Array<{ path: string; check: string; flag: ReadFlag }>;
  }>;
}

export interface FieldView {
  path: string;
  /** "Box 1", "Box a", "Box 12": empty for unnumbered boxes (payer's name) */
  box: string;
  label: string;
  /** as shown: "$39,634.94", "Checked" is left to the page (checkbox: true) */
  value: string;
  checkbox: boolean;
  flags: ReadFlag[];
}

export interface GroupView {
  key: string;
  label: string;
  rows: FieldView[][];
}

export interface DocView {
  formType: FormSpec["type"];
  title: string;
  taxYear: string | null;
  fields: FieldView[];
  groups: GroupView[];
  blanks: number;
  /** labels of the fields the two reads differ on, in box order */
  differ: string[];
  checks: Array<{ check: DemoCheck; passed: boolean }>;
}

export type DemoCheck = "format" | "year" | "ssTax" | "wageBase" | "medicareTax" | "box1" | "intWithholding";

/** Which named checks (packages/extract/src/checks.ts) each line of the panel stands for. */
const CHECKS: Record<DemoCheck, readonly string[]> = {
  format: ["money_format", "count_format", "year_format", "percent_format", "date_format", "ssn_format", "ein_format", "tin_format", "state_code"],
  year: ["tax_year_missing"],
  ssTax: ["w2_ss_tax"],
  wageBase: ["w2_wage_base", "w2_wage_base_unknown_year"],
  medicareTax: ["w2_medicare_tax"],
  box1: ["w2_box1_vs_box5"],
  intWithholding: ["int_withholding_over_income"],
};

const CHECKS_FOR: Partial<Record<FormSpec["type"], DemoCheck[]>> = {
  "W-2": ["ssTax", "medicareTax", "wageBase", "box1"],
  "1099-INT": ["intWithholding"],
};

const blank = (kind: BoxKind, v: Value) => v == null || v === false || (typeof v === "string" && v.trim() === "") || (kind === "checkbox" && v !== true);

/** "52,340.18" -> "$52,340.18"; text the money parser refuses is shown as printed. */
export function showValue(kind: BoxKind, v: Value): string {
  if (typeof v === "boolean") return v ? "true" : "";
  if (v == null) return "";
  if (kind === "money") {
    try {
      const cents = parseMoneyToCents(v);
      return cents == null ? v : formatCents(cents);
    } catch {
      return v;
    }
  }
  return v;
}

const boxName = (box: string) => (box ? `Box ${box}` : "");

export function docView(doc: DemoReply["documents"][number]): DocView | null {
  if (!doc.values) return null;
  const spec = FORM_SPECS[doc.formType];
  const flagsOf = (path: string) => doc.flags[path] ?? [];
  let blanks = 0;
  const fields: FieldView[] = [];
  for (const b of spec.boxes) {
    const v = doc.values.boxes[b.key] ?? null;
    if (blank(b.kind, v) && !flagsOf(b.key).length) { blanks++; continue; }
    fields.push({ path: b.key, box: boxName(b.box), label: b.label, value: showValue(b.kind, v), checkbox: b.kind === "checkbox", flags: flagsOf(b.key) });
  }
  const groups: GroupView[] = [];
  for (const g of spec.groups) {
    const rows = (doc.values.groups[g.key] ?? []).map((row, i) => g.boxes
      .filter((b) => !blank(b.kind, row[b.key] ?? null) || flagsOf(`${g.key}.${i}.${b.key}`).length)
      .map((b) => ({ path: `${g.key}.${i}.${b.key}`, box: boxName(b.box), label: b.label, value: showValue(b.kind, row[b.key] ?? null), checkbox: b.kind === "checkbox", flags: flagsOf(`${g.key}.${i}.${b.key}`) })))
      .filter((r) => r.length > 0);
    if (rows.length) groups.push({ key: g.key, label: g.label, rows });
    else blanks++;
  }
  const all = [...fields, ...groups.flatMap((g) => g.rows.flat())];
  const differ = all.filter((f) => f.flags.includes("reads_disagree")).map((f) => (f.box ? `${f.box} (${f.label})` : f.label));
  for (const [path, list] of Object.entries(doc.flags)) {
    // A whole group the reads disagree on ("box14a": one read has a row the other lacks).
    if (list.includes("reads_disagree") && !all.some((f) => f.path === path)) differ.push(spec.groups.find((g) => g.key === path.split(".")[0])?.label ?? path);
  }
  const failed = new Set(doc.failures.map((f) => f.check));
  const checks = (["format", "year", ...(CHECKS_FOR[doc.formType] ?? [])] as DemoCheck[])
    .map((check) => ({ check, passed: !CHECKS[check].some((c) => failed.has(c)) }));
  return { formType: doc.formType, title: spec.title, taxYear: doc.values.taxYear, fields, groups, blanks, differ, checks };
}
