// The reader's output as plain data, and helpers to walk it field by field.
import { FieldFlag as FieldFlagSchema, FORM_SPECS, type BoxKind, type FormSpec } from "@agency/core";
import type { z } from "zod";

export type ReadType = FormSpec["type"];
export type Value = string | boolean | null;
export type Row = Record<string, Value>;

/** One read of one form: exactly the shape of readSchemaFor(formType). */
export interface ReadValues {
  formType: ReadType;
  taxYear: string | null;
  corrected: boolean;
  boxes: Record<string, Value>;
  groups: Record<string, Row[]>;
  unreadable: string[];
}

export interface Field {
  /** "box1", "states.0.box16", "taxYear", "corrected". Paths name boxes, never values. */
  path: string;
  kind: BoxKind | "taxYear" | "corrected";
  value: Value;
}

/** Every field of a read in box order, with group rows numbered from 0. */
export function fields(values: ReadValues): Field[] {
  const spec = FORM_SPECS[values.formType];
  const out: Field[] = [
    { path: "taxYear", kind: "taxYear", value: values.taxYear },
    { path: "corrected", kind: "corrected", value: values.corrected },
  ];
  for (const b of spec.boxes) out.push({ path: b.key, kind: b.kind, value: values.boxes[b.key] ?? null });
  for (const g of spec.groups) {
    (values.groups[g.key] ?? []).forEach((row, i) => {
      for (const b of g.boxes) out.push({ path: `${g.key}.${i}.${b.key}`, kind: b.kind, value: row[b.key] ?? null });
    });
  }
  return out;
}

/** The kind of a path ("states.1.box16" -> money), or null if the form has no such box. */
export function kindOf(type: ReadType, path: string): Field["kind"] | null {
  if (path === "taxYear" || path === "corrected") return path;
  const spec = FORM_SPECS[type];
  const parts = path.split(".");
  if (parts.length === 1) return spec.boxes.find((b) => b.key === path)?.kind ?? null;
  if (parts.length !== 3 || !/^\d+$/.test(parts[1] ?? "")) return null;
  const g = spec.groups.find((x) => x.key === parts[0]);
  return g?.boxes.find((b) => b.key === parts[2])?.kind ?? null;
}

/** "states[0].box16", "states.0.box16" and " box1 " all mean the same path. */
export function normalizePath(path: string): string {
  return path.trim().replace(/\[(\d+)\]/g, ".$1").replace(/^\./, "");
}

/** Keys that hold tax ID numbers and have a value: the caller encrypts these and keeps only the last four. */
export function tinFields(values: ReadValues): string[] {
  return fields(values).filter((f) => f.kind === "tin" && typeof f.value === "string" && f.value.trim() !== "").map((f) => f.path);
}

/** Without `unreadable`: the values a preparer checks and hands off. */
export function withoutUnreadable(values: ReadValues): Omit<ReadValues, "unreadable"> {
  const { unreadable: _u, ...rest } = values;
  void _u;
  return rest;
}

/** Why a field is shown to the preparer first (the FieldFlag contract in @agency/core). */
export type FieldFlag = z.infer<typeof FieldFlagSchema>;
