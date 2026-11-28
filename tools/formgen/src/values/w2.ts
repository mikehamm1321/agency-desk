// W-2 values that hang together like a real payroll year (tax year 2026).
import { address, ein, fullName, INCOME_TAX_STATES, party, person, printTin, ssn, stateEmployerId, ttocCodes, type Party } from "../fake.ts";
import type { Rng } from "../rng.ts";
import { addressText, blankRead, fit, money, partyText, pct, row, type Draft, type Flags } from "../types.ts";

export const SS_WAGE_BASE_2026 = 18_450_000; // $184,500.00
export const ADDITIONAL_MEDICARE_THRESHOLD = 20_000_000; // $200,000.00 (employer withholds 0.9% above it)

/** Medicare tax withheld on Medicare wages, including the 0.9% additional tax over $200,000. */
export function medicareTax(box5: number): number {
  return pct(box5, 145, 10_000) + pct(Math.max(0, box5 - ADDITIONAL_MEDICARE_THRESHOLD), 9, 1000);
}

interface Code12 { code: string; cents: number }

export function w2(rng: Rng, f: Flags): Draft {
  const style = f.style === "whole" ? "comma" : f.style; // payroll systems print cents on W-2s
  const read = blankRead("W-2", "2026");
  const tags: string[] = [];
  const b = read.boxes;

  const emp = person(rng, { spanish: f.spanish, long: f.long });
  tags.push(...emp.tags);
  const home = address(rng, { poBox: f.poBox, state: rng.chance(0.85) ? "CA" : undefined });
  if (home.poBox) tags.push("po_box");
  const employee: Party = { ...home, name: fullName(emp), phone: "" };
  const employer = party(rng, "employer", { phone: false, poBox: rng.chance(0.08) });
  if (f.maskTin) tags.push("truncated_tin");

  b.employeeTin = printTin(ssn(rng), !!f.maskTin);
  b.employerEin = ein(rng);
  b.employerName = partyText(employer, false);
  b.controlNumber = rng.chance(0.35) ? `${rng.pick(["", "A", "C", "00"])}${rng.digits(rng.int(4, 7))}` : null;
  b.employeeName = fullName(emp);
  b.employeeAddress = addressText(employee);

  // Pay: gross, pre-tax deductions, codes.
  const highEarner = f.trap === "box3_over_wage_base" || (f.rich ? rng.chance(0.3) : rng.chance(0.07));
  const gross = highEarner ? rng.cents(190_000, 320_000) : f.rich ? rng.cents(48_000, 170_000) : rng.cents(6_500, 150_000);
  const cafeteria = rng.chance(f.rich ? 1 : 0.55) ? Math.min(rng.cents(480, 9_600), Math.round(gross * 0.12)) : 0;
  const codes: Code12[] = [];
  const retirement = f.rich || rng.chance(0.5);
  let deferral = 0;
  if (retirement) {
    const kind = f.rich ? "D" : rng.weighted([["D", 6], ["AA", 1], ["E", 1], ["G", 1], ["S", 0.5]] as const);
    const cap = kind === "S" ? 1_700_000 : 2_450_000;
    deferral = Math.min(cap, pct(gross, rng.int(2, 12), 100));
    codes.push({ code: kind, cents: deferral });
    if (kind === "AA") deferral = 0; // Roth deferrals stay in box 1
  }
  const hsa = f.rich || rng.chance(0.15) ? rng.cents(300, 8_750) : 0;
  if (hsa) codes.push({ code: "W", cents: hsa });
  if (f.rich || rng.chance(0.55)) codes.push({ code: "DD", cents: rng.cents(2_400, 26_000) });
  if (f.rich || rng.chance(0.08)) codes.push({ code: "C", cents: rng.cents(24, 900) });
  if (!f.rich && rng.chance(0.05) && codes.length < 4) codes.push({ code: "T", cents: rng.cents(150, 5_000) });
  // 2026 codes: TT qualified overtime compensation (included in box 1).
  const overtime = !f.rich && rng.chance(0.08) && codes.length < 4 ? rng.cents(300, 9_000) : 0;
  if (overtime) codes.push({ code: "TT", cents: overtime });
  codes.splice(4);
  if (f.rich) tags.push("box12_four_codes");

  const tips = !highEarner && rng.chance(0.1) ? rng.cents(400, 18_000) : 0;
  if (tips) tags.push("ss_tips");
  // A tipped worker's W-2 carries the Treasury Tipped Occupation Code(s) in box 14b and code TP (qualified tips) in box 12.
  const tipped = tips > 0 || (!f.rich && (!!f.extras || rng.chance(0.06)));
  if (tipped && codes.length < 4) codes.push({ code: "TP", cents: tips || rng.cents(300, 12_000) });
  const wagesNoTips = gross - cafeteria - hsa;
  const box5 = wagesNoTips + tips;
  let box3 = Math.min(wagesNoTips, SS_WAGE_BASE_2026 - tips);
  if (f.trap === "box3_over_wage_base") box3 = wagesNoTips; // trap: not capped at the wage base
  const realBox1 = box5 - deferral;
  let box1 = realBox1;
  let box4 = pct(box3 + tips, 62, 1000);
  let box6 = medicareTax(box5);
  if (box5 > ADDITIONAL_MEDICARE_THRESHOLD) tags.push("additional_medicare");
  const box2 = box1 < 2_500_000 && rng.chance(0.25) ? 0 : pct(box1, rng.int(3, 21), 100);
  const box8 = rng.chance(0.03) ? rng.cents(200, 6_000) : 0;
  const box10 = rng.chance(0.07) ? Math.min(750_000, rng.cents(800, 7_500)) : 0;
  const box11 = highEarner && rng.chance(0.25) ? rng.cents(5_000, 60_000) : 0;

  if (f.trap === "box4_not_6_2_percent") box4 += rng.pick([1, -1]) * rng.int(1_000, Math.max(1_100, Math.round(box4 * 0.3)));
  if (f.trap === "box6_not_1_45_percent") box6 += rng.pick([1, -1]) * rng.int(500, Math.max(600, Math.round(box6 * 0.4)));
  if (f.trap === "box1_implausible") box1 = box5 * 10 + rng.int(0, 99);

  const m = (c: number) => money(fit(c, style), style);
  const opt = (c: number) => (c ? m(c) : f.zeros ? m(0) : null);
  if (f.zeros) tags.push("zero_vs_blank");
  b.box1 = m(box1);
  b.box2 = opt(box2);
  b.box3 = m(box3);
  b.box4 = m(box4);
  b.box5 = m(box5);
  b.box6 = m(box6);
  b.box7 = opt(tips);
  b.box8 = opt(box8);
  b.box10 = opt(box10);
  b.box11 = opt(box11);
  b.box13Statutory = rng.chance(0.02);
  b.box13Retirement = codes.some((c) => ["D", "E", "G", "S", "AA"].includes(c.code));
  b.box13SickPay = rng.chance(0.02);
  read.groups.box12 = codes.map((c) => row("W-2", "box12", { code: c.code, amount: m(c.cents) }));

  // State lines.
  const homeState = INCOME_TAX_STATES.includes(home.state) ? home.state : "CA";
  const lines = f.rich ? 2 : (f.stateLines ?? (rng.chance(0.08) ? 2 : 1));
  const states = lines >= 2 ? [homeState, rng.pick(INCOME_TAX_STATES.filter((s) => s !== homeState))] : lines === 1 ? [homeState] : [];
  const split = states.length === 2 ? pct(realBox1, rng.int(25, 80), 100) : realBox1;
  read.groups.states = states.map((st, i) => {
    const wages = i === 0 ? split : realBox1 - split;
    const local = st === "OR" && rng.chance(0.5);
    return row("W-2", "states", {
      state: st,
      stateId: stateEmployerId(rng, st),
      box16: m(wages),
      box17: m(pct(wages, rng.int(10, 80), 1000)),
      box18: local ? m(wages) : null,
      box19: local ? m(pct(wages, 8237, 1_000_000)) : null,
      locality: local ? "TRIMET" : null,
    });
  });
  if (states.length === 2) tags.push("two_state_lines");

  // Box 14: California SDI and the odd union due.
  const box14: Array<{ label: string; cents: number }> = [];
  if (states.includes("CA") && (f.rich || rng.chance(0.6))) box14.push({ label: "CASDI", cents: pct(box5, 13, 1000) });
  if (rng.chance(f.rich ? 0.6 : 0.1)) box14.push({ label: rng.pick(["UNION DUES", "UNIFORMS", "HEALTH", "VPDI"]), cents: rng.cents(60, 1_400) });
  read.groups.box14a = box14.map((x) => row("W-2", "box14a", { label: x.label, amount: m(x.cents) }));
  read.groups.box14b = tipped ? ttocCodes(rng).map((code) => row("W-2", "box14b", { code })) : [];
  if (tipped) tags.push("ttoc");

  return { read, trap: f.trap, tags, parties: { employerName: employer, employeeAddress: employee }, names: { employeeName: emp } };
}
