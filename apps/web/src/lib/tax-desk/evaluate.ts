// Server only. Which fields of a document are flagged now and which of those the preparer still has to resolve.
// Reader flags (the two reads differ, could not read) stay as the reader left them until the field is confirmed or
// corrected. Code checks run again on the current values every time, so a correction can clear a failed check or
// raise a new one; a failed check is resolved only by confirming the field with that value.
import { maskTin, scrubTins } from "@agency/crosslink";
import { groupSlot, parsePath, slotsOf, valueAt, withoutBlankRows, type DocValues, type FieldSlot, type Value } from "./fields.ts";
import type { CheckFn } from "./reader.ts";
import type { FieldFlag, FieldState, Reason } from "./types.ts";

/** Flags only the reader can raise; check_failed and not_parsed come from the code checks, run again on every save. */
export const READER_ONLY: readonly FieldFlag[] = ["reads_disagree", "unreadable"];

export interface Resolution {
  how: "confirmed" | "corrected";
  /** JSON of the value when it was resolved: a confirmed check holds only while the value is the same. */
  value: string;
  /** Checks confirmed as printed (a correction confirms none). */
  checks: string[];
  by: string;
  at: string;
}

export interface Evaluated {
  fields: FieldState[];
  openCount: number;
  /** Every current flag by path (resolved or not): the view's flags. */
  flags: Record<string, FieldFlag[]>;
  /** Last four digits of each tax ID field that has at least four digits. */
  tinLast4: Record<string, string>;
}

export const valueKey = (v: unknown) => JSON.stringify(v ?? null);

/** The code checks on the values: per path, each failed check with its flag. */
export function codeChecks(values: DocValues, check: CheckFn): Map<string, Reason[]> {
  // A blank row at the end of a group is a place to type, not a row of the form.
  const failures = check(withoutBlankRows(values, { trailing: true }));
  const out = new Map<string, Reason[]>();
  for (const f of failures) {
    const list = out.get(f.path) ?? [];
    if (!list.some((r) => r.check === f.check)) list.push({ flag: f.flag, check: f.check });
    out.set(f.path, list);
  }
  return out;
}

/** Full tax IDs in the values (for masking text that repeats one). */
export function tinsOf(values: DocValues): string[] {
  return slotsOf(values).filter((s) => s.kind === "tin").map((s) => valueAt(values, s.path)).filter((v): v is string => typeof v === "string" && v.trim() !== "");
}

function shown(slot: FieldSlot, value: Value, tins: string[]): { value: Value; masked: boolean } {
  if (typeof value !== "string") return { value, masked: false };
  if (slot.kind === "tin") return value.trim() === "" ? { value: null, masked: false } : { value: maskTin(value), masked: true };
  return { value: scrubTins(value, tins), masked: false };
}

export function evaluate(values: DocValues, readerFlags: Record<string, FieldFlag[]>, resolutions: Record<string, Resolution>, check: CheckFn): Evaluated {
  const code = codeChecks(values, check);
  const tins = tinsOf(values);
  const slots = slotsOf(values);
  // Flags on a whole group (or on a row the values no longer have) still need a row on screen.
  const known = new Set(slots.map((s) => s.path));
  for (const path of [...Object.keys(readerFlags), ...code.keys()]) {
    if (known.has(path)) continue;
    const info = parsePath(values, path);
    const g = info?.kind === "group" ? groupSlot(values.formType, path) : null;
    if (g) { slots.push(g); known.add(path); }
  }

  const fields: FieldState[] = [];
  const flags: Record<string, FieldFlag[]> = {};
  const tinLast4: Record<string, string> = {};
  let openCount = 0;
  for (const slot of slots) {
    const raw = valueAt(values, slot.path);
    const value = Array.isArray(raw) ? null : (raw ?? null);
    const reader = (readerFlags[slot.path] ?? []).filter((f) => READER_ONLY.includes(f)).map((flag): Reason => ({ flag }));
    const checks = code.get(slot.path) ?? [];
    const res = resolutions[slot.path];
    const sameValue = res !== undefined && res.value === valueKey(raw);
    const open: Reason[] = [];
    const resolved: Reason[] = [];
    for (const r of reader) (res ? resolved : open).push(r);
    for (const r of checks) (res && res.how === "confirmed" && sameValue && res.checks.includes(r.check ?? "") ? resolved : open).push(r);
    const all = [...new Set([...reader, ...checks].map((r) => r.flag))];
    if (all.length) flags[slot.path] = all;
    if (open.length) openCount++;
    if (slot.kind === "tin" && typeof value === "string") {
      const digits = value.replace(/\D/g, "");
      if (digits.length >= 4) tinLast4[slot.path] = digits.slice(-4);
    }
    fields.push({
      path: slot.path, kind: slot.kind, label: slot.label, box: slot.box, section: slot.section,
      ...(slot.row !== undefined ? { row: slot.row } : {}),
      ...shown(slot, value, tins),
      flags: all, open, resolved, resolution: res ? res.how : null,
    });
  }
  return { fields, openCount, flags, tinLast4 };
}
