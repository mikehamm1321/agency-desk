// The data sheet as CSV: one row per entry (form, box, label, value), RFC 4180 quoting, CRLF line ends, and safe to
// open in a spreadsheet: a cell that a spreadsheet would read as a formula is prefixed with "'".
import type { Sheet } from "./types.ts";

/** Starts like a formula (= + - @, tab or carriage return, or their full-width forms, after any spaces). */
const FORMULA_START = /^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r]/;

/** One cell, neutralized against formula injection and quoted when RFC 4180 needs it. */
export function csvCell(value: string): string {
  const v = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export const CSV_HEADER = ["form", "box", "label", "value"] as const;

/** The sheet(s) as CSV text. Values are exactly the sheet's, so tax IDs are masked unless the sheet was revealed. */
export function sheetCsv(sheets: Sheet | readonly Sheet[], options: { header?: boolean } = {}): string {
  const list = Array.isArray(sheets) ? (sheets as readonly Sheet[]) : [sheets as Sheet];
  const lines: string[] = [];
  if (options.header !== false) lines.push(CSV_HEADER.map(csvCell).join(","));
  for (const s of list) {
    for (const r of s.rows) lines.push([s.formType, r.box, r.label, r.value].map(csvCell).join(","));
  }
  return lines.map((l) => `${l}\r\n`).join("");
}
