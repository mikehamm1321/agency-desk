// The arithmetic a real form obeys. A clean document passes every check; a trap document fails exactly the one
// named by its `trap` tag. The tests use this to prove traps are real and the rest are consistent.
import { parseMoneyToCents } from "@agency/core";
import type { ReadOutput, TrapTag } from "./types.ts";
import { medicareTax, SS_WAGE_BASE_2026 } from "./values/w2.ts";

/** Money text to cents; blank and the SSA's "NONE" count as zero. */
export function cents(v: unknown): number {
  if (v == null || v === "NONE") return 0;
  if (typeof v !== "string") throw new Error("not money");
  return parseMoneyToCents(v) ?? 0;
}

export function issues(read: ReadOutput): TrapTag[] {
  const b = read.boxes;
  const out: TrapTag[] = [];
  const c = (k: string) => cents(b[k]);
  switch (read.formType) {
    case "W-2": {
      // Social security tax is 6.2% of social security wages plus social security tips (box 3 + box 7).
      if (Math.abs(c("box4") - Math.round(((c("box3") + c("box7")) * 62) / 1000)) > 1) out.push("box4_not_6_2_percent");
      // Medicare tax is 1.45% of box 5, plus 0.9% additional Medicare tax withheld above $200,000.
      if (Math.abs(c("box6") - medicareTax(c("box5"))) > 1) out.push("box6_not_1_45_percent");
      if (c("box3") + c("box7") > SS_WAGE_BASE_2026) out.push("box3_over_wage_base");
      // Box 1 is box 5 less pre-tax deferrals: never above it, never below half of it.
      if (c("box1") > c("box5") + 1 || c("box1") < c("box5") / 2) out.push("box1_implausible");
      break;
    }
    case "1099-DIV":
      if (c("box1b") > c("box1a")) out.push("div_1b_exceeds_1a");
      break;
    case "1099-R":
      if (b.box2a != null && c("box2a") > c("box1")) out.push("r_2a_exceeds_1");
      break;
    case "SSA-1099":
      if (c("box5") !== c("box3") - c("box4")) out.push("ssa_box5_not_3_minus_4");
      break;
    case "1099-K": {
      const months = "abcdefghijkl".split("").reduce((s, x) => s + c(`box5${x}`), 0);
      if (months !== c("box1a")) out.push("k_months_not_sum_1a");
      break;
    }
    case "1095-A": {
      const rows = read.groups.months ?? [];
      const total = rows.find((r) => r.month === "13");
      const months = rows.filter((r) => r.month !== "13");
      for (const col of ["premium", "slcsp", "advancePtc"]) {
        const sum = months.reduce((s, r) => s + cents(r[col]), 0);
        if (!total || cents(total[col]) !== sum) { out.push("1095a_total_not_sum"); break; }
      }
      break;
    }
    case "1099-INT":
      if (c("box4") > c("box1") + c("box3") + c("box8")) out.push("int_box4_exceeds_income");
      break;
    default:
      break;
  }
  return out;
}
