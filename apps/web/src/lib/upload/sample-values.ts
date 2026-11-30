// Demo mode only: what is printed on the sample documents of the made-up client Rosa Ejemplo, exactly as a perfect
// reader returns it (the reader's output shape, readSchemaFor in @agency/core). One source of truth for three things:
// the photos (tools/formgen/src/demo-samples.ts fills the official 2026 IRS forms with these values), the recorded
// replies (demo-recordings/build.ts) and the tests (the panel must show these values back).
// Every name, number and address here is made up: the SSN is from a never-issued pattern (area 9xx, group 10-49),
// the EINs use prefixes the IRS does not assign (07, 08, 09), phone numbers are 555-01xx, the streets are invented.
// Safe in the browser: plain data, no secrets.
import { FORM_SPECS, type FormSpec } from "@agency/core/contracts";

export type SampleId = "w2" | "1099-nec" | "1099-int";
export const SAMPLE_IDS: readonly SampleId[] = ["w2", "1099-nec", "1099-int"];

export type SampleValue = string | boolean | null;
export type SampleRow = Record<string, SampleValue>;

/** One read of one form, in the shape of the reader's output (readSchemaFor). */
export interface SampleRead {
  formType: FormSpec["type"];
  taxYear: string | null;
  corrected: boolean;
  boxes: Record<string, SampleValue>;
  groups: Record<string, SampleRow[]>;
  unreadable: string[];
}

/** Every box and group of the form present: given values, the rest blank (null, unchecked, no rows). */
function complete(formType: FormSpec["type"], boxes: Record<string, SampleValue>, groups: Record<string, Array<Record<string, SampleValue>>>): SampleRead {
  const spec = FORM_SPECS[formType];
  for (const k of Object.keys(boxes)) if (!spec.boxes.some((b) => b.key === k)) throw new Error(`${formType} has no box ${k}`);
  return {
    formType,
    taxYear: "2026",
    corrected: false,
    boxes: Object.fromEntries(spec.boxes.map((b) => [b.key, boxes[b.key] ?? (b.kind === "checkbox" ? false : null)])),
    groups: Object.fromEntries(spec.groups.map((g) => [g.key, (groups[g.key] ?? []).map((r) => {
      for (const k of Object.keys(r)) if (!g.boxes.some((b) => b.key === k)) throw new Error(`${formType}.${g.key} has no box ${k}`);
      return Object.fromEntries(g.boxes.map((b) => [b.key, r[b.key] ?? (b.kind === "checkbox" ? false : null)]));
    })])),
    unreadable: [],
  };
}

/** The sample client, as printed on her forms. */
export const ROSA = {
  first: "Rosa",
  last: "Ejemplo",
  street: "214 Calle Almendro",
  unit: "Apt 6",
  city: "Watsonville",
  state: "CA",
  zip: "95076",
  /** never issued: area 923, group 41 */
  ssn: "923-41-6075",
} as const;

const ROSA_ADDRESS = `${ROSA.street} ${ROSA.unit}\n${ROSA.city}, ${ROSA.state} ${ROSA.zip}`;
const ROSA_NAME = `${ROSA.first} ${ROSA.last}`;

/** The issuers: the same names the sample client's checklist lists (demo-data.ts). */
export const ISSUERS = {
  w2: { name: "Harborlight Logistics LLC", street: "1180 Tidewater Way", unit: "", city: "Salinas", state: "CA", zip: "93901", phone: "", tin: "07-4418263" },
  "1099-nec": { name: "Granite Arch Transport Co.", street: "52 Quarry Bend Rd", unit: "", city: "Gilroy", state: "CA", zip: "95020", phone: "(408) 555-0147", tin: "08-2265190" },
  "1099-int": { name: "Juniper Hollow Community Bank", street: "77 Juniper Hollow Rd", unit: "Suite 200", city: "Aptos", state: "CA", zip: "95003", phone: "(831) 555-0162", tin: "09-6650214" },
} as const satisfies Record<SampleId, { name: string; street: string; unit: string; city: string; state: string; zip: string; phone: string; tin: string }>;

const issuerText = (id: SampleId) => {
  const i = ISSUERS[id];
  return [i.name, i.unit ? `${i.street} ${i.unit}` : i.street, `${i.city}, ${i.state} ${i.zip}`, i.phone].filter(Boolean).join("\n");
};

// W-2: wages $41,286.40, a 4% 401(k) deferral (code D) out of box 1, no tips. Box 4 is 6.2% of box 3, box 6 is
// 1.45% of box 5, CA SDI 1.3% of box 5, all rounded to the cent.
export const SAMPLE_READS: Record<SampleId, SampleRead> = {
  w2: complete("W-2", {
    employeeTin: ROSA.ssn,
    employerEin: ISSUERS.w2.tin,
    employerName: issuerText("w2"),
    controlNumber: "000417",
    employeeName: ROSA_NAME,
    employeeAddress: ROSA_ADDRESS,
    box1: "39,634.94",
    box2: "2,871.33",
    box3: "41,286.40",
    box4: "2,559.76",
    box5: "41,286.40",
    box6: "598.65",
    box13Retirement: true,
  }, {
    box12: [{ code: "D", amount: "1,651.46" }, { code: "DD", amount: "4,812.00" }],
    box14a: [{ label: "CASDI", amount: "536.72" }],
    states: [{ state: "CA", stateId: "381-2207-4", box16: "39,634.94", box17: "1,042.18" }],
  }),
  "1099-nec": complete("1099-NEC", {
    issuerName: issuerText("1099-nec"),
    issuerTin: ISSUERS["1099-nec"].tin,
    recipientName: ROSA_NAME,
    recipientAddress: ROSA_ADDRESS,
    recipientTin: `***-**-${ROSA.ssn.slice(-4)}`,
    accountNumber: "GA-1188",
    box1a: "8,450.00",
  }, {
    states: [{ state: "CA", stateId: "204-5518-3", box7: "8,450.00" }],
  }),
  "1099-int": complete("1099-INT", {
    issuerName: issuerText("1099-int"),
    issuerTin: ISSUERS["1099-int"].tin,
    recipientName: ROSA_NAME,
    recipientAddress: ROSA_ADDRESS,
    recipientTin: `***-**-${ROSA.ssn.slice(-4)}`,
    accountNumber: "4471-0093",
    box1: "127.84",
  }, {}),
};
