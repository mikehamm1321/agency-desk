// AD-022: the desk store without a browser: the patch rules, the mock server and each desk's work-list mapping.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { WorkItem } from "../../../packages/core/src/contracts/work.ts";
import { cleanPatch, codecs, createDeskStore, createMockBackend, demoWork, type WorkItem as Item } from "../../../apps/web/src/lib/desk-store/index.mjs";
import { WorkPatch } from "./contract.ts";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "no browser needed: run once"));

const ROOT = join(__dirname, "../../..");

test("the desk pages use a byte-identical copy of the desk-store module", () => {
  const src = join(ROOT, "apps/web/src/lib/desk-store"), pub = join(ROOT, "apps/web/public/desk/desk-store");
  expect(readdirSync(pub).sort()).toEqual(readdirSync(src).sort());
  for (const f of readdirSync(src)) expect(readFileSync(join(pub, f), "utf8"), f).toBe(readFileSync(join(src, f), "utf8"));
});

test("no desk page keeps state in localStorage", () => {
  for (const f of ["shell.html", "renewals.html", "service.html", "bills.html", "quotes.html"]) {
    const html = readFileSync(join(ROOT, "apps/web/public/desk", f), "utf8");
    expect(html, f).not.toContain("localStorage");
    expect(html, f).not.toContain("universal-intake-v1");
  }
  for (const f of readdirSync(join(ROOT, "apps/web/src/lib/desk-store"))) {
    expect(readFileSync(join(ROOT, "apps/web/src/lib/desk-store", f), "utf8"), f).not.toContain("localStorage");
  }
});

test("updateWork accepts work-list fields only", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  expect(cleanPatch({ status: "done", nextStep: null, checklist: [{ id, status: "checked" }] })).toEqual({ status: "done", nextStep: null, checklist: [{ id, status: "checked" }] });
  for (const bad of [{ label: "x" }, { amountDueCents: 100 }, { details: {} }, { refs: [] }, { status: "paid" }, { dueOn: "Oct 1" },
    { nextStep: "x".repeat(201) }, { checklist: [{ id, status: "checked", expected: "W-2" }] }, { checklist: [{ id: "c1", status: "checked" }] }, {}]) {
    expect(() => cleanPatch(bad), JSON.stringify(bad).slice(0, 60)).toThrow();
  }
});

test("the mock server starts with a contract-valid work list and refuses anything but work-list fields", async () => {
  for (const item of demoWork()) WorkItem.parse(item);
  const mock = createMockBackend();
  const store = createDeskStore({ fetch: mock.fetch as typeof fetch });
  const [first] = await store.listWork({ type: "agency_bill" });
  const res = await mock.fetch(`/api/desk/work/${first!.id}`, { method: "PATCH", body: JSON.stringify({ details: { premium: "$1.00" } }) });
  expect(res.status).toBe(400);
  const done = await store.updateWork(first!.id, { status: "done", nextStep: "Paid $1.00 on 2026-10-21, confirmation X1, approved by Owner" });
  WorkItem.parse(done);
  expect(done.closedAt).toMatch(/^2026-10-21T/);
  expect(JSON.stringify(mock.state())).not.toContain("premium");
});

/** Every desk mapping survives the trip: project a record, store it on a work item, apply it back. */
function roundTrip(item: Item, want: Parameters<typeof codecs.diffPatch>[1]) {
  const patch = codecs.diffPatch(item, want);
  if (Object.keys(patch).length) WorkPatch.parse(patch);
  const next = structuredClone(item);
  Object.assign(next, { ...patch, checklist: next.checklist.map((c) => { const p = patch.checklist?.find((x) => x.id === c.id); return p ? { ...c, status: p.status, updatedAt: "2026-10-21T18:00:00.000Z" } : c; }) });
  if (patch.status === "done" || patch.status === "closed") next.closedAt = "2026-10-21T18:00:00.000Z";
  return { patch, next };
}

test("bills: review, approval, payment, rejection and filing map to the work list and back", () => {
  const item = demoWork().find((x) => x.type === "agency_bill")!;
  const bill = codecs.bill as unknown as { project(w: object): never; apply(i: Item): Record<string, unknown> };
  const cases = [
    { reviewed: true },
    { reviewed: true, approval: { by: "Owner", netCents: 518167, ack: [] } },
    { reviewed: true, approval: { by: "Owner", netCents: 518167, ack: [] }, payment: { ref: "EPP-1, A", date: "2026-10-21", by: "Secretary", approvedBy: "Owner", amountCents: 518167 } },
    { rejected: { reason: "Already paid", note: "", by: "Owner", at: "2026-10-21" } },
    { filed: { by: "Owner" } },
  ];
  for (const w of cases) {
    const { next } = roundTrip(item, bill.project(w));
    const back = bill.apply(next);
    if ("payment" in w) expect(back.payment).toMatchObject({ ref: "EPP-1, A", date: "2026-10-21", amountCents: 518167, approvedBy: "Owner", by: "Secretary" });
    if ("approval" in w) expect(back.approval).toMatchObject({ by: "Owner", netCents: 518167 });
    if ("rejected" in w) expect(back.rejected).toMatchObject({ reason: "Already paid", by: "Owner" });
    if ("filed" in w) expect(back.filed).toEqual({ by: "Owner" });
    expect(back.reviewed).toBe(!("rejected" in w) && !("filed" in w));
  }
  expect(codecs.parseCents(codecs.formatCents(123456789))).toBe(123456789);
});

test("service: a change's status and dates, a notice's steps, a certificate sent", () => {
  const items = demoWork().filter((x) => x.type === "service");
  const change = codecs.change as unknown as { project(e: object): never; apply(e: object, i: Item): Record<string, unknown> };
  const e3 = items.find((x) => x.refs[0]!.externalId === "e3")!;
  const { patch, next } = roundTrip(e3, change.project({ status: "done", sentOn: "2026-10-15", receivedOn: "2026-10-20", doneOn: "2026-10-21" }));
  expect(patch.status).toBe("done");
  expect(change.apply({}, next)).toMatchObject({ status: "done", sentOn: "2026-10-15", receivedOn: "2026-10-20", doneOn: "2026-10-21" });
  // A follow-up on a later day is stamped again.
  const e2 = items.find((x) => x.refs[0]!.externalId === "e2")!;
  const again = roundTrip(e2, change.project({ status: "sent", sentOn: "2026-10-14", lastContactOn: "2026-10-21" }));
  expect(change.apply({}, again.next)).toMatchObject({ status: "sent", lastContactOn: "2026-10-21" });

  const notice = codecs.notice as unknown as { project(n: object): never; apply(n: object, i: Item): Record<string, unknown> };
  const n4 = items.find((x) => x.refs[0]!.externalId === "n4")!;
  const sent = roundTrip(n4, notice.project({ steps: [{ step: "first", on: "2026-10-21", how: "text" }], closed: "saved" }));
  expect(notice.apply({ steps: [] }, sent.next)).toMatchObject({ closed: "saved", closedOn: "2026-10-21", steps: [{ step: "first", on: "2026-10-21" }] });

  const cert = codecs.cert as unknown as { project(k: object): never; apply(k: object, i: Item): Record<string, unknown> };
  const k1 = items.find((x) => x.refs[0]!.externalId === "k1")!;
  expect(cert.apply({}, roundTrip(k1, cert.project({ issuedOn: "2026-10-21" })).next)).toMatchObject({ issuedOn: "2026-10-21" });
});

test("renewals: the decision and each task's status; the website requests' reply check", () => {
  const items = demoWork();
  const renewal = codecs.renewal as unknown as { project(c: object): never; apply(c: object, i: Item, q?: (t: object) => unknown): { decision: string | null; tasks: Record<string, unknown>[] } };
  const c3 = items.find((x) => x.refs[0]!.externalId === "c3")!;
  const tasks = () => [{ id: "t31", type: "loss_run", status: "waiting" }, { id: "t32", type: "client_info", status: "not_started" }, { id: "t33", type: "submission", status: "not_started" }, { id: "t34", type: "submission", status: "not_started" }];
  const want = { decision: "renew", tasks: tasks().map((t, i) => (i === 0 ? { ...t, status: "done", result: "received" } : i > 1 ? { ...t, status: "done", result: "skipped" } : t)) };
  const { next } = roundTrip(c3, renewal.project(want));
  const back = renewal.apply({ tasks: tasks() }, next);
  expect(back.decision).toBe("renew");
  expect(back.tasks.map((t) => [t.status, t.result])).toEqual([["done", "received"], ["not_started", undefined], ["done", "skipped"], ["done", "skipped"]]);

  const lead = codecs.lead as unknown as { project(s: object | undefined): never; apply(i: Item): unknown };
  const l1 = items.find((x) => x.type === "quote_request")!;
  expect(lead.apply(roundTrip(l1, lead.project({ status: "contacted", on: "2026-10-21" })).next)).toEqual({ status: "contacted", on: "2026-10-21" });
  expect(lead.apply(l1)).toBeUndefined();
});

test("quote requests: business days, the brief's slack, and each desk action as work-list fields only", () => {
  const q = codecs.quote;
  // Oct 21 2026 is a Wednesday; Oct 24 and 25 are the weekend.
  expect(codecs.businessDayOf("2026-10-24")).toBe("2026-10-26");
  expect(codecs.addBusinessDays("2026-10-22", 2)).toBe("2026-10-26");
  expect(codecs.businessDaysBetween("2026-10-21", "2026-10-20")).toBe(-1);
  expect(codecs.businessDaysBetween("2026-10-26", "2026-10-23")).toBe(-1);
  expect(codecs.businessDaysBetween("2026-10-21", "2026-10-26")).toBe(3);
  expect(codecs.businessDaysBetween("2026-10-21", "2026-10-21")).toBe(0);

  const items = demoWork().filter((x) => x.type === "quote_request");
  const now = "2026-10-21T17:00:00.000Z";
  const by = (name: string) => items.find((x) => x.label === name)!;
  const views = items.map((x) => q.view(x, now));
  expect(views.filter((v) => v.language === "es").length).toBeGreaterThan(0);
  expect(views.filter((v) => !v.delivered).map((v) => v.name)).toEqual(["Grace Kimura"]);
  expect(q.view(by("Grace Kimura"), now)).toMatchObject({ state: "new", delivered: false, deliveryRef: null, receivedOn: "2026-10-20", ageMin: 1160 });
  expect(q.view(by("Lucía Ortega"), now)).toMatchObject({ delivered: true, deliveryRef: expect.stringMatching(/^<.+@.+>$/), language: "es" });
  // The insurance line is the work item's topic (AD-034); a work item without one shows none.
  expect(views.map((v) => [v.name, v.topic]).sort()).toEqual([["Dan Whitaker", "Auto"], ["Grace Kimura", "Renters"], ["Lucía Ortega", "Home"],
    ["Ramírez Framing", "Workers comp"], ["Sample Delivery Co", "Commercial auto"]]);
  expect(q.view({ ...by("Dan Whitaker"), topic: undefined }, now).topic).toBeNull();
  // Due the business day they came in: yesterday's is a day late, today's is due today.
  expect(q.slack(by("Grace Kimura"), now)).toBe(-1);
  expect(q.slack(by("Dan Whitaker"), now)).toBe(0);
  // A record newer than the frozen sample clock reads as just received, not as due in the future.
  expect(q.view(by("Ramírez Framing"), now)).toMatchObject({ ageMin: 0, receivedOn: "2026-10-21" });
  expect(q.slack(by("Ramírez Framing"), now)).toBe(0);
  // A request received on a Saturday is due on Monday.
  const sat = { ...by("Dan Whitaker"), createdAt: "2026-10-24T18:00:00.000Z" };
  expect(q.slack(sat, "2026-10-26T15:00:00.000Z")).toBe(0);
  expect(q.slack(sat, "2026-10-27T15:00:00.000Z")).toBe(-1);

  const dan = by("Dan Whitaker");
  const called = roundTrip(dan, q.project("called_back", { on: "2026-10-21", nextStep: "Sending the auto questions by text" }));
  expect(called.patch).toEqual({ status: "waiting_on_client", nextStep: "Sending the auto questions by text", dueOn: "2026-10-23" });
  expect(q.view(called.next, now)).toMatchObject({ state: "called_back", dueOn: "2026-10-23" });
  expect(q.slack(called.next, now)).toBe(2);
  const quoted = roundTrip(called.next, q.project("quoted", { on: "2026-10-21" }));
  expect(quoted.patch).toEqual({ status: "ready", nextStep: "Quoted Oct 21. Waiting on the client's decision", dueOn: null });
  expect(q.slack(quoted.next, now)).toBeNull();
  expect(roundTrip(dan, q.project("closed", { on: "2026-10-21" })).patch).toEqual({ status: "closed" });
  expect(roundTrip(dan, q.project("assign", { by: "Secretary" })).patch).toEqual({ assignee: "Secretary" });
  // An empty next step gets a plain default; a long one is cut to the contract's 200 characters.
  expect(q.project("called_back", { on: "2026-10-21", nextStep: "  " }).nextStep).toBe("Called back. Waiting on the client");
  expect(q.project("called_back", { on: "2026-10-21", nextStep: "x".repeat(300) }).nextStep).toHaveLength(200);

  // On a website request from before the intake (it has a reply check), a call back also marks that reply.
  const site = by("Sample Delivery Co");
  const back = roundTrip(site, q.project("called_back", { on: "2026-10-21" }));
  expect(back.patch.checklist).toHaveLength(1);
  const lead = codecs.lead as unknown as { apply(i: Item): unknown };
  expect(lead.apply(back.next)).toEqual({ status: "contacted", on: "2026-10-21" });
});
