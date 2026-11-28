// Made-up people, businesses, addresses and numbers. Nothing here names a real person or business:
// - SSNs come only from patterns the SSA never issues (area 900-999 with a group that is not an ITIN group,
//   or group 00), so they cannot belong to anyone.
// - EINs use prefixes the IRS does not assign (00, 07, 08, 09).
// - Street names are invented; cities are real places so addresses look normal, ZIPs match the city.
// - Phone numbers use 555-01xx, the range reserved for fiction.
import type { Rng } from "./rng.ts";

export interface Person {
  first: string;
  middle: string;
  last: string;
  suffix: string;
  tags: string[];
}

export interface Address {
  street: string;
  unit: string;
  city: string;
  state: string;
  zip: string;
  poBox: boolean;
  /** Two-letter country code for a foreign address; absent for the US (every made-up address is in the US). */
  country?: string;
}

export interface Party extends Address {
  name: string;
  phone: string;
}

const FIRST = [
  "Avery", "Jordan", "Megan", "Daniel", "Priya", "Tobias", "Hannah", "Marcus", "Lena", "Caleb", "Nora", "Elliot",
  "Grace", "Owen", "Tessa", "Wyatt", "Ivy", "Ronan", "Celia", "Damon", "Harriet", "Felix", "Mabel", "Quentin",
  "Linh", "Kenji", "Amara", "Dmitri", "Sione", "Farah", "Ravi", "Mei", "Oksana", "Tariq",
];
const FIRST_ES = [
  "José", "María", "Jesús", "Inés", "Raúl", "Sofía", "Andrés", "Lucía", "Martín", "Verónica", "Joaquín", "Mónica",
  "Ramón", "Ángela", "Héctor", "Begoña", "Julián", "Noemí", "Germán", "Itzel", "Efraín", "Araceli", "Rubén", "Zoé",
];
const LAST = [
  "Whitcombe", "Delacroix", "Brannigan", "Okafor", "Lindqvist", "Halvorsen", "Pemberton", "Castellane", "Nakashima",
  "Ferreira", "Abernathy", "Kowalczyk", "Thistlewood", "Marchetti", "Oyelaran", "Vandermeer", "Quillfeather",
  "Ashdown", "Merriweather", "Tran", "Nguyen", "Patel", "Haddad", "Sorensen", "Blackwood", "Fairbanks",
];
const LAST_ES = [
  "Hernández", "Gutiérrez", "Martínez", "Rodríguez", "Pérez", "Sánchez", "Ramírez", "Gómez", "Díaz", "Jiménez",
  "Núñez", "Peña", "Ibáñez", "Muñoz", "Solís", "Cortés", "Velázquez", "Domínguez", "Márquez", "Ordóñez", "Zúñiga",
  "Benítez", "Galván", "Avendaño",
];
const LONG_LAST = [
  "Castellanos-Villaseñor", "Montgomery-Abernathy", "Fernández de Córdoba", "Hollingsworth-Pemberton",
  "Rodríguez-Echeverría", "Vanderbilt-Quillfeather", "Santisteban-Arredondo", "Wolfeschlegel-Brannigan",
];
const LONG_FIRST = ["Maximiliano Alejandro", "Guadalupe Concepción", "Christopherson", "Bartholomew", "María de los Ángeles", "Anastasia Valentina"];
const SUFFIX = ["Jr.", "Sr.", "II", "III"];

/** Invented street names (no attempt to match a real street). */
const STREET = [
  "Larkmoor", "Quenby", "Tansley", "Orvella", "Brindlewood", "Calle Verde Alta", "Mirasol Ridge", "Thornapple",
  "Vista Encantada", "Willowmere", "Camino Lucero", "Pellham Crest", "Ashgrove Bend", "Sundrift", "Corvallen",
  "Paseo Brisa", "Hartsell", "Juniper Hollow", "Avenida Solano Norte", "Fennimore", "Kestrel Point", "Ralston Glen",
];
const STREET_TYPE = ["St", "Ave", "Dr", "Ln", "Ct", "Way", "Blvd", "Rd", "Pl"];

const CITIES: ReadonlyArray<readonly [string, string, string]> = [
  ["Watsonville", "CA", "95076"], ["Salinas", "CA", "93901"], ["Salinas", "CA", "93906"], ["Gilroy", "CA", "95020"],
  ["Santa Cruz", "CA", "95060"], ["Hollister", "CA", "95023"], ["Castroville", "CA", "95012"], ["Aptos", "CA", "95003"],
  ["Freedom", "CA", "95019"], ["Marina", "CA", "93933"], ["Monterey", "CA", "93940"], ["San José", "CA", "95112"],
  ["Morgan Hill", "CA", "95037"], ["Soledad", "CA", "93960"], ["Greenfield", "CA", "93927"], ["King City", "CA", "93930"],
  ["Fresno", "CA", "93721"], ["Los Angeles", "CA", "90012"], ["Portland", "OR", "97205"], ["Medford", "OR", "97501"],
  ["Reno", "NV", "89501"], ["Phoenix", "AZ", "85004"], ["Yuma", "AZ", "85364"], ["Boise", "ID", "83702"],
  ["Spokane", "WA", "99201"], ["Albuquerque", "NM", "87102"], ["Salt Lake City", "UT", "84111"], ["Denver", "CO", "80202"],
];

const BIZ_A = ["Tamsin Ridge", "Bluefern", "Quillon", "Harborlight", "Larkmoor", "Granite Arch", "Sundrift", "Corvallen",
  "Mirasol", "Kestrel Point", "Brindlewood", "Ashgrove", "Thornapple", "Pellham", "Orvella", "Juniper Hollow"];
const BIZ_KIND: Record<string, string[]> = {
  employer: ["Produce Packing Inc.", "Logistics LLC", "Dental Group", "Roofing & Solar Inc.", "Family Farms LLC",
    "Auto Body Co.", "Cold Storage Inc.", "Landscaping LLC", "Bakery & Café", "Home Health Services Inc.",
    "Machine Works Corp.", "Nursery & Greenhouse LLC", "Unified School District (SAMPLE)", "Property Management LLC"],
  payer: ["Consulting LLC", "Media Partners LLC", "Construction Inc.", "Events & Catering LLC", "Design Studio",
    "Transport Co.", "Marketing Group LLC", "Realty Partners"],
  bank: ["Credit Union", "Savings Bank", "Community Bank", "Federal Savings", "Trust Company"],
  broker: ["Brokerage Services LLC", "Investment Partners LLC", "Securities Corp.", "Wealth Management Inc."],
  plan: ["Retirement Plan Services", "Annuity Company", "Pension Trust", "IRA Custodial Services LLC"],
  lender: ["Home Loans LLC", "Mortgage Corp.", "Savings Bank", "Home Lending Inc."],
  loan: ["Student Loan Servicing LLC", "Education Finance Corp.", "Loan Servicing Inc."],
  school: ["College (SAMPLE)", "Polytechnic Institute (SAMPLE)", "Community College (SAMPLE)", "University (SAMPLE)"],
  network: ["Pay LLC", "Payments Inc.", "Merchant Services LLC", "Marketplace Inc."],
  insurer: ["Health Plan", "Health Insurance Co.", "Care Plan Inc."],
};
const AGENCIES = ["Employment Development Office (SAMPLE)", "Department of Revenue (SAMPLE)", "Franchise Tax Office (SAMPLE)",
  "Department of Labor and Workforce (SAMPLE)"];

export function person(rng: Rng, opts: { spanish?: boolean; long?: boolean; suffix?: boolean } = {}): Person {
  const tags: string[] = [];
  const spanish = opts.spanish ?? rng.chance(0.35);
  if (spanish) tags.push("spanish_name");
  let first = spanish ? rng.pick(FIRST_ES) : rng.pick(FIRST);
  let last = spanish ? `${rng.pick(LAST_ES)}${rng.chance(0.5) ? ` ${rng.pick(LAST_ES)}` : ""}` : rng.pick(LAST);
  if (opts.long) {
    tags.push("long_name");
    first = rng.pick(LONG_FIRST);
    last = rng.pick(LONG_LAST);
  }
  const middle = rng.chance(0.45) ? rng.pick("ABCDEFGHJKLMNPRSTVW".split("")) : "";
  const suffix = (opts.suffix ?? rng.chance(0.06)) ? rng.pick(SUFFIX) : "";
  return { first, middle, last, suffix, tags };
}

/** "José A Hernández Jr." */
export function fullName(p: Person): string {
  return [p.first, p.middle, p.last, p.suffix].filter(Boolean).join(" ");
}

export function address(rng: Rng, opts: { poBox?: boolean; state?: string } = {}): Address {
  const pool = opts.state ? CITIES.filter((c) => c[1] === opts.state) : CITIES.slice(0, 18).concat(CITIES);
  const [city, state, zip] = rng.pick(pool.length ? pool : CITIES);
  if (opts.poBox) return { street: `PO Box ${rng.int(100, 9899)}`, unit: "", city, state, zip, poBox: true };
  const unit = rng.chance(0.25) ? rng.pick([`Apt ${rng.int(1, 40)}`, `Apt ${rng.int(1, 4)}${rng.pick(["A", "B", "C"])}`, `Unit ${rng.int(100, 420)}`, `#${rng.int(2, 30)}`]) : "";
  return { street: `${rng.int(12, 9890)} ${rng.pick(STREET)} ${rng.pick(STREET_TYPE)}`, unit, city, state, zip, poBox: false };
}

export function phone(rng: Rng): string {
  const area = rng.pick(["831", "408", "650", "559", "209", "707", "503", "775"]);
  return `(${area}) 555-01${rng.digits(2)}`;
}

export function business(rng: Rng, kind: keyof typeof BIZ_KIND | "agency"): string {
  if (kind === "agency") return `${rng.pick(["Pacific", "Western", "Sierra", "Coastal"])} State ${rng.pick(AGENCIES)}`;
  return `${rng.pick(BIZ_A)} ${rng.pick(BIZ_KIND[kind] as string[])}`;
}

export function party(rng: Rng, kind: Parameters<typeof business>[1], opts: { poBox?: boolean; phone?: boolean } = {}): Party {
  const a = address(rng, { poBox: opts.poBox ?? rng.chance(0.12) });
  if (!a.poBox && a.unit && rng.chance(0.6)) a.unit = `Suite ${rng.int(100, 950)}`;
  return { ...a, name: business(rng, kind), phone: (opts.phone ?? rng.chance(0.6)) ? phone(rng) : "" };
}

// --- TINs ---------------------------------------------------------------------------------------------------

/** Groups that are never ITINs (ITINs use 50-65, 70-88, 90-92, 94-99), so 9xx-GG-xxxx with GG in 10-49 is never issued. */
export function ssn(rng: Rng): string {
  if (rng.chance(0.8)) {
    return `9${rng.digits(2)}-${rng.int(10, 49)}-${String(rng.int(1, 9999)).padStart(4, "0")}`;
  }
  let area = rng.int(1, 665);
  if (area === 666) area = 667;
  return `${String(area).padStart(3, "0")}-00-${String(rng.int(1, 9999)).padStart(4, "0")}`;
}

/** True when an SSN text (dashed, digits only, or masked to the last four) is from a never-issued pattern. */
export function isNeverIssuedSsn(text: string): boolean {
  const masked = /^(\*{3}-\*{2}-|X{3}-X{2}-|\*{5}|X{5})\d{4}$/.test(text);
  if (masked) return true;
  const m = /^(\d{3})-?(\d{2})-?(\d{4})$/.exec(text);
  if (!m) return false;
  const [area, group] = [Number(m[1]), Number(m[2])];
  if (group === 0) return true;
  if (area === 0 || area === 666) return true;
  return area >= 900 && group >= 10 && group <= 49;
}

const FAKE_EIN_PREFIXES = ["00", "07", "08", "09"];
export function ein(rng: Rng): string {
  return `${rng.pick(FAKE_EIN_PREFIXES)}-${rng.digits(7)}`;
}
export function isFakeEin(text: string): boolean {
  const m = /^(\d{2})-?\d{7}$/.exec(text);
  return !!m && FAKE_EIN_PREFIXES.includes(m[1] as string);
}

/** How a recipient copy prints the recipient's TIN: in full, or truncated to the last four (allowed on payee copies). */
export function printTin(full: string, masked: boolean): string {
  return masked ? `***-**-${full.slice(-4)}` : full;
}

export function stateEmployerId(rng: Rng, state: string): string {
  switch (state) {
    case "CA": return `${rng.digits(3)}-${rng.digits(4)}-${rng.digits(1)}`;
    case "OR": return `${rng.digits(7)}-${rng.digits(1)}`;
    case "AZ": return `${rng.digits(8)}`;
    default: return `${state}${rng.digits(7)}`;
  }
}

/**
 * Made-up Treasury Tipped Occupation Codes (three digits, the 2026 format). Not checked against Treasury's list:
 * the reader only copies them.
 */
export const TTOC = ["101", "102", "103", "104", "105", "106", "107", "108", "201", "202", "203", "301", "302", "303", "401", "402", "501", "502"];

export function ttocCodes(rng: Rng): string[] {
  const first = rng.pick(TTOC);
  return rng.chance(0.25) ? [first, rng.pick(TTOC.filter((c) => c !== first))] : [first];
}

/** A nine-digit routing-style number that fails the ABA checksum, so it is never a real bank's. */
export function fakeRtn(rng: Rng): string {
  for (;;) {
    const d = rng.digits(9);
    const n = d.split("").map(Number);
    const sum = 3 * ((n[0] ?? 0) + (n[3] ?? 0) + (n[6] ?? 0)) + 7 * ((n[1] ?? 0) + (n[4] ?? 0) + (n[7] ?? 0)) + ((n[2] ?? 0) + (n[5] ?? 0) + (n[8] ?? 0));
    if (sum % 10 !== 0) return d;
  }
}

export function isRealRtnChecksum(d: string): boolean {
  if (!/^\d{9}$/.test(d)) return false;
  const n = d.split("").map(Number);
  return (3 * (n[0]! + n[3]! + n[6]!) + 7 * (n[1]! + n[4]! + n[7]!) + (n[2]! + n[5]! + n[8]!)) % 10 === 0;
}

export const INCOME_TAX_STATES = ["CA", "OR", "AZ", "ID", "UT", "CO", "NM"];
