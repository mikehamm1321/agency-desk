// Shapes shared by the generator. The reader's contract is `readSchemaFor` in @agency/core; ReadOutput is the
// plain-data version of it, and every expected file is checked against the real schema in the tests.
import { formatCents, FORM_SPECS, type FormSpec } from "@agency/core";
import type { Party, Person } from "./fake.ts";

export type ReadType = FormSpec["type"];
export type Value = string | boolean | null;
export type Row = Record<string, Value>;

export interface ReadOutput {
  formType: ReadType;
  taxYear: string | null;
  corrected: boolean;
  boxes: Record<string, Value>;
  groups: Record<string, Row[]>;
  unreadable: string[];
}

/** One deliberate inconsistency per trap document, so the reader's code checks can be scored. */
export const TRAP_TAGS = [
  "box4_not_6_2_percent",
  "box6_not_1_45_percent",
  "box3_over_wage_base",
  "box1_implausible",
  "div_1b_exceeds_1a",
  "r_2a_exceeds_1",
  "ssa_box5_not_3_minus_4",
  "k_months_not_sum_1a",
  "1095a_total_not_sum",
  "int_box4_exceeds_income",
] as const;
export type TrapTag = (typeof TRAP_TAGS)[number];

/** How a document prints money: "52,340.18", "52340.18", or whole dollars "52,340". */
export type MoneyStyle = "comma" | "plain" | "whole";

/** One form's content: the expected read plus the structured parts the filler needs for split fields. */
export interface Draft {
  read: ReadOutput;
  trap?: TrapTag;
  tags: string[];
  /** Structured name/address sources of composite boxes, by box key (issuerName, recipientAddress, employerName...). */
  parties: Record<string, Party>;
  /** Structured person names by box key (W-2 employeeName is printed in first/last/suffix fields). */
  names: Record<string, Person>;
}

export function money(cents: number, style: MoneyStyle): string {
  if (style === "whole") {
    if (cents % 100 !== 0) throw new Error(`whole-dollar style needs whole dollars, got ${cents}`);
    return formatCents(cents).replace("$", "").replace(/\.00$/, "");
  }
  const s = formatCents(cents).replace("$", "");
  return style === "plain" ? s.replace(/,/g, "") : s;
}

/** Rounds cents to whole dollars when the style needs it. */
export function fit(cents: number, style: MoneyStyle): number {
  return style === "whole" ? Math.round(cents / 100) * 100 : cents;
}

/** Percent of an amount in cents, rounded half up to the cent: pct(5234018, 62, 1000) = 6.2%. */
export function pct(cents: number, num: number, den: number): number {
  return Math.round((cents * num) / den);
}

/** A read output with every spec box present: text and money null, checkboxes false (printed but unchecked). */
export function blankRead(type: ReadType, taxYear: string | null): ReadOutput {
  const spec = FORM_SPECS[type];
  return {
    formType: type,
    taxYear,
    corrected: false,
    boxes: Object.fromEntries(spec.boxes.map((b) => [b.key, b.kind === "checkbox" ? false : null])),
    groups: Object.fromEntries(spec.groups.map((g) => [g.key, []])),
    unreadable: [],
  };
}

/** A group row with every key of the group present (null unless given). */
export function row(type: ReadType, group: string, values: Row): Row {
  const g = FORM_SPECS[type].groups.find((x) => x.key === group);
  if (!g) throw new Error(`${type} has no group ${group}`);
  for (const k of Object.keys(values)) if (!g.boxes.some((b) => b.key === k)) throw new Error(`${type}.${group} has no box ${k}`);
  return Object.fromEntries(g.boxes.map((b) => [b.key, values[b.key] ?? (b.kind === "checkbox" ? false : null)]));
}

/** Multi-line text of a name-and-address block, the way it is expected back from the reader. */
export function partyText(p: Party, withPhone: boolean): string {
  return [p.name, streetLine(p), cityLine(p), withPhone ? p.phone : ""].filter(Boolean).join("\n");
}
export function addressText(p: Party): string {
  return [streetLine(p), cityLine(p)].join("\n");
}
export function streetLine(p: Party): string {
  return p.unit ? `${p.street} ${p.unit}` : p.street;
}
export function cityLine(p: Party): string {
  return `${p.city}, ${p.state} ${p.zip}`;
}

/** Hard cases a plan asks of one form's values. */
export interface Flags {
  style: MoneyStyle;
  trap?: TrapTag;
  corrected?: boolean;
  /** Number of state lines to fill (0 to the group's max). */
  stateLines?: number;
  /** W-2 with four box 12 codes and two state lines. */
  rich?: boolean;
  spanish?: boolean;
  long?: boolean;
  poBox?: boolean;
  /** Recipient copy shows only the last four of the TIN. */
  maskTin?: boolean;
  /** Empty money boxes printed as "0.00" instead of left blank. */
  zeros?: boolean;
  /** Fill the boxes new on the 2026 forms (cash tips and TTOC, overtime, family leave, spouse...). */
  extras?: boolean;
}
