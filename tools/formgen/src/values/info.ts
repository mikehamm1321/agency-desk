// Values for the information returns (1099 family, 1098 family). Amounts are consistent the way real forms are.
import { address, business, ein, fakeRtn, fullName, INCOME_TAX_STATES, party, person, printTin, ssn, stateEmployerId, ttocCodes, type Party } from "../fake.ts";
import type { Rng } from "../rng.ts";
import { addressText, blankRead, fit, money, partyText, pct, row, type Draft, type Flags, type ReadType, type Row } from "../types.ts";

type IssuerKind = Parameters<typeof party>[1];

interface Base {
  draft: Draft;
  m: (cents: number) => string;
  /** Money text, or blank (null) when zero unless the document prints zeros. */
  opt: (cents: number) => string | null;
  fitc: (cents: number) => number;
  states: string[];
}

function base(rng: Rng, type: ReadType, f: Flags, issuerKind: IssuerKind, taxYear = "2026"): Base {
  const read = blankRead(type, taxYear);
  const tags: string[] = [];
  const issuer = party(rng, issuerKind);
  const who = person(rng, { spanish: f.spanish, long: f.long });
  tags.push(...who.tags);
  const home = address(rng, { poBox: f.poBox });
  if (home.poBox || issuer.poBox) tags.push("po_box");
  if (f.maskTin) tags.push("truncated_tin");
  if (f.corrected) tags.push("corrected");
  if (f.zeros) tags.push("zero_vs_blank");
  if (f.style === "whole") tags.push("whole_dollars");
  const recipient: Party = { ...home, name: fullName(who), phone: "" };
  const b = read.boxes;
  b.issuerName = partyText(issuer, !!issuer.phone);
  b.issuerTin = ein(rng);
  b.recipientName = fullName(who);
  b.recipientAddress = addressText(recipient);
  b.recipientTin = printTin(ssn(rng), !!f.maskTin);
  b.accountNumber = rng.chance(0.55) ? `${rng.pick(["", "XXXX", "ACCT-", ""])}${rng.digits(rng.int(4, 10))}` : null;
  read.corrected = !!f.corrected;
  const style = f.style;
  const fitc = (c: number) => fit(c, style);
  const m = (c: number) => money(fitc(c), style);
  const opt = (c: number) => (c ? m(c) : f.zeros ? m(0) : null);
  const homeState = INCOME_TAX_STATES.includes(home.state) ? home.state : "CA";
  const n = f.stateLines ?? 0;
  const states = n >= 2 ? [homeState, rng.pick(INCOME_TAX_STATES.filter((s) => s !== homeState))] : n === 1 ? [homeState] : [];
  if (states.length) tags.push("state_lines");
  return { draft: { read, trap: f.trap, tags, parties: { issuerName: issuer, recipientAddress: recipient }, names: {} }, m, opt, fitc, states };
}

function splitAmount(total: number, parts: number, rng: Rng): number[] {
  if (parts <= 1) return [total];
  const first = pct(total, rng.int(30, 75), 100);
  return [first, total - first];
}

function stateRows(type: ReadType, s: Base, rng: Rng, income: number, fill: (st: string, id: string, amount: number, tax: number) => Row): Row[] {
  const amounts = splitAmount(income, s.states.length, rng);
  return s.states.map((st, i) => {
    const amount = s.fitc(amounts[i] ?? 0);
    return row(type, "states", fill(st, stateEmployerId(rng, st), amount, s.fitc(pct(amount, rng.int(10, 90), 1000))));
  });
}

export function nec(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1099-NEC", f, "payer");
  const b = s.draft.read.boxes;
  const box1 = s.fitc(rng.cents(600, 140_000));
  const backup = rng.chance(0.08) ? pct(box1, 24, 100) : 0;
  const tips = f.extras || rng.chance(0.1) ? s.fitc(rng.cents(150, 9_000)) : 0; // service workers paid cash tips
  b.box1a = s.m(box1);
  b.box1b = s.opt(tips);
  b.box1d = rng.chance(0.06) ? s.m(rng.cents(200, 12_000)) : s.opt(0);
  b.box2 = rng.chance(0.05);
  b.box3 = rng.chance(0.02) ? s.m(rng.cents(50_000, 300_000)) : null;
  b.box4 = s.opt(backup);
  s.draft.read.groups.box1c = tips ? ttocCodes(rng).map((code) => row("1099-NEC", "box1c", { code })) : [];
  if (tips) s.draft.tags.push("ttoc");
  s.draft.read.groups.states = stateRows("1099-NEC", s, rng, box1, (state, stateId, amount, tax) => ({
    box5: rng.chance(0.4) ? s.m(tax) : null, state, stateId, box7: s.m(amount),
  }));
  return s.draft;
}

export function int(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1099-INT", f, "bank");
  const b = s.draft.read.boxes;
  const box1 = s.fitc(rng.cents(10, 28_000));
  const box3 = rng.chance(0.15) ? s.fitc(rng.cents(20, 9_000)) : 0;
  const box8 = rng.chance(0.12) ? s.fitc(rng.cents(25, 12_000)) : 0;
  let box4 = rng.chance(0.06) ? pct(box1 + box3, 24, 100) : 0;
  if (f.trap === "int_box4_exceeds_income") box4 = box1 + box3 + box8 + s.fitc(rng.cents(50, 2_000));
  const foreign = rng.chance(0.07) ? s.fitc(rng.cents(3, 400)) : 0;
  b.box1 = s.m(box1);
  b.box2 = rng.chance(0.05) ? s.m(rng.cents(5, 600)) : s.opt(0);
  b.box3 = s.opt(box3);
  b.box4 = s.opt(box4);
  b.box5 = rng.chance(0.03) ? s.m(rng.cents(5, 300)) : s.opt(0);
  b.box6 = s.opt(foreign);
  b.box7 = foreign ? rng.pick(["VARIOUS", "CANADA", "RIC"]) : null;
  b.box8 = s.opt(box8);
  b.box9 = box8 && rng.chance(0.3) ? s.m(pct(box8, rng.int(5, 60), 100)) : s.opt(0);
  const brokerage = rng.chance(0.15);
  b.box10 = brokerage && rng.chance(0.5) ? s.m(rng.cents(5, 900)) : s.opt(0);
  b.box11 = brokerage && rng.chance(0.5) ? s.m(rng.cents(5, 900)) : s.opt(0);
  b.box12 = brokerage && rng.chance(0.3) ? s.m(rng.cents(5, 400)) : s.opt(0);
  b.box13 = box8 && rng.chance(0.3) ? s.m(rng.cents(5, 400)) : s.opt(0);
  b.box14 = box8 && rng.chance(0.5) ? "VARIOUS" : null;
  b.payerRtn = f.extras || rng.chance(0.1) ? fakeRtn(rng) : null;
  b.fatca = rng.chance(0.03);
  s.draft.read.groups.states = stateRows("1099-INT", s, rng, box1, (state, stateId, _a, tax) => ({
    state, stateId, box17: rng.chance(0.5) ? s.m(tax) : null,
  }));
  return s.draft;
}

export function div(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1099-DIV", f, "broker");
  const b = s.draft.read.boxes;
  const box1a = s.fitc(rng.cents(15, 60_000));
  let box1b = s.fitc(pct(box1a, rng.int(0, 100), 100));
  if (f.trap === "div_1b_exceeds_1a") box1b = box1a + s.fitc(rng.cents(25, 5_000));
  const box2a = rng.chance(0.45) ? s.fitc(rng.cents(10, 30_000)) : 0;
  const box5 = rng.chance(0.25) ? s.fitc(pct(box1a, rng.int(1, 30), 100)) : 0;
  const foreign = rng.chance(0.3) ? s.fitc(pct(box1a, rng.int(1, 8), 100)) : 0;
  b.box1a = s.m(box1a);
  b.box1b = s.opt(box1b);
  b.box2a = s.opt(box2a);
  b.box2b = box2a && rng.chance(0.1) ? s.m(pct(box2a, rng.int(5, 40), 100)) : s.opt(0);
  b.box2c = s.opt(0);
  b.box2d = box2a && rng.chance(0.05) ? s.m(pct(box2a, rng.int(5, 30), 100)) : s.opt(0);
  b.box2e = s.opt(0);
  b.box2f = s.opt(0);
  b.box3 = rng.chance(0.1) ? s.m(rng.cents(5, 3_000)) : s.opt(0);
  b.box4 = rng.chance(0.05) ? s.m(pct(box1a + box2a, 24, 100)) : s.opt(0);
  b.box5 = s.opt(box5);
  b.box6 = s.opt(0);
  b.box7 = s.opt(foreign);
  b.box8 = foreign ? rng.pick(["VARIOUS", "RIC"]) : null;
  b.box9 = s.opt(0);
  b.box10 = s.opt(0);
  b.box11 = false;
  const exempt = rng.chance(0.15) ? s.fitc(rng.cents(20, 8_000)) : 0;
  b.box12 = s.opt(exempt);
  b.box13 = exempt && rng.chance(0.4) ? s.m(pct(exempt, rng.int(5, 50), 100)) : s.opt(0);
  s.draft.read.groups.states = stateRows("1099-DIV", s, rng, box1a, (state, stateId, _a, tax) => ({
    state, stateId, box16: rng.chance(0.5) ? s.m(tax) : null,
  }));
  return s.draft;
}

export function misc(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1099-MISC", f, "payer");
  const b = s.draft.read.boxes;
  const kind = rng.pick(["rents", "royalties", "other", "medical", "attorney", "crop", "mixed"] as const);
  const amt = (lo: number, hi: number) => s.fitc(rng.cents(lo, hi));
  const v: Record<string, number> = {};
  if (kind === "rents" || kind === "mixed") v.box1 = amt(1_200, 60_000);
  if (kind === "royalties" || kind === "mixed") v.box2 = amt(10, 25_000);
  if (kind === "other") v.box3 = amt(600, 20_000);
  if (kind === "medical") v.box6 = amt(2_000, 150_000);
  if (kind === "attorney") v.box10 = amt(5_000, 250_000);
  if (kind === "crop") v.box9 = amt(1_000, 80_000);
  const income = Object.values(v).reduce((x, y) => x + y, 0);
  for (const k of ["box1", "box2", "box3", "box5", "box6", "box8", "box9", "box10", "box11", "box12", "box15"]) b[k] = s.opt(v[k] ?? 0);
  b.box4 = rng.chance(0.06) ? s.m(pct(income, 24, 100)) : s.opt(0);
  b.box7 = rng.chance(0.04);
  const tips = f.extras || rng.chance(0.08) ? s.fitc(rng.cents(150, 6_000)) : 0;
  b.box13a = s.opt(tips);
  b.box14 = rng.chance(0.06) ? s.m(rng.cents(200, 9_000)) : s.opt(0); // overtime compensation (December 2026 revision)
  b.fatca = rng.chance(0.03);
  s.draft.read.groups.box13b = tips ? ttocCodes(rng).map((code) => row("1099-MISC", "box13b", { code })) : [];
  if (tips) s.draft.tags.push("ttoc");
  s.draft.read.groups.states = stateRows("1099-MISC", s, rng, income, (state, stateId, amount, tax) => ({
    box16: rng.chance(0.4) ? s.m(tax) : null, state, stateId, box18: s.m(amount),
  }));
  return s.draft;
}

export function r(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1099-R", f, "plan");
  const b = s.draft.read.boxes;
  const scenario = rng.pick(["ira", "pension", "rollover", "early", "roth", "annuity"] as const);
  const gross = s.fitc(scenario === "rollover" ? rng.cents(5_000, 400_000) : rng.cents(800, 95_000));
  const employeeContrib = scenario === "annuity" || (scenario === "pension" && rng.chance(0.3)) ? s.fitc(pct(gross, rng.int(5, 40), 100)) : 0;
  let taxable = scenario === "rollover" || scenario === "roth" ? 0 : gross - employeeContrib;
  if (f.trap === "r_2a_exceeds_1") taxable = gross + s.fitc(rng.cents(100, 9_000));
  const excess = (scenario === "ira" || scenario === "early") && (f.extras || rng.chance(0.08)) ? s.fitc(rng.cents(20, 900)) : 0;
  const code = excess ? "8" : { ira: "7", pension: "7", rollover: "G", early: "1", roth: "B", annuity: "7" }[scenario];
  const withheld = scenario === "rollover" ? 0 : s.fitc(pct(taxable || gross, rng.pick([0, 10, 12, 15, 20]), 100));
  b.box1 = s.m(gross);
  b.box2a = scenario === "roth" && rng.chance(0.5) ? null : s.m(taxable);
  b.box2bNotDetermined = scenario === "ira" && rng.chance(0.4);
  b.box2bTotal = scenario === "rollover" || rng.chance(0.2);
  b.box3 = s.opt(0);
  b.box4 = s.opt(withheld);
  b.box5 = s.opt(employeeContrib);
  b.box6 = s.opt(0);
  b.box7a = code;
  b.box7b = scenario === "ira" || scenario === "early";
  b.box7c = false; // Trump account: no distributions in 2026
  b.box7d = s.opt(excess);
  const annuity = scenario === "annuity" && rng.chance(0.3) ? s.fitc(rng.cents(500, 20_000)) : 0;
  b.box8a = s.opt(annuity);
  b.box8b = annuity ? String(rng.int(5, 100)) : null;
  b.box9a = scenario === "pension" && rng.chance(0.2) ? String(rng.int(10, 100)) : null;
  b.box9b = employeeContrib && rng.chance(0.4) ? s.m(employeeContrib * rng.int(3, 12)) : null;
  b.box10 = s.opt(0);
  b.box11 = scenario === "roth" ? String(rng.int(2008, 2021)) : null;
  b.box12 = false;
  b.box13 = rng.chance(0.08) ? `${String(rng.int(1, 12)).padStart(2, "0")}/${String(rng.int(1, 28)).padStart(2, "0")}/2026` : null;
  s.draft.read.groups.states = stateRows("1099-R", s, rng, taxable || gross, (state, stateId, amount, tax) => ({
    box14: s.m(tax), state, stateId, box16: s.m(amount), box17: null, locality: null, box19: null,
  }));
  return s.draft;
}

export function g(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1099-G", f, "bank");
  // The payer of a 1099-G is a state agency, not a business.
  const agency = s.draft.parties.issuerName as Party;
  agency.name = business(rng, "agency");
  agency.phone = rng.chance(0.7) ? agency.phone || "(916) 555-0100" : "";
  const b = s.draft.read.boxes;
  b.issuerName = partyText(agency, !!agency.phone);
  const scenario = f.extras ? "family_leave" : rng.pick(["unemployment", "refund", "both", "unemployment", "family_leave"] as const);
  const box1 = scenario === "unemployment" || scenario === "both" ? s.fitc(rng.cents(900, 21_000)) : 0;
  const box2 = scenario === "refund" || scenario === "both" ? s.fitc(rng.cents(40, 3_500)) : 0;
  const box10 = scenario === "family_leave" ? s.fitc(rng.cents(800, 18_000)) : 0;
  b.box1 = s.opt(box1);
  b.box2 = s.opt(box2);
  b.box3 = box2 ? "2025" : null;
  b.box4 = (box1 || box10) && rng.chance(0.4) ? s.m(pct(box1 || box10, 10, 100)) : s.opt(0);
  b.box5 = s.opt(0);
  b.box6 = rng.chance(0.04) ? s.m(rng.cents(500, 9_000)) : s.opt(0);
  b.box7 = rng.chance(0.04) ? s.m(rng.cents(500, 30_000)) : s.opt(0);
  b.box8 = !!box2 && rng.chance(0.05);
  b.box9 = s.opt(0);
  b.box10 = s.opt(box10);
  s.draft.read.groups.states = stateRows("1099-G", s, rng, box1 || box2 || box10, (state, stateId, _a, tax) => ({
    state, stateId, box12: (box1 || box10) && rng.chance(0.5) ? s.m(tax) : null,
  }));
  return s.draft;
}

const MONTHS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];

export function k(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1099-K", f, "network");
  const b = s.draft.read.boxes;
  const monthly = MONTHS.map(() => (rng.chance(0.85) ? s.fitc(rng.cents(80, 18_000)) : 0));
  let total = monthly.reduce((x, y) => x + y, 0);
  if (total === 0) { monthly[0] = s.fitc(rng.cents(700, 5_000)); total = monthly[0] as number; }
  const box1a = f.trap === "k_months_not_sum_1a" ? total + s.fitc(rng.cents(100, 6_000)) : total;
  const count = rng.int(12, 4_800);
  b.box1a = s.m(box1a);
  b.box1b = rng.chance(0.6) ? s.m(pct(total, rng.int(10, 100), 100)) : s.opt(0);
  const card = rng.chance(0.55); // a payment card processor (PSE), else a third party network (EPF)
  b.filerPse = card;
  b.filerEpf = !card;
  b.transactionsPaymentCard = card;
  b.transactionsThirdParty = !card;
  b.pseNameAndPhone = !card && (f.extras || rng.chance(0.5)) ? `${business(rng, "network")} ${rng.pick(["(800)", "(888)", "(877)"])} 555-01${rng.digits(2)}` : null;
  const mcc = f.extras ? "5812" : rng.pick(["5812", "5999", "7299", "5734", "4121", "5945", "7230"]);
  const tips = (mcc === "5812" || mcc === "7230" || mcc === "4121") && (f.extras || rng.chance(0.4)) ? s.fitc(rng.cents(200, 9_000)) : 0;
  b.box1c = s.opt(tips);
  s.draft.read.groups.box1d = tips ? ttocCodes(rng).map((code) => row("1099-K", "box1d", { code })) : [];
  if (tips) s.draft.tags.push("ttoc");
  b.box2 = mcc;
  b.box3 = count >= 1000 && rng.chance(0.5) ? count.toLocaleString("en-US") : String(count);
  b.box4 = rng.chance(0.04) ? s.m(pct(total, 24, 100)) : s.opt(0);
  MONTHS.forEach((x, i) => { b[`box5${x}`] = s.opt(monthly[i] as number); });
  s.draft.read.groups.states = stateRows("1099-K", s, rng, total, (state, stateId, _a, tax) => ({
    box6: rng.chance(0.3) ? s.m(tax) : null, stateId, state,
  }));
  return s.draft;
}

const date = (rng: Rng, y0: number, y1: number) => `${String(rng.int(1, 12)).padStart(2, "0")}/${String(rng.int(1, 28)).padStart(2, "0")}/${rng.int(y0, y1)}`;

export function f1098(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1098", f, "lender");
  const b = s.draft.read.boxes;
  const principal = s.fitc(rng.cents(60_000, 950_000));
  b.box1 = s.m(pct(principal, rng.int(25, 70), 1000));
  b.box2 = s.m(principal);
  b.box3 = date(rng, 2004, 2026);
  b.box4 = rng.chance(0.05) ? s.m(rng.cents(20, 900)) : s.opt(0);
  b.box5 = rng.chance(0.2) ? s.m(rng.cents(300, 3_000)) : s.opt(0);
  b.box6 = rng.chance(0.08) ? s.m(rng.cents(500, 9_000)) : s.opt(0);
  const same = rng.chance(0.7);
  b.box7 = same;
  b.box8 = same ? null : addressText({ ...address(rng), name: "", phone: "" }).replace("\n", ", ");
  b.box9 = rng.chance(0.4) ? (rng.chance(0.9) ? "1" : "2") : null;
  b.box10 = rng.chance(0.4) ? `PROPERTY TAX ${s.m(rng.cents(900, 14_000))}` : null;
  b.box11 = rng.chance(0.06) ? date(rng, 2026, 2026) : null;
  return s.draft;
}

export function f1098t(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1098-T", f, "school");
  const b = s.draft.read.boxes;
  const tuition = s.fitc(rng.cents(1_200, 42_000));
  b.box1 = s.m(tuition);
  b.box4 = rng.chance(0.06) ? s.m(rng.cents(100, 3_000)) : s.opt(0);
  b.box5 = rng.chance(0.55) ? s.m(pct(tuition, rng.int(10, 120), 100)) : s.opt(0);
  b.box6 = rng.chance(0.04) ? s.m(rng.cents(100, 2_000)) : s.opt(0);
  b.box7 = rng.chance(0.3);
  b.box8 = rng.chance(0.85);
  b.box9 = rng.chance(0.15);
  b.box10 = s.opt(0);
  return s.draft;
}

export function f1098e(rng: Rng, f: Flags): Draft {
  const s = base(rng, "1098-E", f, "loan");
  const b = s.draft.read.boxes;
  b.box1 = s.m(s.fitc(rng.cents(40, 2_800)));
  b.box2 = rng.chance(0.08);
  return s.draft;
}
