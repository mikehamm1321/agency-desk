import { z } from "zod";

/**
 * Tax forms as data. One box list per form drives three things, so they can never disagree:
 *   1. the schema the reader's structured output must match (readSchemaFor),
 *   2. the preparer's review screen (fields in box order),
 *   3. the CrossLink data sheet (AD-043 adds CrossLink's input order on top of this list).
 *
 * Box layouts follow the tax year 2026 forms (the ones clients receive in January 2027), box for box, as printed on
 * the official PDFs pinned in tools/formgen/irs-manifest.json: W-2 2026; 1099-NEC, 1099-MISC, 1099-G and 1099-K
 * Rev. December 2026; 1099-R, 1098-T, 1098-E and 1095-A 2026; 1099-INT and 1099-DIV Rev. January 2024; 1098 Rev.
 * April 2025. SSA-1099 follows the SSA's statement; ID is name and address only. Keys follow the printed box number
 * (box1a, box14b); unnumbered boxes have names (fatca, payerRtn). A box printed with sub-fields (a name and address
 * block, the W-2 employee name) is one text box whose lines the reader joins with "\n". Where one printed field holds
 * two spec boxes (state and payer's state number on 1099-NEC box 6, 1099-MISC box 17, 1099-R box 15), the reader
 * splits them. Treasury Tipped Occupation Codes (TTOC) are groups of up to two 3-digit codes.
 *
 * The reader returns every value as the text printed on the form (money too: "52,340.18"); code converts and
 * checks it (parseMoneyToCents). A model never does arithmetic we rely on.
 */

export const FormType = z.enum([
  "W-2", "1099-NEC", "1099-INT", "1099-DIV", "1099-MISC", "1099-R", "1099-G", "1099-K",
  "SSA-1099", "1098", "1098-T", "1098-E", "1095-A", "ID", "OTHER",
]);
export type FormType = z.infer<typeof FormType>;

/** What a box holds. `tin` is a SSN/ITIN/EIN: stored encrypted, shown masked (last four). */
export type BoxKind = "money" | "text" | "checkbox" | "code" | "tin" | "state" | "date" | "percent" | "count" | "year";

export interface BoxSpec {
  key: string;
  box: string;
  label: string;
  kind: BoxKind;
}
export interface GroupSpec {
  key: string;
  label: string;
  max: number;
  boxes: BoxSpec[];
}
export interface FormSpec {
  type: Exclude<FormType, "OTHER">;
  title: string;
  /** Who issued it (employer, payer, lender, school, marketplace, agency). Null for an ID. */
  issuer: string | null;
  boxes: BoxSpec[];
  groups: GroupSpec[];
}

const b = (key: string, box: string, label: string, kind: BoxKind): BoxSpec => ({ key, box, label, kind });
const m = (box: string, label: string) => b(`box${box.replace(/[^0-9a-z]/gi, "")}`, box, label, "money");
const issuerAndRecipient = (issuer: string, recipient: string) => [
  b("issuerName", "", `${issuer} name and address`, "text"),
  b("issuerTin", "", `${issuer} TIN`, "tin"),
  b("recipientName", "", `${recipient} name`, "text"),
  b("recipientAddress", "", `${recipient} address`, "text"),
  b("recipientTin", "", `${recipient} TIN`, "tin"),
  b("accountNumber", "", "Account number", "text"),
];
const stateLines = (max: number, boxes: BoxSpec[]): GroupSpec => ({ key: "states", label: "State", max, boxes });
const ttoc = (key: string, box: string): GroupSpec => ({
  key, label: `Box ${box} Treasury Tipped Occupation Code(s)`, max: 2, boxes: [b("code", box, "Treasury Tipped Occupation Code (TTOC)", "code")],
});

export const FORM_SPECS: Record<FormSpec["type"], FormSpec> = {
  "W-2": {
    type: "W-2", title: "Wage and Tax Statement", issuer: "Employer",
    boxes: [
      b("employeeTin", "a", "Employee's social security number", "tin"),
      b("employerEin", "b", "Employer identification number (EIN)", "tin"),
      b("employerName", "c", "Employer's name, address, and ZIP code", "text"),
      b("controlNumber", "d", "Control number", "text"),
      b("employeeName", "e", "Employee's first name and initial, last name, suffix", "text"),
      b("employeeAddress", "f", "Employee's address and ZIP code", "text"),
      m("1", "Wages, tips, other compensation"),
      m("2", "Federal income tax withheld"),
      m("3", "Social security wages"),
      m("4", "Social security tax withheld"),
      m("5", "Medicare wages and tips"),
      m("6", "Medicare tax withheld"),
      m("7", "Social security tips"),
      m("8", "Allocated tips"),
      m("10", "Dependent care benefits"),
      m("11", "Nonqualified plans"),
      b("box13Statutory", "13", "Statutory employee", "checkbox"),
      b("box13Retirement", "13", "Retirement plan", "checkbox"),
      b("box13SickPay", "13", "Third-party sick pay", "checkbox"),
    ],
    groups: [
      { key: "box12", label: "Box 12", max: 4, boxes: [b("code", "12", "Code", "code"), b("amount", "12", "Amount", "money")] },
      { key: "box14a", label: "Box 14a Other", max: 4, boxes: [b("label", "14a", "Description", "text"), b("amount", "14a", "Amount", "money")] },
      { key: "box14b", label: "Box 14b Treasury Tipped Occupation Code(s)", max: 2, boxes: [b("code", "14b", "Treasury Tipped Occupation Code", "code")] },
      stateLines(2, [
        b("state", "15", "State", "state"), b("stateId", "15", "Employer's state ID number", "text"),
        m("16", "State wages, tips, etc."), m("17", "State income tax"),
        m("18", "Local wages, tips, etc."), m("19", "Local income tax"), b("locality", "20", "Locality name", "text"),
      ]),
    ],
  },
  "1099-NEC": {
    type: "1099-NEC", title: "Nonemployee Compensation", issuer: "Payer",
    boxes: [...issuerAndRecipient("Payer", "Recipient"),
      m("1a", "Nonemployee compensation"),
      m("1b", "Cash tips"),
      m("1d", "Overtime compensation"),
      b("box2", "2", "Payer made direct sales totaling $5,000 or more of consumer products to recipient for resale", "checkbox"),
      m("3", "Excess golden parachute payments"),
      m("4", "Federal income tax withheld")],
    groups: [
      ttoc("box1c", "1c"),
      // Box 6 prints the state and the payer's state number in one field per line: the reader splits them.
      stateLines(2, [m("5", "State tax withheld"), b("state", "6", "State", "state"), b("stateId", "6", "Payer's state no.", "text"), m("7", "State income")]),
    ],
  },
  "1099-INT": {
    type: "1099-INT", title: "Interest Income", issuer: "Payer",
    boxes: [...issuerAndRecipient("Payer", "Recipient"),
      b("payerRtn", "", "Payer's RTN (optional)", "text"),
      m("1", "Interest income"), m("2", "Early withdrawal penalty"), m("3", "Interest on U.S. Savings Bonds and Treasury obligations"),
      m("4", "Federal income tax withheld"), m("5", "Investment expenses"), m("6", "Foreign tax paid"),
      b("box7", "7", "Foreign country or U.S. territory", "text"), m("8", "Tax-exempt interest"),
      m("9", "Specified private activity bond interest"), m("10", "Market discount"), m("11", "Bond premium"),
      m("12", "Bond premium on Treasury obligations"), m("13", "Bond premium on tax-exempt bond"),
      b("box14", "14", "Tax-exempt and tax credit bond CUSIP no.", "text"),
      b("fatca", "", "FATCA filing requirement", "checkbox")],
    groups: [stateLines(2, [b("state", "15", "State", "state"), b("stateId", "16", "State identification no.", "text"), m("17", "State tax withheld")])],
  },
  "1099-DIV": {
    type: "1099-DIV", title: "Dividends and Distributions", issuer: "Payer",
    boxes: [...issuerAndRecipient("Payer", "Recipient"),
      m("1a", "Total ordinary dividends"), m("1b", "Qualified dividends"), m("2a", "Total capital gain distr."),
      m("2b", "Unrecap. Sec. 1250 gain"), m("2c", "Section 1202 gain"), m("2d", "Collectibles (28%) gain"),
      m("2e", "Section 897 ordinary dividends"), m("2f", "Section 897 capital gain"), m("3", "Nondividend distributions"),
      m("4", "Federal income tax withheld"), m("5", "Section 199A dividends"), m("6", "Investment expenses"),
      m("7", "Foreign tax paid"), b("box8", "8", "Foreign country or U.S. possession", "text"),
      m("9", "Cash liquidation distributions"), m("10", "Noncash liquidation distributions"),
      b("box11", "11", "FATCA filing requirement", "checkbox"), m("12", "Exempt-interest dividends"),
      m("13", "Specified private activity bond interest dividends")],
    groups: [stateLines(2, [b("state", "14", "State", "state"), b("stateId", "15", "State identification no.", "text"), m("16", "State tax withheld")])],
  },
  "1099-MISC": {
    type: "1099-MISC", title: "Miscellaneous Information", issuer: "Payer",
    boxes: [...issuerAndRecipient("Payer", "Recipient"),
      m("1", "Rents"), m("2", "Royalties"), m("3", "Other income"), m("4", "Federal income tax withheld"),
      m("5", "Fishing boat proceeds"), m("6", "Medical and health care payments"),
      b("box7", "7", "Payer made direct sales totaling $5,000 or more of consumer products to recipient for resale", "checkbox"),
      m("8", "Substitute payments in lieu of dividends or interest"),
      m("9", "Crop insurance proceeds"), m("10", "Gross proceeds paid to an attorney"), m("11", "Fish purchased for resale"),
      m("12", "Section 409A deferrals"), m("13a", "Cash tips"), m("14", "Overtime compensation"),
      m("15", "Nonqualified deferred compensation"),
      b("fatca", "", "FATCA filing requirement", "checkbox")],
    groups: [
      ttoc("box13b", "13b"),
      // Box 17 prints the state and the payer's state number in one field per line: the reader splits them.
      stateLines(2, [m("16", "State tax withheld"), b("state", "17", "State", "state"), b("stateId", "17", "Payer's state no.", "text"), m("18", "State income")]),
    ],
  },
  "1099-R": {
    type: "1099-R", title: "Distributions From Pensions, Annuities, Retirement or Profit-Sharing Plans, IRAs, Insurance Contracts, etc.", issuer: "Payer",
    boxes: [...issuerAndRecipient("Payer", "Recipient"),
      m("1", "Gross distribution"), m("2a", "Taxable amount"),
      b("box2bNotDetermined", "2b", "Taxable amount not determined", "checkbox"), b("box2bTotal", "2b", "Total distribution", "checkbox"),
      m("3", "Capital gain (included in box 2a)"), m("4", "Federal income tax withheld"),
      m("5", "Employee contrib./desig. Roth contrib. or insurance premiums"),
      m("6", "NUA in employer's securities"), b("box7a", "7a", "Dist. code(s)", "code"),
      b("box7b", "7b", "IRA/SEP/SIMPLE", "checkbox"), b("box7c", "7c", "Trump account", "checkbox"), m("7d", "Earnings on excess contrib."),
      m("8a", "Other"), b("box8b", "8b", "Percentage of annuity contract", "percent"),
      b("box9a", "9a", "Percentage of total dist.", "percent"), m("9b", "Total employee contrib."),
      m("10", "Amount allocable to IRR within 5 years"), b("box11", "11", "1st year of desig. Roth contrib.", "year"),
      b("box12", "12", "FATCA filing requirement", "checkbox"), b("box13", "13", "Date of payment", "date")],
    groups: [
      // Box 15 prints the state and the payer's state number in one field per line: the reader splits them.
      stateLines(2, [m("14", "State tax withheld"), b("state", "15", "State", "state"), b("stateId", "15", "Payer's state no.", "text"),
        m("16", "State distribution"), m("17", "Local tax withheld"), b("locality", "18", "Name of locality", "text"), m("19", "Local distribution")]),
    ],
  },
  "1099-G": {
    type: "1099-G", title: "Certain Government Payments", issuer: "Payer",
    boxes: [...issuerAndRecipient("Payer", "Recipient"),
      m("1", "Unemployment compensation"), m("2", "State or local income tax refunds, credits, or offsets"),
      b("box3", "3", "Box 2 amount is for tax year", "year"), m("4", "Federal income tax withheld"),
      m("5", "RTAA payments"), m("6", "Taxable grants"), m("7", "Agriculture payments"),
      b("box8", "8", "If checked, box 2 is trade or business income", "checkbox"), m("9", "Market gain"),
      m("10", "Family leave benefits")],
    groups: [stateLines(2, [b("state", "11a", "State", "state"), b("stateId", "11b", "State identification no.", "text"), m("12", "State income tax withheld")])],
  },
  "1099-K": {
    type: "1099-K", title: "Payment Card and Third Party Network Transactions", issuer: "Filer",
    boxes: [...issuerAndRecipient("Filer", "Payee"),
      b("filerPse", "", "FILER is a payment settlement entity (PSE)", "checkbox"),
      b("filerEpf", "", "FILER is an electronic payment facilitator (EPF)/other third party", "checkbox"),
      b("transactionsPaymentCard", "", "Transactions reported are payment card", "checkbox"),
      b("transactionsThirdParty", "", "Transactions reported are third party network", "checkbox"),
      b("pseNameAndPhone", "", "PSE's name and telephone number", "text"),
      m("1a", "Gross amount of payment card/third party network transactions"), m("1b", "Card Not Present transactions"),
      m("1c", "Cash tips"),
      b("box2", "2", "Merchant category code", "code"), b("box3", "3", "Number of payment transactions", "count"),
      m("4", "Federal income tax withheld"),
      ...["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"].map((x, i) => m(`5${x}`, `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][i]}`))],
    groups: [
      ttoc("box1d", "1d"),
      stateLines(2, [m("6", "State income tax withheld"), b("stateId", "7", "State identification no.", "text"), b("state", "8", "State", "state")]),
    ],
  },
  "SSA-1099": {
    type: "SSA-1099", title: "Social Security Benefit Statement", issuer: "Social Security Administration",
    boxes: [
      b("recipientName", "1", "Name", "text"), b("recipientTin", "2", "Beneficiary's Social Security number", "tin"),
      m("3", "Benefits paid"), m("4", "Benefits repaid to SSA"), m("5", "Net benefits"),
      m("6", "Voluntary federal income tax withheld"), b("recipientAddress", "7", "Address", "text"),
      b("claimNumber", "8", "Claim number", "tin"),
      b("medicarePartB", "", "Medicare Part B premiums (description of amount in box 3)", "money"),
      b("medicarePartD", "", "Medicare Part D premiums (description of amount in box 3)", "money"),
    ],
    groups: [],
  },
  "1098": {
    type: "1098", title: "Mortgage Interest Statement", issuer: "Lender",
    boxes: [...issuerAndRecipient("Recipient/Lender", "Payer/Borrower"),
      m("1", "Mortgage interest received from payer(s)/borrower(s)"), m("2", "Outstanding mortgage principal"),
      b("box3", "3", "Mortgage origination date", "date"), m("4", "Refund of overpaid interest"),
      m("5", "Mortgage insurance premiums"), m("6", "Points paid on purchase of principal residence"),
      b("box7", "7", "Address of property same as payer's address", "checkbox"), b("box8", "8", "Address or description of property securing mortgage", "text"),
      b("box9", "9", "Number of properties securing the mortgage", "count"), b("box10", "10", "Other", "text"),
      b("box11", "11", "Mortgage acquisition date", "date")],
    groups: [],
  },
  "1098-T": {
    type: "1098-T", title: "Tuition Statement", issuer: "Filer (school)",
    boxes: [...issuerAndRecipient("Filer", "Student"),
      m("1", "Payments received for qualified tuition and related expenses"), m("4", "Adjustments made for a prior year"),
      m("5", "Scholarships or grants"), m("6", "Adjustments to scholarships or grants for a prior year"),
      b("box7", "7", "Checked if the amount in box 1 includes amounts for an academic period beginning January-March 2027", "checkbox"),
      b("box8", "8", "Checked if at least half-time student", "checkbox"), b("box9", "9", "Checked if a graduate student", "checkbox"),
      m("10", "Ins. contract reimb./refund")],
    groups: [],
  },
  "1098-E": {
    type: "1098-E", title: "Student Loan Interest Statement", issuer: "Lender",
    boxes: [...issuerAndRecipient("Recipient/Lender", "Borrower"),
      m("1", "Student loan interest received by lender"),
      b("box2", "2", "If checked, box 1 does not include loan origination fees and/or capitalized interest for loans made before September 1, 2004", "checkbox")],
    groups: [],
  },
  "1095-A": {
    type: "1095-A", title: "Health Insurance Marketplace Statement", issuer: "Policy issuer",
    boxes: [
      b("marketplaceId", "1", "Marketplace identifier", "text"), b("policyNumber", "2", "Marketplace-assigned policy number", "text"),
      b("issuerName", "3", "Policy issuer's name", "text"), b("recipientName", "4", "Recipient's name", "text"),
      b("recipientTin", "5", "Recipient's SSN", "tin"), b("recipientDob", "6", "Recipient's date of birth", "date"),
      b("spouseName", "7", "Recipient's spouse's name", "text"), b("spouseTin", "8", "Recipient's spouse's SSN", "tin"),
      b("spouseDob", "9", "Recipient's spouse's date of birth", "date"),
      b("policyStart", "10", "Policy start date", "date"), b("policyEnd", "11", "Policy termination date", "date"),
      b("recipientAddress", "12-15", "Recipient's address (12 street, 13 city or town, 14 state or province, 15 country and ZIP)", "text"),
    ],
    groups: [
      {
        key: "coveredIndividuals", label: "Part II, covered individuals (lines 16-20)", max: 5,
        boxes: [b("name", "A", "Covered individual name", "text"), b("tin", "B", "Covered individual SSN", "tin"),
          b("dob", "C", "Covered individual date of birth", "date"), b("coverageStart", "D", "Coverage start date", "date"),
          b("coverageEnd", "E", "Coverage termination date", "date")],
      },
      {
        key: "months", label: "Part III, monthly (lines 21-33)", max: 13,
        boxes: [b("month", "", "Month (1-12, or 13 for the annual total)", "count"), b("premium", "A", "Monthly enrollment premiums", "money"),
          b("slcsp", "B", "Monthly second lowest cost silver plan (SLCSP) premium", "money"), b("advancePtc", "C", "Monthly advance payment of premium tax credit", "money")],
      },
    ],
  },
  ID: {
    type: "ID", title: "Driver's license or state ID (name and address only)", issuer: null,
    boxes: [b("fullName", "", "Full name", "text"), b("address", "", "Address", "text"), b("state", "", "Issuing state", "state")],
    groups: [],
  },
};

/** The reader's output for one value: the text as printed, or null when the box is blank or not present. */
const readValue = (kind: BoxKind) => (kind === "checkbox" ? z.boolean().nullable() : z.string().max(300).nullable());

/**
 * Schema the reader's structured output must match for one form type. Every box is present (null when blank),
 * so a missing key is a schema failure, never a silent zero. `unreadable` lists box keys the reader could see but
 * not read with confidence; those are always shown to the preparer.
 */
export function readSchemaFor(type: FormSpec["type"]) {
  const spec = FORM_SPECS[type];
  const boxes = z.object(Object.fromEntries(spec.boxes.map((x) => [x.key, readValue(x.kind)]))).strict();
  const groups = z.object(Object.fromEntries(spec.groups.map((g) => [
    g.key,
    z.array(z.object(Object.fromEntries(g.boxes.map((x) => [x.key, readValue(x.kind)]))).strict()).max(g.max),
  ]))).strict();
  return z.object({
    formType: z.literal(type),
    taxYear: z.string().regex(/^\d{4}$/).nullable(),
    corrected: z.boolean(),
    boxes,
    groups,
    unreadable: z.array(z.string()).max(200),
  }).strict();
}

/** First step of reading: which form is this page? Two-up W-2 copies and multi-form PDFs are split by page. */
export const Classification = z.object({
  pages: z.array(z.object({
    page: z.number().int().min(1),
    formType: FormType,
    copies: z.number().int().min(1).max(4),
  }).strict()).min(1),
}).strict();
export type Classification = z.infer<typeof Classification>;

export const FORM_TYPES_READ: FormSpec["type"][] = Object.keys(FORM_SPECS) as FormSpec["type"][];
