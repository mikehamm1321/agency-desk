// SSA-1099, 1095-A and ID values.
import { address, business, fullName, person, printTin, ssn, type Party } from "../fake.ts";
import type { Rng } from "../rng.ts";
import { addressText, blankRead, money, pct, row, type Draft, type Flags } from "../types.ts";

/** 2026 standard Medicare Part B premium per month: $202.90. */
const PART_B_MONTHLY = 20_290;

export function ssa(rng: Rng, f: Flags): Draft {
  const read = blankRead("SSA-1099", "2026");
  const tags: string[] = [];
  const who = person(rng, { spanish: f.spanish, long: f.long });
  tags.push(...who.tags);
  const home = address(rng, { poBox: f.poBox });
  if (home.poBox) tags.push("po_box");
  const recipient: Party = { ...home, name: fullName(who), phone: "" };
  const style = f.style === "plain" ? "plain" : "comma"; // SSA prints cents
  const m = (c: number) => money(c, style);
  const months = rng.chance(0.85) ? 12 : rng.int(3, 11);
  const monthly = rng.int(65_000, 420_000);
  const partB = rng.chance(0.75) ? PART_B_MONTHLY * months : 0;
  const partD = rng.chance(0.25) ? rng.int(1_500, 9_000) * months : 0;
  const box3 = monthly * months;
  const repaid = rng.chance(0.1) ? rng.int(10_000, Math.min(box3 - 1, 300_000)) : 0;
  let box5 = box3 - repaid;
  if (f.trap === "ssa_box5_not_3_minus_4") box5 += rng.pick([1, -1]) * rng.int(5_000, 120_000);
  const withheld = rng.chance(0.2) ? pct(box3, rng.pick([7, 10, 12, 22]), 100) : 0;
  const none = rng.chance(0.4); // the SSA prints NONE in empty money boxes
  if (none) tags.push("ssa_none_text");
  const b = read.boxes;
  const full = ssn(rng);
  b.recipientName = fullName(who).toUpperCase();
  b.recipientTin = printTin(full, !!f.maskTin);
  if (f.maskTin) tags.push("truncated_tin");
  b.box3 = m(box3);
  b.box4 = repaid ? m(repaid) : none ? "NONE" : m(0);
  b.box5 = m(box5);
  b.box6 = withheld ? m(withheld) : none ? "NONE" : m(0);
  b.recipientAddress = addressText(recipient).toUpperCase();
  b.claimNumber = `${full}${rng.pick(["A", "A", "B", "D", "HA"])}`;
  b.medicarePartB = partB ? m(partB) : null;
  b.medicarePartD = partD ? m(partD) : null;
  return { read, trap: f.trap, tags, parties: { recipientAddress: recipient }, names: { recipientName: who } };
}

const MONTH_ROW = 13;

export function f1095a(rng: Rng, f: Flags): Draft {
  const read = blankRead("1095-A", "2026");
  const tags: string[] = [];
  const who = person(rng, { spanish: f.spanish, long: f.long });
  tags.push(...who.tags);
  const home = address(rng, { poBox: false });
  const recipient: Party = { ...home, name: fullName(who), phone: "" };
  const style = f.style === "plain" ? "plain" : "comma";
  const m = (c: number) => money(c, style);
  const b = read.boxes;
  b.marketplaceId = `${home.state}-${rng.digits(2)}*-${rng.digits(5)}`;
  b.policyNumber = rng.digits(rng.int(8, 11));
  b.issuerName = business(rng, "insurer");
  b.recipientName = fullName(who);
  b.recipientTin = printTin(ssn(rng), !!f.maskTin);
  if (f.maskTin) tags.push("truncated_tin");
  b.recipientAddress = addressText(recipient);
  const dob = (y0: number, y1: number) => `${String(rng.int(1, 12)).padStart(2, "0")}/${String(rng.int(1, 28)).padStart(2, "0")}/${rng.int(y0, y1)}`;
  b.recipientDob = dob(1952, 2004);
  const married = !!f.extras || rng.chance(0.3);
  const spouse = married ? person(rng, { spanish: f.spanish }) : null;
  if (spouse) spouse.last = who.last;
  b.spouseName = spouse ? fullName(spouse) : null;
  b.spouseTin = spouse ? ssn(rng) : null;
  b.spouseDob = spouse ? dob(1950, 2004) : null;
  const first = rng.chance(0.75) ? 1 : rng.int(2, 9);
  const last = rng.chance(0.8) ? 12 : rng.int(first, 12);
  b.policyStart = `${String(first).padStart(2, "0")}/01/2026`;
  b.policyEnd = `${String(last).padStart(2, "0")}/${[31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][last - 1]}/2026`;
  read.corrected = !!f.corrected;
  if (f.corrected) tags.push("corrected");
  // Part II: everyone the policy covered, the recipient first.
  const covered: Array<{ name: string; tin: string; dob: string }> = [{ name: fullName(who), tin: String(b.recipientTin), dob: String(b.recipientDob) }];
  if (spouse) covered.push({ name: String(b.spouseName), tin: String(b.spouseTin), dob: String(b.spouseDob) });
  const kids = rng.weighted([[0, 5], [1, 2], [2, 2], [3, 1]] as const);
  for (let i = 0; i < kids && covered.length < 5; i++) {
    const kid = person(rng, { spanish: f.spanish, suffix: false });
    kid.last = who.last;
    covered.push({ name: fullName(kid), tin: ssn(rng), dob: dob(2008, 2025) });
  }
  read.groups.coveredIndividuals = covered.map((c) => row("1095-A", "coveredIndividuals", {
    name: c.name, tin: c.tin, dob: c.dob, coverageStart: b.policyStart as string, coverageEnd: b.policyEnd as string,
  }));
  const premium = rng.int(28_000, 190_000);
  const slcsp = rng.int(30_000, 160_000);
  const aptc = rng.chance(0.85) ? Math.min(premium, rng.int(5_000, slcsp)) : 0;
  const rows = [];
  const tot = { premium: 0, slcsp: 0, aptc: 0 };
  for (let mo = first; mo <= last; mo++) {
    rows.push(row("1095-A", "months", { month: String(mo), premium: m(premium), slcsp: m(slcsp), advancePtc: m(aptc) }));
    tot.premium += premium; tot.slcsp += slcsp; tot.aptc += aptc;
  }
  if (f.trap === "1095a_total_not_sum") tot.premium += rng.pick([1, -1]) * rng.int(5_000, 60_000);
  rows.push(row("1095-A", "months", { month: String(MONTH_ROW), premium: m(tot.premium), slcsp: m(tot.slcsp), advancePtc: m(tot.aptc) }));
  read.groups.months = rows;
  return { read, trap: f.trap, tags, parties: { recipientAddress: recipient }, names: {} };
}

export function id(rng: Rng, f: Flags): Draft {
  const read = blankRead("ID", null);
  const tags: string[] = [];
  const who = person(rng, { spanish: f.spanish, long: f.long, suffix: false });
  tags.push(...who.tags);
  const home = address(rng, { poBox: false });
  const p: Party = { ...home, name: fullName(who), phone: "" };
  read.boxes.fullName = fullName(who).toUpperCase();
  read.boxes.address = addressText(p).toUpperCase();
  read.boxes.state = home.state;
  return { read, tags, parties: { address: p }, names: { fullName: who } };
}

