import { Classification, parseMoneyToCents, readSchemaFor, FORM_SPECS, FORM_TYPES_READ } from "@agency/core";
import { describe, expect, it } from "vitest";
import { issues } from "../src/checks.ts";
import { readParts } from "../src/expected.ts";
import { isFakeEin, isNeverIssuedSsn, isRealRtnChecksum } from "../src/fake.ts";
import { expectedSet } from "../src/generate.ts";
import { COUNTS } from "../src/plan.ts";
import { TRAP_TAGS, type ReadType } from "../src/types.ts";

const set = expectedSet(1);
const parts = set.flatMap(({ doc, expected }) => readParts(expected).map((p) => ({ id: doc.id, ...p })));

describe("determinism", () => {
  it("the same seed gives byte-identical expected JSON", () => {
    expect(JSON.stringify(expectedSet(1))).toBe(JSON.stringify(set));
  });
  it("another seed gives different values", () => {
    expect(JSON.stringify(expectedSet(2).map((x) => x.expected))).not.toBe(JSON.stringify(set.map((x) => x.expected)));
  });
});

describe("coverage", () => {
  it("has 250+ documents and the per-type counts", () => {
    expect(set.length).toBeGreaterThanOrEqual(250);
    const perType = new Map<ReadType, number>();
    for (const p of parts) perType.set(p.read.formType, (perType.get(p.read.formType) ?? 0) + 1);
    expect([...perType.keys()].sort()).toEqual([...FORM_TYPES_READ].sort());
    for (const [type, n] of Object.entries(COUNTS)) expect(perType.get(type as ReadType) ?? 0, type).toBeGreaterThanOrEqual(n);
    expect(COUNTS["W-2"]).toBe(60);
    for (const n of Object.values(COUNTS)) expect(n).toBeGreaterThanOrEqual(8);
  });

  it("includes every hard case on purpose", () => {
    const tags = new Set(set.flatMap((x) => x.expected.meta.tags));
    for (const t of ["box12_four_codes", "two_state_lines", "state_lines", "whole_dollars", "zero_vs_blank", "corrected", "two_up", "multi_form", "long_name", "spanish_name", "po_box", "truncated_tin", "ttoc"]) {
      expect(tags.has(t), t).toBe(true);
    }
    const rich = parts.filter((p) => p.read.formType === "W-2" && p.read.groups.box12!.length === 4 && p.read.groups.states!.length === 2);
    expect(rich.length).toBeGreaterThanOrEqual(5);
    const states1099 = parts.filter((p) => p.read.formType.startsWith("1099") && (p.read.groups.states?.length ?? 0) > 0);
    expect(states1099.length).toBeGreaterThanOrEqual(30);
    const accents = parts.filter((p) => /[áéíóúñÁÉÍÓÚÑ]/.test(JSON.stringify(p.read.boxes)));
    expect(accents.length).toBeGreaterThanOrEqual(30);
    const poBoxes = parts.filter((p) => JSON.stringify(p.read.boxes).includes("PO Box"));
    expect(poBoxes.length).toBeGreaterThanOrEqual(10);
    const zero = parts.filter((p) => Object.values(p.read.boxes).includes("0.00"));
    const moneyKeys = (t: ReadType) => FORM_SPECS[t].boxes.filter((b) => b.kind === "money").map((b) => b.key);
    const whole = parts.filter((p) => moneyKeys(p.read.formType).some((k) => typeof p.read.boxes[k] === "string" && !String(p.read.boxes[k]).includes(".")));
    expect(zero.length).toBeGreaterThanOrEqual(20);
    expect(whole.length).toBeGreaterThanOrEqual(20);
  });

  it("lists each page's form in the multi-form PDFs (Classification contract)", () => {
    const multi = set.filter((x) => "forms" in x.expected);
    expect(multi.length).toBeGreaterThanOrEqual(5);
    for (const { expected } of set) {
      const c = Classification.parse(expected.meta.classification);
      const ps = readParts(expected);
      expect(c.pages.map((p) => p.formType)).toEqual(ps.map((p) => p.read.formType));
      for (const p of multi) if ("forms" in p.expected) expect(new Set(p.expected.forms.map((f) => f.formType)).size).toBe(2);
    }
    const twoUp = set.filter((x) => x.expected.meta.classification.pages.some((p) => p.copies === 2));
    expect(twoUp.length).toBeGreaterThanOrEqual(5);
  });

  it("marks 30 committed samples: 2 per type and 2 traps", () => {
    const samples = set.filter((x) => x.doc.sample);
    expect(samples.length).toBe(30);
    const traps = samples.filter((x) => readParts(x.expected).some((p) => p.trap));
    expect(traps.length).toBe(2);
    for (const type of FORM_TYPES_READ) {
      expect(samples.filter((x) => !readParts(x.expected).some((p) => p.trap) && readParts(x.expected)[0]!.read.formType === type).length, type).toBe(2);
    }
  });
});

describe("expected files", () => {
  it.each(FORM_TYPES_READ)("every %s part is valid against readSchemaFor", (type) => {
    const mine = parts.filter((p) => p.read.formType === type);
    expect(mine.length).toBeGreaterThan(0);
    for (const p of mine) {
      const r = readSchemaFor(type).safeParse(p.read);
      expect(r.success, `${p.id}: ${r.success ? "" : r.error.message}`).toBe(true);
    }
  });

  it("prints every money value as form text that parses to cents", () => {
    for (const p of parts) {
      const spec = FORM_SPECS[p.read.formType];
      const moneyKeys = spec.boxes.filter((b) => b.kind === "money").map((b) => b.key);
      for (const k of moneyKeys) {
        const v = p.read.boxes[k];
        if (v == null || v === "NONE") continue;
        expect(typeof v).toBe("string");
        expect(() => parseMoneyToCents(v as string), `${p.id}.${k}=${String(v)}`).not.toThrow();
        expect(String(v)).not.toContain("$");
      }
      for (const g of spec.groups) for (const row of p.read.groups[g.key] ?? []) {
        for (const b of g.boxes.filter((x) => x.kind === "money")) {
          const v = row[b.key];
          if (v != null) expect(() => parseMoneyToCents(v as string), `${p.id}.${g.key}.${b.key}`).not.toThrow();
        }
      }
    }
  });

  it("uses only never-issued SSNs and unassigned EIN prefixes", () => {
    let ssns = 0, eins = 0;
    for (const p of parts) {
      for (const b of FORM_SPECS[p.read.formType].boxes.filter((x) => x.kind === "tin")) {
        const raw = p.read.boxes[b.key];
        if (raw == null) continue;
        // SSA-1099 claim number = the SSN plus a letter suffix: the SSN part must be never-issued too.
        const v = b.key === "claimNumber" ? String(raw).replace(/\s?[A-Z]{1,2}\d?$/, "") : raw;
        const isEin = b.key === "employerEin" || b.key === "issuerTin";
        if (isEin) { eins++; expect(isFakeEin(v as string), `${p.id}.${b.key}`).toBe(true); }
        else { ssns++; expect(isNeverIssuedSsn(v as string), `${p.id}.${b.key}`).toBe(true); }
      }
      for (const g of FORM_SPECS[p.read.formType].groups) for (const row of p.read.groups[g.key] ?? []) {
        for (const b of g.boxes.filter((x) => x.kind === "tin")) {
          ssns++;
          expect(isNeverIssuedSsn(row[b.key] as string), `${p.id}.${g.key}.${b.key}`).toBe(true);
        }
      }
      const rtn = p.read.boxes.payerRtn;
      if (typeof rtn === "string") expect(isRealRtnChecksum(rtn), `${p.id} payerRtn`).toBe(false);
      const claim = p.read.boxes.claimNumber;
      if (typeof claim === "string") expect(isNeverIssuedSsn(claim.replace(/[A-Z]+$/, ""))).toBe(true);
    }
    expect(ssns).toBeGreaterThan(200);
    expect(eins).toBeGreaterThan(150);
  });

  it("fills the new 2026 boxes on some documents and leaves them blank on others", () => {
    const filled = (type: ReadType, pick: (r: (typeof parts)[number]["read"]) => unknown) => {
      const mine = parts.filter((p) => p.read.formType === type).map((p) => pick(p.read));
      return [mine.filter((v) => v != null && v !== false && !(Array.isArray(v) && v.length === 0) && v !== "0.00" && v !== "0").length, mine.length];
    };
    const cases: Array<[ReadType, (r: (typeof parts)[number]["read"]) => unknown]> = [
      ["W-2", (r) => r.groups.box14b], ["1099-NEC", (r) => r.boxes.box1b], ["1099-NEC", (r) => r.groups.box1c],
      ["1099-INT", (r) => r.boxes.payerRtn], ["1099-MISC", (r) => r.boxes.box13a], ["1099-R", (r) => r.boxes.box7d],
      ["1099-G", (r) => r.boxes.box10], ["1099-K", (r) => r.boxes.box1c], ["1099-K", (r) => r.boxes.pseNameAndPhone],
      ["1095-A", (r) => r.boxes.spouseName], ["1095-A", (r) => r.groups.coveredIndividuals],
    ];
    for (const [type, pick] of cases) {
      const [n, total] = filled(type, pick);
      expect(n, `${type} ${pick.toString()}`).toBeGreaterThan(0);
      if (!pick.toString().includes("coveredIndividuals")) expect(n, `${type} ${pick.toString()} has blanks`).toBeLessThan(total);
    }
  });

  it("never-issued SSN check rejects issued-looking numbers", () => {
    expect(isNeverIssuedSsn("123-45-6789")).toBe(false);
    expect(isNeverIssuedSsn("912-70-1234")).toBe(false); // ITIN range
    expect(isNeverIssuedSsn("912-34-1234")).toBe(true);
    expect(isNeverIssuedSsn("412-00-1234")).toBe(true);
    expect(isFakeEin("12-3456789")).toBe(false);
  });
});

describe("traps", () => {
  const traps = parts.filter((p) => p.trap);
  it("has exactly 20 tagged traps with known tags", () => {
    expect(traps.length).toBe(20);
    for (const t of traps) expect(TRAP_TAGS).toContain(t.trap);
  });
  it("each trap fails exactly its own check", () => {
    for (const t of traps) expect(issues(t.read), t.id).toEqual([t.trap]);
  });
  it("every other document passes every check", () => {
    for (const p of parts.filter((x) => !x.trap)) expect(issues(p.read), p.id).toEqual([]);
  });
  it("keeps 45 or more clean W-2s (6.2%, 1.45% and wage base checks all pass on them)", () => {
    const clean = parts.filter((p) => p.read.formType === "W-2" && !p.trap);
    expect(clean.length).toBeGreaterThanOrEqual(45);
  });
});
