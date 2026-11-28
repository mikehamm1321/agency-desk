import { describe, expect, it } from "vitest";
import { checkForm, moneyCents } from "../src/checks.ts";
import { SS_WAGE_BASE } from "../src/wagebase.ts";
import type { ReadType, ReadValues, Row } from "../src/values.ts";
import { partsOf, sampleIndex } from "./helpers.ts";

const SAMPLES = sampleIndex().flatMap((d) => partsOf(d.id).map((p) => ({ id: d.id, ...p })));
const base = (type: ReadType): ReadValues => {
  const p = SAMPLES.find((x) => x.read.formType === type && !x.trap);
  if (!p) throw new Error(`no clean ${type} sample`);
  return JSON.parse(JSON.stringify(p.read)) as ReadValues;
};
const checks = (v: ReadValues) => checkForm(v.formType, v).failures.map((f) => `${f.path}:${f.check}:${f.flag}`);

describe("the samples", () => {
  it("every clean sample passes every check", () => {
    for (const p of SAMPLES.filter((x) => !x.trap)) expect(checks(p.read), p.id).toEqual([]);
  });
  it("every trap sample fails exactly the check its trap names", () => {
    const want: Record<string, string> = {
      box4_not_6_2_percent: "box4:w2_ss_tax:check_failed",
      ssa_box5_not_3_minus_4: "box5:ssa_net_benefits:check_failed",
    };
    const traps = SAMPLES.filter((x) => x.trap);
    expect(traps.length).toBeGreaterThan(0);
    for (const p of traps) expect(checks(p.read), p.id).toEqual([want[p.trap as string]]);
  });
});

describe("money and formats", () => {
  it("unparseable money flags not_parsed and is not auto-corrected", () => {
    const v = base("1099-NEC");
    v.boxes.box1a = "1,2O4.50";
    expect(checks(v)).toEqual(["box1a:money_format:not_parsed"]);
    expect(v.boxes.box1a).toBe("1,2O4.50");
  });
  it("SSA 'NONE' is blank, not a parse failure", () => {
    expect(moneyCents("NONE")).toBe(0);
    const v = base("SSA-1099");
    v.boxes.box4 = "NONE";
    v.boxes.box5 = v.boxes.box3 ?? null;
    v.boxes.box6 = "NONE";
    expect(checks(v)).toEqual([]);
  });
  it("money in group rows is checked too", () => {
    const v = base("W-2");
    (v.groups.states as Row[])[0] = { ...(v.groups.states as Row[])[0], box17: "36O.21" };
    expect(checks(v)).toContain("states.0.box17:money_format:not_parsed");
  });
  it("counts, years, percents and dates must parse as their kind", () => {
    const k = base("1099-K");
    k.boxes.box3 = "4,2O8";
    expect(checks(k)).toEqual(["box3:count_format:not_parsed"]);
    const r = base("1099-R");
    r.boxes.box11 = "20X0";
    r.boxes.box9a = "120%";
    r.boxes.box13 = "13/45/2026";
    expect(checks(r)).toEqual(["box9a:percent_format:not_parsed", "box11:year_format:not_parsed", "box13:date_format:not_parsed"]);
    r.boxes.box11 = "2020"; r.boxes.box9a = "50%"; r.boxes.box13 = "2026-03-01";
    expect(checks(r)).toEqual([]);
  });
  it("tax year must be present (not on an ID)", () => {
    const v = base("1098");
    v.taxYear = null;
    expect(checks(v)).toEqual(["taxYear:tax_year_missing:check_failed"]);
    const id = base("ID");
    id.taxYear = null;
    expect(checks(id)).toEqual([]);
  });
});

describe("tax IDs and states", () => {
  it("SSN, EIN and masked formats", () => {
    const v = base("W-2");
    for (const ok of ["123-45-6789", "123456789", "***-**-6789", "XXX-XX-6789"]) {
      v.boxes.employeeTin = ok;
      expect(checks(v), ok).toEqual([]);
    }
    v.boxes.employeeTin = "12-3456789";
    expect(checks(v)).toEqual(["employeeTin:ssn_format:check_failed"]);
    v.boxes.employeeTin = "123-45-6789";
    v.boxes.employerEin = "123-45-6789";
    expect(checks(v)).toEqual(["employerEin:ein_format:check_failed"]);
  });
  it("a 1099 recipient may have an SSN or an EIN, but not garbage", () => {
    const v = base("1099-NEC");
    v.boxes.recipientTin = "12-3456789";
    expect(checks(v)).toEqual([]);
    v.boxes.recipientTin = "12-345";
    expect(checks(v)).toEqual(["recipientTin:tin_format:check_failed"]);
  });
  it("state codes must be USPS codes", () => {
    const v = base("1099-INT");
    (v.groups.states as Row[])[0] = { ...(v.groups.states as Row[])[0], state: "CF" };
    expect(checks(v)).toEqual(["states.0.state:state_code:check_failed"]);
    (v.groups.states as Row[])[0] = { ...(v.groups.states as Row[])[0], state: "pr" };
    expect(checks(v)).toEqual([]);
  });
});

/** A W-2 with given box 3, 4, 5, 6, 7 (cents) and box 1 at box 5. */
function w2(b3: number, b4: number, b5: number, b6: number, b7 = 0, year = "2026"): ReadValues {
  const v = base("W-2");
  const m = (c: number) => (c / 100).toFixed(2);
  Object.assign(v.boxes, { box1: m(b5), box3: m(b3), box4: m(b4), box5: m(b5), box6: m(b6), box7: b7 ? m(b7) : null });
  v.taxYear = year;
  return v;
}

describe("W-2 arithmetic", () => {
  it("box 4 = 6.2% of box 3 + box 7 (tips), within 1 cent", () => {
    expect(checks(w2(5_000_000, 310_000, 5_000_000, 72_500))).toEqual([]);
    expect(checks(w2(5_000_000, 310_001, 5_000_000, 72_500))).toEqual([]);
    expect(checks(w2(5_000_000, 310_002, 5_000_000, 72_500))).toEqual(["box4:w2_ss_tax:check_failed"]);
    // With $1,000 of social security tips the tax is 6.2% of $51,000.
    expect(checks(w2(5_000_000, 316_200, 5_100_000, 73_950, 100_000))).toEqual([]);
    expect(checks(w2(5_000_000, 310_000, 5_100_000, 73_950, 100_000))).toEqual(["box4:w2_ss_tax:check_failed"]);
  });
  it("box 3 + box 7 at most the wage base of that tax year", () => {
    const at = SS_WAGE_BASE[2026] as number;
    expect(checks(w2(at, Math.round(at * 0.062), 25_000_000, 362_500 + 45_000))).toEqual([]);
    expect(checks(w2(at + 100, Math.round((at + 100) * 0.062), 25_000_000, 362_500 + 45_000))).toEqual(["box3:w2_wage_base:check_failed"]);
    // 2026 base in a 2025 W-2 is over that year's base.
    const y25 = w2(at, Math.round(at * 0.062), 25_000_000, 362_500 + 45_000, 0, "2025");
    expect(checks(y25)).toEqual(["box3:w2_wage_base:check_failed"]);
    expect(checks(w2(5_000_000, 310_000, 5_000_000, 72_500, 0, "2031"))).toEqual(["box3:w2_wage_base_unknown_year:check_failed"]);
  });
  it("box 6 = 1.45% of box 5; above $200,000 the 0.9% Additional Medicare Tax is allowed, not required", () => {
    expect(checks(w2(5_000_000, 310_000, 5_000_000, 72_501))).toEqual([]);
    expect(checks(w2(5_000_000, 310_000, 5_000_000, 72_600))).toEqual(["box6:w2_medicare_tax:check_failed"]);
    const b5 = 25_000_000; // $250,000: 1.45% = 3,625.00, plus 0.9% of $50,000 = 450.00
    const at = SS_WAGE_BASE[2026] as number;
    const b4 = Math.round(at * 0.062);
    expect(checks(w2(at, b4, b5, 362_500 + 45_000))).toEqual([]);
    expect(checks(w2(at, b4, b5, 362_500))).toEqual([]);
    expect(checks(w2(at, b4, b5, 362_500 + 20_000))).toEqual(["box6:w2_medicare_tax:check_failed"]);
    // Under $200,000 the extra is not allowed.
    expect(checks(w2(5_000_000, 310_000, 5_000_000, 72_500 + 100))).toEqual(["box6:w2_medicare_tax:check_failed"]);
  });
  it("box 1 is never above box 5 nor below half of it", () => {
    const v = w2(5_000_000, 310_000, 5_000_000, 72_500);
    v.boxes.box1 = "50,000.02";
    expect(checks(v)).toEqual(["box1:w2_box1_vs_box5:check_failed"]);
    v.boxes.box1 = "24,000.00";
    expect(checks(v)).toEqual(["box1:w2_box1_vs_box5:check_failed"]);
    v.boxes.box1 = "40,000.00";
    expect(checks(v)).toEqual([]);
  });
  it("an amount that did not parse skips the arithmetic (it is already flagged)", () => {
    const v = w2(5_000_000, 310_000, 5_000_000, 72_500);
    v.boxes.box3 = "5O,000.00";
    expect(checks(v)).toEqual(["box3:money_format:not_parsed"]);
  });
});

describe("totals the forms define", () => {
  it("1099-DIV 1b at most 1a", () => {
    const v = base("1099-DIV");
    v.boxes.box1a = "100.00"; v.boxes.box1b = "100.01";
    expect(checks(v)).toEqual(["box1b:div_1b_over_1a:check_failed"]);
  });
  it("1099-R 2a at most box 1, unless 2a is blank", () => {
    const v = base("1099-R");
    v.boxes.box1 = "1,000.00"; v.boxes.box2a = "1,000.01";
    expect(checks(v)).toEqual(["box2a:r_2a_over_1:check_failed"]);
    v.boxes.box2a = null;
    expect(checks(v)).toEqual([]);
  });
  it("SSA-1099 box 5 = box 3 - box 4", () => {
    const v = base("SSA-1099");
    v.boxes.box3 = "10,000.00"; v.boxes.box4 = "250.00"; v.boxes.box5 = "9,750.00";
    expect(checks(v)).toEqual([]);
    v.boxes.box5 = "9,750.01";
    expect(checks(v)).toEqual(["box5:ssa_net_benefits:check_failed"]);
  });
  it("1099-K months add up to 1a; 1b at most 1a", () => {
    const v = base("1099-K");
    for (const x of "abcdefghijkl") v.boxes[`box5${x}`] = "100.00";
    v.boxes.box1a = "1,200.00"; v.boxes.box1b = null;
    expect(checks(v)).toEqual([]);
    v.boxes.box5c = "100.01";
    expect(checks(v)).toEqual(["box1a:k_months_sum:check_failed"]);
    v.boxes.box5c = "100.00"; v.boxes.box1b = "1,200.01";
    expect(checks(v)).toEqual(["box1b:k_1b_over_1a:check_failed"]);
  });
  it("1095-A annual totals (line 33) are the sum of the months", () => {
    const v = base("1095-A");
    const rows = v.groups.months as Row[];
    const total = rows.findIndex((r) => r.month === "13");
    expect(total).toBeGreaterThan(0);
    expect(checks(v)).toEqual([]);
    rows[total] = { ...rows[total], slcsp: "1.00" };
    expect(checks(v)).toEqual([`months.${total}.slcsp:a1095_annual_totals:check_failed`]);
    v.groups.months = rows.filter((r) => r.month !== "13");
    expect(checks(v)).toEqual(["months:a1095_annual_totals:check_failed"]);
  });
  it("1099-INT withholding at most the interest", () => {
    const v = base("1099-INT");
    v.boxes.box1 = "100.00"; v.boxes.box3 = null; v.boxes.box8 = null; v.boxes.box4 = "100.01";
    expect(checks(v)).toEqual(["box4:int_withholding_over_income:check_failed"]);
  });
  it("box 12 and TTOC codes are never checked against a list", () => {
    const v = base("W-2");
    v.groups.box12 = [{ code: "ZZ", amount: "1.00" }];
    v.groups.box14b = [{ code: "999" }];
    expect(checks(v)).toEqual([]);
  });
});

describe("failures name the check, never the value", () => {
  it("serialized failures hold no digits of the value", () => {
    const v = base("1099-NEC");
    v.boxes.box1a = "98,765.4X";
    v.boxes.recipientTin = "98-76";
    const text = JSON.stringify(checkForm("1099-NEC", v));
    expect(text).not.toMatch(/98/);
  });
});
