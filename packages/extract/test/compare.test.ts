import { describe, expect, it } from "vitest";
import { compareReads, sameValue } from "../src/compare.ts";
import { normalizePath, tinFields, type ReadValues, type Row } from "../src/values.ts";
import { partsOf } from "./helpers.ts";

const w2 = () => JSON.parse(JSON.stringify((partsOf("w2-001")[0] as { read: ReadValues }).read)) as ReadValues;

describe("sameValue", () => {
  it("money compares by cents, not by formatting", () => {
    expect(sameValue("money", "1,200.00", "1200.00")).toBe(true);
    expect(sameValue("money", "$1,200", "1200.00")).toBe(true);
    expect(sameValue("money", "1,200.00", "1,200.01")).toBe(false);
    expect(sameValue("money", "NONE", null)).toBe(true);
    expect(sameValue("money", "0.00", null)).toBe(false);
    expect(sameValue("money", "1,2O0.00", "1,2O0.00")).toBe(true);
    expect(sameValue("money", "1,2O0.00", "1,200.00")).toBe(false);
  });
  it("text compares with whitespace normalized, line breaks kept", () => {
    expect(sameValue("text", "ACME  INC\n12 Main St ", "ACME INC\r\n12 Main St")).toBe(true);
    expect(sameValue("text", "ACME INC 12 Main St", "ACME INC\n12 Main St")).toBe(false);
    expect(sameValue("text", "Acme", "ACME")).toBe(false);
  });
  it("tax IDs ignore dashes and spaces; states and codes ignore case; counts ignore commas", () => {
    expect(sameValue("tin", "123-45-6789", "123 45 6789")).toBe(true);
    expect(sameValue("tin", "123-45-6789", "123-45-6788")).toBe(false);
    expect(sameValue("state", "ca", "CA")).toBe(true);
    expect(sameValue("count", "4,208", "4208")).toBe(true);
  });
  it("checkboxes: unchecked and absent are the same", () => {
    expect(sameValue("checkbox", false, null)).toBe(true);
    expect(sameValue("checkbox", true, false)).toBe(false);
  });
  it("blank and a value differ", () => {
    expect(sameValue("text", "", null)).toBe(true);
    expect(sameValue("text", "x", null)).toBe(false);
  });
});

describe("compareReads", () => {
  it("identical reads agree everywhere", () => {
    expect(compareReads(w2(), w2())).toEqual([]);
  });
  it("names every field that differs, by path", () => {
    const a = w2();
    const b = w2();
    b.boxes.box2 = "1.00";
    b.taxYear = "2025";
    b.corrected = true;
    (b.groups.states as Row[])[1] = { ...(b.groups.states as Row[])[1], box16: "2.00" };
    expect(compareReads(a, b).sort()).toEqual(["box2", "corrected", "states.1.box16", "taxYear"]);
  });
  it("a row only one read has differs in each of its filled fields", () => {
    const a = w2();
    const b = w2();
    const rows = b.groups.box12 as Row[];
    expect(rows.length).toBeGreaterThan(1);
    const last = rows.length - 1;
    b.groups.box12 = rows.slice(0, last);
    expect(compareReads(a, b).sort()).toEqual([`box12.${last}.amount`, `box12.${last}.code`]);
  });
  it("refuses reads of two different form types", () => {
    const b = { ...w2(), formType: "1098" as const };
    expect(() => compareReads(w2(), b)).toThrow();
  });
});

describe("paths", () => {
  it("normalizes the ways a reader may name a group field", () => {
    expect(normalizePath("states[1].box16")).toBe("states.1.box16");
    expect(normalizePath(" box1 ")).toBe("box1");
  });
  it("tinFields lists the keys holding tax IDs, including group rows", () => {
    expect(tinFields(w2())).toEqual(["employeeTin", "employerEin"]);
    const a = (partsOf("1095a-001")[0] as { read: ReadValues }).read;
    const t = tinFields(a);
    expect(t).toContain("recipientTin");
    expect(t.some((p) => /^coveredIndividuals\.\d+\.tin$/.test(p))).toBe(true);
  });
});
