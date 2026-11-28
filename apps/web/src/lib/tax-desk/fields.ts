// The fields of one tax form as the desk shows them: FORM_SPECS box order, group rows numbered from 0. Pure and safe
// for the browser: no values are masked or checked here (the server does that), this only walks the spec.
import { FORM_SPECS, type BoxKind, type FormSpec } from "@agency/core/contracts";

export type FormKey = FormSpec["type"];
export type Value = string | boolean | null;
export type Row = Record<string, Value>;

/** The values of one form, exactly the reader's shape (ExtractedDocument.values). Tax IDs may be full: server only. */
export interface DocValues {
  formType: FormKey;
  taxYear: string | null;
  corrected: boolean;
  boxes: Record<string, Value>;
  groups: Record<string, Row[]>;
}

export type FieldKind = BoxKind | "taxYear" | "corrected" | "group";

export interface FieldSlot {
  /** "box1", "states.0.box16", "taxYear", or a group key ("box14a") for a flag on the whole group. */
  path: string;
  kind: FieldKind;
  /** English label as printed on the form (forms are printed in English). */
  label: string;
  box: string;
  /** "form" for tax year and corrected, "boxes", or the group key. */
  section: string;
  row?: number;
  key: string;
}

export const FORM_KEYS = Object.keys(FORM_SPECS) as FormKey[];

export function isFormKey(v: unknown): v is FormKey {
  return typeof v === "string" && (FORM_KEYS as string[]).includes(v);
}

/** Every field of the values, in box order: tax year and corrected, the boxes, then each group's rows. */
export function slotsOf(values: DocValues): FieldSlot[] {
  const spec = FORM_SPECS[values.formType];
  const out: FieldSlot[] = [
    { path: "taxYear", kind: "taxYear", label: "Tax year", box: "", section: "form", key: "taxYear" },
    { path: "corrected", kind: "corrected", label: "CORRECTED", box: "", section: "form", key: "corrected" },
  ];
  for (const b of spec.boxes) out.push({ path: b.key, kind: b.kind, label: b.label, box: b.box, section: "boxes", key: b.key });
  for (const g of spec.groups) {
    (values.groups[g.key] ?? []).forEach((_, i) => {
      for (const b of g.boxes) out.push({ path: `${g.key}.${i}.${b.key}`, kind: b.kind, label: b.label, box: b.box, section: g.key, row: i, key: b.key });
    });
  }
  return out;
}

/** A group's slot for a flag on the whole group (the reader marked "states" unreadable, or a group check failed). */
export function groupSlot(type: FormKey, key: string): FieldSlot | null {
  const g = FORM_SPECS[type].groups.find((x) => x.key === key);
  return g ? { path: g.key, kind: "group", label: g.label, box: "", section: g.key, key: g.key } : null;
}

export interface PathInfo {
  kind: FieldKind;
  group?: string;
  row?: number;
  key: string;
}

/**
 * What a path names on a form: a box, a group field (row may be one past the last row, to add a row while the group
 * has room), tax year, corrected, or a whole group. Null for anything else.
 */
export function parsePath(values: DocValues, path: string): PathInfo | null {
  if (typeof path !== "string" || path.length > 60) return null;
  if (path === "taxYear" || path === "corrected") return { kind: path, key: path };
  const spec = FORM_SPECS[values.formType];
  const parts = path.split(".");
  if (parts.length === 1) {
    const b = spec.boxes.find((x) => x.key === path);
    if (b) return { kind: b.kind, key: b.key };
    const g = spec.groups.find((x) => x.key === path);
    return g ? { kind: "group", group: g.key, key: g.key } : null;
  }
  if (parts.length !== 3 || !/^\d{1,2}$/.test(parts[1] ?? "")) return null;
  const g = spec.groups.find((x) => x.key === parts[0]);
  const b = g?.boxes.find((x) => x.key === parts[2]);
  const row = Number(parts[1]);
  if (!g || !b) return null;
  const rows = values.groups[g.key]?.length ?? 0;
  if (row > rows || row >= g.max) return null;
  return { kind: b.kind, group: g.key, row, key: b.key };
}

/** The value at a path (a whole group is its rows). Undefined when the path names nothing. */
export function valueAt(values: DocValues, path: string): Value | Row[] | undefined {
  const info = parsePath(values, path);
  if (!info) return undefined;
  if (info.kind === "taxYear") return values.taxYear;
  if (info.kind === "corrected") return values.corrected;
  if (info.kind === "group") return values.groups[info.key] ?? [];
  if (info.group !== undefined && info.row !== undefined) return values.groups[info.group]?.[info.row]?.[info.key] ?? null;
  return values.boxes[info.key] ?? null;
}

/** A copy of the values with one field set. A group row one past the end is added (empty) first. */
export function withValue(values: DocValues, path: string, value: Value): DocValues {
  const info = parsePath(values, path);
  if (!info || info.kind === "group") throw new Error("not a field path");
  const next = structuredClone(values);
  if (info.kind === "taxYear") next.taxYear = typeof value === "string" ? value : null;
  else if (info.kind === "corrected") next.corrected = value === true;
  else if (info.group !== undefined && info.row !== undefined) {
    const rows = (next.groups[info.group] ??= []);
    if (info.row === rows.length) rows.push(emptyRow(values.formType, info.group));
    (rows[info.row] as Row)[info.key] = value;
  } else next.boxes[info.key] = value;
  return next;
}

function emptyRow(type: FormKey, group: string): Row {
  const g = FORM_SPECS[type].groups.find((x) => x.key === group);
  return Object.fromEntries((g?.boxes ?? []).map((b) => [b.key, b.kind === "checkbox" ? false : null]));
}

/** Empty values for manual entry: every box blank, one empty row per group (more can be added up to the group's max). */
export function emptyValues(type: FormKey): DocValues {
  const spec = FORM_SPECS[type];
  return {
    formType: type,
    taxYear: null,
    corrected: false,
    boxes: Object.fromEntries(spec.boxes.map((b) => [b.key, b.kind === "checkbox" ? false : null])),
    groups: Object.fromEntries(spec.groups.map((g) => [g.key, [emptyRow(type, g.key)]])),
  };
}

const blankRow = (row: Row) => Object.values(row).every((v) => v === null || v === false || (typeof v === "string" && v.trim() === ""));

/**
 * The values without group rows that hold nothing (manual entry starts with one empty row per group). `trailing`
 * drops only blank rows at the end, so the paths of the other rows stay the same (for the code checks).
 */
export function withoutBlankRows(values: DocValues, options: { trailing?: boolean } = {}): DocValues {
  const next = structuredClone(values);
  for (const [k, rows] of Object.entries(next.groups)) {
    if (!options.trailing) next.groups[k] = rows.filter((r) => !blankRow(r));
    else {
      let n = rows.length;
      while (n > 0 && blankRow(rows[n - 1] as Row)) n--;
      next.groups[k] = rows.slice(0, n);
    }
  }
  return next;
}

/** The kind of value a path takes: checkboxes and corrected are true or false, everything else is text or blank. */
export function takesBoolean(kind: FieldKind): boolean {
  return kind === "checkbox" || kind === "corrected";
}
