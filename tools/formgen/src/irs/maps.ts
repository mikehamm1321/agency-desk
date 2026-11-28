// Where each FORM_SPECS box goes on the official IRS fillable PDF (recipient Copy B page).
//
// A field ref is "f<N>" (text field number N on the page, e.g. f9 = f2_09[0]), "c<N>" (checkbox N) or
// "=<last name segment>" for fields named otherwise. Every field on the page is either placed here or listed in
// `unmapped` with the reason, and every spec box has a placement: the field-map test fails otherwise.
//
// Revisions checked 2026-11-28 against the PDFs in irs-manifest.json. Where the printed box differs from the
// contract (FORM_SPECS follows the 2025 forms), the placement follows the meaning and the difference is listed in
// `contractMismatches` so the lead can update the contract.
import type { ReadType } from "../types.ts";

export type PartyPart = "name" | "street" | "unit" | "streetLine" | "city" | "state" | "zip" | "cityLine" | "phone" | "block";

export type Placement =
  /** The value (text, may span lines) in one field. */
  | { kind: "text"; ref: string }
  | { kind: "check"; ref: string }
  /** A name-and-address box printed in several fields (or one block field), built from Draft.parties[key]. */
  | { kind: "party"; refs: Partial<Record<PartyPart, string>> }
  /** W-2 box e: first name and initial, last name, suffix. */
  | { kind: "name"; refs: { first: string; last: string; suffix: string } }
  /** A spec box with no field on this revision: always null in the expected file. */
  | { kind: "none"; reason: string }
  /** Given by the printed row (1095-A month), not a field. */
  | { kind: "row" };

export interface GroupMap {
  /** One placement map per printed row, in print order. */
  rows?: Array<Record<string, Placement>>;
  /** All rows printed as lines "LABEL AMOUNT" in one multi-line field (W-2 box 14a). */
  joined?: { ref: string; columns: [string, string] };
}

export interface FormMap {
  type: ReadType;
  file: string;
  /** 0-based index of the recipient copy page in the official PDF. */
  page: number;
  /** W-2 only: Copy C page, for two-up sheets. */
  copyCPage?: number;
  revision: string;
  year?: string;
  corrected?: string;
  boxes: Record<string, Placement>;
  groups: Record<string, GroupMap>;
  /** Fields on the page no spec box uses, never filled: [pattern over the ref, reason]. */
  unmapped: Array<[RegExp, string]>;
  /** Region of the page photographed (PDF points: x0, y0, x1, y1), covering the whole printed form. */
  region: [number, number, number, number];
  /** Printed text the photo crop must keep besides the filled boxes (the printed tax year). */
  keep?: Array<[number, number, number, number]>;
  contractMismatches: string[];
}

const t = (ref: string): Placement => ({ kind: "text", ref });
const ck = (ref: string): Placement => ({ kind: "check", ref });
const none = (reason: string): Placement => ({ kind: "none", reason });

/** Payer block split over name/street/room/city/phone/state/country/ZIP fields (2026 revisions). */
const splitIssuer = (name: number, street: number, unit: number, city: number, phone: number, state: number, zip: number): Placement => ({
  kind: "party",
  refs: { name: `f${name}`, street: `f${street}`, unit: `f${unit}`, city: `f${city}`, phone: `f${phone}`, state: `f${state}`, zip: `f${zip}` },
});
const splitAddress = (street: number, unit: number, city: number, state: number, zip: number): Placement => ({
  kind: "party",
  refs: { street: `f${street}`, unit: `f${unit}`, city: `f${city}`, state: `f${state}`, zip: `f${zip}` },
});
const blockAddress = (street: number, cityLine: number): Placement => ({ kind: "party", refs: { streetLine: `f${street}`, cityLine: `f${cityLine}` } });
const block = (ref: number): Placement => ({ kind: "party", refs: { block: `f${ref}` } });
const rows = (n: number, cols: Record<string, (i: number) => Placement>) =>
  Array.from({ length: n }, (_, i) => Object.fromEntries(Object.entries(cols).map(([k, fn]) => [k, fn(i)])));
const COUNTRY = "country (left blank: every made-up address is in the US)";

export const FORM_MAPS: Record<Exclude<ReadType, "SSA-1099" | "ID">, FormMap> = {
  "W-2": {
    type: "W-2", file: "fw2", page: 3, copyCPage: 5, revision: "2026",
    boxes: {
      employeeTin: t("f1"), employerEin: t("f2"), employerName: block(3), controlNumber: t("f4"),
      employeeName: { kind: "name", refs: { first: "f5", last: "f6", suffix: "f7" } }, employeeAddress: { kind: "party", refs: { streetLine: "f8", cityLine: "f8" } },
      box1: t("f9"), box2: t("f10"), box3: t("f11"), box4: t("f12"), box5: t("f13"), box6: t("f14"), box7: t("f15"), box8: t("f16"),
      box10: t("f18"), box11: t("f19"),
      box13Statutory: ck("c2"), box13Retirement: ck("c3"), box13SickPay: ck("c4"),
    },
    groups: {
      box12: { rows: rows(4, { code: (i) => t(`f${20 + 2 * i}`), amount: (i) => t(`f${21 + 2 * i}`) }) },
      box14: { joined: { ref: "f28", columns: ["label", "amount"] } },
      states: { rows: rows(2, {
        state: (i) => t(`f${31 + 2 * i}`), stateId: (i) => t(`f${32 + 2 * i}`), box16: (i) => t(`f${35 + i}`), box17: (i) => t(`f${37 + i}`),
        box18: (i) => t(`f${39 + i}`), box19: (i) => t(`f${41 + i}`), locality: (i) => t(`f${43 + i}`),
      }) },
    },
    unmapped: [
      [/^f17$/, "box 9 (shaded, not used)"],
      [/^f(29|30)$/, "box 14b Treasury Tipped Occupation Code(s), new on the 2026 W-2"],
      [/^f(4[5-9]|[5-8]\d)$|^c[5-8]$/, "second W-2 on the sheet (bottom copy)"],
    ],
    region: [24, 392, 600, 772],
    keep: [[280, 425, 365, 452]],
    contractMismatches: [
      "W-2 box 14 is split on the 2026 form: 14a Other (FORM_SPECS group box14) and a new 14b Treasury Tipped Occupation Code(s) with no spec box.",
    ],
  },
  "1099-NEC": {
    type: "1099-NEC", file: "f1099nec", page: 3, revision: "Rev. December 2026", year: "f1", corrected: "c1",
    boxes: {
      issuerName: splitIssuer(2, 3, 4, 5, 6, 7, 9), issuerTin: t("f10"), recipientTin: t("f11"), recipientName: t("f12"),
      recipientAddress: splitAddress(13, 14, 15, 16, 18), accountNumber: t("f19"),
      box1: t("f20"), box2: ck("c3"), box3: t("f25"), box4: t("f26"),
    },
    groups: { states: { rows: rows(2, { box5: (i) => t(`f${27 + i}`), state: (i) => t(`f${29 + i}`), stateId: (i) => t(`f${29 + i}`), box7: (i) => t(`f${31 + i}`) }) } },
    unmapped: [[/^f(8|17)$/, COUNTRY], [/^f(21|22|23|24)$/, "new 2026 boxes 1b cash tips, 1c TTOC, 1d overtime compensation"]],
    region: [40, 400, 600, 778],
    contractMismatches: [
      "1099-NEC (Rev. December 2026): box 1 is now 1a Nonemployee compensation (spec box1 placed there); new boxes 1b Cash tips, 1c TTOC, 1d Overtime compensation have no spec box.",
      "1099-NEC: box 6 'State/Payer's state no.' is one field per line, so state and stateId share it (printed 'CA 123-4567-8').",
    ],
  },
  "1099-INT": {
    type: "1099-INT", file: "f1099int", page: 3, revision: "Rev. January 2024", year: "=CalendarYear2_1[0]", corrected: "c1",
    boxes: {
      issuerName: block(1), issuerTin: t("f2"), recipientTin: t("f3"), recipientName: t("f4"), recipientAddress: blockAddress(5, 6),
      accountNumber: t("f7"),
      box1: t("f9"), box2: t("f10"), box3: t("f11"), box4: t("f12"), box5: t("f13"), box6: t("f14"), box7: t("f15"), box8: t("f16"),
      box9: t("f17"), box10: t("f18"), box11: t("f19"), box12: t("f20"), box13: t("f21"), box14: t("f22"),
    },
    groups: { states: { rows: rows(2, { state: (i) => t(`f${23 + i}`), stateId: (i) => t(`f${25 + i}`), box17: (i) => t(`f${27 + i}`) }) } },
    unmapped: [[/^f8$/, "payer's RTN (optional), no spec box"], [/^c2$/, "FATCA filing requirement, no spec box on 1099-INT"]],
    region: [40, 400, 600, 778],
    contractMismatches: ["1099-INT: the FATCA filing requirement checkbox and the payer's RTN box have no spec box."],
  },
  "1099-DIV": {
    type: "1099-DIV", file: "f1099div", page: 3, revision: "Rev. January 2024", year: "f1", corrected: "c1",
    boxes: {
      issuerName: block(2), issuerTin: t("f3"), recipientTin: t("f4"), recipientName: t("f5"), recipientAddress: blockAddress(6, 7),
      accountNumber: t("f8"),
      box1a: t("f9"), box1b: t("f10"), box2a: t("f11"), box2b: t("f12"), box2c: t("f13"), box2d: t("f14"), box2e: t("f15"), box2f: t("f16"),
      box3: t("f17"), box4: t("f18"), box5: t("f19"), box6: t("f20"), box7: t("f21"), box8: t("f22"), box9: t("f23"), box10: t("f24"),
      box11: ck("c3"), box12: t("f25"), box13: t("f26"),
    },
    groups: { states: { rows: rows(2, { state: (i) => t(`f${27 + i}`), stateId: (i) => t(`f${29 + i}`), box16: (i) => t(`f${31 + i}`) }) } },
    unmapped: [],
    region: [40, 400, 600, 778],
    contractMismatches: [],
  },
  "1099-MISC": {
    type: "1099-MISC", file: "f1099msc", page: 3, revision: "Rev. December 2026", year: "f1", corrected: "c1",
    boxes: {
      issuerName: splitIssuer(2, 3, 4, 5, 6, 7, 9), issuerTin: t("f10"), recipientTin: t("f11"), recipientName: t("f12"),
      recipientAddress: splitAddress(13, 14, 15, 16, 18), accountNumber: t("f19"),
      box1: t("f20"), box2: t("f21"), box3: t("f22"), box4: t("f23"), box5: t("f24"), box6: t("f25"), box7: ck("c4"), box8: t("f26"),
      box9: t("f27"), box10: t("f28"), box11: t("f29"), box12: t("f30"), box13: ck("c2"),
      box14: none("the 2026 form has no excess golden parachute box (box 14 is now overtime compensation)"),
      box15: t("f35"),
    },
    groups: { states: { rows: rows(2, { box16: (i) => t(`f${36 + i}`), state: (i) => t(`f${38 + i}`), stateId: (i) => t(`f${38 + i}`), box18: (i) => t(`f${40 + i}`) }) } },
    unmapped: [[/^f(8|17)$/, COUNTRY], [/^f(31|32|33)$/, "new 2026 boxes 13a cash tips, 13b TTOC"], [/^f34$/, "new 2026 box 14 overtime compensation"]],
    region: [40, 400, 600, 778],
    contractMismatches: [
      "1099-MISC (Rev. December 2026): box 13 is now 13a Cash tips / 13b TTOC; the FATCA checkbox (spec box13) is unnumbered.",
      "1099-MISC (Rev. December 2026): box 14 is now Overtime compensation; spec box14 'Excess golden parachute payments' has no box (always null here).",
      "1099-MISC: box 17 'State/Payer's state no.' is one field per line (state and stateId share it).",
    ],
  },
  "1099-R": {
    type: "1099-R", file: "f1099r", page: 3, revision: "2026", corrected: "c1",
    boxes: {
      issuerName: splitIssuer(1, 2, 3, 4, 5, 6, 8), issuerTin: t("f9"), recipientTin: t("f10"), recipientName: t("f11"),
      recipientAddress: splitAddress(12, 13, 14, 15, 17), accountNumber: t("f18"),
      box1: t("f19"), box2a: t("f20"), box2bNotDetermined: ck("c2"), box2bTotal: ck("c3"), box3: t("f21"), box4: t("f22"), box5: t("f23"),
      box6: t("f24"), box7: t("f25"), box7Ira: ck("c4"), box8: t("f27"), box9a: t("f29"), box9b: t("f30"), box10: t("f31"), box11: t("f32"),
      box12: ck("c6"), box13: t("f33"),
    },
    groups: { states: { rows: rows(2, {
      box14: (i) => t(`f${34 + i}`), state: (i) => t(`f${36 + i}`), stateId: (i) => t(`f${36 + i}`), box16: (i) => t(`f${38 + i}`),
      box17: (i) => t(`f${40 + i}`), locality: (i) => t(`f${42 + i}`), box19: (i) => t(`f${44 + i}`),
    }) } },
    unmapped: [[/^f(7|16)$/, COUNTRY], [/^c5$/, "new 2026 box 7c Trump account"], [/^f26$/, "new 2026 box 7d earnings on excess contributions"], [/^f28$/, "box 8b percentage of annuity contract, no spec box"]],
    region: [40, 400, 600, 778],
    keep: [[400, 708, 462, 738]],
    contractMismatches: [
      "1099-R (2026): box 7 is split into 7a distribution code(s) (spec box7), 7b IRA/SEP/SIMPLE (spec box7Ira), new 7c Trump account and 7d earnings on excess contributions (no spec boxes).",
      "1099-R (2026): box 8 is now 8a Other (spec box8) and 8b percentage of annuity contract (no spec box).",
      "1099-R: box 15 'State/Payer's state no.' is one field per line (state and stateId share it).",
    ],
  },
  "1099-G": {
    type: "1099-G", file: "f1099g", page: 3, revision: "Rev. December 2026", year: "f1", corrected: "c1",
    boxes: {
      issuerName: { kind: "party", refs: { name: "f2", street: "f3", unit: "f4", city: "f5", state: "f6", zip: "f8", phone: "f9" } },
      issuerTin: t("f10"), recipientTin: t("f11"), recipientName: t("f12"), recipientAddress: splitAddress(13, 14, 15, 16, 18), accountNumber: t("f19"),
      box1: t("f20"), box2: t("f21"), box3: t("f22"), box4: t("f23"), box5: t("f24"), box6: t("f25"), box7: t("f26"), box8: ck("c3"), box9: t("f27"),
    },
    groups: { states: { rows: rows(2, { state: (i) => t(`f${29 + i}`), stateId: (i) => t(`f${31 + i}`), box11: (i) => t(`f${33 + i}`) }) } },
    unmapped: [[/^f(7|17)$/, COUNTRY], [/^f28$/, "new 2026 box 10 family leave benefits"]],
    region: [40, 530, 600, 778],
    contractMismatches: [
      "1099-G (Rev. December 2026): new box 10 Family leave benefits (no spec box); state boxes renumbered 11a State, 11b State identification no., 12 State income tax withheld (spec keys state '10a', stateId '10b', box11 'State income tax withheld' placed by meaning).",
    ],
  },
  "1099-K": {
    type: "1099-K", file: "f1099k", page: 3, revision: "Rev. December 2026", year: "f1", corrected: "c1",
    boxes: {
      issuerName: splitIssuer(2, 3, 4, 5, 6, 7, 9), issuerTin: t("f10"), recipientTin: t("f11"), recipientName: t("f12"),
      recipientAddress: splitAddress(13, 14, 15, 16, 18), accountNumber: t("f20"),
      box1a: t("f21"), box1b: t("f22"), box2: t("f26"), box3: t("f27"), box4: t("f28"),
      ...Object.fromEntries("abcdefghijkl".split("").map((x, i) => [`box5${x}`, t(`f${29 + i}`)])),
    },
    groups: { states: { rows: rows(2, { box8: (i) => t(`f${41 + i}`), stateId: (i) => t(`f${43 + i}`), state: (i) => t(`f${45 + i}`) }) } },
    unmapped: [
      [/^f(8|17)$/, COUNTRY], [/^f(23|24|25)$/, "new 2026 boxes 1c cash tips, 1d TTOC"], [/^f19$/, "PSE's name and telephone number, no spec box"],
      [/^c[2-5]$/, "filer type (PSE/EPF) and transaction type checkboxes, no spec box"],
    ],
    region: [40, 400, 600, 778],
    contractMismatches: [
      "1099-K (Rev. December 2026): state boxes reordered to 6 State income tax withheld, 7 State identification no., 8 State (spec: state '6', stateId '7', box8 'State income tax withheld'; placed by meaning, so spec key box8 is printed in box 6).",
      "1099-K (Rev. December 2026): new boxes 1c Cash tips and 1d TTOC; filer-type and transaction-type checkboxes and PSE name have no spec boxes.",
    ],
  },
  "1098": {
    type: "1098", file: "f1098", page: 2, revision: "Rev. April 2025", year: "f1", corrected: "c1",
    boxes: {
      issuerName: block(2), issuerTin: t("f3"), recipientTin: t("f4"), recipientName: t("f5"), recipientAddress: blockAddress(6, 7),
      box9: t("f8"), box10: t("f9"), accountNumber: t("f10"),
      box1: t("f11"), box2: t("f12"), box3: t("f13"), box4: t("f14"), box5: t("f15"), box6: t("f16"), box7: ck("c3"), box8: t("f17"), box11: t("f18"),
    },
    groups: {},
    unmapped: [],
    region: [40, 400, 600, 778],
    contractMismatches: [],
  },
  "1098-T": {
    type: "1098-T", file: "f1098t", page: 2, revision: "2026", corrected: "c1",
    boxes: {
      issuerName: { kind: "party", refs: { name: "f1", street: "f2", unit: "f3", city: "f4", state: "f5", zip: "f7", phone: "f8" } },
      issuerTin: t("f9"), recipientTin: t("f10"), recipientName: t("f11"), recipientAddress: splitAddress(12, 13, 14, 15, 17), accountNumber: t("f18"),
      box1: t("f19"), box4: t("f20"), box5: t("f21"), box6: t("f22"), box7: ck("c3"), box8: ck("c4"), box9: ck("c5"), box10: t("f23"),
    },
    groups: {},
    unmapped: [[/^f(6|16)$/, COUNTRY]],
    region: [40, 530, 600, 778],
    keep: [[400, 708, 462, 738]],
    contractMismatches: [],
  },
  "1098-E": {
    type: "1098-E", file: "f1098e", page: 2, revision: "2026", corrected: "c1",
    boxes: {
      issuerName: { kind: "party", refs: { name: "f1", street: "f2", unit: "f3", city: "f4", state: "f5", zip: "f7", phone: "f8" } },
      issuerTin: t("f9"), recipientTin: t("f10"), recipientName: t("f11"), recipientAddress: splitAddress(12, 13, 14, 15, 17), accountNumber: t("f18"),
      box1: t("f19"), box2: ck("c2"),
    },
    groups: {},
    unmapped: [[/^f(6|16)$/, COUNTRY]],
    region: [40, 530, 600, 778],
    keep: [[400, 708, 462, 738]],
    contractMismatches: [],
  },
  "1095-A": {
    type: "1095-A", file: "f1095a", page: 0, revision: "2026", corrected: "=c1_1[1]",
    boxes: {
      marketplaceId: t("f1"), policyNumber: t("f2"), issuerName: t("f3"), recipientName: t("f4"), recipientTin: t("f5"),
      policyStart: t("f10"), policyEnd: t("f11"),
      recipientAddress: { kind: "party", refs: { streetLine: "f12", city: "f13", state: "f14", zip: "f15" } },
    },
    groups: { months: { rows: rows(13, { month: () => ({ kind: "row" }), premium: (i) => t(`f${41 + 3 * i}`), slcsp: (i) => t(`f${42 + 3 * i}`), advancePtc: (i) => t(`f${43 + 3 * i}`) }) } },
    unmapped: [
      [/^c1$/, "VOID checkbox (a void form is never sent to a client)"],
      [/^f[6-9]$/, "boxes 6-9 recipient's date of birth and spouse, no spec boxes"],
      [/^f(1[6-9]|[23]\d|40)$/, "Part II covered individuals, no spec boxes"],
    ],
    region: [24, 20, 600, 780],
    keep: [[512, 712, 565, 738]],
    contractMismatches: [
      "1095-A (2026): spec recipientAddress says box '8', but box 8 is the spouse's SSN; the address is boxes 12 (street), 13 (city), 14 (state), 15 (country and ZIP).",
      "1095-A: boxes 6-9 (dates of birth, spouse) and Part II covered individuals have no spec boxes.",
    ],
  },
};
