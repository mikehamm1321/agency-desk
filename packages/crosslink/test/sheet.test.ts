import { describe, expect, it } from "vitest";
import { FORM_SPECS, FORM_TYPES_READ, parseMoneyToCents } from "@agency/core";
import { buildSheet, maskTin, revealTin, scrubTins, splitAddress, type HandoffDocument, type Sheet } from "../src/index.ts";
import { containsTin, fullTins, sample, samples } from "./helpers.ts";

/** Every non-blank value of a document must reach the sheet, under its path, as the same value. */
function assertCarriesEveryValue(doc: HandoffDocument, sheet: Sheet, id: string) {
  const spec = FORM_SPECS[doc.formType];
  const check = (path: string, kind: string, v: unknown) => {
    if (v === null || v === false || v === "") return;
    const rows = sheet.rows.filter((r) => r.path === path);
    expect(rows.length, `${id} ${path} missing from the sheet`).toBeGreaterThan(0);
    // Lines of a split name and address box, put back in printed order.
    const printedOrder = ["name", "name2", "street", "cityState", "zip"];
    const ordered = rows[0]?.part ? [...rows].sort((a, b) => printedOrder.indexOf(a.part ?? "") - printedOrder.indexOf(b.part ?? "")) : rows;
    const value = ordered.map((r) => r.value).join("\n");
    if (kind === "tin") expect(value, `${id} ${path}`).toBe(maskTin(v as string));
    else if (kind === "money") {
      const printed = /^none$/i.test(String(v)) ? 0 : parseMoneyToCents(v as string);
      expect(value === "" ? 0 : parseMoneyToCents(value), `${id} ${path}`).toBe(printed);
    } else if (kind === "checkbox") expect(value).toBe("X");
    else if (rows.length > 1) expect(value.replace(/[\s,]/g, ""), `${id} ${path}`).toBe(String(v).replace(/[\s,]/g, ""));
    else if (doc.formType === "SSA-1099" && path === "claimNumber") expect(value).toBe(maskTin(v as string));
    else expect(value, `${id} ${path}`).toBe(String(v).trim());
  };
  for (const b of spec.boxes) check(b.key, b.kind, doc.boxes[b.key]);
  for (const g of spec.groups) (doc.groups[g.key] ?? []).forEach((row, i) => {
    for (const b of g.boxes) {
      if (g.key === "months" && b.key === "month") continue; // shown in the row heading
      check(`${g.key}.${i}.${b.key}`, b.kind, row[b.key]);
    }
  });
}

describe("buildSheet on the committed samples", () => {
  const all = samples();

  it("covers all 14 launch-set form types", () => {
    expect(new Set(all.map((s) => s.doc.formType))).toEqual(new Set(FORM_TYPES_READ));
  });

  for (const { id, doc } of all) {
    it(`${id}: every value in entry order, no full tax ID`, () => {
      const sheet = buildSheet(doc);
      expect(sheet.formType).toBe(doc.formType);
      expect(sheet.title).toBe(FORM_SPECS[doc.formType].title);
      expect(sheet.revealed).toBe(false);
      expect(sheet.checked).toEqual({ by: "Ana Preparer", at: "2027-02-03T17:20:00Z" });
      assertCarriesEveryValue(doc, sheet, id);
      expect(sheet.rows.every((r) => !r.flagged)).toBe(true);
      const tins = fullTins(doc);
      expect(containsTin(JSON.stringify(sheet), tins), `${id}: a full tax ID ending`).toBeNull();
      for (const r of sheet.rows.filter((x) => x.tin && x.value !== "")) {
        expect(r.value.replace(/\D/g, "").length).toBeLessThanOrEqual(4);
        expect(r.typed).toBe("");
      }
    });
  }
});

describe("sheet values", () => {
  it("W-2: employer split into the lines CrossLink asks for, money as printed, TINs masked", () => {
    const sheet = buildSheet(sample("w2-004"));
    const at = (path: string, part?: string) => sheet.rows.find((r) => r.path === path && r.part === part);
    expect(at("employerEin")?.value).toBe("**-***5634");
    expect(at("employerName", "name")?.value).toBe("Ashgrove Home Health Services Inc.");
    expect(at("employerName", "name2")?.value).toBe("");
    expect(at("employerName", "street")?.value).toBe("4471 Quenby St");
    expect(at("employerName", "zip")?.value).toBe("93721");
    expect(at("employerName", "cityState")?.value).toBe("Fresno, CA");
    expect(at("box1")).toMatchObject({ label: "Wages", box: "1", value: "92,812.70", typed: "92812.70", mode: "type" });
    expect(at("box3")?.mode).toBe("check");
    expect(at("employeeTin")?.value).toBe("***-**-1904");
    expect(sheet.issuer).toBe("Ashgrove Home Health Services Inc.");
    expect(sheet.issuerRole).toBe("Employer");
    expect(sheet.crosslinkForm).toBe("FRM W-2");
    expect(sheet.orderPending).toBe(false);
  });

  it("money: commas and cents added, whole dollars kept as dollars, SSA NONE is blank", () => {
    const m = buildSheet(sample("1098-001"));
    expect(m.rows.find((r) => r.path === "box1")?.value).toBe("7,678.26");
    expect(m.rows.find((r) => r.path === "box2")?.value).toBe("219,378.88");
    const r = buildSheet(sample("1099r-002"));
    expect(r.rows.find((x) => x.path === "box1")?.value).toBe("11,708.00");
    const ssa = buildSheet(sample("ssa1099-001"));
    expect(ssa.rows.find((x) => x.path === "box4")?.value).toBe("");
    expect(ssa.rows.find((x) => x.path === "box4")?.flagged).toBe(false);
  });

  it("SSA claim number holds the SSN: masked like a tax ID", () => {
    const doc = sample("ssa1099-001");
    const sheet = buildSheet(doc);
    const claim = sheet.rows.find((r) => r.path === "claimNumber");
    expect(claim?.tin).toBe(true);
    expect(claim?.value).toBe("***-**-1287A");
    expect(revealTin(doc, "claimNumber")).toBe(doc.boxes.claimNumber);
  });

  it("an already truncated TIN stays truncated", () => {
    expect(buildSheet(sample("w2-050")).rows.find((r) => r.path === "employeeTin")?.value).toBe("***-**-6648");
  });

  it("marks rows the reader flagged, unreadable paths, and money that does not parse", () => {
    const doc = sample("w2-001");
    doc.flags = { box4: ["check_failed"], "states.1.box16": ["reads_disagree"], employerName: ["reads_disagree"] };
    doc.unreadable = ["box2"];
    doc.boxes.box1 = "52,34O.18";
    const sheet = buildSheet(doc);
    const flagged = sheet.rows.filter((r) => r.flagged).map((r) => `${r.path}${r.part ? `#${r.part}` : ""}:${r.flags.join("+")}`);
    expect(flagged).toEqual([
      "employerName#name:reads_disagree", "employerName#name2:reads_disagree", "employerName#street:reads_disagree",
      "employerName#zip:reads_disagree", "employerName#cityState:reads_disagree",
      "box1:not_parsed", "box2:unreadable", "box4:check_failed", "states.1.box16:reads_disagree",
    ]);
    expect(sheet.rows.find((r) => r.path === "box1")?.value).toBe("52,34O.18");
  });

  it("a name and address box with no City, ST ZIP line goes whole on the first line, marked", () => {
    const doc = sample("w2-004");
    doc.boxes.employerName = "Ashgrove Home Health\nsomewhere";
    const rows = buildSheet(doc).rows.filter((r) => r.path === "employerName");
    expect(rows[0]).toMatchObject({ part: "name", value: "Ashgrove Home Health\nsomewhere", flagged: true, flags: ["not_parsed"] });
    expect(rows.slice(1).every((r) => r.value === "" && r.flagged)).toBe(true);
  });

  it("reveal: true is the only way full TINs reach the sheet", () => {
    const doc = sample("1095a-002");
    const tins = fullTins(doc);
    expect(tins.length).toBe(5);
    expect(containsTin(JSON.stringify(buildSheet(doc)), tins)).toBeNull();
    expect(containsTin(JSON.stringify(buildSheet(doc, { reveal: false })), tins)).toBeNull();
    const open = buildSheet(doc, { reveal: true });
    expect(open.revealed).toBe(true);
    expect(open.rows.find((r) => r.path === "recipientTin")).toMatchObject({ value: "918-46-3755", typed: "918463755" });
    expect(open.rows.find((r) => r.path === "coveredIndividuals.2.tin")?.value).toBe("927-46-8061");
  });

  it("revealTin gives one field's full value and refuses fields that are not tax IDs", () => {
    const doc = sample("1095a-002");
    expect(revealTin(doc, "spouseTin")).toBe("370-00-9968");
    expect(revealTin(doc, "coveredIndividuals.1.tin")).toBe("370-00-9968");
    expect(revealTin(doc, "coveredIndividuals.9.tin")).toBeNull();
    expect(() => revealTin(doc, "policyNumber")).toThrow(/not a tax ID field/);
    expect(() => revealTin(doc, "coveredIndividuals.0.name")).toThrow(/not a tax ID field/);
    expect(() => revealTin(doc, "nope")).toThrow(/not a tax ID field/);
  });

  it("a tax ID repeated in a text box (or the issuer name) is masked there too", () => {
    const doc = sample("1099nec-001");
    doc.boxes.accountNumber = "ACCT 999 47 1409-B";
    doc.issuer = "Payer 999-47-1409";
    const sheet = buildSheet(doc);
    expect(sheet.rows.find((r) => r.path === "accountNumber")?.value).toBe("ACCT *** ** 1409-B");
    expect(sheet.issuer).toBe("Payer ***-**-1409");
    expect(scrubTins("x 999471409 y", ["999-47-1409"])).toBe("x *****1409 y");
  });

  it("splitAddress reads name, second line, street and City, ST ZIP, ignoring a phone line", () => {
    expect(splitAddress("Acme Payroll\nc/o Finance Dept\n12 Main St Ste 4\nSalinas, CA 93901-1234\n(831) 555-0100")).toEqual({
      name: "Acme Payroll", name2: "c/o Finance Dept", street: "12 Main St Ste 4", cityState: "Salinas, CA", zip: "93901-1234",
    });
    expect(splitAddress("Acme\nSalinas CA 93901")).toEqual({ name: "Acme", name2: "", street: "", cityState: "Salinas, CA", zip: "93901" });
    expect(splitAddress("Acme\n12 Main")).toBeNull();
  });
});
