// AD-044: the route inventory. Every page and route handler under apps/web/src/app is on exactly one list in
// inventory.ts (public, demo-gated tax desk, staff); staff routes go through deskRoute, the tax desk through its
// sample gate. A new route on no list fails here. The proofs run on a copy of the app tree in this test's temp dir.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { APP_DIR, ROUTES, audit, guardProblem, methodsOf, scanApp } from "./inventory.ts";

describe("the real app", () => {
  const a = audit();

  it("has routes (the scan sees the tree)", () => {
    expect(a.routes.length).toBeGreaterThanOrEqual(20);
  });
  it("every route is on a list", () => {
    expect(a.unlisted.map((r) => `${r.kind} ${r.path} (${r.file})`)).toEqual([]);
  });
  it("every list entry has a route behind it", () => {
    expect(a.stale.map((e) => `${e.kind} ${e.path}`)).toEqual([]);
  });
  it("no file in the app tree is of an unknown kind", () => {
    expect(a.unknown).toEqual([]);
  });
  it("each list entry sits inside the paths of its class, and the tax desk is never on the staff list", () => {
    expect(a.outOfClass.map((e) => `${e.access} ${e.path}`)).toEqual([]);
  });
  it("no entry is on two lists", () => {
    const keys = ROUTES.map((e) => `${e.kind} ${e.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("every staff route returns deskRoute(request, ...) from lib/server/desk-api in each handler", () => {
    expect(a.unguarded).toEqual([]);
    const staff = ROUTES.filter((e) => e.access === "staff");
    expect(staff.length).toBeGreaterThan(0);
    expect(staff.every((e) => e.path.startsWith("/api/desk/"))).toBe(true);
  });
  it("every route file exports at least one HTTP handler, and the counts match the inventory", () => {
    const routeFiles = a.routes.filter((r) => r.kind === "route");
    const counts = { public: 0, demo: 0, staff: 0 };
    for (const e of ROUTES) counts[e.access]++;
    expect(counts).toEqual({ public: 12, demo: 11, staff: 4 });
    expect(routeFiles.length).toBe(ROUTES.filter((e) => e.kind === "route").length);
  });
  it("no sample URL is reused, and each matches its pattern", () => {
    for (const e of ROUTES) {
      const re = new RegExp(`^${e.path.replace(/\[[^\]]+\]/g, "[^/]+")}(\\?.*)?$`);
      expect(e.sample, e.path).toMatch(re);
    }
  });
});

describe("guardProblem", () => {
  const staff = { access: "staff", kind: "route" } as const;
  const demo = { access: "demo", kind: "route" } as const;
  const demoPage = { access: "demo", kind: "page" } as const;
  const IMPORT = `import { deskRoute, json } from "@/lib/server/desk-api";\n`;

  it("accepts a staff handler that returns deskRoute(request, ...)", () => {
    expect(guardProblem(staff, `${IMPORT}export async function GET(request: Request) {\n  return deskRoute(request, "x", async () => json(200, {}));\n}`)).toBeNull();
  });
  it("refuses a staff handler that skips deskRoute, or names it only in a comment", () => {
    expect(guardProblem(staff, `${IMPORT}export async function GET() {\n  return json(200, {});\n}`)).toMatch(/GET does not return deskRoute/);
    expect(guardProblem(staff, `${IMPORT}export async function GET() {\n  // return deskRoute(request, ...)\n  return json(200, {});\n}`)).toMatch(/GET/);
  });
  it("refuses a staff file where one of two handlers is open", () => {
    const src = `${IMPORT}export async function GET(request: Request) { return deskRoute(request, "a", async () => json(200, {})); }\n` +
      `export async function DELETE() { return json(200, {}); }`;
    expect(guardProblem(staff, src)).toMatch(/DELETE/);
  });
  it("refuses a staff file whose deskRoute comes from somewhere else", () => {
    expect(guardProblem(staff, `import { deskRoute } from "./mine";\nexport async function GET(request: Request) { return deskRoute(request, "a", async () => new Response()); }`))
      .toMatch(/import deskRoute/);
  });
  it("accepts the tax desk's deskRoute or a sampleAllowed() gate first; refuses a gate after other work", () => {
    const viaDesk = `import { deskRoute, json } from "@/lib/tax-desk/http";\nexport async function GET(request: Request, { params }: P) {\n  const { id } = await params;\n  return deskRoute(request, async () => json(200, { id }));\n}`;
    expect(guardProblem(demo, viaDesk)).toBeNull();
    const gate = `import { sampleAllowed } from "@/lib/tax-desk/session";\nexport async function POST(request: Request) {\n  if (!sampleAllowed()) return new Response(null, { status: 503 });\n  return new Response();\n}`;
    expect(guardProblem(demo, gate)).toBeNull();
    const late = `import { sampleAllowed } from "@/lib/tax-desk/session";\nexport async function POST(request: Request) {\n  const f = await request.formData();\n  if (!sampleAllowed()) return new Response(null, { status: 503 });\n  return new Response(String(f));\n}`;
    expect(guardProblem(demo, late)).toMatch(/POST does not start/);
  });
  it("tax desk pages must gate at request time", () => {
    const ok = `import { connection } from "next/server";\nimport { sampleAllowed } from "@/lib/tax-desk/session";\nexport default async function P() {\n  await connection();\n  if (!sampleAllowed()) return null;\n  return null;\n}`;
    expect(guardProblem(demoPage, ok)).toBeNull();
    expect(guardProblem(demoPage, ok.replace("  await connection();\n", ""))).toMatch(/connection/);
    expect(guardProblem(demoPage, ok.replace("  if (!sampleAllowed()) return null;\n", ""))).toMatch(/sampleAllowed/);
  });
  it("reads exported methods", () => {
    expect(methodsOf("export async function GET() {}\nexport function POST() {}\nexport const PATCH = () => 1;\nfunction PUT() {}")).toEqual(["GET", "POST", "PATCH"]);
  });
});

describe("a copy of the app tree with changes (temp dir only)", () => {
  const roots: string[] = [];
  afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
  const copy = () => {
    const root = mkdtempSync(join(tmpdir(), "ad044-routes-"));
    roots.push(root);
    const app = join(root, "app");
    cpSync(APP_DIR, app, { recursive: true });
    return app;
  };
  const put = (app: string, file: string, text: string) => {
    mkdirSync(join(app, file, ".."), { recursive: true });
    writeFileSync(join(app, file), text);
  };

  it("an unchanged copy audits clean", () => {
    const a = audit(copy());
    expect([a.unlisted, a.stale, a.unknown, a.unguarded, a.outOfClass]).toEqual([[], [], [], [], []]);
  });
  it("a new route handler on no list fails, wherever it is", () => {
    const app = copy();
    put(app, "api/export/route.ts", "export async function GET() { return Response.json({ all: [] }); }\n");
    put(app, "(public)/u/admin/route.ts", "export async function GET() { return Response.json({}); }\n");
    put(app, "(desk)/desk/tax/api/everything/route.ts", "export async function GET() { return Response.json({}); }\n");
    expect(audit(app).unlisted.map((r) => r.path).sort()).toEqual(["/api/export", "/desk/tax/api/everything", "/u/admin"]);
  });
  it("a new page on no list fails, including one inside a route group", () => {
    const app = copy();
    put(app, "(desk)/desk/clients/page.tsx", "export default function P() { return null; }\n");
    expect(audit(app).unlisted.map((r) => `${r.kind} ${r.path}`)).toEqual(["page /desk/clients"]);
  });
  it("a metadata route (sitemap, robots) on no list fails", () => {
    const app = copy();
    put(app, "sitemap.ts", "export default function s() { return []; }\n");
    expect(audit(app).unlisted.map((r) => `${r.kind} ${r.path}`)).toEqual(["metadata /sitemap"]);
  });
  it("a parallel or intercepting route, or a stray file, is reported as unknown", () => {
    const app = copy();
    put(app, "@modal/page.tsx", "export default function P() { return null; }\n");
    put(app, "(public)/q/helpers.ts", "export const x = 1;\n");
    expect(audit(app).unknown.map((u) => u.file).sort()).toEqual(["(public)/q/helpers.ts", "@modal/page.tsx"]);
  });
  it("files in a _private folder are not routes", () => {
    const app = copy();
    put(app, "api/_lib/route.ts", "export async function GET() { return new Response(); }\n");
    expect(audit(app).unlisted).toEqual([]);
  });
  it("a removed route leaves its list entry stale", () => {
    const app = copy();
    rmSync(join(app, "api/desk/details"), { recursive: true });
    expect(audit(app).stale.map((e) => e.path)).toEqual(["/api/desk/details"]);
  });
  it("a staff route whose handler skips deskRoute is unguarded", () => {
    const app = copy();
    put(app, "api/desk/work/route.ts", `import { json } from "@/lib/server/desk-api";\nexport async function GET() { return json(200, { items: [] }); }\n`);
    expect(audit(app).unguarded.map((u) => u.file)).toEqual(["api/desk/work/route.ts"]);
  });
  it("a tax desk route that reads before the gate is unguarded", () => {
    const app = copy();
    put(app, "(desk)/desk/tax/api/session/route.ts",
      `import { sampleAllowed } from "@/lib/tax-desk/session";\nexport async function POST(request: Request) {\n  const form = await request.formData();\n  if (!sampleAllowed()) return Response.json({ error: "not_configured" }, { status: 503 });\n  return new Response(String(form));\n}\n`);
    expect(audit(app).unguarded.map((u) => u.file)).toEqual(["(desk)/desk/tax/api/session/route.ts"]);
  });
  it("the scan of the copy finds what the scan of the app finds", () => {
    expect(scanApp(copy()).routes).toEqual(scanApp().routes);
  });
});
