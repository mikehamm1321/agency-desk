import { describe, expect, it } from "vitest";
import { FORM_SPECS, FORM_TYPES_READ } from "@agency/core";
import { ENTRY_ORDERS, PRINTED_ORDER_SOURCE, buildSheet, checkOrder, entryOrderFor, expandOrder, printedOrder, type EntryOrder } from "../src/index.ts";
import { sample } from "./helpers.ts";

describe("entry orders", () => {
  it("cover all 14 launch-set form types, each with a recorded source and every box shown", () => {
    expect(FORM_TYPES_READ).toHaveLength(14);
    for (const type of FORM_TYPES_READ) {
      const order = ENTRY_ORDERS[type];
      expect(order.formType).toBe(type);
      expect(order.source.length).toBeGreaterThan(5);
      expect(checkOrder(order), type).toEqual([]);
    }
  });

  it("record where each order comes from: the CrossLink guides for W-2, SSA-1099 and 1095-A, else the printed order", () => {
    const sourced = FORM_TYPES_READ.filter((t) => !ENTRY_ORDERS[t].pending).sort();
    expect(sourced).toEqual(["1095-A", "SSA-1099", "W-2"]);
    expect(ENTRY_ORDERS["W-2"].source).toContain("crosslink-tutorials-2025 p.6-8");
    expect(ENTRY_ORDERS["SSA-1099"].source).toContain("crosslink-wiki SSA-1099");
    expect(ENTRY_ORDERS["1095-A"].source).toContain("crosslink-tutorials-2025 p.56");
    for (const t of FORM_TYPES_READ.filter((x) => ENTRY_ORDERS[x].pending)) {
      expect(ENTRY_ORDERS[t].source).toBe(PRINTED_ORDER_SOURCE);
      expect(ENTRY_ORDERS[t].source).toBe("printed-box-order, pending office capture");
    }
  });

  it("W-2: employer EIN, name, address, zip, then wages and box 2; SS and Medicare are compare only", () => {
    const entries = expandOrder(ENTRY_ORDERS["W-2"], sample("w2-001").groups);
    const head = entries.slice(0, 8).map((e) => `${e.path}${e.part ? `#${e.part}` : ""}`);
    expect(head).toEqual([
      "employerEin", "employerName#name", "employerName#name2", "employerName#street", "employerName#zip",
      "employerName#cityState", "box1", "box2",
    ]);
    expect(entries[0]?.crosslinkLabel).toBe("b. Employer's Identification Number");
    for (const k of ["box3", "box4", "box5", "box6"]) expect(entries.find((e) => e.path === k)?.mode).toBe("check");
    expect(entries.find((e) => e.path === "box1")?.mode).toBe("type");
    // Two state lines on w2-001: each is its own set of rows, in order.
    const states = entries.filter((e) => e.groupKey === "states");
    expect(states.map((e) => e.row)).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1]);
    expect(states[0]?.crosslinkLabel).toMatch(/^State line 1: /);
    expect(states[7]?.crosslinkLabel).toMatch(/^State line 2: /);
    // The taxpayer's own boxes come from Client Data.
    for (const k of ["employeeTin", "employeeName", "employeeAddress"]) expect(entries.find((e) => e.path === k)?.mode).toBe("check");
  });

  it("SSA-1099: boxes 3 to 8, then the Medicare premiums, then name and SSN to compare", () => {
    const paths = expandOrder(ENTRY_ORDERS["SSA-1099"], {}).map((e) => e.path);
    expect(paths).toEqual(["box3", "box4", "box5", "box6", "recipientAddress", "claimNumber", "medicarePartB", "medicarePartD", "recipientName", "recipientTin"]);
  });

  it("1095-A: the questionnaire marks, then totals A, B, C from line 33, months for comparison", () => {
    const doc = sample("1095a-001");
    const entries = expandOrder(ENTRY_ORDERS["1095-A"], doc.groups);
    expect(entries.slice(0, 5).map((e) => e.path)).toEqual(["fixed.0", "fixed.1", "months.12.premium", "months.12.slcsp", "months.12.advancePtc"]);
    expect(entries[2]?.crosslinkLabel).toMatch(/^Annual totals \(line 33\): A /);
    const monthly = entries.filter((e) => e.groupKey === "months" && e.row !== 12);
    expect(monthly).toHaveLength(36);
    expect(monthly.every((e) => e.mode === "check")).toBe(true);
    expect(monthly[0]?.crosslinkLabel).toMatch(/^Month 1: /);
  });

  it("printed order is every box in FORM_SPECS order, then each group's rows", () => {
    const o = ENTRY_ORDERS["1099-INT"];
    const boxes = o.steps.filter((s) => "specKey" in s).map((s) => (s as { specKey: string }).specKey);
    expect(boxes).toEqual(FORM_SPECS["1099-INT"].boxes.map((b) => b.key));
    expect(o.pending).toBe(true);
  });

  it("can be replaced by data (an office capture) without code changes", () => {
    const captured = JSON.parse(JSON.stringify(printedOrder("1098-E"))) as EntryOrder;
    captured.source = "office-capture K8 2027-01-15";
    captured.pending = false;
    captured.steps.reverse();
    const sheet = buildSheet(sample("1098e-001"), { order: captured });
    expect(sheet.orderSource).toBe("office-capture K8 2027-01-15");
    expect(sheet.orderPending).toBe(false);
    expect(sheet.rows[0]?.path).toBe("box2");
    expect(entryOrderFor("1098-E", captured)).toBe(captured);
  });

  it("refuses an order that would lose a box, names unknown boxes, or is for another form", () => {
    const broken = JSON.parse(JSON.stringify(printedOrder("1098-E"))) as EntryOrder;
    broken.steps = broken.steps.filter((s) => !("specKey" in s && s.specKey === "box1"));
    broken.steps.push({ specKey: "box99", crosslinkLabel: "x", labelFrom: "form", mode: "type" });
    expect(checkOrder(broken)).toEqual(expect.arrayContaining(["unknown box box99", "missing box box1"]));
    expect(() => entryOrderFor("1098-E", broken)).toThrow(/not usable/);
    expect(() => entryOrderFor("1098", printedOrder("1098-E"))).toThrow(/order is for 1098-E/);
    const noSource = { ...printedOrder("1098-E"), source: "" };
    expect(checkOrder(noSource)).toContain("no source recorded");
    const groupTwice = printedOrder("1099-INT");
    groupTwice.steps.push(groupTwice.steps[groupTwice.steps.length - 1] as EntryOrder["steps"][number]);
    expect(checkOrder(groupTwice)).toContain("group states shown twice");
  });
});
