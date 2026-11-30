// The schema sent to the API has no union types (the API allows at most 16 per request), and the wire format
// converts to and from the app's shape without losing anything.
import { FORM_TYPES_READ } from "@agency/core";
import { describe, expect, it } from "vitest";
import { outputSchema } from "../src/call.ts";
import { wireFor } from "../src/read.ts";
import type { ReadType, ReadValues } from "../src/values.ts";
import { fromWire, toWire } from "../src/wire.ts";
import { partsOf, sampleIndex } from "./helpers.ts";

function unions(node: unknown): number {
  if (Array.isArray(node)) return node.reduce((n: number, x) => n + unions(x), 0);
  if (!node || typeof node !== "object") return 0;
  const o = node as Record<string, unknown>;
  const own = Array.isArray(o.type) || "anyOf" in o || "oneOf" in o ? 1 : 0;
  return own + Object.values(o).reduce((n: number, v) => n + unions(v), 0);
}

describe("wire schema", () => {
  it.each(FORM_TYPES_READ)("%s: no union types in the JSON schema sent", (type) => {
    expect(unions(outputSchema(wireFor(type as ReadType)).schema)).toBe(0);
  });

  it("every sample's expected read survives toWire then fromWire unchanged", () => {
    let n = 0;
    for (const doc of sampleIndex()) {
      for (const part of partsOf(doc.id)) {
        const read = part.read as ReadValues;
        expect(fromWire(read.formType as ReadType, toWire(read)), doc.id).toEqual(read);
        n++;
      }
    }
    expect(n).toBeGreaterThan(20);
  });

  it("blank text is null, checkboxes map to true, false and null, and a bad value is refused", () => {
    const w = toWire(partsOf("1098e-001")[0]?.read as ReadValues);
    const keys = Object.keys(w.boxes);
    const k = keys[0] as string;
    expect(fromWire("1098-E", { ...w, taxYear: "", boxes: { ...w.boxes, [k]: "  " } })).toMatchObject({ taxYear: null, boxes: { [k]: null } });
    expect(fromWire("1098-E", { ...w, taxYear: "26" })).toBeNull();
    expect(fromWire("1098-E", { ...w, boxes: { ...w.boxes, extra: "1" } })).toBeNull();
  });
});
