// AD-024: the desk API against `next start` with a local DATABASE_URL and a test HS256 secret.
// Starts its own server (port 3197) on a fresh database made like the RLS tests' (packages/db/test/pg.ts), so the
// access rules under test are the migrations' own. Needs the production build (`scripts/check.mjs --full` makes it)
// and the local PostgreSQL (`node scripts/pg-test.mjs start`); skips cleanly when either is missing.
import { spawn, type ChildProcess } from "node:child_process";
import { request as httpRequest } from "node:http";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { ApiError } from "../../../packages/core/src/contracts/common.ts";
import { WorkItem } from "../../../packages/core/src/contracts/work.ts";
import { createTestDb, pgAvailable, ROOT, tid, type TestDb } from "../../../packages/db/test/pg.ts";
import { nowSecs as now, signHs256, staffPayload, unsigned, type JWTPayload } from "../../../packages/db/test/tokens.ts";
import { createDeskStore, LISTS } from "../../../apps/web/src/lib/desk-store/index.mjs";

const PORT = 3197;
const BASE = `http://localhost:${PORT}`;
const SECRET = "e2e-test-secret-agency-desk-0123456789abcdef";
const SUPABASE_URL = "https://sample-project.supabase.example"; // next start runs with NODE_ENV=production: required
const MARK = "Zebra Marker Client"; // a body value that must never appear in the server's logs

const ready = existsSync(join(ROOT, "apps/web/.next/BUILD_ID")) && pgAvailable();
test.describe.configure({ mode: "serial" });

let db: TestDb | null = null;
let server: ChildProcess | null = null;
let logs = "";

// eslint-disable-next-line no-empty-pattern
test.beforeAll(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "API only: run once");
  test.skip(!ready, "needs the production build and the local test PostgreSQL");
  test.setTimeout(120_000);
  db = createTestDb("e2eapi");
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: db.url, SUPABASE_JWT_SECRET: SECRET, SUPABASE_URL, PORT: String(PORT) };
  delete env.SUPABASE_JWKS_URL;
  server = spawn("pnpm", ["-C", "apps/web", "start", "--port", String(PORT)], { cwd: ROOT, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout!.on("data", (d) => { logs += d; });
  server.stderr!.on("data", (d) => { logs += d; });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/api/desk/work`)).status === 401) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`the server did not start:\n${logs.slice(-2000)}`);
});

test.afterAll(async () => {
  if (server?.pid) { try { process.kill(-server.pid, "SIGTERM"); } catch { /* gone */ } }
  server = null;
  db?.drop();
  db = null;
});

const claims = (user: string, over: JWTPayload = {}) => staffPayload(tid(user), { iss: `${SUPABASE_URL}/auth/v1`, ...over });
const sign = (payload: JWTPayload, secret = SECRET) => signHs256(payload, secret);
const token = async (user: string, over: JWTPayload = {}) => sign(claims(user, over));

async function call(method: string, path: string, opts: { token?: string | null; body?: unknown; raw?: string; type?: string } = {}) {
  const headers: Record<string, string> = { accept: "application/json" };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let body: string | undefined;
  if (opts.raw !== undefined) body = opts.raw;
  else if (opts.body !== undefined) body = JSON.stringify(opts.body);
  if (body !== undefined) headers["content-type"] = opts.type ?? "application/json";
  const res = await fetch(BASE + path, { method, headers, body });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}

const newWork = (over: Record<string, unknown> = {}) => ({
  type: "agency_bill", label: MARK, language: "en", dueOn: "2026-10-28", nextStep: null,
  refs: [{ system: "email", kind: "agency_bill", externalId: "s1" }],
  checklist: [{ expected: "invoice", from: "BTIS", status: "received" }],
  ...over,
});

let aOwner = "", aFront = "", bOwner = "", aAgent = "", aPreparer = "";
let item: WorkItem;

test("happy path: create, list, patch, add a checklist item, read details", async () => {
  aOwner = await token("a_owner"); aFront = await token("a_front_desk"); bOwner = await token("b_owner");
  aAgent = await token("a_agent"); aPreparer = await token("a_preparer");

  const created = await call("POST", "/api/desk/work", { token: aFront, body: newWork() });
  expect(created.status).toBe(201);
  expect(created.headers.get("cache-control")).toContain("no-store");
  item = WorkItem.parse((created.json as { item: unknown }).item);
  expect(item).toMatchObject({ type: "agency_bill", label: MARK, status: "open", amountDueCents: null, topic: null });

  const list = await call("GET", "/api/desk/work", { token: aOwner });
  expect(list.status).toBe(200);
  const items = (list.json as { items: unknown[] }).items.map((x) => WorkItem.parse(x));
  // Office A also has the seeded sample work (tests.seed): a tax season item and an agency bill.
  expect(items.map((x) => x.id).sort()).toEqual([item.id, tid("wi_a"), tid("wi_bill_a")].sort());
  const bills = (await call("GET", "/api/desk/work?type=agency_bill", { token: aOwner })).json as { items: WorkItem[] };
  expect(bills.items.map((x) => x.id).sort()).toEqual([item.id, tid("wi_bill_a")].sort());
  // A short topic (AD-034) is stored with the item and read back.
  const topical = await call("POST", "/api/desk/work", { token: aFront, body: newWork({ type: "quote_request", label: "Sample Caller", topic: "Workers comp", refs: [], checklist: [] }) });
  expect(topical.status).toBe(201);
  expect(WorkItem.parse((topical.json as { item: unknown }).item).topic).toBe("Workers comp");
  expect(bills.items.find((x) => x.id === item.id)).toEqual(item);
  expect((await call("GET", "/api/desk/work?type=renewal", { token: aOwner })).json).toEqual({ items: [] });

  const patched = await call("PATCH", `/api/desk/work/${item.id}`, { token: aOwner, body: {
    status: "done", amountDueCents: 240000, assignee: "Sample Owner A", nextStep: "Paid", checklist: [{ id: item.checklist[0]!.id, status: "handed_off" }],
    addRefs: [{ system: "btis", kind: "payment", externalId: "BT-99812" }],
  } });
  expect(patched.status).toBe(200);
  const p = WorkItem.parse((patched.json as { item: unknown }).item);
  expect(p).toMatchObject({ status: "done", amountDueCents: 240000, assignee: "Sample Owner A", nextStep: "Paid" });
  expect(p.closedAt).not.toBeNull();
  expect(p.checklist[0]!.status).toBe("handed_off");
  expect(p.refs.map((r) => r.externalId)).toEqual(["s1", "BT-99812"]);

  const added = await call("POST", `/api/desk/work/${item.id}/checklist`, { token: aFront, body: { expected: "receipt", from: null, status: "expected" } });
  expect(added.status).toBe(200);
  expect(WorkItem.parse((added.json as { item: unknown }).item).checklist.map((c) => c.expected)).toEqual(["invoice", "receipt"]);

  const details = await call("GET", "/api/desk/details?system=email&kind=agency_bill&id=s1", { token: aFront });
  expect(details.status).toBe(200);
  expect(details.headers.get("cache-control")).toContain("no-store");
  expect((details.json as { details: { fields: { document_number: string } } }).details.fields.document_number).toBe("SOA-104882");
});

test("desk-level lists: owner and agent read them, front desk and preparer get 404", async () => {
  for (const l of Object.values(LISTS)) {
    const path = `/api/desk/details?system=${l.system}&kind=${l.kind}&id=${l.externalId}`;
    for (const [who, t, want] of [["owner", aOwner, 200], ["agent", aAgent, 200], ["front desk", aFront, 404], ["preparer", aPreparer, 404]] as const) {
      const r = await call("GET", path, { token: t });
      expect(r.status, `${who} ${l.kind}`).toBe(want);
      if (want === 404) expect(r.json).toEqual({ error: "not_found" });
    }
  }
});

test("details: kind is required, and a visible ref of one kind does not open another kind with the same id", async () => {
  // Office A's work carries qqcatalyst|renewal|cc-gl; the demo connector also has a qqcatalyst|policy|cc-gl record.
  const w = await call("POST", "/api/desk/work", { token: aOwner, body: newWork({ type: "renewal", label: "Sample Renewal", refs: [{ system: "qqcatalyst", kind: "renewal", externalId: "cc-gl" }], checklist: [] }) });
  expect(w.status).toBe(201);
  const other = await call("GET", "/api/desk/details?system=qqcatalyst&kind=policy&id=cc-gl", { token: aOwner });
  expect([other.status, other.json]).toEqual([404, { error: "not_found" }]);
  for (const path of ["/api/desk/details?system=qqcatalyst&id=cc-gl", "/api/desk/details?system=qqcatalyst&kind=&id=cc-gl", "/api/desk/details?system=email&id=s1"]) {
    const r = await call("GET", path, { token: aOwner });
    expect([r.status, r.json], path).toEqual([400, { error: "invalid_input" }]);
  }
});

test("401 session_required without a valid token, on every route", async () => {
  const bad = [
    null, "not-a-jwt", await sign(claims("a_owner"), "some-other-secret-that-is-long-enough-123"),
    await token("a_owner", { exp: now() - 60, iat: now() - 7200 }), await token("a_owner", { aud: "anon" }),
    unsigned(claims("a_owner")), await sign(Object.fromEntries(Object.entries(claims("a_owner")).filter(([k]) => k !== "sub"))),
    await token("a_owner", { role: "service_role" }),
  ];
  const routes: Array<[string, string, unknown?]> = [
    ["GET", "/api/desk/work"], ["POST", "/api/desk/work", newWork()], ["PATCH", `/api/desk/work/${item.id}`, { status: "open" }],
    ["POST", `/api/desk/work/${item.id}/checklist`, { expected: "x", from: null, status: "expected" }], ["GET", "/api/desk/details?system=email&kind=agency_bill&id=s1"],
  ];
  for (const t of bad) for (const [m, path, body] of routes) {
    const r = await call(m, path, { token: t, body });
    expect(r.status, `${m} ${path}`).toBe(401);
    expect(r.json).toEqual({ error: "session_required" });
  }
  expect((await call("GET", "/api/desk/work", { token: null })).headers.get("cache-control")).toContain("no-store");
});

test("403 two_step_required for an aal1 session, on every route", async () => {
  const aal1 = await token("a_owner", { aal: "aal1" });
  for (const [m, path, body] of [["GET", "/api/desk/work"], ["POST", "/api/desk/work", newWork()], ["PATCH", `/api/desk/work/${item.id}`, { status: "open" }],
    ["POST", `/api/desk/work/${item.id}/checklist`, { expected: "x", from: null, status: "expected" }], ["GET", "/api/desk/details?system=email&kind=agency_bill&id=s1"]] as Array<[string, string, unknown?]>) {
    const r = await call(m, path, { token: aal1, body });
    expect(r.status, `${m} ${path}`).toBe(403);
    expect(r.json).toEqual({ error: "two_step_required" });
  }
  const items = ((await call("GET", "/api/desk/work", { token: aOwner })).json as { items: WorkItem[] }).items;
  expect(items.find((x) => x.id === item.id)?.status).toBe("done");
});

test("400 invalid_input for anything outside the contracts", async () => {
  const cases: Array<[string, string, { body?: unknown; raw?: string; type?: string }]> = [
    ["GET", "/api/desk/work?type=boat", {}],
    ["POST", "/api/desk/work", { raw: "{not json" }],
    ["POST", "/api/desk/work", { body: newWork(), type: "text/plain" }],
    ["POST", "/api/desk/work", { body: { ...newWork(), status: "done" } }],
    ["POST", "/api/desk/work", { body: { ...newWork(), officeId: tid("office_b") } }],
    ["POST", "/api/desk/work", { body: { ...newWork(), label: "Client 123-45-6789" } }],
    ["POST", "/api/desk/work", { body: { ...newWork(), topic: "EIN 12-3456789" } }],
    ["POST", "/api/desk/work", { body: { ...newWork(), topic: "x".repeat(41) } }],
    ["PATCH", `/api/desk/work/${item.id}`, { body: {} }],
    ["PATCH", `/api/desk/work/${item.id}`, { body: { label: "renamed" } }],
    ["PATCH", `/api/desk/work/${item.id}`, { body: { status: "paid" } }],
    ["PATCH", `/api/desk/work/${item.id}`, { body: { assignee: "Sample Owner B" } }],
    ["PATCH", `/api/desk/work/${item.id}`, { body: { checklist: [{ id: "6f1d2c3b-4a5e-4f60-8a7b-1c2d3e4f5a6b", status: "checked" }] } }],
    ["PATCH", `/api/desk/work/${item.id}`, { raw: "null" }],
    ["POST", `/api/desk/work/${item.id}/checklist`, { body: { expected: "", from: null, status: "expected" } }],
    ["GET", "/api/desk/details?system=dropbox&id=x", {}],
    ["GET", "/api/desk/details?system=email&kind=Bad-Kind&id=x", {}],
    ["GET", "/api/desk/details?system=email", {}],
  ];
  for (const [m, path, o] of cases) {
    const r = await call(m, path, { token: aOwner, ...o });
    expect(r.status, `${m} ${path} ${o.raw ?? JSON.stringify(o.body ?? "").slice(0, 60)}`).toBe(400);
    expect(r.json).toEqual({ error: "invalid_input" });
  }
  // A service item cannot carry an amount due.
  const svc = WorkItem.parse(((await call("POST", "/api/desk/work", { token: aOwner, body: newWork({ type: "service", label: "Sample Service Client", refs: [], checklist: [] }) })).json as { item: unknown }).item);
  expect((await call("PATCH", `/api/desk/work/${svc.id}`, { token: aOwner, body: { amountDueCents: 100 } })).json).toEqual({ error: "invalid_input" });
  const big = await call("POST", "/api/desk/work", { token: aOwner, raw: JSON.stringify({ ...newWork(), pad: "x".repeat(70_000) }) });
  expect(big.status).toBe(413);
  expect(big.json).toEqual({ error: "too_large" });
});

test("413 too_large for a chunked body with no content-length, as soon as it passes the limit", async () => {
  // 70 KB sent chunked and the request never finished: the server must answer from the bytes it has read.
  const res = await new Promise<{ status: number; body: string; chunked: boolean }>((resolve, reject) => {
    const req = httpRequest(`${BASE}/api/desk/work`, { method: "POST", headers: { authorization: `Bearer ${aOwner}`, "content-type": "application/json", "transfer-encoding": "chunked" } }, (r) => {
      let body = "";
      r.on("data", (d) => { body += d; });
      r.on("end", () => { resolve({ status: r.statusCode ?? 0, body, chunked: !req.getHeader("content-length") }); req.destroy(); });
    });
    req.on("error", (e) => { if (!(e as NodeJS.ErrnoException).code?.startsWith("ECONNRESET")) reject(e); });
    req.write(`{"pad":"${"x".repeat(8_000)}`);
    for (let i = 0; i < 8; i++) req.write("x".repeat(8_000));
    setTimeout(() => reject(new Error("no answer while the body was still open")), 10_000);
  });
  expect(res.chunked).toBe(true);
  expect(res.status).toBe(413);
  expect(JSON.parse(res.body)).toEqual({ error: "too_large" });
});

test("404 not_found for another office's ids, unknown ids and refs not on the caller's work", async () => {
  const cases: Array<[string, string, unknown?]> = [
    ["PATCH", `/api/desk/work/${item.id}`, { status: "open" }],
    ["PATCH", `/api/desk/work/${item.id}`, { checklist: [{ id: item.checklist[0]!.id, status: "expected" }] }],
    ["POST", `/api/desk/work/${item.id}/checklist`, { expected: "x", from: null, status: "expected" }],
    ["GET", "/api/desk/details?system=email&kind=agency_bill&id=s1"],
  ];
  for (const [m, path, body] of cases) {
    const r = await call(m, path, { token: bOwner, body });
    expect(r.status, `${m} ${path}`).toBe(404);
    expect(r.json).toEqual({ error: "not_found" });
  }
  const bList = ((await call("GET", "/api/desk/work", { token: bOwner })).json as { items: WorkItem[] }).items.map((x) => x.id);
  expect(bList.sort()).toEqual([tid("wi_b"), tid("wi_bill_b")].sort());
  const unknown = "6f1d2c3b-4a5e-4f60-8a7b-1c2d3e4f5a6b";
  for (const path of [`/api/desk/work/${unknown}`, "/api/desk/work/not-a-uuid", "/api/desk/work/' or 1=1 --"]) {
    const r = await call("PATCH", path, { token: aOwner, body: { status: "open" } });
    expect(r.status, path).toBe(404);
    if (r.json !== null) expect(r.json).toEqual({ error: "not_found" });
  }
  // A ref that is on office A's work but has no record behind it, and a record that is on nobody's work.
  expect((await call("GET", "/api/desk/details?system=btis&kind=payment&id=BT-99812", { token: aOwner })).status).toBe(404);
  expect((await call("GET", "/api/desk/details?system=email&kind=agency_bill&id=s2", { token: aOwner })).status).toBe(404);
  // A signed-in user with no staff row: sees nothing, cannot create.
  const stranger = await token("stranger");
  expect((await call("GET", "/api/desk/work", { token: stranger })).json).toEqual({ items: [] });
  expect(await call("POST", "/api/desk/work", { token: stranger, body: newWork() }).then((r) => [r.status, r.json])).toEqual([403, { error: "not_staff" }]);
  expect((await call("GET", `/api/desk/details?system=${LISTS.inbox.system}&kind=${LISTS.inbox.kind}&id=${LISTS.inbox.externalId}`, { token: stranger })).status).toBe(404);
});

test("every error is the ApiError shape, and nothing about bodies or tokens reaches the logs", async () => {
  const r = await call("PATCH", `/api/desk/work/${item.id}`, { token: aOwner, raw: "{" });
  expect(ApiError.parse(r.json)).toEqual({ error: "invalid_input" });
  expect(r.text).not.toMatch(/stack|at \w+ \(|postgres|select /i);
  expect(logs).not.toContain(MARK);
  expect(logs).not.toContain(aOwner);
  expect(logs).not.toContain(aOwner.split(".")[1]!);
  expect(logs).not.toMatch(/SOA-104882|BT-99812/);
});

test("the desk-store client works end to end against the real routes", async () => {
  const store = createDeskStore({
    base: BASE,
    fetch: ((url: string, init: RequestInit = {}) =>
      fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${aFront}` } })) as typeof fetch,
  });
  const list = await store.listWork({ type: "agency_bill" });
  expect(list.map((x) => x.id).sort()).toEqual([item.id, tid("wi_bill_a")].sort());
  const updated = await store.updateWork(item.id, { status: "open", nextStep: "Check the statement again", checklist: [{ id: item.checklist[0]!.id, status: "checked" }] });
  expect(WorkItem.parse(updated)).toMatchObject({ status: "open", closedAt: null, nextStep: "Check the statement again" });
  const details = await store.readDetails({ system: "email", kind: "agency_bill", externalId: "s1" });
  expect(details).toMatchObject({ fields: { insured_name: "Corralitos Concrete Inc" } });
  await expect(store.updateWork("6f1d2c3b-4a5e-4f60-8a7b-1c2d3e4f5a6b", { status: "done" })).rejects.toMatchObject({ code: "not_found" });
  await expect(store.readDetails({ system: "email", kind: "agency_bill", externalId: "s2" })).rejects.toMatchObject({ code: "not_found" });
  const anon = createDeskStore({ base: BASE, fetch: globalThis.fetch });
  await expect(anon.listWork()).rejects.toMatchObject({ code: "session_required" });
});
