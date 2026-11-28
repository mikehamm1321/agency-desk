// AD-044: security headers and error shapes on the built app, for every route in the inventory
// (tests/security/inventory.ts), on a configured production server and on the demo server:
//   - every response: X-Content-Type-Options: nosniff, no X-Powered-By
//   - /q/** may be framed by https sites; every other response says frame-ancestors 'self' and nothing more
//   - /u/** sends Referrer-Policy: no-referrer
//   - JSON responses send Cache-Control: no-store
//   - bad input on each API route is refused (never 2xx, never 5xx) with JSON { error } and no stack trace,
//     and the server logs none of what was sent
import { ROUTES, byAccess, methodsFor, type Method, type RouteEntry } from "../../security/inventory.ts";
import { STACKISH, built, call, expect, test, type Reply, type Server } from "./servers.ts";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "server checks: run once");
  test.skip(!built, "needs the production build (scripts/check.mjs --full)");
});

/** Made-up values sent in bad bodies; none may reach a response or the logs. */
const MARK_SSN = "123-45-6789";
const MARK = "Quokka Marker Client";

const frameAncestors = (h: Headers) =>
  (h.get("content-security-policy") ?? "").split(/[;,]/).map((d) => d.trim()).filter((d) => d.startsWith("frame-ancestors")).map((d) => d.replace(/^frame-ancestors\s+/, ""));

function expectBaseHeaders(r: Reply, path: string) {
  expect(r.headers.get("x-content-type-options"), `${path}: nosniff`).toBe("nosniff");
  expect(r.headers.get("x-powered-by"), `${path}: X-Powered-By`).toBeNull();
  const fa = frameAncestors(r.headers);
  if (/^\/q(\/|$|\?)/.test(path)) expect(fa, `${path}: framing`).toEqual(["'self' https:"]);
  else expect(fa, `${path}: framing`).toEqual(["'self'"]);
  if (/^\/u(\/|$|\?)/.test(path)) expect(r.headers.get("referrer-policy"), `${path}: referrer`).toBe("no-referrer");
  if ((r.headers.get("content-type") ?? "").includes("application/json")) {
    expect(r.headers.get("cache-control") ?? "", `${path}: JSON no-store`).toContain("no-store");
  }
}

/** Never a 5xx, except the one designed refusal: 503 not_configured where a store or sign-in is not set up. */
function expectNoCrash(r: Reply, what: string) {
  if (r.status >= 500) expect([r.status, r.json], `${what}: a 5xx`).toEqual([503, { error: "not_configured" }]);
}

function expectErrorShape(r: Reply, what: string) {
  expect(r.headers.get("content-type") ?? "", `${what}: JSON`).toContain("application/json");
  const body = r.json as Record<string, unknown>;
  expect(body && typeof body === "object" && !Array.isArray(body), `${what}: an object`).toBe(true);
  expect(typeof body.error, `${what}: { error }`).toBe("string");
  expect(body.error as string, `${what}: an error code`).toMatch(/^[a-z_]{2,40}$/);
  // `fields` (the new-client form's field names) is the one other key an error may carry.
  expect(Object.keys(body).filter((k) => k !== "error" && k !== "fields"), `${what}: keys`).toEqual([]);
  if ("fields" in body) expect((body.fields as unknown[]).every((f) => typeof f === "string" && /^[a-z]+$/.test(f))).toBe(true);
  expect(r.text, `${what}: no stack trace`).not.toMatch(STACKISH);
}

const routeEntries = ROUTES.filter((e) => e.kind === "route");
const WRITE = new Set<Method>(["POST", "PUT", "PATCH", "DELETE"]);

/** Bad input for one method of one route: malformed JSON, the wrong content type, and a body of the wrong shape. */
function badInputs(e: RouteEntry, m: Method): Array<{ label: string; path: string; headers?: Record<string, string>; body?: string }> {
  if (!WRITE.has(m)) {
    const sep = e.sample.includes("?") ? "&" : "?";
    return [
      { label: "sample", path: e.sample },
      { label: "odd query", path: `${e.sample}${sep}format=%ZZ&id=${encodeURIComponent(`' or 1=1 -- ${MARK}`)}` },
    ];
  }
  return [
    { label: "malformed JSON", path: e.sample, headers: { "content-type": "application/json" }, body: `{"name":"${MARK}","tin":"${MARK_SSN}"` },
    { label: "text/plain", path: e.sample, headers: { "content-type": "text/plain" }, body: `${MARK} ${MARK_SSN}` },
    { label: "wrong shape", path: e.sample, headers: { "content-type": "application/json" }, body: JSON.stringify([{ name: MARK, ssn: MARK_SSN, office: { $ne: null } }]) },
  ];
}

for (const kind of ["prod", "demo"] as const) {
  test.describe(`${kind} server`, () => {
    const server = (f: { prodServer: Server; demoServer: Server }) => (kind === "prod" ? f.prodServer : f.demoServer);

    test("every page in the inventory, and an unknown address, sends the security headers", async ({ prodServer, demoServer }) => {
      const s = server({ prodServer, demoServer });
      const pages = ROUTES.filter((e) => e.kind === "page");
      expect(pages.length).toBeGreaterThan(0);
      for (const e of [...pages.map((p) => p.sample), "/no-such-page", "/q/no-such-office", "/u/new/no-such-office", "/desk/no-such-page"]) {
        const r = await call(s.url, "GET", e);
        expect(r.status, e).toBeLessThan(500);
        expectBaseHeaders(r, e);
      }
    });

    test("public pages render (the calculator and the new-client form on the demo server)", async ({ prodServer, demoServer }) => {
      const s = server({ prodServer, demoServer });
      for (const e of byAccess("public", "page")) {
        const r = await call(s.url, "GET", e.sample);
        expect([200, 404], e.sample).toContain(r.status);
        expect(r.headers.get("content-type") ?? "", e.sample).toContain("text/html");
      }
      if (kind === "demo") {
        expect((await call(s.url, "GET", "/q/demo")).status).toBe(200);
        expect((await call(s.url, "GET", "/u/new/demo")).status).toBe(200);
      }
    });

    test("/q is the only page that may be framed by another site", async ({ prodServer, demoServer }) => {
      const s = server({ prodServer, demoServer });
      const q = await call(s.url, "GET", "/q/demo?embed=1");
      expect(frameAncestors(q.headers)).toEqual(["'self' https:"]);
      expect(q.headers.get("x-frame-options")).toBeNull(); // would override frame-ancestors in old browsers
      for (const p of ["/", "/u/new/demo", "/desk/tax", "/api/desk/work", "/qa", "/quote"]) {
        expect(frameAncestors((await call(s.url, "GET", p)).headers), p).toEqual(["'self'"]);
      }
    });

    test("/u/** sends no referrer, the link visit included", async ({ prodServer, demoServer }) => {
      const s = server({ prodServer, demoServer });
      for (const p of ["/u/s", "/u/gone", "/u/new/demo", "/u/not-a-real-link-token", "/u/upload"]) {
        const r = await call(s.url, p === "/u/upload" ? "POST" : "GET", p);
        expect(r.headers.get("referrer-policy"), p).toBe("no-referrer");
      }
      const visit = await call(s.url, "GET", "/u/not-a-real-link-token");
      expect(visit.status).toBe(303);
      expect(visit.headers.get("location") ?? "").not.toContain("not-a-real-link-token");
      expect(visit.headers.get("set-cookie")).toBeNull();
    });

    test("bad input on every API route: refused with JSON { error }, no-store, no stack trace", async ({ prodServer, demoServer }) => {
      const s = server({ prodServer, demoServer });
      expect(routeEntries.length).toBeGreaterThanOrEqual(15);
      let probes = 0;
      for (const e of routeEntries) {
        const methods = methodsFor(e);
        expect(methods.length, e.path).toBeGreaterThan(0);
        for (const m of methods) {
          for (const p of badInputs(e, m)) {
            const what = `${kind} ${m} ${p.path} (${p.label})`;
            const r = await call(s.url, m, p.path, { headers: p.headers, body: p.body });
            probes++;
            expectBaseHeaders(r, p.path);
            expectNoCrash(r, what);
            expect(r.text, `${what}: echoes nothing sent`).not.toContain(MARK);
            expect(r.text, `${what}: echoes nothing sent`).not.toContain(MARK_SSN);
            if (WRITE.has(m)) expect(r.status, `${what}: never accepted`).toBeGreaterThanOrEqual(300);
            if (r.status >= 400) expectErrorShape(r, what);
          }
        }
        // A method the route does not export: 405 and nothing about the server.
        const other = (["PUT", "DELETE"] as Method[]).find((x) => !methods.includes(x));
        if (other) {
          const r = await call(s.url, other, e.sample);
          expect(r.status, `${other} ${e.path}`).toBe(405);
          expect(r.text).not.toMatch(STACKISH);
          expectBaseHeaders(r, e.sample);
        }
      }
      expect(probes).toBeGreaterThan(40);
      expect(s.logs()).not.toContain(MARK);
      expect(s.logs()).not.toContain(MARK_SSN);
    });

    test("bodies over the limit are refused as JSON, not a crash", async ({ prodServer, demoServer }) => {
      const s = server({ prodServer, demoServer });
      const big = JSON.stringify({ pad: "x".repeat(200_000) });
      for (const e of routeEntries) {
        for (const m of methodsFor(e).filter((x) => WRITE.has(x))) {
          const r = await call(s.url, m, e.sample, { headers: { "content-type": "application/json" }, body: big });
          const what = `${kind} ${m} ${e.path} (200 KB)`;
          expect(r.status, what).toBeGreaterThanOrEqual(300);
          expectNoCrash(r, what);
          if (r.status >= 400) expectErrorShape(r, what);
        }
      }
    });
  });
}
