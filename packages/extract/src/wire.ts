// The read schema as sent to the API ("wire" format), and the conversion to the app's shape (readSchemaFor).
//
// Structured outputs allow at most 16 parameters with union types (a nullable box is `["string","null"]`, a union),
// and a W-2 alone has more than 20 boxes. So the model is given a schema with no unions: a blank box is "", a
// checkbox is "checked", "unchecked" or "blank", and an unknown tax year is "". Code turns that back into the app's
// shape (null for blank) and validates it with readSchemaFor, as strictly as before.
import { FORM_SPECS, readSchemaFor, type BoxKind } from "@agency/core";
import { z } from "zod";
import type { ReadType, ReadValues } from "./values.ts";

export const CHECKBOX = ["checked", "unchecked", "blank"] as const;
type Checkbox = (typeof CHECKBOX)[number];

const wireValue = (kind: BoxKind) => (kind === "checkbox" ? z.enum(CHECKBOX) : z.string().max(300));

/** The schema the model fills for one form type: the same keys as readSchemaFor, no nullable or union types. */
export function wireSchemaFor(type: ReadType) {
  const spec = FORM_SPECS[type];
  const row = (boxes: { key: string; kind: BoxKind }[]) => z.object(Object.fromEntries(boxes.map((x) => [x.key, wireValue(x.kind)]))).strict();
  return z.object({
    formType: z.literal(type),
    taxYear: z.string().max(4),
    corrected: z.boolean(),
    boxes: row(spec.boxes),
    groups: z.object(Object.fromEntries(spec.groups.map((g) => [g.key, z.array(row(g.boxes)).max(g.max)]))).strict(),
    unreadable: z.array(z.string()).max(200),
  }).strict();
}
export type WireValues = z.infer<ReturnType<typeof wireSchemaFor>>;

const textIn = (v: string): string | null => (v.trim() === "" ? null : v);
const boxIn = (v: unknown): string | boolean | null =>
  v === "checked" ? true : v === "unchecked" ? false : v === "blank" ? null : textIn(String(v));
const boxOut = (kind: BoxKind, v: string | boolean | null | undefined): string => {
  if (kind === "checkbox") return v === true ? "checked" : v === false ? "unchecked" : "blank";
  return v == null ? "" : String(v);
};

const mapRow = (row: Record<string, unknown>, f: (key: string, v: never) => unknown) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, f(k, v as never)]));

/** Wire reply to the app's shape, validated with readSchemaFor. Null when it does not fit. */
export function fromWire(type: ReadType, wire: WireValues): ReadValues | null {
  const app = {
    ...wire,
    taxYear: textIn(wire.taxYear),
    boxes: mapRow(wire.boxes, (_k, v) => boxIn(v)),
    groups: mapRow(wire.groups, (_k, rows: Record<string, unknown>[]) => rows.map((r) => mapRow(r, (_kk, v) => boxIn(v)))),
  };
  const parsed = readSchemaFor(type).safeParse(app);
  return parsed.success ? (parsed.data as ReadValues) : null;
}

/** App shape to wire format: what a recorded or test reply of the model looks like. */
export function toWire(read: ReadValues): WireValues {
  const spec = FORM_SPECS[read.formType as ReadType];
  const kinds = new Map<string, BoxKind>([...spec.boxes, ...spec.groups.flatMap((g) => g.boxes)].map((b) => [b.key, b.kind]));
  const out = (row: Record<string, unknown>) => mapRow(row, (k, v: string | boolean | null) => boxOut(kinds.get(k) ?? "text", v));
  return {
    ...read,
    taxYear: read.taxYear ?? "",
    boxes: out(read.boxes),
    groups: Object.fromEntries(Object.entries(read.groups).map(([g, rows]) => [g, (rows as Record<string, unknown>[]).map(out)])),
  } as WireValues;
}

export type { Checkbox };
