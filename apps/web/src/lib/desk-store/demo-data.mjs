// Demo data for the mock backend (AD-022): the legacy desks' sample cases, unchanged, now behind the connector.
// Fictional people, businesses and numbers; .example addresses. These are the "live details" the mock connector
// returns, and the work list the mock server starts with is built from them through ./codecs.mjs. Nothing in this
// file is ever written anywhere: a page reads it only through readDetails.
import { bill, cert, notice, change, renewal, lead, keysFor } from "./codecs.mjs";

export const DEMO_TODAY = "2026-10-21";

/* ===== Bills to pay (legacy/desk/split/bills.html) ===== */
const SEED_HISTORY = [
  { status: "paid", date: "2026-10-02", insured: "Pajaro Pallet Co", source: "KBK", invoiceNumber: "KBK-INV-87990", policy: "KCA-87990", commissionCents: 110400, amountCents: 214600, ref: "KBK-55120", approvedBy: "Owner", by: "Secretary" },
  { status: "paid", date: "2026-09-24", insured: "Riverside Drywall", source: "BTIS", invoiceNumber: "SOA-103551", policy: "BTGL-4410020", commissionCents: 30000, amountCents: 155000, ref: "BT-778812", approvedBy: "Owner", by: "Owner" },
  { status: "paid", date: "2026-09-15", insured: "Hecker Pass Roofing", source: "Novatae", invoiceNumber: "INV376410", policy: "EZXS3259001", commissionCents: 51000, amountCents: 442035, ref: "EPP-2290417", approvedBy: "Owner", by: "Owner" },
];
const L = (k, l, v) => [k, l, v];
const STATEMENTS = [
  { id: "s6", email: { from: "underwriter@novatae.com", subject: "EZXS3200417 Sample Cleaning Co LLC – Binder, Policy & Invoice", received: "Oct 21, 7:40 AM" },
    fields: { bill_type: "agency", source: "Novatae", sender_email: "underwriter@novatae.com", document_number: "INV377001", insured_name: "Sample Cleaning Co LLC", policy_or_bond_number: "EZXS3200417", product: "", bond_type: "", premium: "$5,400.00", cash_down_payment: "$5,829.67", commission: "$648.00", commission_rate_percent: "12%", broker_fee: "", net_amount_printed: "$5,181.67", due_date: "2026-10-25", pay_link: "novatae.epaypolicy.com", pay_account_id: "10000-SCO, ZIP 95076" },
    doc: { from: "Novatae Risk Group", addr: "Layout of a real Novatae invoice, names and numbers changed", title: "Invoice", meta: "Invoice # INV377001 · Due 10/25/2026 · Bill to: the agency",
      lines: [L("insured_name","Insured","Sample Cleaning Co LLC"),L("policy_or_bond_number","Policy #","EZXS3200417"),L("premium","Premium","$5,400.00"),L("fee1","Policy fee","$250.00"),L("fee2","CA Surplus lines tax","$169.50"),L("fee3","CA Stamping fee","$10.17"),L("cash_down_payment","Total Premium","$5,829.67"),L("commission","Less Retail Agency Commission 12%","$648.00"),L("net_amount_printed","Total Net Due","$5,181.67"),L("due_date","Invoice Due Date","10/25/2026")],
      foot: "Pay Online: novatae.epaypolicy.com · Account ID 10000-SCO · ZIP 95076" } },
  { id: "s1", email: { from: "statements@btis.example", subject: "Statement of Account SOA-104882 – Corralitos Concrete", received: "Oct 19, 8:12 AM" },
    fields: { bill_type: "agency", source: "BTIS", sender_email: "statements@btis.example", document_number: "SOA-104882", insured_name: "Corralitos Concrete Inc", policy_or_bond_number: "BTGL-4471902", product: "Contractors GL", bond_type: "", premium: "$3,000.00", cash_down_payment: "$3,000.00", commission: "$450.00", commission_rate_percent: "15%", broker_fee: "$150.00", net_amount_printed: "$2,400.00", due_date: "2026-10-28", pay_link: "https://pay.btis.example/statements/104882", pay_account_id: "" },
    doc: { from: "BTIS", addr: "Wholesale broker · sample", title: "Statement of account", meta: "No. SOA-104882 · Issued Oct 14, 2026 · Paid in full",
      lines: [L("insured_name","Insured","Corralitos Concrete Inc"),L("policy_or_bond_number","Policy number","BTGL-4471902"),L("product","Program","Contractors GL"),L("premium","Total premium","$3,000.00"),L("cash_down_payment","Amount due (paid in full)","$3,000.00"),L("commission_rate_percent","Producer commission rate","15%"),L("commission","Producer commission","($450.00)"),L("broker_fee","Producer broker fee","($150.00)"),L("net_amount_printed","Net due to BTIS","$2,400.00"),L("due_date","Due date","Oct 28, 2026")],
      foot: "Pay online: pay.btis.example/statements/104882" } },
  { id: "s2", email: { from: "billing@kbk.example", subject: "Invoice KBK-INV-88213 Harkins Slough Hauling – deposit due", received: "Oct 18, 3:40 PM" },
    fields: { bill_type: "agency", source: "KBK", sender_email: "billing@kbk.example", document_number: "KBK-INV-88213", insured_name: "Harkins Slough Hauling LLC", policy_or_bond_number: "KCA-88213", product: "Commercial Auto", bond_type: "", premium: "$18,400.00", cash_down_payment: "$4,600.00", commission: "$2,208.00", commission_rate_percent: "12%", broker_fee: "$250.00", net_amount_printed: "", due_date: "2026-10-24", pay_link: "https://epay.kbk.example/i/88213", pay_account_id: "" },
    doc: { from: "KBK", addr: "Wholesale broker · sample", title: "Agency bill invoice", meta: "No. KBK-INV-88213 · Issued Oct 16, 2026 · Financed",
      lines: [L("insured_name","Insured","Harkins Slough Hauling LLC"),L("policy_or_bond_number","Policy","KCA-88213"),L("product","Coverage","Commercial Auto"),L("premium","Annual premium","$18,400.00"),L("cash_down_payment","Minimum cash down payment (25%)","$4,600.00"),L("financed","Amount financed","$13,800.00"),L("commission_rate_percent","Commission","12%"),L("commission","Commission amount","$2,208.00"),L("broker_fee","Broker fee","$250.00"),L("due_date","Deposit due","Oct 24, 2026")],
      foot: "Pay deposit at epay.kbk.example" } },
  { id: "s8", email: { from: "billing@amwins.example", subject: "Invoice 66120 – Aromas Hillside Roofing work comp deposit", received: "Oct 20, 1:15 PM" },
    fields: { bill_type: "agency", source: "AmWins", sender_email: "billing@amwins.example", document_number: "AW-66120", insured_name: "Aromas Hillside Roofing", policy_or_bond_number: "AWC-66120", product: "Workers Compensation", bond_type: "", premium: "$8,000.00", cash_down_payment: "$2,000.00", commission: "$800.00", commission_rate_percent: "10%", broker_fee: "$150.00", net_amount_printed: "", due_date: "2026-10-30", pay_link: "https://pay.amwins.example/i/66120", pay_account_id: "" },
    doc: { from: "AmWins", addr: "Wholesale broker · sample", title: "Invoice", meta: "No. AW-66120 · Issued Oct 19, 2026 · Financed",
      lines: [L("insured_name","Insured","Aromas Hillside Roofing"),L("policy_or_bond_number","Policy","AWC-66120"),L("product","Coverage","Workers Compensation"),L("premium","Estimated annual premium","$8,000.00"),L("cash_down_payment","Deposit due","$2,000.00"),L("commission_rate_percent","Commission","10%"),L("commission","Commission","$800.00"),L("broker_fee","Broker fee","$150.00"),L("due_date","Due","Oct 30, 2026")],
      foot: "Pay online: pay.amwins.example/i/66120" } },
  { id: "s5", email: { from: "accounts@btis-billing.example", subject: "URGENT: payment due Green Valley Landscaping", received: "Oct 21, 6:02 AM" },
    fields: { bill_type: "agency", source: "BTIS", sender_email: "accounts@btis-billing.example", document_number: "SOA-104990", insured_name: "Green Valley Landscaping", policy_or_bond_number: "BTGL-4479915", product: "General Liability", bond_type: "", premium: "$2,200.00", cash_down_payment: "$2,200.00", commission: "$330.00", commission_rate_percent: "15%", broker_fee: "$100.00", net_amount_printed: "", due_date: "2026-10-22", pay_link: "https://pay.btis-billing.example/p/104990", pay_account_id: "" },
    doc: { from: "BTIS", addr: "Wholesale broker · sample", title: "Invoice", meta: "No. SOA-104990 · Issued Oct 20, 2026",
      lines: [L("insured_name","Insured","Green Valley Landscaping"),L("policy_or_bond_number","Policy","BTGL-4479915"),L("product","Line","General Liability"),L("premium","Premium","$2,200.00"),L("cash_down_payment","Total due","$2,200.00"),L("commission_rate_percent","Commission rate","15%"),L("commission","Commission","$330.00"),L("broker_fee","Retail broker fee","$100.00"),L("due_date","Due","Oct 22, 2026")],
      foot: "Pay now: pay.btis-billing.example/p/104990" } },
  { id: "s7", email: { from: "billing@kbk.example", subject: "PAST DUE reminder – KBK-INV-87990 Pajaro Pallet Co", received: "Oct 20, 9:00 AM" },
    fields: { bill_type: "agency", source: "KBK", sender_email: "billing@kbk.example", document_number: "KBK-INV-87990", insured_name: "Pajaro Pallet Co", policy_or_bond_number: "KCA-87990", product: "Commercial Auto", bond_type: "", premium: "$11,040.00", cash_down_payment: "$3,500.00", commission: "$1,104.00", commission_rate_percent: "10%", broker_fee: "$250.00", net_amount_printed: "", due_date: "2026-10-01", pay_link: "https://epay.kbk.example/i/87990", pay_account_id: "" },
    doc: { from: "KBK", addr: "Wholesale broker · sample", title: "Past due reminder", meta: "No. KBK-INV-87990 · Originally due Oct 1, 2026",
      lines: [L("insured_name","Insured","Pajaro Pallet Co"),L("policy_or_bond_number","Policy","KCA-87990"),L("premium","Annual premium","$11,040.00"),L("cash_down_payment","Deposit","$3,500.00"),L("commission","Commission","$1,104.00"),L("broker_fee","Broker fee","$250.00"),L("due_date","Was due","Oct 1, 2026")],
      foot: "If you have already paid, please disregard this notice." } },
  { id: "s3", email: { from: "bonds@btis.example", subject: "Bond invoice BTLB-20931 Freedom Blvd Electric", received: "Oct 17, 10:05 AM" },
    fields: { bill_type: "agency", source: "BTIS", sender_email: "bonds@btis.example", document_number: "BINV-20931", insured_name: "Freedom Blvd Electric", policy_or_bond_number: "BTLB-20931", product: "Contractor License Bond", bond_type: "License", premium: "$500.00", cash_down_payment: "$500.00", commission: "$100.00", commission_rate_percent: "20%", broker_fee: "", net_amount_printed: "$400.00", due_date: "2026-11-02", pay_link: "https://pay.btis.example/bonds/20931", pay_account_id: "" },
    doc: { from: "BTIS", addr: "Wholesale broker · sample", title: "Bond invoice", meta: "No. BINV-20931 · Issued Oct 15, 2026",
      lines: [L("insured_name","Principal","Freedom Blvd Electric"),L("policy_or_bond_number","Bond number","BTLB-20931"),L("product","Bond","Contractor License Bond"),L("bond_type","Bond type","License"),L("premium","Bond premium","$500.00"),L("commission_rate_percent","Commission rate","20%"),L("commission","Commission","($100.00)"),L("net_amount_printed","Net due","$400.00"),L("due_date","Due","Nov 2, 2026")],
      foot: "Pay online: pay.btis.example/bonds/20931" } },
  { id: "s4", email: { from: "noreply@coastalcommercial.example", subject: "Premium notice – Pajaro Valley Towing", received: "Oct 16, 9:30 AM" },
    fields: { bill_type: "direct", source: "Coastal Commercial", sender_email: "noreply@coastalcommercial.example", document_number: "CC-310045-1", insured_name: "Pajaro Valley Towing", policy_or_bond_number: "CCA-310045", product: "Commercial Auto", bond_type: "", premium: "$9,850.00", cash_down_payment: "$2,462.50", commission: "$985.00", commission_rate_percent: "10%", broker_fee: "$75.00", net_amount_printed: "", due_date: "2026-11-05", pay_link: "", pay_account_id: "" },
    doc: { from: "Coastal Commercial Insurance Co.", addr: "Sample carrier", title: "Premium notice", meta: "Direct bill · Billed to insured · Installment 1 of 4",
      lines: [L("insured_name","Insured","Pajaro Valley Towing"),L("policy_or_bond_number","Policy","CCA-310045"),L("premium","Annual premium","$9,850.00"),L("cash_down_payment","Installment due","$2,462.50"),L("commission","Commission (paid to agent monthly)","$985.00"),L("broker_fee","Broker fee","$75.00"),L("due_date","Due","Nov 5, 2026")],
      foot: "This notice was mailed to the insured." } },
];

/* ===== Service desk (legacy/desk/split/service.html) ===== */
const POLICIES = {
  "cc-gl": { insured: "Corralitos Concrete Inc", line: "General Liability", carrier: "BTIS", service: "endorsements@btis.example", number: "BTGL-4471902", from: "2025-11-15", to: "2026-11-15",
    limits: { "Each occurrence": 1000000, "General aggregate": 2000000 },
    has: { ai_ongoing: "Blanket, when a written contract requires it", ai_completed: null, waiver: "Blanket, when a written contract requires it", primary: "Included in the blanket form" } },
  "cc-wc": { insured: "Corralitos Concrete Inc", line: "Workers Comp", carrier: "Republic Indemnity", service: "service@republic.example", number: "RWC-208841", from: "2026-01-01", to: "2027-01-01",
    limits: { "Employer's liability": 1000000 }, has: { waiver: null } },
  "pv-auto": { insured: "Pajaro Valley Towing", line: "Commercial Auto", carrier: "Coastal Commercial", service: "service@coastalcommercial.example", number: "CCA-310045", from: "2025-12-01", to: "2026-12-01",
    limits: { "Combined single limit": 1000000, "On-hook cargo": 50000, "Garagekeepers": 100000 }, has: { ai_ongoing: "Blanket, when a written contract requires it", waiver: null, primary: null } },
  "gv-gl": { insured: "Green Valley Landscaping", line: "General Liability", carrier: "BTIS", service: "endorsements@btis.example", number: "BTGL-4479915", from: "2026-01-05", to: "2027-01-05",
    limits: { "Each occurrence": 1000000, "General aggregate": 2000000 }, has: { ai_ongoing: null, ai_completed: null, waiver: null, primary: null } },
  "ah-gl": { insured: "Aromas Hillside Roofing", line: "General Liability", carrier: "AmWins", service: "service@amwins.example", number: "AWG-55310", from: "2026-03-01", to: "2027-03-01",
    limits: { "Each occurrence": 1000000, "General aggregate": 2000000 },
    has: { ai_ongoing: "Blanket, when a written contract requires it", ai_completed: "Blanket, when a written contract requires it", waiver: "Blanket, when a written contract requires it", primary: "Included in the blanket form" } },
  "ah-wc": { insured: "Aromas Hillside Roofing", line: "Workers Comp", carrier: "AmWins", service: "service@amwins.example", number: "AWC-66120", from: "2026-10-19", to: "2027-10-19",
    limits: { "Employer's liability": 1000000 }, has: { waiver: "Blanket, when a written contract requires it" } },
};
const GL = { "Each occurrence": 1000000, "General aggregate": 2000000 };
const SEED_CERTS = [
  { id: "k4", insured: "Green Valley Landscaping", contactName: "Rosa", language: "es", from: "rosa@gvlandscaping.example", holder: "Seascape Ridge HOA", holderAddr: "88 Seascape Ridge Dr, Aptos, CA 95003", holderEmail: "manager@seascaperidge.example",
    receivedOn: "2026-10-19", job: "Common-area landscape maintenance contract", why: "The HOA board votes on the contract Thursday night.",
    needs: [{ policy: "gv-gl", limits: GL, wording: ["ai_ongoing"] }], res: {} },
  { id: "k1", insured: "Corralitos Concrete Inc", contactName: "Linda", language: "en", from: "linda@corralitosconcrete.example", holder: "Granite Ridge Builders Inc", holderAddr: "410 Airport Blvd, Watsonville, CA 95076", holderEmail: "compliance@graniteridge.example",
    receivedOn: "2026-10-20", job: "Ohlone Parkway apartments, slab and flatwork", why: "The crew can't start Thursday's pour until the general contractor has it.",
    needs: [{ policy: "cc-gl", limits: GL, wording: ["ai_ongoing", "ai_completed", "waiver", "primary"] }, { policy: "cc-wc", limits: { "Employer's liability": 1000000 }, wording: ["waiver"] }], res: {} },
  { id: "k2", insured: "Pajaro Valley Towing", contactName: "José", language: "es", from: "jose@pvtowing.example", holder: "City of Watsonville Police Department", holderAddr: "215 Union St, Watsonville, CA 95076", holderEmail: "towrotation@watsonville.example",
    receivedOn: "2026-10-21", job: "Tow rotation list, annual renewal", why: "",
    needs: [{ policy: "pv-auto", limits: { "Combined single limit": 1000000, "On-hook cargo": 100000, "Garagekeepers": 100000 }, wording: ["ai_ongoing"] }], res: {} },
  { id: "k3", insured: "Aromas Hillside Roofing", contactName: "Dan", language: "en", from: "dan@aromashillside.example", holder: "Monterey Bay Property Management", holderAddr: "1200 Main St, Watsonville, CA 95076", holderEmail: "vendors@mbpm.example",
    receivedOn: "2026-10-21", job: "Re-roof, 14 Brennan St", why: "",
    needs: [{ policy: "ah-gl", limits: GL, wording: ["ai_ongoing", "ai_completed", "waiver", "primary"] }, { policy: "ah-wc", limits: { "Employer's liability": 1000000 }, wording: ["waiver"] }], res: {} },
  { id: "k5", insured: "Corralitos Concrete Inc", contactName: "Linda", language: "en", from: "linda@corralitosconcrete.example", holder: "County of Santa Cruz, Public Works", holderAddr: "701 Ocean St, Santa Cruz, CA 95060", holderEmail: "pwcontracts@santacruzcounty.example",
    receivedOn: "2026-03-02", job: "On-call sidewalk repair", why: "", needs: [{ policy: "cc-gl", limits: GL, wording: ["ai_ongoing"] }], res: {}, issuedOn: "2026-03-02" },
];
// Cancellation notices from carriers and premium finance companies.
const SEED_NOTICES = [
  { id: "n5", insured: "Salsipuedes Tree Service", contactName: "Ray", phone: "(831) 555-0188", email: "ray@salsipuedestree.example", language: "en", line: "General Liability", carrier: "BTIS", policy: "BTGL-4466120",
    dueCents: 61200, annualCents: 367200, noticeOn: "2026-10-06", cancelOn: "2026-10-18", reinstateBy: "2026-11-02",
    steps: [{ step: "first", on: "2026-10-06", how: "text and email" }, { step: "call", on: "2026-10-15", how: "left voicemail" }, { step: "final", on: "2026-10-17", how: "text" }] },
  { id: "n1", insured: "Jorge Ramírez", contactName: "Jorge", phone: "(831) 555-0171", email: "jorge.r@example.com", language: "es", line: "Personal Auto", carrier: "Bayline Auto", policy: "BA-7741203",
    dueCents: 18640, annualCents: 223680, noticeOn: "2026-10-12", cancelOn: "2026-10-22",
    steps: [{ step: "first", on: "2026-10-12", how: "text, Spanish" }, { step: "call", on: "2026-10-19", how: "left voicemail" }] },
  { id: "n3", insured: "Harkins Slough Hauling LLC", contactName: "Dale", phone: "(831) 555-0125", email: "dale@harkinshauling.example", language: "en", line: "Commercial Auto", carrier: "Harbor Premium Finance", policy: "KCA-88213",
    dueCents: 154000, annualCents: 1840000, noticeOn: "2026-10-20", cancelOn: "2026-10-27", financed: true, steps: [] },
  { id: "n2", insured: "María Hernández", contactName: "María", phone: "(831) 555-0193", email: "maria.h@example.com", language: "es", line: "Personal Auto", carrier: "Bayline Auto", policy: "BA-7702918",
    dueCents: 14215, annualCents: 170580, noticeOn: "2026-10-14", cancelOn: "2026-10-24", steps: [{ step: "first", on: "2026-10-14", how: "text, Spanish" }] },
  { id: "n4", insured: "Freedom Blvd Electric", contactName: "Tom", phone: "(831) 555-0150", email: "tom@freedomblvdelectric.example", language: "en", line: "General Liability", carrier: "BTIS", policy: "BTGL-4458831",
    dueCents: 41200, annualCents: 247200, noticeOn: "2026-10-21", cancelOn: "2026-10-30", steps: [] },
  { id: "n6", insured: "Lakeview Auto Body", contactName: "Sandra", phone: "(831) 555-0136", email: "sandra@lakeviewautobody.example", language: "en", line: "Garage Liability", carrier: "Coastal Commercial", policy: "CGL-221907",
    dueCents: 88500, annualCents: 531000, noticeOn: "2026-10-10", cancelOn: "2026-10-25", paidClaimOn: "2026-10-20", steps: [{ step: "first", on: "2026-10-10", how: "text and email" }] },
  { id: "n7", insured: "Riverside Drywall", contactName: "Ben", phone: "(831) 555-0104", email: "ben@riversidedrywall.example", language: "en", line: "General Liability", carrier: "BTIS", policy: "BTGL-4410020",
    dueCents: 38000, annualCents: 300000, noticeOn: "2026-10-05", cancelOn: "2026-10-17", closed: "saved", closedOn: "2026-10-14", steps: [{ step: "first", on: "2026-10-05", how: "text and email" }, { step: "call", on: "2026-10-14", how: "reached, paid same day" }] },
];
// Changes a client asked for on a policy that is already in force.
const SEED_CHANGES = [
  { id: "e2", insured: "Harkins Slough Hauling LLC", contactName: "Dale", phone: "(831) 555-0125", email: "dale@harkinshauling.example", language: "en", policy: "KCA-88213", line: "Commercial Auto", carrier: "KBK", service: "endorsements@kbk.example",
    what: "Add vehicle: 2022 Freightliner M2 box truck, VIN ending 48213, with Pacific Truck Finance as loss payee", askedOn: "2026-10-14", askedBy: "Dale, by email", status: "sent", sentOn: "2026-10-14" },
  { id: "e1", insured: "Pajaro Valley Towing", contactName: "José", phone: "(831) 555-0142", email: "jose@pvtowing.example", language: "es", policy: "CCA-310045", line: "Commercial Auto", carrier: "Coastal Commercial", service: "service@coastalcommercial.example",
    what: "Add driver: Luis Medina (new hire)", askedOn: "2026-10-19", askedBy: "José, by phone", status: "need_info", need: "Luis's driver license number and date of birth", needEs: "el número de licencia y la fecha de nacimiento de Luis" },
  { id: "e3", insured: "María Hernández", contactName: "María", phone: "(831) 555-0193", email: "maria.h@example.com", language: "es", policy: "BA-7702918", line: "Personal Auto", carrier: "Bayline Auto", service: "service@baylineauto.example",
    what: "Change the garaging address to 22 Rodriguez St, Watsonville", askedOn: "2026-10-15", askedBy: "María, at the counter", status: "received", sentOn: "2026-10-15", receivedOn: "2026-10-20" },
  { id: "e4", insured: "Freedom Blvd Electric", contactName: "Tom", phone: "(831) 555-0150", email: "tom@freedomblvdelectric.example", language: "en", policy: "BTCA-3391047", line: "Commercial Auto", carrier: "BTIS", service: "endorsements@btis.example",
    what: "Remove vehicle: 2015 Ford Transit (sold Oct 18)", askedOn: "2026-10-21", askedBy: "Tom, by text", status: "new" },
];

/* ===== Renewals desk (legacy/desk/split/renewals.html) ===== */
const SEED_CASES = [
  { id: "c1", insured: "Pajaro Valley Towing", contactName: "José", contactEmail: "jose@pvtowing.example", contactPhone: "(831) 555-0142", language: "es", lines: "Commercial Auto, General Liability", primaryLine: "Commercial Auto", renewalOn: "2026-12-01", policyNumbers: ["CCA-310045"],
    expiring: { carrier: "Coastal Commercial", total: "$19,150.00" }, offer: null, nonRenewed: "Coastal Commercial sent a non-renewal notice on Sep 28. They are leaving towing.", decision: "reshop",
    tasks: [
      { id: "t11", type: "loss_run", title: "Loss runs from Coastal Commercial", carrier: "Coastal Commercial", contactEmail: "lossruns@coastal.example", status: "waiting", sentOn: "2026-10-10" },
      { id: "t12", type: "client_info", title: "Driver list and vehicle schedule from José", contactEmail: "jose@pvtowing.example", status: "waiting", sentOn: "2026-10-14", items: "the current driver list (names, license numbers, dates of birth) and the vehicle list with VINs", itemsEs: "la lista actual de choferes (nombres, números de licencia y fechas de nacimiento) y la lista de vehículos con sus números VIN" },
      { id: "t13a", type: "mvr", title: "Driver: Juan Lopez", driver: "Juan Lopez", status: "done", result: "received", sentOn: "2026-10-15", receivedOn: "2026-10-17", note: "carrier site" },
      { id: "t13b", type: "mvr", title: "Driver: Marco Ruiz", driver: "Marco Ruiz", status: "waiting", sentOn: "2026-10-19", contactEmail: "mvr@kbk.example" },
      { id: "t13c", type: "mvr", title: "Driver: Ana Torres", driver: "Ana Torres", status: "waiting", sentOn: "2026-10-19", contactEmail: "mvr@kbk.example" },
      { id: "t13d", type: "mvr", title: "Driver: Luis Medina (new hire)", driver: "Luis Medina", status: "not_started", contactEmail: "mvr@kbk.example" },
      { id: "t14", type: "submission", title: "Submission to KBK", carrier: "KBK", contactName: "Maria", contactEmail: "maria@kbk.example", status: "waiting", sentOn: "2026-10-16" },
      { id: "t15", type: "submission", title: "Submission to AmWins", carrier: "AmWins", contactEmail: "towing@amwins.example", status: "done", result: "quoted", receivedOn: "2026-10-21", sentOn: "2026-10-12",
        quote: { carrier: "AmWins", quote_number: "AW-Q-7781", premium: "$19,950.00", taxes_and_fees: "$1,500.00", total_cost: "$21,450.00", down_payment: "$5,362.50", payment_plan: "25% down, 9 monthly", quote_expires: "2026-11-20",
          limits: [{ coverage: "Combined Single Limit", amount: "$1,000,000" }, { coverage: "On-Hook Cargo", amount: "$50,000" }, { coverage: "GL Each Occurrence", amount: "$1,000,000" }],
          deductibles: [{ coverage: "Physical Damage", amount: "$2,500" }, { coverage: "On-Hook Cargo", amount: "$1,000" }],
          exclusions_or_conditions: ["No coverage for vehicles stored over 30 days"], subjectivities: ["Signed towing supplemental", "Current MVRs for all drivers"] } },
      { id: "t16", type: "supplemental", title: "Towing supplemental for AmWins", carrier: "AmWins", contactEmail: "towing@amwins.example", status: "owed", receivedOn: "2026-10-20" },
    ] },
  { id: "c2", insured: "Corralitos Concrete Inc", contactName: "Linda", contactEmail: "linda@corralitosconcrete.example", contactPhone: "(831) 555-0167", language: "en", lines: "General Liability, Workers Comp", renewalOn: "2026-11-15", policyNumbers: ["BTGL-4471902"],
    expiring: { carrier: "the current carrier (through BTIS)", total: "$6,480.00" }, offer: { total: "$7,650.00", receivedOn: "2026-10-09", reason: "the carrier raised its rate for concrete contractors and your payroll went up" }, nonRenewed: null, decision: "reshop",
    tasks: [
      { id: "t21", type: "loss_run", title: "Loss runs from Republic Indemnity", carrier: "Republic Indemnity", contactEmail: "lossruns@republic.example", status: "done", result: "received", sentOn: "2026-10-08", receivedOn: "2026-10-21" },
      { id: "t22", type: "supplemental", title: "Contractor supplemental for BTIS", carrier: "BTIS", status: "done", sentOn: "2026-10-19" },
      { id: "t23", type: "submission", title: "Submission to BTIS", carrier: "BTIS", contactName: "Sam", contactEmail: "uw@btis.example", status: "waiting", sentOn: "2026-10-20" },
      { id: "t24", type: "submission", title: "Submission to Novatae", carrier: "Novatae", contactEmail: "uw@novatae.example", status: "done", result: "declined", declineReason: "Class of business not written", declineNote: "No concrete flatwork above 2 stories", sentOn: "2026-10-13", receivedOn: "2026-10-17" },
      { id: "t25", type: "info_request", title: "BTIS asked for payroll by class code", carrier: "BTIS", contactEmail: "uw@btis.example", status: "owed", receivedOn: "2026-10-21" },
    ] },
  { id: "c3", insured: "Green Valley Landscaping", contactName: "Rosa", contactEmail: "rosa@gvlandscaping.example", contactPhone: "(831) 555-0119", language: "es", lines: "General Liability", renewalOn: "2027-01-05", policyNumbers: ["BTGL-4479915"],
    expiring: { carrier: "the current carrier (through BTIS)", total: "$2,200.00" }, offer: { total: "$2,310.00", receivedOn: "2026-10-20", reason: "the carrier filed a 5% rate increase for landscapers in California", reasonEs: "la aseguradora aplicó un aumento de 5% para jardineros en California" }, nonRenewed: null, decision: null,
    tasks: [
      { id: "t31", type: "loss_run", title: "Loss runs from current carrier", carrier: "BTIS", contactEmail: "lossruns@btis.example", status: "waiting", sentOn: "2026-10-19" },
      { id: "t32", type: "client_info", title: "Updated revenue and payroll from Rosa", contactEmail: "rosa@gvlandscaping.example", status: "not_started", items: "this year's revenue and payroll estimate", itemsEs: "el estimado de ingresos y nómina de este año" },
      { id: "t33", type: "submission", title: "Submission to BTIS", carrier: "BTIS", contactEmail: "uw@btis.example", status: "not_started" },
      { id: "t34", type: "submission", title: "Submission to Novatae", carrier: "Novatae", contactEmail: "uw@novatae.example", status: "not_started" },
    ] },
];
const SEED_INBOX = [
  { id: "m1", from: "towing@amwins.example", subject: "RE: Pajaro Valley Towing – renewal quote attached", summary: "AmWins quoted $21,450, down payment $5,362.50.", caseId: "c1", taskId: "t15", how: "thread", at: "8:05 AM" },
  { id: "m2", from: "uw@btis.example", subject: "Corralitos Concrete – need payroll by class code", summary: "BTIS needs payroll broken out by class code before they can quote.", caseId: "c2", taskId: "t25", how: "policy", at: "9:12 AM" },
  { id: "m3", from: "lossruns@republic.example", subject: "Loss runs – Corralitos Concrete Inc", summary: "Republic Indemnity sent 5 years of loss runs. No open claims.", caseId: "c2", taskId: "t21", how: "insured", at: "10:30 AM" },
  { id: "m6", from: "maria@kbk.example", subject: "RE: New submission – Pajaro Valley Towing – quote attached", summary: "KBK sent a quote. The desk read the PDF: total $19,450.00, down payment $4,862.50.", caseId: "c1", taskId: "t14", how: "thread", at: "12:20 PM",
    quote: { carrier: "KBK", quote_number: "KBK-Q-5521", premium: "$18,200.00", taxes_and_fees: "$1,250.00", total_cost: "$19,450.00", down_payment: "$4,862.50", payment_plan: "25% down, 10 monthly", quote_expires: "2026-11-25",
      limits: [{ coverage: "Combined Single Limit", amount: "$1,000,000" }, { coverage: "On-Hook Cargo", amount: "$100,000" }, { coverage: "GL Each Occurrence", amount: "$1,000,000" }],
      deductibles: [{ coverage: "Physical Damage", amount: "$2,500" }, { coverage: "On-Hook Cargo", amount: "$500" }],
      exclusions_or_conditions: [], subjectivities: ["Signed application"] } },
  { id: "m4", from: "uw@zenith.example", subject: "RE: quote request – Aromas Hillside Roofing", summary: "Zenith asks whether the roofer does any work over 3 stories.", caseId: null, taskId: null, how: "none", at: "11:02 AM" },
  { id: "m5", from: "marketing@novatae.example", subject: "New contractor program now open in California", summary: "A program announcement, not about a specific account.", caseId: null, taskId: null, how: "none", at: "11:40 AM" },
];
const SEED_APPETITE = [
  { carrier: "Novatae", insured: "Corralitos Concrete Inc", lines: "General Liability", reason: "Class of business not written", note: "No concrete flatwork above 2 stories", on: "2026-10-17" },
];
const FILES = {
  c1: [{ name: "ACORD 125 – Pajaro Valley Towing.pdf", kind: "acord" }, { name: "ACORD 127 – vehicles and drivers.pdf", kind: "acord" }, { name: "Towing supplemental (KBK).pdf", kind: "supplemental" }, { name: "Loss runs – Coastal Commercial.pdf", kind: "loss_run" }],
  c2: [{ name: "ACORD 125 – Corralitos Concrete.pdf", kind: "acord" }, { name: "Contractor supplemental.pdf", kind: "supplemental" }, { name: "Loss runs – Republic Indemnity.pdf", kind: "loss_run" }],
  c3: [{ name: "ACORD 125 – Green Valley Landscaping.pdf", kind: "acord" }],
};
const SEED_BANK = {
  c1: [
    { key: "legal_name", value: "Pajaro Valley Towing LLC", source: "ACORD 125, Feb 2026", date: "2026-02-10", confirmedBy: "Owner" },
    { key: "years_in_business", value: "14", source: "ACORD 125, Feb 2026", date: "2026-02-10", confirmedBy: "Owner" },
    { key: "operations", value: "Light- and medium-duty towing, roadside assistance, vehicle storage", source: "Towing supplemental (KBK), Feb 2026", date: "2026-02-10", confirmedBy: "Owner" },
    { key: "power_units", value: "6", source: "ACORD 127, Feb 2026", date: "2026-02-10", confirmedBy: "Owner" },
    { key: "drivers", value: "7", source: "Driver list from José, Oct 2026", date: "2026-10-14", confirmedBy: null },
    { key: "radius", value: "50 miles", source: "Towing supplemental (KBK), Feb 2026", date: "2026-02-10", confirmedBy: "Owner" },
    { key: "tow_types", value: "Light and medium duty", source: "Towing supplemental (KBK), Feb 2026", date: "2026-02-10", confirmedBy: "Owner" },
    { key: "storage_lot", value: "Yes, up to 40 vehicles", source: "Towing supplemental (KBK), Feb 2026", date: "2026-02-10", confirmedBy: "Owner" },
    { key: "revenue", value: "$1,150,000", source: "ACORD 125, Sep 2024", date: "2024-09-01", confirmedBy: "Owner" },
    { key: "losses_5yr", value: "1 claim (2023), $8,400 paid, closed", source: "Loss runs – Coastal Commercial", date: "2026-02-10", confirmedBy: "Owner" },
  ],
};

/* ===== Website quote requests (legacy shell.html wrote these into browser storage; now they are work items) ===== */
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const seedLeads = () => [
  { id: "lead-sample-1", type: "workers", name: "Ramírez Framing", email: "oficina@ramirezframing.example", zip: "95076", date: "2026-12-01", line: "Workers Comp", price: "$2,400.00", coverage: "Example employer liability; terms require review", answers: { employees: "6", payroll: "310000" }, notes: "Necesito un certificado para un contratista general.", language: "es", reply: null, createdAt: ago(14) },
  { id: "lead-sample-2", type: "commercial", name: "Sample Delivery Co", email: "owner@sampledelivery.example", zip: "95019", date: "2026-11-20", line: "Commercial Auto", price: "$3,600.00", coverage: "Example $1 million combined single limit", answers: { vehicles: "3", operations: "Local produce delivery" }, notes: "", language: "en", reply: "Can someone call me after 3?", createdAt: ago(125) },
];

/* ===== Quote requests from the intake (AD-033): work-list fields only; the contents went to the office mailbox ===== */
// Made-up people. Times are on the frozen sample day (and the day before), so the brief reads the same at any hour.
const SEED_QUOTE_REQUESTS = [
  { request: "b7e4c1a9-d2f3-4e5a-8b6c-a1d2e3f4c5b6", name: "Lucía Ortega", language: "es", delivered: true, nextStep: "Call back", createdAt: "2026-10-21T00:20:00.000Z" },
  { request: "c9a2e5f1-b3d4-4c6e-9f7a-b2c3d4e5f6a7", name: "Dan Whitaker", language: "en", delivered: true, nextStep: "Call back", createdAt: "2026-10-21T00:05:00.000Z" },
  { request: "e1f3a7c2-c4b5-4d7f-a8e9-c3d4e5f6a7b8", name: "Grace Kimura", language: "en", delivered: false, nextStep: "Not delivered, call back from the desk", createdAt: "2026-10-20T21:40:00.000Z" },
];

/* ===== The connector's side: details by reference ===== */
export const refKey = (ref) => `${ref.system}|${ref.kind || ""}|${ref.externalId}`;
/** List reads that belong to a desk rather than to one work item. */
export const LISTS = {
  paymentHistory: { system: "qqcatalyst", kind: "payment_history", externalId: "agency-bills" },
  inbox: { system: "email", kind: "inbox", externalId: "renewals" },
  appetite: { system: "qqcatalyst", kind: "appetite_log", externalId: "office" },
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const without = (o, k) => { const c = clone(o); delete c[k]; return c; };
const REF = {
  bill: (id) => ({ system: "email", kind: "agency_bill", externalId: id }),
  policy: (id) => ({ system: "qqcatalyst", kind: "policy", externalId: id }),
  cert: (id) => ({ system: "email", kind: "certificate_request", externalId: id }),
  notice: (id) => ({ system: "carrier", kind: "cancellation_notice", externalId: id }),
  change: (id) => ({ system: "qqcatalyst", kind: "policy_change", externalId: id }),
  renewal: (id) => ({ system: "qqcatalyst", kind: "renewal", externalId: id }),
  lead: (id) => ({ system: "agency_desk", kind: "quote_request", externalId: id }),
  /** The office mailbox's message id for a delivered request (AD-031's markDelivered). */
  delivery: (id) => ({ system: "email", kind: "intake_delivery", externalId: `<${id}@intake.sample-agency.example>` }),
};

/** Every record the mock connector can read, keyed by refKey. A fresh copy on every call. */
export function demoDetails() {
  const m = new Map();
  const put = (ref, d) => m.set(refKey(ref), clone(d));
  put(LISTS.paymentHistory, SEED_HISTORY);
  put(LISTS.inbox, SEED_INBOX);
  put(LISTS.appetite, SEED_APPETITE);
  for (const s of STATEMENTS) put(REF.bill(s.id), without(s, "id"));
  for (const [id, p] of Object.entries(POLICIES)) put(REF.policy(id), p);
  for (const k of SEED_CERTS) put(REF.cert(k.id), without(k, "id"));
  for (const n of SEED_NOTICES) put(REF.notice(n.id), without(n, "id"));
  for (const e of SEED_CHANGES) put(REF.change(e.id), without(e, "id"));
  for (const c of SEED_CASES) put(REF.renewal(c.id), { ...without(c, "id"), files: FILES[c.id] || [], bank: SEED_BANK[c.id] || [] });
  for (const r of seedLeads()) put(REF.lead(r.id), without(r, "id"));
  return m;
}

/* ===== Our side: the work list the mock server starts with ===== */
/** The demo's work list, built from the sample records through the same codecs the pages use. */
export function demoWork() {
  let n = 0;
  const uuid = () => `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
  const at = (day, time = "16:00:00.000Z") => `${day}T${time}`;
  const created = at("2026-10-01", "15:00:00.000Z");
  const items = [];
  function add({ type, label, language = "en", dueOn = null, refs, names, from = () => null, want, closedOn = null, createdAt = created }) {
    const keys = keysFor(names), checks = want.checks || {}, status = want.status || "open";
    items.push({
      id: uuid(), type, status, label, language, dueOn, assignee: want.assignee ?? null, nextStep: want.nextStep ?? null, refs,
      checklist: names.map((expected, i) => {
        const w = checks[keys[i]], on = w && typeof w === "object" ? w.on : null;
        return { id: uuid(), expected, from: from(i), status: typeof w === "string" ? w : on ? "requested" : "expected", updatedAt: on ? at(on) : createdAt };
      }),
      amountDueCents: null, createdAt, closedAt: status === "done" || status === "closed" ? at(closedOn || DEMO_TODAY) : null,
    });
  }
  for (const s of STATEMENTS) add({ type: "agency_bill", label: s.fields.insured_name, dueOn: s.fields.due_date || null, refs: [REF.bill(s.id)],
    names: bill.checklist, from: () => s.fields.source, want: bill.project({}) });
  for (const k of SEED_CERTS) add({ type: "service", label: k.insured, language: k.language, refs: [REF.cert(k.id), ...[...new Set(k.needs.map((x) => x.policy))].map(REF.policy)],
    names: cert.checklist, want: cert.project(k), closedOn: k.issuedOn });
  for (const x of SEED_NOTICES) add({ type: "service", label: x.insured, language: x.language, dueOn: x.cancelOn, refs: [REF.notice(x.id)],
    names: notice.checklist, want: notice.project(x), closedOn: x.closedOn });
  for (const e of SEED_CHANGES) add({ type: "service", label: e.insured, language: e.language, refs: [REF.change(e.id)],
    names: change.checklist, want: change.project(e), closedOn: e.doneOn });
  for (const c of SEED_CASES) add({ type: "renewal", label: c.insured, language: c.language, dueOn: c.renewalOn, refs: [REF.renewal(c.id)],
    names: renewal.checklist(c), from: (i) => c.tasks[i].carrier || null, want: renewal.project(c) });
  for (const r of seedLeads()) add({ type: "quote_request", label: r.name, language: r.language, refs: [REF.lead(r.id), REF.delivery(r.id)],
    names: lead.checklist, want: lead.project(undefined), createdAt: r.createdAt });
  // AD-033: requests as the intake makes them. No details: the request went to the office mailbox (or did not).
  for (const q of SEED_QUOTE_REQUESTS) add({ type: "quote_request", label: q.name, language: q.language,
    refs: [REF.lead(q.request), ...(q.delivered ? [REF.delivery(q.request)] : [])], names: [], want: { status: "open", nextStep: q.nextStep }, createdAt: q.createdAt });
  return items;
}
