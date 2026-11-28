// AD-044: staff and tax desk access on the built app, for every route in the inventory (tests/security/inventory.ts).
//   - every staff API route, every method: 401 { error: "session_required" } with no token, a malformed one, a forged
//     one (right claims, signed with the wrong secret), an unsigned one and one with the wrong issuer
//   - a deployment with no token secret fails closed (500 server_error), never open
//   - on a production server without AGENCY_DEMO, every tax desk route answers 503 { error: "not_configured" } and sets
//     no cookie, and its pages show the "not set up" notice with no sample data
import { byAccess, methodsFor } from "../../security/inventory.ts";
import { signHs256, staffPayload, unsigned } from "../../../packages/db/test/tokens.ts";
import { SECRET, STACKISH, SUPABASE_URL, built, call, expect, test } from "./servers.ts";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "server checks: run once");
  test.skip(!built, "needs the production build (scripts/check.mjs --full)");
});

const USER = "6f1d2c3b-4a5e-4f60-8a7b-1c2d3e4f5a6c";
const claims = (over: Record<string, unknown> = {}) => staffPayload(USER, { iss: `${SUPABASE_URL}/auth/v1`, ...over });
const staff = byAccess("staff");
const demo = byAccess("demo");
const body = JSON.stringify({ status: "open" });

async function staffCalls(base: string, authorization: string | null) {
  const out: Array<{ what: string; status: number; json: unknown; text: string; cache: string | null }> = [];
  for (const e of staff) {
    for (const m of methodsFor(e)) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (authorization !== null) headers.authorization = authorization;
      const r = await call(base, m, e.sample, { headers, body: m === "GET" || m === "HEAD" ? undefined : body });
      out.push({ what: `${m} ${e.sample}`, status: r.status, json: r.json, text: r.text, cache: r.headers.get("cache-control") });
    }
  }
  return out;
}

test("the inventory has staff routes, each with a handler", () => {
  expect(staff.length).toBeGreaterThanOrEqual(4);
  for (const e of staff) expect(methodsFor(e).length, e.path).toBeGreaterThan(0);
});

test("every staff API route answers 401 without a token, or with a bad or forged one", async ({ prodServer, demoServer }) => {
  const forged = await signHs256(claims(), "a-different-secret-that-is-long-enough-0123456789");
  const bad: Array<[string, string | null]> = [
    ["no token", null],
    ["empty bearer", "Bearer "],
    ["not a JWT", "Bearer not-a-jwt"],
    ["forged (wrong secret)", `Bearer ${forged}`],
    ["forged, sent without Bearer", forged],
    ["unsigned (alg none)", `Bearer ${unsigned(claims())}`],
    ["right secret, wrong issuer", `Bearer ${await signHs256(claims({ iss: "https://evil.example/auth/v1" }), SECRET)}`],
    ["right secret, expired", `Bearer ${await signHs256(claims({ exp: Math.floor(Date.now() / 1000) - 120, iat: Math.floor(Date.now() / 1000) - 7200 }), SECRET)}`],
    ["right secret, service role", `Bearer ${await signHs256(claims({ role: "service_role" }), SECRET)}`],
  ];
  for (const s of [prodServer, demoServer]) {
    for (const [label, authorization] of bad) {
      const results = await staffCalls(s.url, authorization);
      expect(results.length).toBeGreaterThanOrEqual(staff.length);
      for (const r of results) {
        expect([r.status, r.json], `${s.kind} ${label}: ${r.what}`).toEqual([401, { error: "session_required" }]);
        expect(r.cache ?? "", `${s.kind} ${label}: ${r.what}`).toContain("no-store");
        expect(r.text).not.toMatch(STACKISH);
      }
    }
    expect(s.logs()).not.toContain(forged);
    expect(s.logs()).not.toContain(forged.split(".")[1]!);
  }
});

test("a deployment with no token secret fails closed on every staff route", async ({ nokeysServer }) => {
  const forged = await signHs256(claims(), SECRET);
  for (const authorization of [null, `Bearer ${forged}`]) {
    for (const r of await staffCalls(nokeysServer.url, authorization)) {
      expect([r.status, r.json], r.what).toEqual([500, { error: "server_error" }]);
      expect(r.text).not.toMatch(STACKISH);
    }
  }
  expect(nokeysServer.logs()).not.toContain(forged.split(".")[1]!);
});

test("every tax desk route answers 503 not_configured on a production server without AGENCY_DEMO", async ({ prodServer, nokeysServer }) => {
  const routes = demo.filter((e) => e.kind === "route");
  expect(routes.length).toBeGreaterThanOrEqual(9);
  for (const s of [prodServer, nokeysServer]) {
    for (const e of routes) {
      for (const m of methodsFor(e)) {
        // A sample role cookie and a same-origin write: still nothing without AGENCY_DEMO.
        const headers: Record<string, string> = { cookie: "desk_role=owner; desk_mock=abcdefgh12", origin: s.url };
        let sent: string | undefined;
        if (e.path === "/desk/tax/api/session") {
          headers["content-type"] = "application/x-www-form-urlencoded";
          sent = "role=owner&lang=en&next=%2Fdesk%2Ftax";
        } else if (m !== "GET" && m !== "HEAD") {
          headers["content-type"] = "application/json";
          sent = JSON.stringify({ path: "recipientTin" });
        }
        const r = await call(s.url, m, e.sample, { headers, body: sent });
        const what = `${s.kind} ${m} ${e.sample}`;
        expect([r.status, r.json], what).toEqual([503, { error: "not_configured" }]);
        expect(r.headers.get("cache-control") ?? "", what).toContain("no-store");
        expect(r.headers.get("set-cookie"), what).toBeNull();
      }
    }
  }
});

test("tax desk pages show the not-set-up notice and no sample data on a production server", async ({ prodServer }) => {
  for (const e of demo.filter((x) => x.kind === "page")) {
    const r = await call(prodServer.url, "GET", e.sample, { headers: { cookie: "desk_role=owner; desk_mock=abcdefgh12" } });
    expect(r.status, e.sample).toBeLessThan(500);
    expect(r.text, e.sample).toContain("Sign-in is not set up yet");
    for (const sample of ["Olivia Owner", "Ana Preparer", "Alex Agent", "Frank Front"]) expect(r.text, `${e.sample}: ${sample}`).not.toContain(sample);
    expect(r.headers.get("set-cookie"), e.sample).toBeNull();
  }
});

test("control: the demo server does open the tax desk (so the 503s above are the gate, not a broken route)", async ({ demoServer }) => {
  const r = await call(demoServer.url, "GET", "/desk/tax", { headers: { cookie: "desk_role=owner; desk_mock=abcdefgh12" } });
  expect(r.status).toBe(200);
  expect(r.text).not.toContain("Sign-in is not set up yet");
  const api = await call(demoServer.url, "GET", demo.find((e) => e.path === "/desk/tax/api/doc/[id]")!.sample, { headers: { cookie: "desk_role=owner; desk_mock=abcdefgh12" } });
  expect([api.status, api.json]).toEqual([404, { error: "not_found" }]);
});
