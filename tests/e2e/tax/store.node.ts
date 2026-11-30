// AD-042: the Tax documents desk's data layer without a browser: the in-memory store over the sample season (read by
// @agency/extract in replay mode), the role guard, the check rules, the hand-off and the data sheet.
// Runs in plain Node (node --test), started by store.spec.ts: the reader is an ES module that Playwright's own
// loader cannot mix with the app's files. Playwright's `expect` works outside its runner.
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { expect } from "@playwright/test";
import { ChecklistItem, TaxDocumentView } from "../../../packages/core/src/contracts/index.ts";
import { COPY, EXPLAINED_CHECKS, reasonText, ALL_COPY_FOR_TESTS } from "../../../apps/web/src/lib/tax-desk/copy.ts";
import { emptyValues, parsePath, slotsOf, withoutBlankRows } from "../../../apps/web/src/lib/tax-desk/fields.ts";
import { canOpenValues } from "../../../apps/web/src/lib/tax-desk/guard.ts";
import { stillMissing } from "../../../apps/web/src/lib/tax-desk/missing.ts";
import { createMockTaxDeskStore, type MockTaxDeskStore } from "../../../apps/web/src/lib/tax-desk/mock.ts";
import { splitName } from "../../../apps/web/src/lib/tax-desk/names.ts";
import { deskSummary, filingDeadline } from "../../../apps/web/src/lib/tax-desk/summary.ts";
import { seedId } from "../../../apps/web/src/lib/tax-desk/seed.ts";
import { SAMPLE_STAFF, sampleAllowed, sessionFrom, storeFor, cookiesFromHeader } from "../../../apps/web/src/lib/tax-desk/session.ts";
import { deskRoute, json } from "../../../apps/web/src/lib/tax-desk/http.ts";
import { CHANGES_COOKIE, decodeChanges, encodeChanges } from "../../../apps/web/src/lib/tax-desk/demo-changes.ts";
import { DemoSigningOff } from "../../../apps/web/src/lib/upload/demo-sign.ts";
import { sheetFile, sheetOf } from "../../../apps/web/src/lib/tax-desk/sheet.ts";
import { TaxDeskError, type DocumentDetail } from "../../../apps/web/src/lib/tax-desk/types.ts";

const preparer = SAMPLE_STAFF.preparer;
const owner = SAMPLE_STAFF.owner;
const front = SAMPLE_STAFF.front_desk;
const agent = SAMPLE_STAFF.agent;
const W2 = seedId(201); // w2-001 photo: the two reads differ in box 2
const W2_TIN = "949-18-6324"; // made-up employee SSN on the w2-001 sample
const W2_EIN = "07-1396663";
const ID_DOC = seedId(207); // classification refused: manual, form not known
const A1095 = seedId(206); // second read refused: manual 1095-A
const SSA = seedId(209); // SSA box 5 check fails

const field = (d: DocumentDetail | null, path: string) => d?.fields?.find((f) => f.path === path);

async function fresh(now?: () => Date): Promise<MockTaxDeskStore> {
  return createMockTaxDeskStore(now ? { now } : {});
}

async function rejects(p: Promise<unknown>, code: string) {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e, `expected ${code}`).toBeInstanceOf(TaxDeskError);
  expect((e as TaxDeskError).code).toBe(code);
}

test("the sample season: contract-valid views, newest first, with the reader's flags", async () => {
  const store = await fresh();
  const rows = await store.today(preparer);
  expect(rows.length).toBe(9);
  for (const r of rows) TaxDocumentView.parse(r.view);
  const times = rows.map((r) => r.view.createdAt);
  expect([...times].sort().reverse()).toEqual(times);
  const w2 = rows.find((r) => r.view.id === W2)!;
  expect(w2.view.formType).toBe("W-2");
  expect(w2.view.status).toBe("needs_check");
  expect(w2.view.flags).toEqual({ box2: ["reads_disagree"] });
  expect(w2.view.issuer).toBe("Harborlight Logistics LLC");
  expect(w2.view.tinLast4).toEqual({ employeeTin: "6324", employerEin: "6663" });
  expect(w2.openFlags).toBe(1);
  const id = rows.find((r) => r.view.id === ID_DOC)!;
  expect(id.view).toMatchObject({ status: "manual", formType: null });
  expect(rows.find((r) => r.view.id === A1095)!.view).toMatchObject({ status: "manual", formType: "1095-A" });
  expect(rows.find((r) => r.view.id === SSA)!.view.flags).toEqual({ box5: ["check_failed"] });
});

test("front desk and agents get status only: no values, no images, no issuer, no last four", async () => {
  const store = await fresh();
  for (const who of [front, agent]) {
    expect(canOpenValues(who.role)).toBe(false);
    const rows = await store.today(who);
    for (const r of rows) {
      expect(r.view.issuer).toBeNull();
      expect(r.view.tinLast4).toEqual({});
    }
    const text = JSON.stringify(rows);
    for (const leak of ["Harborlight", "6324", "9,027", "Brindlewood"]) expect(text).not.toContain(leak);
    await rejects(store.document(who, W2), "not_allowed");
    await rejects(store.revealTin(who, W2, "employeeTin"), "not_allowed");
    await rejects(store.saveCorrections(who, W2, [{ path: "box2", confirm: true }]), "not_allowed");
    await rejects(store.markChecked(who, W2), "not_allowed");
    await rejects(store.handoffSource(who, W2), "not_allowed");
    await rejects(store.handOff(who, W2, "sheet"), "not_allowed");
    await rejects(store.chooseFormType(who, ID_DOC, "ID"), "not_allowed");
  }
  // An image address made for a preparer is refused to the front desk and to another preparer session.
  const d = await store.document(preparer, W2);
  const token = d!.image!.url.split("/").pop()!;
  await rejects(store.image(front, token), "not_allowed");
  expect(await store.image(owner, token)).toBeNull();
  expect((await store.image(preparer, token))!.mimeType).toBe("image/jpeg");
  const status = await store.status(front, W2);
  expect(status!.view.status).toBe("needs_check");
  expect(JSON.stringify(status)).not.toContain("Harborlight");
});

test("tax IDs come masked; a reveal shows one field and is logged without the value", async () => {
  const store = await fresh();
  const d = await store.document(preparer, W2);
  expect(field(d, "employeeTin")).toMatchObject({ value: "***-**-6324", masked: true });
  expect(field(d, "employerEin")).toMatchObject({ value: "**-***6663", masked: true });
  const all = JSON.stringify(d);
  expect(all).not.toContain(W2_TIN);
  expect(all).not.toContain(W2_TIN.replace(/-/g, ""));
  expect(all).not.toContain(W2_EIN);
  expect(await store.revealTin(preparer, W2, "employeeTin")).toBe(W2_TIN);
  await rejects(store.revealTin(preparer, W2, "box1"), "bad_path");
  const reveals = store.activity.filter((a) => a.action === "tin.revealed");
  expect(reveals).toEqual([expect.objectContaining({ documentId: W2, path: "employeeTin", staffId: preparer.staffId })]);
  expect(JSON.stringify(store.activity)).not.toContain("6324");
});

test("the check cannot complete with an unresolved flag; corrections re-run the checks", async () => {
  const store = await fresh();
  await rejects(store.markChecked(preparer, W2), "unresolved_flags");
  let d = await store.document(preparer, W2);
  expect(field(d, "box2")!.open).toEqual([{ flag: "reads_disagree" }]);
  expect(d!.openCount).toBe(1);
  // A wrong social security tax raises the 6.2% check on box 4 at once.
  d = await store.saveCorrections(preparer, W2, [{ path: "box4", value: "11,439.50" }]);
  expect(field(d, "box4")!.open).toEqual([{ flag: "check_failed", check: "w2_ss_tax" }]);
  expect(reasonText("en", field(d, "box4")!.open[0]!, "money")).toBe("Social security tax is not 6.2% of wages");
  expect(d.openCount).toBe(2);
  // Putting it back clears it; resolving box 2 leaves nothing open.
  d = await store.saveCorrections(preparer, W2, [{ path: "box4", value: "11,439.00" }]);
  expect(field(d, "box4")!.flags).toEqual([]);
  d = await store.saveCorrections(preparer, W2, [{ path: "box2", value: "9,027.19" }]);
  expect(field(d, "box2")).toMatchObject({ open: [], resolved: [{ flag: "reads_disagree" }], resolution: "corrected" });
  expect(d.openCount).toBe(0);
  d = await store.markChecked(preparer, W2);
  expect(d.view).toMatchObject({ status: "checked", checkedBy: preparer.staffId });
  expect(d.checkedByName).toBe("Ana Preparer");
  expect(d.archiveName).toBe("HernandezPena_Begona_W-2_HarborlightLogisticsLLC_2026.pdf");
  // A change after the check sends it back.
  d = await store.saveCorrections(preparer, W2, [{ path: "box8", value: "10.00" }]);
  expect(d.view).toMatchObject({ status: "needs_check", checkedBy: null, checkedAt: null });
});

test("a failed check is resolved only by confirming that value; a confirm needs a flag", async () => {
  const store = await fresh();
  let d = await store.saveCorrections(preparer, SSA, [{ path: "box5", confirm: true }]);
  expect(field(d, "box5")).toMatchObject({ open: [], resolution: "confirmed" });
  expect(d.openCount).toBe(0);
  // Changing the confirmed value opens the check again.
  d = await store.saveCorrections(preparer, SSA, [{ path: "box5", value: "1.00" }]);
  expect(field(d, "box5")!.open.length).toBe(1);
  await rejects(store.saveCorrections(preparer, SSA, [{ path: "box3", confirm: true }]), "nothing_to_confirm");
  await rejects(store.saveCorrections(preparer, SSA, [{ path: "box99", value: "1" }]), "bad_path");
  await rejects(store.saveCorrections(preparer, W2, [{ path: "box13Retirement", value: "yes" }]), "bad_value");
  await rejects(store.saveCorrections(preparer, W2, [{ path: "box1", value: true }]), "bad_value");
  // A bad change refuses the whole save.
  const before = field(await store.document(preparer, W2), "box2")!.value;
  await rejects(store.saveCorrections(preparer, W2, [{ path: "box2", value: "1.00" }, { path: "nope", value: "1" }]), "bad_path");
  expect(field(await store.document(preparer, W2), "box2")!.value).toBe(before);
});

test("a group flag and a missing group row: rows can be added up to the group's max", async () => {
  const store = await fresh();
  const w2b = seedId(202);
  let d = await store.document(preparer, w2b);
  expect(d!.openCount).toBe(2);
  d = await store.saveCorrections(preparer, w2b, [{ path: "box14a.0.label", confirm: true }, { path: "box14a.0.amount", confirm: true }]);
  expect(d.openCount).toBe(0);
  const rows = d.fields!.filter((f) => f.section === "box12").map((f) => f.row);
  const next = Math.max(-1, ...rows.map((r) => r ?? -1)) + 1;
  d = await store.saveCorrections(preparer, w2b, [{ path: `box12.${next}.code`, value: "DD" }]);
  expect(field(d, `box12.${next}.code`)!.value).toBe("DD");
  await rejects(store.saveCorrections(preparer, w2b, [{ path: `box12.${next + 2}.code`, value: "DD" }]), "bad_path");
});

test("manual entry: a refused document has the same field list, empty; the form is chosen first when unknown", async () => {
  const store = await fresh();
  let d = await store.document(preparer, A1095);
  expect(d!.manualReason).toBe("read2_refusal");
  const want = slotsOf(emptyValues("1095-A")).map((s) => s.path);
  expect(d!.fields!.map((f) => f.path)).toEqual(want);
  expect(d!.fields!.filter((f) => f.value !== null && f.value !== false)).toEqual([]);
  // The tax year is the one open check on an empty form.
  expect(d!.fields!.filter((f) => f.open.length).map((f) => f.path)).toEqual(["taxYear"]);
  d = await store.document(preparer, ID_DOC);
  expect(d!.fields).toBeNull();
  await rejects(store.saveCorrections(preparer, ID_DOC, [{ path: "fullName", value: "x" }]), "form_type_needed");
  await rejects(store.markChecked(preparer, ID_DOC), "form_type_needed");
  d = await store.chooseFormType(preparer, ID_DOC, "ID");
  expect(d.fields!.map((f) => f.path)).toEqual(slotsOf(emptyValues("ID")).map((s) => s.path));
  d = await store.chooseFormType(preparer, ID_DOC, "W-2");
  d = await store.saveCorrections(preparer, ID_DOC, [{ path: "box1", value: "100.00" }]);
  await rejects(store.chooseFormType(preparer, ID_DOC, "ID"), "wrong_status");
  await rejects(store.chooseFormType(preparer, W2, "ID"), "wrong_status");
  d = await store.saveCorrections(preparer, ID_DOC, [{ path: "taxYear", value: "2026" }, { path: "box5", value: "100.00" }, { path: "box6", value: "1.45" }]);
  expect(d.openCount).toBe(0);
  d = await store.markChecked(preparer, ID_DOC);
  expect(d.view.status).toBe("checked");
});

test("hand-off deletes the transit copy and its file, and the checklist keeps the step", async () => {
  let t = new Date("2027-02-03T18:00:00Z").getTime();
  const store = await fresh(() => new Date(t));
  await rejects(store.handOff(preparer, W2, "sheet"), "wrong_status");
  await store.saveCorrections(preparer, W2, [{ path: "box2", confirm: true }]);
  const d = await store.markChecked(preparer, W2);
  const token = d.image!.url.split("/").pop()!;
  t += 60_000;
  const res = await store.handOff(owner, W2, "sheet");
  ChecklistItem.parse(res.checklistItem);
  expect(res.checklistItem).toMatchObject({ id: seedId(301), status: "handed_off", updatedAt: "2027-02-03T18:01:00.000Z" });
  expect(store.has(W2)).toBe(false);
  expect(await store.document(preparer, W2)).toBeNull();
  expect(await store.status(front, W2)).toBeNull();
  expect(await store.image(preparer, token)).toBeNull();
  await rejects(store.handoffSource(preparer, W2), "not_found");
  expect((await store.today(preparer)).some((r) => r.view.id === W2)).toBe(false);
  expect((await store.checklist(front, seedId(101))).find((c) => c.id === seedId(301))!.status).toBe("handed_off");
  expect(store.activity.at(-1)).toEqual({ at: "2027-02-03T18:01:00.000Z", staffId: owner.staffId, action: "transit.deleted", documentId: W2, route: "sheet" });
});

test("an image address stops working when it expires", async () => {
  let t = Date.parse("2027-02-03T18:00:00Z");
  const store = await createMockTaxDeskStore({ now: () => new Date(t), imageTtlMs: 1000 });
  const token = (await store.document(preparer, W2))!.image!.url.split("/").pop()!;
  expect(await store.image(preparer, token)).not.toBeNull();
  t += 1000;
  expect(await store.image(preparer, token)).toBeNull();
});

function pdfText(bytes: Uint8Array): string {
  return execFileSync("pdftotext", ["-enc", "UTF-8", "-", "-"], { input: Buffer.from(bytes) }).toString("utf8");
}

test("the data sheet (PDF and CSV) has no full tax ID", async () => {
  const store = await fresh();
  await store.saveCorrections(preparer, W2, [{ path: "box2", confirm: true }]);
  await store.markChecked(preparer, W2);
  const src = await store.handoffSource(preparer, W2);
  const sheet = sheetOf(src);
  expect(sheet.revealed).toBe(false);
  expect(sheet.checked).toEqual({ by: "Ana Preparer", at: src.checkedAt });
  const pdf = await sheetFile(src, "pdf", "en");
  expect(pdf.fileName).toBe("HernandezPena_Begona_W-2_HarborlightLogisticsLLC_2026_sheet.pdf");
  const text = pdfText(pdf.bytes).replace(/[\s-]/g, "");
  const raw = Buffer.from(pdf.bytes).toString("latin1").replace(/[\s-]/g, "");
  for (const tin of [W2_TIN, W2_EIN]) {
    const digits = tin.replace(/\D/g, "");
    expect(text).not.toContain(digits);
    expect(raw).not.toContain(digits);
  }
  expect(text).toContain("6324");
  expect(text).toContain("9,027.19");
  const csv = new TextDecoder().decode((await sheetFile(src, "csv", "en")).bytes);
  expect(csv.replace(/[\s-]/g, "")).not.toContain("949186324");
  expect(csv).toContain("***-**-6324");
});

test("still missing: last season's checklist against this one, and unused links", async () => {
  const store = await fresh();
  const rows = await store.missing(front);
  const by = (label: string) => rows.find((r) => r.client.label === label);
  expect(by("Hernández Peña, Begoña")!.missing).toEqual([{ expected: "1099-INT", from: "Pacific Coast Credit Union", lastSeason: true }]);
  expect(by("Ramírez, María")).toMatchObject({ linkUnused: true, link: { uses: 0 } });
  expect(by("Ramírez, María")!.missing.map((m) => m.expected)).toEqual(["1099-R", "SSA-1099"]);
  expect(by("Ibáñez Rodríguez, Raúl")!.missing).toEqual([{ expected: "1099-NEC", from: "Granite Arch Transport Co.", lastSeason: true }]);
  expect(by("Hernández Martínez, Noemí")).toBeUndefined();
  const item = (expected: string, from: string | null, status: ChecklistItem["status"]): ChecklistItem => ({ id: seedId(999), expected, from, status, updatedAt: "2027-01-01T00:00:00Z" });
  expect(stillMissing([item("W-2", "ACME Inc", "received")], [{ expected: "w-2", from: "Acme, Inc." }])).toEqual([]);
  expect(stillMissing([item("W-2", "Acme", "not_needed"), item("1098", "Bank", "requested")], [{ expected: "W-2", from: "Acme" }])).toEqual([{ expected: "1098", from: "Bank", lastSeason: false }]);
});

test("the home brief's tax lines (AD-034): status only, the same for every role, due days from the office's calendar", async () => {
  // Wednesday Oct 21 2026, 11:00 in the office: seven documents came in today, two yesterday morning.
  const NOW = new Date("2026-10-21T18:00:00.000Z");
  const store = await fresh(() => NOW);
  const all = async (who: typeof preparer) => deskSummary(await store.today(who), await store.missing(who), NOW.toISOString());
  const items = await all(preparer);
  for (const who of [owner, front, agent]) expect(await all(who)).toEqual(items);
  for (const x of items) expect(Object.keys(x).sort()).toEqual(["slack", "tone", "what", "when", "who"]);

  // No value, issuer or tax ID anywhere: only client labels, form types, counts and days.
  const rows = await store.today(preparer), missing = await store.missing(preparer);
  const dump = JSON.stringify(items);
  const issuers = [...rows.map((r) => r.view.issuer), ...missing.flatMap((m) => m.missing.map((x) => x.from))].filter((x): x is string => !!x);
  expect(issuers.length).toBeGreaterThan(5);
  for (const v of [...issuers, W2_TIN, W2_EIN, "949186324", "071396663", "6324", "6663"]) expect(dump, v).not.toContain(v);
  expect(dump).not.toMatch(/\$|\d+\.\d{2}/);

  const by = (who: string, what: RegExp) => items.filter((x) => x.who === who && what.test(x.what));
  const waiting = rows.filter((r) => ["uploaded", "reading", "needs_check", "manual"].includes(r.view.status));
  expect(items.filter((x) => x.what === "Documents to check").map((x) => x.who).sort())
    .toEqual([...new Set(waiting.map((r) => r.client.label))].sort());
  expect(by("Hernández Peña, Begoña", /^Documents to check$/)).toEqual([
    { who: "Hernández Peña, Begoña", what: "Documents to check", when: "1 document, came in today", slack: 0, tone: "info" }]);
  // A document from yesterday is a day late.
  expect(by("Hernández Martínez, Noemí", /^Documents to check$/)[0]).toMatchObject({ when: "1 document, came in yesterday", slack: -1 });
  // Missing documents count down to the filing deadline; a link sent and never opened is a warning.
  expect(filingDeadline("2026-10-21")).toBe("2027-04-15");
  expect(by("Ramírez, María", /^Missing/)).toEqual([{ who: "Ramírez, María", what: "Missing: 1099-R, SSA-1099",
    when: "Upload link sent Oct 15, not opened yet", slack: 176, tone: "warn" }]);
  expect(by("Ibáñez Rodríguez, Raúl", /^Missing/)[0]).toMatchObject({ what: "Missing: 1099-NEC", when: "No upload link sent", tone: "follow_up" });

  // A document that came in on a Saturday is due on Monday; after April 15 the deadline is next year's.
  const sat = { ...rows[0]!, view: { ...rows[0]!.view, createdAt: "2026-10-24T18:00:00.000Z" } };
  expect(deskSummary([sat], [], "2026-10-26T18:00:00.000Z")[0]!.slack).toBe(0);
  expect(deskSummary([sat], [], "2026-10-27T18:00:00.000Z")[0]!.slack).toBe(-1);
  expect(filingDeadline("2027-04-16")).toBe("2028-04-17");
  expect(deskSummary([], [], "not a time")).toEqual([]);
});

test("helpers: names, paths, blank rows, sessions", () => {
  expect(splitName("Hernández Peña, Begoña")).toEqual({ last: "Hernández Peña", first: "Begoña" });
  expect(splitName("Ivy Nguyen")).toEqual({ last: "Nguyen", first: "Ivy" });
  const v = emptyValues("W-2");
  expect(parsePath(v, "states.0.box16")).toMatchObject({ kind: "money", group: "states", row: 0 });
  expect(parsePath(v, "states.1.box16")).toMatchObject({ row: 1 });
  expect(parsePath(v, "states.2.box16")).toBeNull();
  expect(parsePath(v, "box12")).toMatchObject({ kind: "group" });
  expect(parsePath(v, "__proto__")).toBeNull();
  expect(withoutBlankRows(v).groups.box12).toEqual([]);
  expect(sessionFrom(cookiesFromHeader(null)).actor.role).toBe("front_desk");
  expect(sessionFrom(cookiesFromHeader("desk_role=preparer; desk_lang=es; desk_mock=abcdefgh1")).actor.role).toBe("preparer");
  expect(sessionFrom(cookiesFromHeader("desk_role=admin; desk_mock=../x")).actor.role).toBe("front_desk");
  expect(sessionFrom(cookiesFromHeader("desk_mock=../x")).mockKey).toBe("default");
});

test("copy: both languages have every key, every check has words, no em dashes", () => {
  const keys = (o: object) => Object.keys(o).sort();
  expect(keys(COPY.es)).toEqual(keys(COPY.en));
  const all = JSON.stringify(COPY) + JSON.stringify(ALL_COPY_FOR_TESTS) + String(Object.values(COPY.en).filter((x) => typeof x === "function"));
  expect(all).not.toContain("—");
  expect(all).not.toContain("–");
  for (const c of ["w2_ss_tax", "w2_wage_base", "w2_wage_base_unknown_year", "w2_medicare_tax", "w2_box1_vs_box5", "div_1b_over_1a", "r_2a_over_1",
    "ssa_net_benefits", "k_months_sum", "k_1b_over_1a", "a1095_annual_totals", "int_withholding_over_income", "ssn_format", "ein_format", "tin_format",
    "state_code", "tax_year_missing"]) expect(EXPLAINED_CHECKS, c).toContain(c);
  expect(reasonText("en", { flag: "not_parsed", check: "money_format" }, "money")).toBe("Not an amount");
  expect(reasonText("es", { flag: "reads_disagree" }, "money")).toBe("Las dos lecturas no coinciden");
  expect(reasonText("en", { flag: "unreadable" }, "money")).toBe("Could not read");
});

test("the sample runs only outside a production build or with AGENCY_DEMO=1 exactly", async () => {
  expect(sampleAllowed({ NODE_ENV: "development" })).toBe(true);
  expect(sampleAllowed({ NODE_ENV: "test" })).toBe(true);
  expect(sampleAllowed({ NODE_ENV: "production", AGENCY_DEMO: "1" })).toBe(true);
  for (const demo of [undefined, "", "0", "true", "yes", " 1", "1 "]) expect(sampleAllowed({ NODE_ENV: "production", AGENCY_DEMO: demo }), String(demo)).toBe(false);
  const session = sessionFrom(cookiesFromHeader("desk_role=owner; desk_mock=abcdefgh1"));
  await rejects(storeFor(session, { NODE_ENV: "production" }), "not_configured");
  expect(await storeFor(session, { NODE_ENV: "production", AGENCY_DEMO: "1" })).toBeTruthy();
});

test("on a production server without AGENCY_DEMO every route answers 503 not_configured and sets nothing", async () => {
  const saved = { NODE_ENV: process.env.NODE_ENV, AGENCY_DEMO: process.env.AGENCY_DEMO };
  const env = process.env as Record<string, string | undefined>;
  let ran = 0;
  const handler = async () => { ran++; return json(200, { ok: true }); };
  const req = (method: string) => new Request(`http://localhost/desk/tax/api/doc/${W2}`, {
    method, headers: { cookie: "desk_role=owner; desk_mock=abcdefgh1", "content-type": "application/json" }, ...(method === "POST" ? { body: "{}" } : {}),
  });
  try {
    env.NODE_ENV = "production";
    delete env.AGENCY_DEMO;
    for (const method of ["GET", "POST"]) {
      const res = await deskRoute(req(method), handler);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "not_configured" });
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    env.AGENCY_DEMO = "true";
    expect((await deskRoute(req("GET"), handler)).status).toBe(503);
    expect(ran).toBe(0);
    env.AGENCY_DEMO = "1";
    expect((await deskRoute(req("GET"), handler)).status).toBe(200);
    expect(ran).toBe(1);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete env[k]; else env[k] = v;
  }
});

// AD-035: the demo keeps no state in a process. Every request builds the season afresh and replays this browser's
// changes from its signed cookie, so a change made through one store (one instance) shows on any other.
test("tax desk changes travel in the browser's signed cookie and show on another instance", async () => {
  const cookieOf = (res: Response) => res.headers.get("set-cookie")?.match(new RegExp(`${CHANGES_COOKIE}=([^;]+)`))?.[1] ?? null;
  let jar = "desk_role=preparer";
  const call = async (path: string, run: Parameters<typeof deskRoute>[1], body = "{}") => {
    const res = await deskRoute(new Request(`http://localhost/desk/tax/api/doc/${W2}${path}`, {
      method: "POST", headers: { cookie: jar, "content-type": "application/json" }, body,
    }), run);
    const next = cookieOf(res);
    if (next) jar = `desk_role=preparer; ${CHANGES_COOKIE}=${next}`;
    return res;
  };
  // Each deskRoute call builds its own store: two calls are two instances with nothing shared but the cookie.
  const fix = await call("/corrections", async ({ store, session }) => json(200, await store.saveCorrections(session.actor, W2, [{ path: "box2", confirm: true }])));
  expect(fix.status).toBe(200);
  const setCookie = fix.headers.get("set-cookie")!;
  expect(setCookie).toMatch(/; Path=\/desk\/tax; HttpOnly; SameSite=Strict; Max-Age=43200$/);
  expect(setCookie).not.toContain("6324");
  const checked = await call("/checked", async ({ store, session }) => json(200, await store.markChecked(session.actor, W2)));
  expect(checked.status).toBe(200);
  const at = (await checked.json()).view.checkedAt;

  // A third instance, as the front desk with the same browser's changes: the check is there, stamped as it was.
  const elsewhere = await storeFor(sessionFrom(cookiesFromHeader(jar.replace("preparer", "front_desk"))));
  const row = await elsewhere.status(front, W2);
  expect(row!.view).toMatchObject({ status: "checked", checkedBy: preparer.staffId, checkedAt: at });
  expect((await elsewhere.checklist(front, seedId(101))).find((c) => c.id === seedId(301))!.status).toBe("checked");

  // A hand-off made on one more instance: gone everywhere after.
  await call("/handoff", async ({ store, session }) => json(200, await store.handOff(session.actor, W2, "sheet")), '{"route":"sheet"}');
  const after = await storeFor(sessionFrom(cookiesFromHeader(jar)));
  expect(await after.status(front, W2)).toBeNull();
  expect((await after.today(preparer)).some((r) => r.view.id === W2)).toBe(false);

  // Another browser (no cookie) and a tampered cookie both get the untouched season.
  const value = jar.split(`${CHANGES_COOKIE}=`)[1]!;
  for (const cookie of ["desk_role=preparer", `desk_role=preparer; ${CHANGES_COOKIE}=${value.slice(0, -3)}AAA`, `desk_role=preparer; ${CHANGES_COOKIE}=x${value}`]) {
    const s = await storeFor(sessionFrom(cookiesFromHeader(cookie)));
    expect((await s.status(front, W2))!.view.status).toBe("needs_check");
  }
});

test("a corrected value and a chosen form type replay the same on a fresh season", async () => {
  const a = await fresh();
  await a.saveCorrections(preparer, W2, [{ path: "box2", value: "1234.56" }]);
  await a.chooseFormType(owner, ID_DOC, "ID");
  const cookie = encodeChanges(a.changes);
  const b = await storeFor(sessionFrom(cookiesFromHeader(`${CHANGES_COOKIE}=${cookie}`)));
  expect(field(await b.document(preparer, W2), "box2")).toEqual(field(await a.document(preparer, W2), "box2"));
  expect(field(await b.document(preparer, W2), "box2")?.value).toBe("1234.56");
  expect((await b.status(front, ID_DOC))!.view.formType).toBe("ID");
  expect(decodeChanges(cookie).map((c) => c.kind)).toEqual(["corrections", "form_type"]);
  // Replay leaves the activity log to what the visitor does now.
  expect((b as MockTaxDeskStore).activity.filter((e) => e.action !== "transit.opened")).toEqual([]);
});

test("an image address made on one instance opens on another, for the same staff member only", async () => {
  const token = (await (await fresh()).document(preparer, W2))!.image!.url.split("/").pop()!;
  expect(token).toMatch(/^[0-9a-f]{48}$/);
  const other = await fresh();
  expect((await other.image(preparer, token))!.mimeType).toBe("image/jpeg");
  expect(await other.image(owner, token)).toBeNull();
  expect(await other.image(preparer, token.slice(0, -2) + (token.endsWith("00") ? "11" : "00"))).toBeNull();
});

test("demo signing is off outside demo mode: no changes are read or written", async () => {
  expect(() => encodeChanges([], { NODE_ENV: "production" })).toThrow(DemoSigningOff);
  const a = await fresh();
  await a.markChecked(preparer, SSA).catch(() => undefined);
  await a.saveCorrections(preparer, W2, [{ path: "box2", confirm: true }]);
  const cookie = encodeChanges(a.changes);
  expect(decodeChanges(cookie, { NODE_ENV: "production" })).toEqual([]);
  expect(decodeChanges(cookie, { NODE_ENV: "production", AGENCY_DEMO: "1" })).toHaveLength(1);
  const saved = { NODE_ENV: process.env.NODE_ENV, AGENCY_DEMO: process.env.AGENCY_DEMO };
  const env = process.env as Record<string, string | undefined>;
  try {
    env.NODE_ENV = "production";
    delete env.AGENCY_DEMO;
    expect(sessionFrom(cookiesFromHeader(`desk_role=owner; ${CHANGES_COOKIE}=${cookie}`)).changes).toEqual([]);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete env[k]; else env[k] = v;
  }
});
