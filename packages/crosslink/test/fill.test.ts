import { describe, expect, it } from "vitest";
import { FORM_TYPES_READ } from "@agency/core";
import { FILL_PAYLOAD_KIND, buildSheet, fillPayload, printedOrder, type EntryOrder } from "../src/index.ts";
import { containsTin, fullTins, sample, samples } from "./helpers.ts";

describe("fillPayload", () => {
  it("covers every launch-set form type, entries in sheet order without blanks, no full tax ID by default", () => {
    const all = samples();
    const payload = fillPayload(all.map((s) => s.doc));
    expect(payload.kind).toBe(FILL_PAYLOAD_KIND);
    expect(payload.includesTins).toBe(false);
    expect(new Set(payload.forms.map((f) => f.formType))).toEqual(new Set(FORM_TYPES_READ));
    all.forEach(({ id, doc }, i) => {
      const form = payload.forms[i];
      const sheet = buildSheet(doc);
      expect(form?.entries.map((e) => e.path), id).toEqual(sheet.rows.filter((r) => r.value !== "").map((r) => r.path));
      expect(containsTin(JSON.stringify(form), fullTins(doc)), id).toBeNull();
      for (const e of form?.entries ?? []) {
        if (e.withheld) expect(e.value).toBeNull();
        else expect(typeof e.value).toBe("string");
      }
    });
  });

  it("W-2: ordered labels and values to type, tax IDs withheld unless asked for", () => {
    const doc = sample("w2-004");
    const p = fillPayload(doc);
    const f = p.forms[0];
    expect(f?.crosslinkForm).toBe("FRM W-2");
    expect(f?.orderPending).toBe(false);
    expect(f?.entries.slice(0, 7).map((e) => [e.crosslinkLabel, e.value, e.mode])).toEqual([
      ["b. Employer's Identification Number", null, "type"],
      ["Employer's Name", "Ashgrove Home Health Services Inc.", "type"],
      ["Address", "4471 Quenby St", "type"],
      ["Zip", "93721", "type"],
      ["City, State", "Fresno, CA", "check"],
      ["Wages", "92812.70", "type"],
      ["Box 2 Fed Tax Withheld", "12993.78", "type"],
    ]);
    expect(f?.entries[0]?.withheld).toBe("tin");
    const open = fillPayload(doc, { includeTins: true });
    expect(open.includesTins).toBe(true);
    expect(open.forms[0]?.entries[0]).toMatchObject({ crosslinkLabel: "b. Employer's Identification Number", value: "074665634" });
    expect(open.forms[0]?.entries.find((e) => e.path === "employeeTin")?.value).toBe("986191904");
    expect(open.forms[0]?.entries.find((e) => e.path === "employeeTin")?.withheld).toBeUndefined();
  });

  it("1095-A: the questionnaire X marks and totals first; checkboxes are X", () => {
    const f = fillPayload(sample("1095a-001")).forms[0];
    expect(f?.entries.slice(0, 5).map((e) => e.value)).toEqual(["X", "X", "20330.04", "5339.04", "2132.16"]);
    const r = fillPayload(sample("1099r-002")).forms[0];
    expect(r?.entries.find((e) => e.path === "box7b")?.value).toBe("X");
    expect(r?.entries.find((e) => e.path === "box7c")).toBeUndefined();
  });

  it("carries the reader's flags, so the helper can stop on an unchecked field", () => {
    const doc = sample("1099int-001");
    doc.flags = { box1: ["reads_disagree"] };
    const f = fillPayload(doc).forms[0];
    expect(f?.entries.find((e) => e.path === "box1")?.flagged).toBe(true);
    expect(f?.entries.filter((e) => e.flagged)).toHaveLength(1);
  });

  it("uses a replacement order given as data", () => {
    const captured = JSON.parse(JSON.stringify(printedOrder("1098-E"))) as EntryOrder;
    captured.source = "office-capture K8";
    captured.pending = false;
    captured.steps.reverse();
    const f = fillPayload(sample("1098e-001"), { orders: { "1098-E": captured } }).forms[0];
    expect(f?.orderSource).toBe("office-capture K8");
    expect(f?.entries[0]?.path).toBe("box1");
  });

  it("is plain JSON: survives a round trip unchanged", () => {
    const p = fillPayload(samples().map((s) => s.doc));
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });
});
