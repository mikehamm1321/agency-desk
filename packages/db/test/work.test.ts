// AD-024: the work list through asStaff against the real migrations on local PostgreSQL 16. RLS decides; these tests
// check that what the policies say is what the functions do. Skips when the test database is not running.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WorkItem } from "@agency/core";
import { createTestDb, pgAvailable, tid, type TestDb } from "./pg.ts";
import {
  addChecklistItem, asService, asStaff, connect, createWork, DeskError, disconnect, getWork, listWork,
  db, officeForDetails, patchWork, SessionMismatch, type StaffClaims,
} from "../src/index.ts";

const up = pgAvailable();
const as = (user: string, aal: "aal1" | "aal2" = "aal2"): StaffClaims => ({ sub: tid(user), role: "authenticated", aal });
const A = { owner: as("a_owner"), agent: as("a_agent"), preparer: as("a_preparer"), front: as("a_front_desk") };
const B = { owner: as("b_owner"), front: as("b_front_desk") };

const create = (over: Record<string, unknown> = {}) => ({
  type: "renewal", label: "Sample Renewal Client", language: "en", dueOn: "2026-12-01", nextStep: "Ask for loss runs",
  refs: [{ system: "qqcatalyst", kind: "policy", externalId: "POL-1001", url: "https://qq.example/p/1001" }],
  checklist: [
    { expected: "loss_runs", from: "Carrier A", status: "expected" },
    { expected: "application", from: null, status: "requested" },
  ],
  ...over,
});

/** The pooled connection's role and every claims setting auth.uid() / auth.jwt() read, outside any transaction. */
const sessionState = async () => (await db()<{ u: string; claims: string; claim: string; sub: string; role: string }[]>`
  select current_user::text as u, coalesce(current_setting('request.jwt.claims', true), '') as claims,
         coalesce(current_setting('request.jwt.claim', true), '') as claim,
         coalesce(current_setting('request.jwt.claim.sub', true), '') as sub,
         coalesce(current_setting('request.jwt.claim.role', true), '') as role`)[0];
const CLEAN = { u: "db_owner", claims: "", claim: "", sub: "", role: "" };

const code = async (p: Promise<unknown>) => {
  try { await p; return "ok"; } catch (e) { return e instanceof DeskError ? e.code : `other: ${(e as Error).name}`; }
};

describe.skipIf(!up)("work list as staff (local PostgreSQL)", () => {
  let t: TestDb;
  beforeAll(() => {
    t = createTestDb("dbwork");
    // One connection for the whole suite: whatever one transaction leaves behind, the next one gets.
    process.env.DATABASE_POOL_MAX = "1";
    connect(t.url);
  });
  afterAll(async () => {
    delete process.env.DATABASE_POOL_MAX;
    await disconnect();
    t?.drop();
  });

  it("asStaff runs as the authenticated role with the claims set, and leaves the connection clean", async () => {
    const r = await asStaff(A.front, async (sql) => (await sql<{ u: string; uid: string; aal: string }[]>`
      select current_user as u, auth.uid()::text as uid, auth.jwt() ->> 'aal' as aal`)[0]);
    expect(r).toEqual({ u: "authenticated", uid: tid("a_front_desk"), aal: "aal2" });
    // Outside asStaff the one pooled connection is back to its login role with no claims.
    expect(await sessionState()).toEqual(CLEAN);
  });

  it("the connection is clean after a transaction that throws, in code or in the database", async () => {
    expect(db().options.max).toBe(1);
    await expect(asStaff(A.owner, async (sql) => { await sql`select 1`; throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await sessionState()).toEqual(CLEAN);
    await expect(asStaff(A.owner, async (sql) => sql`select 1/0`)).rejects.toMatchObject({ code: "22012" });
    expect(await sessionState()).toEqual(CLEAN);
    await expect(asService({ job: "test.boom", officeId: tid("office_a") }, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await sessionState()).toEqual(CLEAN);
    expect(t.psql(`select count(*) from public.activity where action = 'system.test.boom'`)).toBe("0");
  });

  it("asStaff refuses claims that are not a staff session", async () => {
    for (const bad of [{ role: "authenticated", aal: "aal2" }, { sub: "x", role: "authenticated", aal: "aal2" },
      { sub: tid("a_owner"), role: "service_role", aal: "aal2" }, { sub: tid("a_owner"), role: "authenticated" }]) {
      await expect(asStaff(bad as StaffClaims, async () => 1)).rejects.toThrow("not staff claims");
    }
  });

  let itemA: WorkItem;
  it("office A staff create, list, patch and add checklist items", async () => {
    itemA = await createWork(A.front, create());
    expect(WorkItem.parse(itemA)).toEqual(itemA);
    expect(itemA).toMatchObject({
      type: "renewal", status: "open", label: "Sample Renewal Client", dueOn: "2026-12-01", assignee: null, closedAt: null,
      amountDueCents: null, refs: [{ system: "qqcatalyst", kind: "policy", externalId: "POL-1001", url: "https://qq.example/p/1001" }],
    });
    expect(itemA.checklist.map((c) => [c.expected, c.from, c.status]).sort()).toEqual([["application", null, "requested"], ["loss_runs", "Carrier A", "expected"]]);

    for (const who of Object.values(A)) {
      const list = await listWork(who);
      expect(list.map((x) => x.id)).toContain(itemA.id);
    }
    expect((await listWork(A.agent, { type: "renewal" })).map((x) => x.id)).toEqual([itemA.id]);
    // The seeded agency bill (tests.seed) is the only one, and seeded rows parse with the contract.
    expect((await listWork(A.agent, { type: "agency_bill" })).map((x) => x.id)).toEqual([tid("wi_bill_a")]);

    const patched = await patchWork(A.agent, itemA.id, { assignee: "Sample Preparer A", nextStep: "Call the carrier", dueOn: null });
    expect(patched).toMatchObject({ assignee: "Sample Preparer A", nextStep: "Call the carrier", dueOn: null });
    expect((await patchWork(A.agent, itemA.id, { assignee: tid("staff_a_owner") })).assignee).toBe("Sample Owner A");
    expect((await patchWork(A.agent, itemA.id, { assignee: null })).assignee).toBeNull();

    const added = await addChecklistItem(A.preparer, itemA.id, { expected: "W-2", from: "Sample Employer", status: "expected" });
    expect(added.checklist).toHaveLength(3);
    expect(added.checklist.at(-1)).toMatchObject({ expected: "W-2", from: "Sample Employer", status: "expected" });
    expect(await getWork(A.owner, itemA.id)).toEqual(added);
  });

  it("office B sees none of office A's work and cannot touch it (404, never a different error)", async () => {
    for (const who of Object.values(B)) {
      expect((await listWork(who)).map((x) => x.id)).not.toContain(itemA.id);
      expect(await code(getWork(who, itemA.id))).toBe("not_found");
      expect(await code(patchWork(who, itemA.id, { status: "done" }))).toBe("not_found");
      expect(await code(patchWork(who, itemA.id, { checklist: [{ id: itemA.checklist[0]!.id, status: "received" }] }))).toBe("not_found");
      expect(await code(addChecklistItem(who, itemA.id, { expected: "W-2", from: null, status: "expected" }))).toBe("not_found");
    }
    // An unknown id looks the same as another office's.
    expect(await code(getWork(B.owner, "6f1d2c3b-4a5e-4f60-8a7b-1c2d3e4f5a6b"))).toBe("not_found");
    // Office B's own work stays in B.
    const itemB = await createWork(B.front, create({ label: "Sample B Client" }));
    expect((await listWork(A.owner)).map((x) => x.id)).not.toContain(itemB.id);
    expect((await listWork(B.owner)).map((x) => x.id).sort()).toEqual([itemB.id, tid("wi_b"), tid("wi_bill_b")].sort());
    // B cannot assign A's staff to its work.
    expect(await code(patchWork(B.owner, itemB.id, { assignee: "Sample Preparer A" }))).toBe("invalid_input");
    expect(await code(patchWork(B.owner, itemB.id, { assignee: tid("staff_a_preparer") }))).toBe("invalid_input");
    // Nor reach A's checklist items through its own work item.
    expect(await code(patchWork(B.owner, itemB.id, { checklist: [{ id: itemA.checklist[0]!.id, status: "received" }] }))).toBe("invalid_input");
    expect(t.psql(`select status from public.checklist_items where id = '${itemA.checklist[0]!.id}'`)).toBe(itemA.checklist[0]!.status);
  });

  it("a stale session-level claim on the pooled connection never stands in for the caller", async () => {
    // Plant another office's owner, aal2, at session level (not transaction-local) on the only connection.
    const b = JSON.stringify({ sub: tid("b_owner"), role: "authenticated", aal: "aal2" });
    await db()`select set_config('request.jwt.claim.sub', ${tid("b_owner")}, false), set_config('request.jwt.claim', ${b}, false),
                      set_config('request.jwt.claim.role', 'authenticated', false)`;
    try {
      const who = await asStaff(A.front, async (sql) => (await sql<{ uid: string; aal: string }[]>`select auth.uid()::text as uid, auth.jwt() ->> 'aal' as aal`)[0]);
      expect(who).toEqual({ uid: tid("a_front_desk"), aal: "aal2" });
      expect((await listWork(A.front)).map((x) => x.id)).toContain(itemA.id);
      // The stranger and an aal1 session must not inherit office B's owner.
      expect(await listWork(as("stranger"))).toEqual([]);
      expect(await listWork(as("a_owner", "aal1"))).toEqual([]);
      expect(await asService({ job: "test.stale", officeId: tid("office_a") }, async (sql) =>
        (await sql<{ uid: string | null }[]>`select auth.uid()::text as uid`)[0]!.uid)).toBeNull();
      // And afterwards the planted values are still only the session's, untouched by the transactions.
      expect((await sessionState())!.sub).toBe(tid("b_owner"));
    } finally {
      await db()`select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim', '', false), set_config('request.jwt.claim.role', '', false)`;
    }
    expect(await sessionState()).toEqual(CLEAN);
    expect(new SessionMismatch().message).toContain("does not match");
  });

  it("aal1 claims (password only, no two-step) see and change nothing", async () => {
    const aal1 = as("a_owner", "aal1");
    expect(await listWork(aal1)).toEqual([]);
    expect(await code(getWork(aal1, itemA.id))).toBe("not_found");
    expect(await code(patchWork(aal1, itemA.id, { status: "done" }))).toBe("not_found");
    expect(await code(createWork(aal1, create()))).toBe("not_staff");
    expect(await code(addChecklistItem(aal1, itemA.id, { expected: "W-2", from: null, status: "expected" }))).toBe("not_found");
    expect((await getWork(A.owner, itemA.id)).status).toBe("open");
  });

  it("a signed-in user with no staff row sees nothing and cannot create", async () => {
    const stranger = as("stranger");
    expect(await listWork(stranger)).toEqual([]);
    expect(await code(createWork(stranger, create()))).toBe("not_staff");
    expect(await code(getWork(stranger, itemA.id))).toBe("not_found");
  });

  it("front desk and owner differ where the policies say so", async () => {
    // Commission rates: owner and agents read them, front desk does not (0003 commission_rules_select).
    const rates = (who: StaffClaims) => asStaff(who, async (sql) => (await sql`select id from public.commission_rules`).length);
    expect(await rates(A.owner)).toBe(1);
    expect(await rates(A.agent)).toBe(1);
    expect(await rates(A.front)).toBe(0);
    // Deleting a work item: owner only (work_items_delete). The owner's delete is rolled back so the item stays.
    const counted = await asStaff(A.front, async (sql) => (await sql`delete from public.work_items where id = ${itemA.id} returning id`).length);
    expect(counted).toBe(0);
    const ownerCount = await asStaff(A.owner, async (sql) => {
      const n = (await sql`delete from public.work_items where id = ${itemA.id} returning id`).length;
      await sql.rollback();
      return n;
    });
    expect(ownerCount).toBe(1);
    expect((await getWork(A.owner, itemA.id)).id).toBe(itemA.id);
    // The connection token is never readable by staff.
    expect(await asStaff(A.owner, async (sql) => sql`select token_ciphertext from public.connections`).catch((e: { code?: string }) => e.code)).toBe("42501");
  });

  it("amountDueCents is refused on anything but an agency bill", async () => {
    expect(await code(patchWork(A.owner, itemA.id, { amountDueCents: 1000 }))).toBe("invalid_input");
    expect(await code(patchWork(A.owner, itemA.id, { amountDueCents: null }))).toBe("invalid_input");
    const bill = await createWork(A.owner, create({ type: "agency_bill", label: "Carrier A statement", checklist: [{ expected: "invoice", from: "Carrier A", status: "received" }] }));
    expect(bill.amountDueCents).toBeNull();
    expect((await patchWork(A.owner, bill.id, { amountDueCents: 518167 })).amountDueCents).toBe(518167);
    expect((await patchWork(A.owner, bill.id, { amountDueCents: null })).amountDueCents).toBeNull();
    expect(await code(patchWork(A.owner, bill.id, { amountDueCents: -1 }))).toBe("invalid_input");
    expect(await code(patchWork(A.owner, bill.id, { amountDueCents: 10.5 }))).toBe("invalid_input");
  });

  it("closedAt is set on done or closed, kept from done to closed, cleared on reopen", async () => {
    const done = await patchWork(A.agent, itemA.id, { status: "done" });
    expect(done.closedAt).not.toBeNull();
    const closed = await patchWork(A.agent, itemA.id, { status: "closed" });
    expect(closed.closedAt).toBe(done.closedAt);
    const reopened = await patchWork(A.agent, itemA.id, { status: "waiting_on_client" });
    expect(reopened.closedAt).toBeNull();
    expect(reopened.status).toBe("waiting_on_client");
  });

  it("checklist status changes stamp updatedAt only on the items that changed", async () => {
    const before = await getWork(A.agent, itemA.id);
    const [c0, c1] = before.checklist;
    await new Promise((r) => setTimeout(r, 15));
    const after = await patchWork(A.agent, itemA.id, { checklist: [{ id: c0!.id, status: "received" }, { id: c1!.id, status: c1!.status }] });
    const n0 = after.checklist.find((c) => c.id === c0!.id)!, n1 = after.checklist.find((c) => c.id === c1!.id)!;
    expect(n0.status).toBe("received");
    expect(Date.parse(n0.updatedAt)).toBeGreaterThan(Date.parse(c0!.updatedAt));
    expect(n1.updatedAt).toBe(c1!.updatedAt);
    // Unknown or repeated checklist ids are refused, and nothing changes.
    expect(await code(patchWork(A.agent, itemA.id, { checklist: [{ id: "6f1d2c3b-4a5e-4f60-8a7b-1c2d3e4f5a6b", status: "checked" }] }))).toBe("invalid_input");
    expect(await code(patchWork(A.agent, itemA.id, { status: "ready", checklist: [{ id: c0!.id, status: "checked" }, { id: c0!.id, status: "expected" }] }))).toBe("invalid_input");
    expect((await getWork(A.agent, itemA.id)).status).toBe("waiting_on_client");
  });

  it("addRefs appends references and never edits or duplicates one", async () => {
    const r = await patchWork(A.agent, itemA.id, { addRefs: [{ system: "email", kind: "payment_confirmation", externalId: "CONF-778" }, { system: "qqcatalyst", kind: "policy", externalId: "POL-1001" }] });
    expect(r.refs.map((x) => x.externalId)).toEqual(["POL-1001", "CONF-778"]);
    expect(r.refs[0]!.url).toBe("https://qq.example/p/1001");
  });

  it("patches outside the contract are refused", async () => {
    for (const bad of [{}, { label: "x" }, { type: "service" }, { status: "paid" }, { dueOn: "Oct 1" }, { nextStep: "x".repeat(201) },
      { checklist: [] }, { addRefs: [] }, { refs: [] }, { checklist: [{ id: "nope", status: "checked" }] }, null, "status=done"]) {
      expect(await code(patchWork(A.agent, itemA.id, bad))).toBe("invalid_input");
    }
    expect(await code(patchWork(A.agent, itemA.id, { assignee: "Nobody Here" }))).toBe("invalid_input");
    for (const bad of [{ ...create(), status: "done" }, { ...create(), type: "boat" }, { ...create(), refs: undefined }, { ...create(), officeId: tid("office_b") }]) {
      expect(await code(createWork(A.owner, bad))).toBe("invalid_input");
    }
    expect(await code(listWork(A.owner, { type: "boat" }))).toBe("invalid_input");
    expect(await code(getWork(A.owner, "not-a-uuid"))).toBe("not_found");
  });

  it("topic: stored trimmed on create, null when absent or blank, never a tax ID, never patched", async () => {
    const q = await createWork(A.front, create({ type: "quote_request", label: "Sample Caller", topic: " Workers comp " }));
    expect(q.topic).toBe("Workers comp");
    expect((await getWork(A.agent, q.id)).topic).toBe("Workers comp");
    expect((await listWork(A.agent, { type: "quote_request" })).find((x) => x.id === q.id)?.topic).toBe("Workers comp");
    expect((await createWork(A.front, create({ topic: "  " }))).topic).toBeNull();
    expect((await createWork(A.front, create())).topic).toBeNull();
    expect(itemA.topic).toBeNull();
    expect(await code(createWork(A.front, create({ topic: "x".repeat(41) })))).toBe("invalid_input");
    expect(await code(createWork(A.front, create({ topic: "EIN 12-3456789" })))).toBe("invalid_input");
    expect(await code(patchWork(A.agent, q.id, { topic: "Home" }))).toBe("invalid_input");
    expect(t.psql(`select count(*) from public.work_items where topic like '%6789%'`)).toBe("0");
  });

  it("the database's own checks hold: nothing shaped like a tax ID on the work list", async () => {
    expect(await code(createWork(A.owner, create({ label: "Client 123-45-6789" })))).toBe("invalid_input");
    expect(await code(patchWork(A.owner, itemA.id, { nextStep: "SSN 123456789" }))).toBe("invalid_input");
    expect(await code(addChecklistItem(A.owner, itemA.id, { expected: "W-2", from: "EIN 12-3456789", status: "expected" }))).toBe("invalid_input");
    expect(t.psql(`select count(*) from public.work_items where label like '%6789%'`)).toBe("0");
  });

  it("SQL injection attempts in every string field are stored as text and do nothing", async () => {
    const evil = [`'); drop table public.work_items; --`, `x' or '1'='1`, `"; delete from public.staff; --`, `$1); select pg_sleep(1); --`, `\\'; truncate public.activity; --`];
    for (const s of evil) {
      const label = s.slice(0, 120);
      const item = await createWork(A.front, create({
        label, nextStep: s, refs: [{ system: "email", kind: "message", externalId: s, url: "https://x.example/?q=" + encodeURIComponent(s) }],
        checklist: [{ expected: s.slice(0, 60), from: s, status: "expected" }],
      }));
      expect(item).toMatchObject({ label, nextStep: s });
      expect(item.refs[0]!.externalId).toBe(s);
      expect(item.checklist[0]).toMatchObject({ expected: s.slice(0, 60), from: s });
      const again = await patchWork(A.front, item.id, { nextStep: s, addRefs: [{ system: "carrier", kind: "notice", externalId: s }] });
      expect(again.refs.map((x) => x.externalId)).toEqual([s, s]);
      expect(await code(patchWork(A.front, item.id, { assignee: s }))).toBe("invalid_input");
      expect(await code(getWork(A.front, s))).toBe("not_found");
      expect(await code(listWork(A.front, { type: s }))).toBe("invalid_input");
      expect(await officeForDetails(A.front, { system: "email", kind: s.slice(0, 40), externalId: s }, false)).toBeNull();
      expect(await officeForDetails(A.front, { system: "email", kind: "message", externalId: s }, false))
        .toEqual({ officeId: tid("office_a"), system: "email", kind: "message", externalId: s });
    }
    expect(t.psql(`select count(*) > 0 from public.staff`)).toBe("t");
    expect(t.psql(`select to_regclass('public.work_items') is not null`)).toBe("t");
    expect(t.psql(`select count(*) > 0 from public.activity`)).toBe("t");
  });

  it("details: only the exact (system, kind, id) row on visible work authorizes a read", async () => {
    const ref = { system: "qqcatalyst", kind: "policy", externalId: "POL-1001" };
    expect(await officeForDetails(A.agent, ref, false)).toEqual({ officeId: tid("office_a"), ...ref });
    // A visible ref of kind "policy" does not authorize kind "renewal" (or any other) with the same id.
    expect(await officeForDetails(A.agent, { ...ref, kind: "renewal" }, false)).toBeNull();
    expect(await officeForDetails(A.agent, { ...ref, kind: null as unknown as string }, false)).toBeNull();
    expect(await officeForDetails(A.agent, { ...ref, kind: "" }, false)).toBeNull();
    // Office B has its own POL-1001 work item from an earlier test: each office resolves to itself.
    expect(await officeForDetails(B.owner, ref, false)).toEqual({ officeId: tid("office_b"), ...ref });
    expect(await officeForDetails(as("stranger"), ref, false)).toBeNull();
    expect(await officeForDetails(as("a_owner", "aal1"), ref, false)).toBeNull();
    expect(await officeForDetails(A.front, { ...ref, system: "dropbox" }, false)).toBeNull();
  });

  it("desk lists are for owner and agent only, decided by app.has_role in the database", async () => {
    const list = { system: "email", kind: "inbox", externalId: "renewals" };
    const want = { officeId: tid("office_a"), ...list };
    expect(await officeForDetails(A.owner, list, true)).toEqual(want);
    expect(await officeForDetails(A.agent, list, true)).toEqual(want);
    expect(await officeForDetails(A.front, list, true)).toBeNull();
    expect(await officeForDetails(A.preparer, list, true)).toBeNull();
    expect(await officeForDetails(B.owner, list, true)).toEqual({ ...want, officeId: tid("office_b") });
    expect(await officeForDetails(B.front, list, true)).toBeNull();
    expect(await officeForDetails(as("stranger"), list, true)).toBeNull();
    expect(await officeForDetails(as("a_owner", "aal1"), list, true)).toBeNull();
    // A desk list is never authorized as a work ref, even for the owner.
    expect(await officeForDetails(A.owner, list, false)).toBeNull();
    // The role comes from the staff table: demote the agent and the same claims lose the list.
    t.psql(`update public.staff set role = 'front_desk' where id = '${tid("staff_a_agent")}'`);
    try {
      expect(await officeForDetails(A.agent, list, true)).toBeNull();
    } finally {
      t.psql(`update public.staff set role = 'agent' where id = '${tid("staff_a_agent")}'`);
    }
  });

  it("every change is in the activity log as the staff member who made it", async () => {
    const rows = t.psql(`select action || ':' || actor_kind || ':' || (actor_user_id = '${tid("a_agent")}')
      from public.activity where work_item_id = '${itemA.id}' and actor_user_id = '${tid("a_agent")}' order by created_at limit 1`);
    expect(rows).toBe("work.updated:staff:true");
    expect(t.psql(`select count(*) from public.activity where work_item_id = '${itemA.id}' and action = 'work.created'`)).toBe("1");
  });

  it("asService runs as service_role for a named job and logs it; bad job names are refused", async () => {
    const r = await asService({ job: "intake.scan", officeId: tid("office_a") }, async (sql) =>
      (await sql<{ u: string }[]>`select current_user as u`)[0]!.u);
    expect(r).toBe("service_role");
    expect(t.psql(`select actor_kind from public.activity where action = 'system.intake.scan'`)).toBe("system");
    await expect(asService({ job: "Drop Table", officeId: tid("office_a") }, async () => 1)).rejects.toThrow();
    await expect(asService({ job: "x", officeId: "nope" }, async () => 1)).rejects.toThrow();
  });
});
