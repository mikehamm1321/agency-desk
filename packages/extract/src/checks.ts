// Code checks on one read. A failed check flags the field (`check_failed`, or `not_parsed` when the text is not a
// value of its kind); nothing is ever corrected. Each failure names the check, never the value.
import { parseMoneyToCents } from "@agency/core";
import { isBlank } from "./compare.ts";
import { fields, type Field, type FieldFlag, type ReadType, type ReadValues } from "./values.ts";
import { ADDITIONAL_MEDICARE, MEDICARE_RATE, pctOf, SS_RATE, SS_WAGE_BASE } from "./wagebase.ts";

export type Flag = FieldFlag;
export type CheckName =
  | "money_format" | "count_format" | "year_format" | "percent_format" | "date_format"
  | "tax_year_missing" | "ssn_format" | "ein_format" | "tin_format" | "state_code"
  | "w2_ss_tax" | "w2_wage_base" | "w2_wage_base_unknown_year" | "w2_medicare_tax" | "w2_box1_vs_box5"
  | "div_1b_over_1a" | "r_2a_over_1" | "ssa_net_benefits" | "k_months_sum" | "k_1b_over_1a"
  | "a1095_annual_totals" | "int_withholding_over_income";

export interface CheckFailure {
  path: string;
  check: CheckName;
  flag: Flag;
}

export interface CheckResult {
  flags: Record<string, Flag[]>;
  failures: CheckFailure[];
}

/** USPS codes: states, DC, territories and military post offices. */
export const STATE_CODES = new Set(
  ("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA " +
    "RI SC SD TN TX UT VT VA WA WV WI WY DC PR VI GU AS MP AA AE AP").split(" "),
);

const SSN = /^\d{3}-?\d{2}-?\d{4}$/;
const EIN = /^\d{2}-?\d{7}$/;
/** Recipient copies may show only the last four: "***-**-1234", "XXX-XX-1234", "*****1234". */
const MASKED_TIN = /^(?:[*xX]{3}-?[*xX]{2}-?|[*xX]{2}-?[*xX]{3}|[*xX]{5})\d{4}$/;

/** Keys whose tax ID must be an EIN; every other `tin` box may hold an SSN, ITIN or EIN, masked or not. */
const EIN_ONLY = new Set(["employerEin"]);
const SSN_ONLY = new Set(["employeeTin"]);
/** SSA-1099 box 8: the claim number is the beneficiary's SSN plus a letter suffix (BIC), so it is a tax ID (kind tin). */
const CLAIM_NUMBER = /^\d{3}-?\d{2}-?\d{4}\s?[A-Z]{1,2}\d?$/;
const MASKED_CLAIM = /^(?:[*xX]{3}-?[*xX]{2}-?|[*xX]{5})\d{4}\s?[A-Z]{1,2}\d?$/;

/** Money text to cents for the arithmetic; blank and "NONE" are zero; text that will not parse is null. */
export function moneyCents(v: unknown): number | null {
  if (v == null || typeof v !== "string") return v == null ? 0 : null;
  if (isBlank("money", v)) return 0;
  try {
    return parseMoneyToCents(v) ?? 0;
  } catch {
    return null;
  }
}

function formatCheck(f: Field): CheckName | null {
  if (typeof f.value !== "string" || isBlank(f.kind, f.value)) return null;
  const v = f.value.trim();
  switch (f.kind) {
    case "money":
      return moneyCents(v) == null ? "money_format" : null;
    case "count":
      return /^\d{1,3}(,\d{3})*$|^\d+$/.test(v) ? null : "count_format";
    case "year":
      return /^\d{4}$/.test(v) ? null : "year_format";
    case "percent":
      return /^\d{1,3}(\.\d+)?\s*%?$/.test(v) && Number(v.replace("%", "")) <= 100 ? null : "percent_format";
    case "date":
      return validDate(v) ? null : "date_format";
    default:
      return null;
  }
}

function validDate(v: string): boolean {
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(v);
  let month: number, day: number;
  if (m) { month = Number(m[1]); day = Number(m[2]); } else {
    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return false;
    month = Number(m[2]); day = Number(m[3]);
  }
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

function tinCheck(f: Field, key: string): CheckName | null {
  if (f.kind !== "tin" || typeof f.value !== "string" || isBlank("tin", f.value)) return null;
  const v = f.value.trim();
  if (key === "claimNumber") return CLAIM_NUMBER.test(v) || MASKED_CLAIM.test(v) ? null : "tin_format";
  if (EIN_ONLY.has(key)) return EIN.test(v) ? null : "ein_format";
  if (SSN_ONLY.has(key)) return SSN.test(v) || MASKED_TIN.test(v) ? null : "ssn_format";
  return SSN.test(v) || EIN.test(v) || MASKED_TIN.test(v) ? null : "tin_format";
}

export function checkForm(type: ReadType, values: ReadValues): CheckResult {
  if (values.formType !== type) throw new Error("checkForm: values are for another form type");
  const failures: CheckFailure[] = [];
  const fail = (path: string, check: CheckName, flag: Flag = "check_failed") => failures.push({ path, check, flag });
  const all = fields(values);

  // Every value parses as its kind; tax IDs and states have valid formats.
  for (const f of all) {
    const fmt = formatCheck(f);
    if (fmt) fail(f.path, fmt, "not_parsed");
    const key = f.path.split(".").pop() as string;
    const tin = tinCheck(f, key);
    if (tin) fail(f.path, tin);
    if (f.kind === "state" && typeof f.value === "string" && !isBlank("state", f.value) && !STATE_CODES.has(f.value.trim().toUpperCase())) {
      fail(f.path, "state_code");
    }
  }
  if (type !== "ID" && (values.taxYear == null || !/^\d{4}$/.test(values.taxYear))) fail("taxYear", "tax_year_missing");

  const b = values.boxes;
  const c = (k: string) => moneyCents(b[k]);
  /** Runs an arithmetic check only when every amount it needs parsed (unparsed ones are already flagged). */
  const arith = (keys: string[], test: (...cents: number[]) => boolean, path: string, check: CheckName) => {
    const cents = keys.map(c);
    if (cents.every((x): x is number => x != null) && !test(...cents)) fail(path, check);
  };

  switch (type) {
    case "W-2": {
      // Box 4 is 6.2% of social security wages plus social security tips (box 3 + box 7), within 1 cent.
      arith(["box3", "box7", "box4"], (b3, b7, b4) => Math.abs(b4 - pctOf(b3 + b7, SS_RATE.num, SS_RATE.den)) <= 1, "box4", "w2_ss_tax");
      // Box 3 + box 7 is at most that year's wage base.
      const year = Number(values.taxYear);
      const base = SS_WAGE_BASE[year];
      if (base == null) {
        if (!isBlank("money", b.box3 ?? null)) fail("box3", "w2_wage_base_unknown_year");
      } else {
        arith(["box3", "box7"], (b3, b7) => b3 + b7 <= base, "box3", "w2_wage_base");
      }
      // Box 6 is 1.45% of box 5 within 1 cent; above $200,000 it may also hold the 0.9% Additional Medicare Tax.
      arith(["box5", "box6"], (b5, b6) => {
        const plain = pctOf(b5, MEDICARE_RATE.num, MEDICARE_RATE.den);
        if (Math.abs(b6 - plain) <= 1) return true;
        const extra = pctOf(Math.max(0, b5 - ADDITIONAL_MEDICARE.threshold), ADDITIONAL_MEDICARE.num, ADDITIONAL_MEDICARE.den);
        return b5 > ADDITIONAL_MEDICARE.threshold && Math.abs(b6 - (plain + extra)) <= 1;
      }, "box6", "w2_medicare_tax");
      // Box 1 is Medicare wages less pre-tax deferrals: a plausibility check (never above box 5, not below half of it).
      if (!isBlank("money", b.box1 ?? null) && !isBlank("money", b.box5 ?? null)) {
        arith(["box1", "box5"], (b1, b5) => b1 <= b5 + 1 && b1 >= b5 / 2, "box1", "w2_box1_vs_box5");
      }
      break;
    }
    case "1099-DIV":
      arith(["box1a", "box1b"], (a, q) => q <= a, "box1b", "div_1b_over_1a");
      break;
    case "1099-R":
      if (!isBlank("money", b.box2a ?? null)) arith(["box1", "box2a"], (g, t) => t <= g, "box2a", "r_2a_over_1");
      break;
    case "SSA-1099":
      arith(["box3", "box4", "box5"], (paid, repaid, net) => net === paid - repaid, "box5", "ssa_net_benefits");
      break;
    case "1099-K": {
      const months = "abcdefghijkl".split("").map((x) => `box5${x}`);
      arith(["box1a", ...months], (total, ...m) => m.reduce((s, x) => s + x, 0) === total, "box1a", "k_months_sum");
      arith(["box1a", "box1b"], (total, cnp) => cnp <= total, "box1b", "k_1b_over_1a");
      break;
    }
    case "1095-A": {
      const rows = values.groups.months ?? [];
      const totalIndex = rows.findIndex((r) => typeof r.month === "string" && r.month.trim() === "13");
      const monthly = rows.filter((_, i) => i !== totalIndex);
      if (rows.length > 0) {
        for (const col of ["premium", "slcsp", "advancePtc"]) {
          const cents = monthly.map((r) => moneyCents(r[col]));
          const total = totalIndex >= 0 ? moneyCents(rows[totalIndex]?.[col]) : null;
          if (totalIndex < 0) { fail("months", "a1095_annual_totals"); break; }
          if (total == null || cents.some((x) => x == null)) continue;
          const sum = (cents as number[]).reduce((s, x) => s + x, 0);
          if (sum !== total) fail(`months.${totalIndex}.${col}`, "a1095_annual_totals");
        }
      }
      break;
    }
    case "1099-INT":
      arith(["box1", "box3", "box8", "box4"], (i1, i3, i8, w) => w <= i1 + i3 + i8, "box4", "int_withholding_over_income");
      break;
    default:
      break;
  }

  const flags: Record<string, Flag[]> = {};
  for (const f of failures) {
    const list = (flags[f.path] ??= []);
    if (!list.includes(f.flag)) list.push(f.flag);
  }
  return { flags, failures };
}
