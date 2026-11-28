// AD-031: the quote intake's data calls against the real migrations on local PostgreSQL 16. A request becomes one
// quote_request work item and one sealed transit copy; delivery records the message id and deletes the copy; a failed
// delivery keeps it (expiring) and says so on the work item. Skips when the test database is not running.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QuoteIntake, QuoteLine, WorkItem, type QuoteIntake as QuoteIntakeT } from "@agency/core";
import { createTestDb, pgAvailable, tid, type TestDb } from "./pg.ts";
import { connect, DeskError, disconnect, getWork, type StaffClaims } from "../src/index.ts";
import {
  acceptQuoteRequest, findIntakeOffice, LINE_TOPIC, looksLikeTaxId, markDelivered, markNotDelivered, NEXT_STEP_CALL_BACK,
  NEXT_STEP_NOT_DELIVERED, refExternalId, staffOfOffice,
} from "../src/intake.ts";
import { openPayload } from "../src/transit.ts";

const KEY = randomBytes(32);
const A = tid("office_a");
const B = tid("office_b");
const owner = (o: "a" | "b"): StaffClaims => ({ sub: tid(`${o}_owner`), role: "authenticated", aal: "aal2" });
const ESTIMATES = [{ carrier: "Carrier A", cents: 1800, period: "month" as const }, { carrier: "Carrier B", cents: 2100, period: "month" as const }];

const intake = (over: Partial<QuoteIntakeT> = {}): QuoteIntakeT => QuoteIntake.parse({
  requestId: randomUUID(), office: "office-a",
  answers: { line: "renters", zip: "95076", stuff: "20", liab: "100" },
  chosenCarrier: "Carrier A",
  contact: { name: "Rosa Ejemplo", phone: "(555) 010-0100", best: "pm" },
  language: "es", source: "website", turnstileToken: "token",
  ...over,
});

describe("refExternalId", () => {
  it("keeps ids as they are unless app.no_tax_id would refuse them", () => {
    expect(refExternalId("6f1b0f8e-4f0a-4c3e-9b1a-2d6c8e0f1a2b")).toBe("6f1b0f8e-4f0a-4c3e-9b1a-2d6c8e0f1a2b");
    expect(looksLikeTaxId("123-45-6789")).toBe(true);
    expect(looksLikeTaxId("12-3456789")).toBe(true);
    expect(looksLikeTaxId("123456789")).toBe(true);
    // An exact UUID is never a tax ID (migration 0009), so it is stored as it is.
    const uuid = "0b5f3c2a-4d1e-4f6a-8b12-3456789abcde";
    expect(looksLikeTaxId(uuid)).toBe(false);
    expect(refExternalId(uuid)).toBe(uuid);
    // A provider id that is not a UUID and contains an SSN shape is still spelled with letters.
    const shaped = "msg-123-45-6789@mail";
    expect(looksLikeTaxId(shaped)).toBe(true);
    expect(refExternalId(shaped)).toBe("msg-hij-kl-mnop@mail");
    expect(looksLikeTaxId(refExternalId(shaped))).toBe(false);
  });
});

describe.skipIf(!pgAvailable())("quote intake (local PostgreSQL)", () => {
  let t: TestDb;
  beforeAll(() => {
    t = createTestDb("dbintake");
    connect(t.url);
    t.psql(`update public.offices set settings = '{"carriers": ["Carrier A"], "websites": ["https://agency-a.example",
      "https://agency-a.example/quote", "http://insecure.example", "not a url"], "intake_email": "quotes@agency-a.example"}'
      where id = '${A}'`);
  });
  afterAll(async () => {
    await disconnect();
    t?.drop();
  });

  it("looksLikeTaxId is the database's app.no_tax_id, on random ids", () => {
    const ids = Array.from({ length: 400 }, () => randomUUID());
    const list = ids.map((i) => `('${i}')`).join(",");
    const refused = t.psql(`select coalesce(string_agg(x, ',' order by x), '') from (values ${list}) v(x) where not app.no_tax_id(x)`);
    expect(refused.split(",").filter(Boolean).sort()).toEqual(ids.filter(looksLikeTaxId).sort());
    const mapped = ids.map((i) => `('${refExternalId(i)}')`).join(",");
    expect(t.psql(`select count(*) from (values ${mapped}) v(x) where not app.no_tax_id(x)`)).toBe("0");
  });

  it("finds the office by slug with its https websites and mailbox; unknown slugs are null", async () => {
    expect(await findIntakeOffice("office-a")).toEqual({
      id: A, slug: "office-a", name: "Sample Office A", websites: ["https://agency-a.example"], intakeEmail: "quotes@agency-a.example",
    });
    expect(await findIntakeOffice("office-b")).toMatchObject({ id: B, websites: [], intakeEmail: null });
    expect(await findIntakeOffice("nope")).toBeNull();
    expect(await findIntakeOffice("Bad Slug")).toBeNull();
  });

  it("staffOfOffice: active staff of that office after two-step sign-in", async () => {
    expect(await staffOfOffice(owner("a"), A)).toBe(true);
    expect(await staffOfOffice(owner("b"), A)).toBe(false);
    expect(await staffOfOffice({ ...owner("a"), aal: "aal1" }, A)).toBe(false);
    expect(await staffOfOffice(owner("a"), "x")).toBe(false);
  });

  it("a request becomes one quote_request work item and one sealed transit copy expiring in 3 days", async () => {
    const q = intake();
    const r = await acceptQuoteRequest(A, q, ESTIMATES, { key: KEY });
    expect(r).toMatchObject({ requestId: q.requestId, created: true });
    const item = WorkItem.parse(await getWork(owner("a"), r.workItemId));
    expect(item).toMatchObject({
      type: "quote_request", status: "open", label: "Rosa Ejemplo", language: "es", nextStep: NEXT_STEP_CALL_BACK,
      topic: "Renters", refs: [{ system: "agency_desk", kind: "quote_request", externalId: refExternalId(q.requestId) }],
      checklist: [], amountDueCents: null, closedAt: null,
    });
    // Another office never sees it.
    await expect(getWork(owner("b"), r.workItemId)).rejects.toThrow(DeskError);
    // The only personal detail outside the sealed copy is the label: no phone, answers or estimates anywhere else.
    const dump = t.psql(`select concat_ws('|', (select string_agg(w::text, '|') from public.work_items w),
      (select string_agg(x::text, '|') from public.work_refs x), (select string_agg(a::text, '|') from public.activity a))`);
    // Whole tokens only: a bare "1800" also occurs inside random timestamps and UUIDs (".718002").
    for (const secret of ["5550100100", "95076", "1800", "Carrier B"]) {
      const token = new RegExp(`(^|[^0-9a-f])${secret.replace(/ /g, "\\s")}([^0-9a-f]|$)`, "i");
      expect(dump).not.toMatch(token);
    }
    const row = t.psql(`select purpose, work_item_id, expires_at - created_at, encode(payload, 'hex')
                          from public.transit_records where id = '${r.transitId}'`).split("|");
    expect(row.slice(0, 3)).toEqual(["quote_request", r.workItemId, "3 days"]);
    const opened = openPayload(Buffer.from(row[3]!, "hex"), KEY, A) as Record<string, unknown>;
    expect(opened).toMatchObject({
      v: 1, requestId: q.requestId, office: "office-a", source: "website", language: "es", chosenCarrier: "Carrier A",
      contact: { name: "Rosa Ejemplo", phone: "5550100100", best: "pm" }, answers: q.answers, estimates: ESTIMATES, notes: null,
    });
    expect(() => openPayload(Buffer.from(row[3]!, "hex"), KEY, B)).toThrow();
    expect(t.psql(`select string_agg(action, ',' order by action) from public.activity where work_item_id = '${r.workItemId}'`))
      .toBe("work.created");
    expect(t.psql(`select count(*) from public.activity where action = 'system.intake.quote' and office_id = '${A}'`)).toBe("1");
  });

  it("the topic is the request's insurance line in plain English, for every line", async () => {
    expect(LINE_TOPIC).toMatchObject({ auto: "Auto", wc: "Workers comp", gl: "General liability" });
    const answers = [
      { line: "auto", zip: "95076", cars: 1, age: "25", record: "clean", cov: "full", miles: "mid" },
      { line: "wc", zip: "95076", biz: "landscaping", emp: 3, pay: 300 },
    ];
    for (const a of answers) {
      const r = await acceptQuoteRequest(A, intake({ answers: a as QuoteIntakeT["answers"] }), ESTIMATES, { key: KEY });
      expect((await getWork(owner("a"), r.workItemId)).topic).toBe(LINE_TOPIC[a.line as QuoteLine]);
    }
    expect(Object.keys(LINE_TOPIC).sort()).toEqual([...QuoteLine.options].sort());
    for (const topic of Object.values(LINE_TOPIC)) {
      expect(topic.length).toBeLessThanOrEqual(40);
      expect(looksLikeTaxId(topic)).toBe(false);
    }
  });

  it("is idempotent by request id, also when the same request arrives at the same time", async () => {
    const q = intake({ requestId: "0b5f3c2a-4d1e-4f6a-8b12-3456789abcde" });
    const [x, y, z] = await Promise.all([1, 2, 3].map(() => acceptQuoteRequest(A, q, ESTIMATES, { key: KEY })));
    expect([x, y, z].filter((r) => r!.created)).toHaveLength(1);
    expect(new Set([x, y, z].map((r) => r!.workItemId)).size).toBe(1);
    expect(new Set([x, y, z].map((r) => r!.transitId)).size).toBe(1);
    expect(t.psql(`select count(*) from public.work_refs where kind = 'quote_request' and external_id = '${refExternalId(q.requestId)}'`)).toBe("1");
    expect(t.psql(`select count(*) from public.transit_records where work_item_id = '${x!.workItemId}'`)).toBe("1");
    // The same request id at another office is that office's own request.
    const other = await acceptQuoteRequest(B, { ...q, office: "office-b" }, ESTIMATES, { key: KEY });
    expect(other.created).toBe(true);
    expect(other.workItemId).not.toBe(x!.workItemId);
  });

  it("delivery records the message id and deletes the transit copy; a repeat then has nothing left to send", async () => {
    const q = intake();
    const r = await acceptQuoteRequest(A, q, ESTIMATES, { key: KEY });
    const messageId = "msg-123-45-6789@mail"; // not a UUID, shaped like an SSN: stored spelled with letters
    expect(looksLikeTaxId(messageId)).toBe(true);
    expect(await markDelivered(B, r.transitId!, messageId)).toBe(false);
    expect(t.psql(`select count(*) from public.transit_records where id = '${r.transitId}'`)).toBe("1");
    expect(await markDelivered(A, r.transitId!, messageId)).toBe(true);
    expect(t.psql(`select count(*) from public.transit_records where id = '${r.transitId}'`)).toBe("0");
    const item = await getWork(owner("a"), r.workItemId);
    expect(item.refs).toContainEqual({ system: "email", kind: "intake_delivery", externalId: refExternalId(messageId) });
    expect(item.nextStep).toBe(NEXT_STEP_CALL_BACK);
    expect(t.psql(`select string_agg(action, ',' order by action) from public.activity
                    where work_item_id = '${r.workItemId}' or subject_id = '${r.transitId}'`))
      .toBe("intake.delivered,transit.deleted,work.created");
    expect(await markDelivered(A, r.transitId!, messageId)).toBe(false);
    expect(await acceptQuoteRequest(A, q, ESTIMATES, { key: KEY })).toEqual({ ...r, transitId: null, created: false });
  });

  it("a failed delivery keeps the expiring copy and the work item says to call back from the desk", async () => {
    const r = await acceptQuoteRequest(A, intake(), ESTIMATES, { key: KEY });
    await markNotDelivered(B, r.workItemId);
    expect((await getWork(owner("a"), r.workItemId)).nextStep).toBe(NEXT_STEP_CALL_BACK);
    await markNotDelivered(A, r.workItemId);
    expect((await getWork(owner("a"), r.workItemId)).nextStep).toBe(NEXT_STEP_NOT_DELIVERED);
    expect(t.psql(`select count(*) from public.transit_records where id = '${r.transitId}' and expires_at > now()`)).toBe("1");
    expect(t.psql(`select count(*) from public.activity where action = 'intake.not_delivered' and work_item_id = '${r.workItemId}'`)).toBe("1");
    // Once expired, the purge removes it like any other transit record.
    t.psql(`update public.transit_records set created_at = now() - interval '4 days', expires_at = now() - interval '1 day'
             where id = '${r.transitId}'`);
    t.psql(`select public.purge_expired_transit()`);
    expect(t.psql(`select count(*) from public.transit_records where id = '${r.transitId}'`)).toBe("0");
  });

  it("refuses a name the work list may not hold, and bad estimates, before anything is stored", async () => {
    const before = t.psql(`select count(*) from public.work_items`);
    await expect(acceptQuoteRequest(A, intake({ contact: { name: "Rosa 123-45-6789", phone: "5550100100", best: "am" } }), ESTIMATES, { key: KEY }))
      .rejects.toMatchObject({ code: "invalid_input" });
    await expect(acceptQuoteRequest(A, intake(), [], { key: KEY })).rejects.toThrow();
    await expect(acceptQuoteRequest(A, intake(), [{ carrier: "X", cents: 1.5, period: "month" }], { key: KEY })).rejects.toThrow();
    expect(t.psql(`select count(*) from public.work_items`)).toBe(before);
  });
});
