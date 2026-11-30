// The route inventory (AD-044): every page and route handler under apps/web/src/app, each on exactly one explicit
// list. routes.test.ts fails on any route that is on no list, on a list entry with no route behind it, and on a staff
// or demo-gated file that does not call its guard. The e2e specs (tests/e2e/security) probe the same lists against
// the built app, so a new route added here is also probed there. See README.md for how to add one.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

/** The repo root: the nearest folder up from the working directory with pnpm-workspace.yaml. No import.meta, so
 * Playwright (CommonJS) and vitest (ESM) can both load this file. */
function findRoot(from: string = process.cwd()): string {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    if (dirname(dir) === dir) throw new Error("tests/security: run from inside the repo");
  }
}

export const REPO_ROOT = findRoot();
export const APP_DIR = join(REPO_ROOT, "apps", "web", "src", "app");

/**
 * public:  anyone on the internet (the home page, the quote calculator, client upload links, new-client intake).
 * demo:    the tax desk: only behind its sample sign-in, which runs only where AGENCY_DEMO=1 (503 / "not set up" else).
 * staff:   the office desk: a verified Supabase staff token through deskRoute (lib/server/desk-api.ts).
 */
export type Access = "public" | "demo" | "staff";
export type Kind = "page" | "route" | "metadata";
export type Method = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";

export interface RouteEntry {
  /** The URL pattern in Next's segment form, route groups removed: "/q/[office]", "/api/desk/work/[id]". */
  path: string;
  kind: Kind;
  access: Access;
  /** A concrete URL for this pattern, for the e2e probes. */
  sample: string;
}

const ID = "6f1d2c3b-4a5e-4f60-8a7b-1c2d3e4f5a6b"; // a well-formed id that exists nowhere

export const ROUTES: readonly RouteEntry[] = [
  // Public
  { path: "/", kind: "page", access: "public", sample: "/" },
  { path: "/q/[office]", kind: "page", access: "public", sample: "/q/demo" },
  { path: "/api/quote/estimate", kind: "route", access: "public", sample: "/api/quote/estimate" },
  { path: "/u/[token]", kind: "route", access: "public", sample: "/u/not-a-real-link-token" },
  { path: "/u/gone", kind: "page", access: "public", sample: "/u/gone" },
  { path: "/u/new/[office]", kind: "page", access: "public", sample: "/u/new/demo" },
  { path: "/u/s", kind: "page", access: "public", sample: "/u/s" },
  { path: "/u/upload", kind: "route", access: "public", sample: "/u/upload" },
  { path: "/api/upload/new-client", kind: "route", access: "public", sample: "/api/upload/new-client" },
  // AD-031: the quote intake (Turnstile, origin and rate limits inside), and its demo-only counter (404 outside demo mode).
  { path: "/api/intake/quote", kind: "route", access: "public", sample: "/api/intake/quote" },
  { path: "/api/intake/demo", kind: "route", access: "public", sample: "/api/intake/demo" },
  // AD-037: reads a built-in sample document in demo mode (404 otherwise); capped and rate limited when live.
  { path: "/api/demo-read", kind: "route", access: "public", sample: "/api/demo-read" },
  // /api/intake/** (public) is not built yet: add its routes here when it lands.

  // Demo-gated: the tax desk
  { path: "/desk/tax", kind: "page", access: "demo", sample: "/desk/tax" },
  { path: "/desk/tax/doc/[id]", kind: "page", access: "demo", sample: `/desk/tax/doc/${ID}` },
  { path: "/desk/tax/api/session", kind: "route", access: "demo", sample: "/desk/tax/api/session" },
  { path: "/desk/tax/api/doc/[id]", kind: "route", access: "demo", sample: `/desk/tax/api/doc/${ID}` },
  { path: "/desk/tax/api/doc/[id]/checked", kind: "route", access: "demo", sample: `/desk/tax/api/doc/${ID}/checked` },
  { path: "/desk/tax/api/doc/[id]/corrections", kind: "route", access: "demo", sample: `/desk/tax/api/doc/${ID}/corrections` },
  { path: "/desk/tax/api/doc/[id]/form-type", kind: "route", access: "demo", sample: `/desk/tax/api/doc/${ID}/form-type` },
  { path: "/desk/tax/api/doc/[id]/handoff", kind: "route", access: "demo", sample: `/desk/tax/api/doc/${ID}/handoff` },
  { path: "/desk/tax/api/doc/[id]/reveal", kind: "route", access: "demo", sample: `/desk/tax/api/doc/${ID}/reveal` },
  { path: "/desk/tax/api/doc/[id]/sheet", kind: "route", access: "demo", sample: `/desk/tax/api/doc/${ID}/sheet` },
  { path: "/desk/tax/api/image/[token]", kind: "route", access: "demo", sample: `/desk/tax/api/image/${"ab".repeat(24)}` },

  // Staff: the office desk API
  { path: "/api/desk/work", kind: "route", access: "staff", sample: "/api/desk/work" },
  { path: "/api/desk/work/[id]", kind: "route", access: "staff", sample: `/api/desk/work/${ID}` },
  { path: "/api/desk/work/[id]/checklist", kind: "route", access: "staff", sample: `/api/desk/work/${ID}/checklist` },
  { path: "/api/desk/details", kind: "route", access: "staff", sample: "/api/desk/details?system=email&kind=agency_bill&id=s1" },
];

/** Where each kind of access may live. A list entry outside its class's paths is a mistake in the list. */
export const CLASS_PATHS: Record<Access, readonly RegExp[]> = {
  public: [/^\/$/, /^\/q(\/|$)/, /^\/u(\/|$)/, /^\/api\/quote\/estimate$/, /^\/api\/upload\/new-client$/, /^\/api\/intake(\/|$)/, /^\/api\/demo-read$/],
  demo: [/^\/desk\/tax(\/|$)/],
  staff: [/^\/api\/desk(\/|$)/, /^\/desk(\/|$)/],
};

/** Files in the app tree that are not routes of their own (they render inside one, or style it). */
const NOT_ROUTES = /^(layout|template|not-found|error|global-error|global-not-found|loading|default|forbidden|unauthorized)\.(tsx|ts|jsx|js)$|\.css$/;
const PAGE = /^page\.(tsx|ts|jsx|js|mdx|md)$/;
const ROUTE = /^route\.(ts|js|tsx|jsx)$/;
/** Metadata files Next serves as routes of their own. */
const METADATA = /^(sitemap|robots|manifest|icon\d*|apple-icon\d*|opengraph-image\d*|twitter-image\d*|favicon)(\.[a-z]+)+$/;

export interface FoundRoute {
  path: string;
  kind: Kind;
  /** Relative to the app dir, with forward slashes. */
  file: string;
}

export interface UnknownFile {
  file: string;
  why: string;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** URL pattern for a folder path: route groups "(x)" removed; private "_x" folders are never routes. */
function urlOf(segments: string[]): string | null {
  const parts: string[] = [];
  for (const s of segments) {
    if (s.startsWith("_")) return null;
    if (/^\(.*\)$/.test(s)) continue;
    parts.push(s);
  }
  return `/${parts.join("/")}`;
}

/** Every routable file in an app dir. Parallel (@slot) and intercepting ((.)x) folders are reported as unknown. */
export function scanApp(appDir: string = APP_DIR): { routes: FoundRoute[]; unknown: UnknownFile[] } {
  const routes: FoundRoute[] = [];
  const unknown: UnknownFile[] = [];
  for (const abs of walk(appDir)) {
    const file = relative(appDir, abs).split(sep).join("/");
    const segments = file.split("/");
    const name = segments.pop() as string;
    if (segments.some((s) => s.startsWith("@") || /^\(\.{1,3}\)/.test(s) || /^\(\.\.\)\(\.\.\)/.test(s))) {
      unknown.push({ file, why: "parallel or intercepting route: add it to the inventory by hand" });
      continue;
    }
    const path = urlOf(segments);
    if (path === null) continue;
    if (PAGE.test(name)) routes.push({ path, kind: "page", file });
    else if (ROUTE.test(name)) routes.push({ path, kind: "route", file });
    else if (METADATA.test(name)) routes.push({ path: `${path === "/" ? "" : path}/${name.replace(/\.[a-z]+$/, "")}`, kind: "metadata", file });
    else if (!NOT_ROUTES.test(name)) unknown.push({ file, why: "not a page, route or layout file: keep components outside app/ or in a _private folder" });
  }
  return { routes, unknown };
}

export interface Audit {
  routes: FoundRoute[];
  unknown: UnknownFile[];
  /** Routes on no list. */
  unlisted: FoundRoute[];
  /** List entries with no route behind them. */
  stale: RouteEntry[];
  /** List entries outside the paths their class may use. */
  outOfClass: RouteEntry[];
  /** Staff and demo files that do not call their guard, with the reason. */
  unguarded: Array<{ file: string; why: string }>;
}

const HANDLER = /export\s+(?:async\s+)?function\s+(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b|export\s+const\s+(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b/g;

/** The HTTP methods a route file exports. */
export function methodsOf(source: string): Method[] {
  return [...source.matchAll(HANDLER)].map((m) => (m[1] ?? m[2]) as Method);
}

/** Each exported handler's source text, up to the next top-level export. */
function handlerBodies(source: string): Array<{ method: string; body: string }> {
  const marks = [...source.matchAll(HANDLER)];
  return marks.map((m, i) => ({ method: m[1] ?? m[2] ?? "?", body: source.slice(m.index, marks[i + 1]?.index ?? source.length) }));
}

/** Code with comments removed, so a guard named only in a comment does not count. */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** Why a file of this access class is not guarded, or null when it is. */
export function guardProblem(entry: Pick<RouteEntry, "access" | "kind">, raw: string): string | null {
  const src = code(raw);
  if (entry.access === "public") return null;
  if (entry.kind === "page") {
    // Staff pages do not exist yet (the desk shell is a static page); the tax desk's pages check the sample gate at
    // request time, before reading anything.
    if (entry.access === "staff") return "a staff page needs its own guard here: none is defined yet (ask the lead)";
    if (!/await\s+connection\(\)/.test(src)) return "does not call await connection() (the gate would run at build time)";
    if (!/if\s*\(\s*!\s*sampleAllowed\(\)\s*\)\s*return\b/.test(src)) return "does not return early on !sampleAllowed()";
    if (!/from\s+["']@\/lib\/tax-desk\/session["']/.test(src)) return "sampleAllowed is not the tax desk's own (lib/tax-desk/session)";
    return null;
  }
  const bodies = handlerBodies(src);
  if (bodies.length === 0) return "exports no HTTP handler";
  if (entry.access === "staff") {
    if (!/import\s*\{[^}]*\bdeskRoute\b[^}]*\}\s*from\s*["']@\/lib\/server\/desk-api["']/.test(src)) return "does not import deskRoute from @/lib/server/desk-api";
    for (const { method, body } of bodies) if (!/return\s+deskRoute\(\s*request\b/.test(body)) return `${method} does not return deskRoute(request, ...)`;
    return null;
  }
  // demo: the tax desk's deskRoute (sample gate, same-origin writes), or the sample gate as the handler's first check.
  const viaDesk = /import\s*\{[^}]*\bdeskRoute\b[^}]*\}\s*from\s*["']@\/lib\/tax-desk\/http["']/.test(src);
  for (const { method, body } of bodies) {
    // The function body starts at the first "{" after the parameter list's ")" and the optional return type.
    const open = /\)\s*(?::\s*[^{]+)?\{|=>\s*\{/.exec(body);
    const inner = open ? body.slice(open.index + open[0].length).trim() : "";
    const firstStatement = inner.replace(/^const\s*\{[^}]*\}\s*=\s*await\s+params;\s*/, "");
    if (viaDesk && /^return\s+deskRoute\(\s*request\b/.test(firstStatement)) continue;
    if (/^if\s*\(\s*!\s*sampleAllowed\(\)\s*\)\s*return\b/.test(firstStatement) && /from\s+["']@\/lib\/tax-desk\/session["']/.test(src)) continue;
    return `${method} does not start with the tax desk's deskRoute or the sampleAllowed() gate`;
  }
  return null;
}

export function audit(appDir: string = APP_DIR, list: readonly RouteEntry[] = ROUTES): Audit {
  const { routes, unknown } = scanApp(appDir);
  const key = (r: { path: string; kind: Kind }) => `${r.kind} ${r.path}`;
  const listed = new Map(list.map((e) => [key(e), e]));
  const found = new Set(routes.map(key));
  const unlisted = routes.filter((r) => !listed.has(key(r)));
  const stale = list.filter((e) => !found.has(key(e)));
  const outOfClass = list.filter((e) => !CLASS_PATHS[e.access].some((re) => re.test(e.path)) || (e.access === "staff" && /^\/desk\/tax(\/|$)/.test(e.path)));
  const unguarded: Audit["unguarded"] = [];
  for (const r of routes) {
    const e = listed.get(key(r));
    if (!e) continue;
    const why = guardProblem(e, readFileSync(join(appDir, r.file), "utf8"));
    if (why) unguarded.push({ file: r.file, why });
  }
  return { routes, unknown, unlisted, stale, outOfClass, unguarded };
}

/** The route file behind an entry (for the e2e specs, which read its methods). */
export function fileOf(entry: RouteEntry, appDir: string = APP_DIR): string {
  const r = scanApp(appDir).routes.find((x) => x.path === entry.path && x.kind === entry.kind);
  if (!r) throw new Error(`no file for ${entry.kind} ${entry.path}`);
  return join(appDir, r.file);
}

export function methodsFor(entry: RouteEntry, appDir: string = APP_DIR): Method[] {
  const f = fileOf(entry, appDir);
  return existsSync(f) ? methodsOf(readFileSync(f, "utf8")) : [];
}

export const byAccess = (access: Access, kind?: Kind) => ROUTES.filter((r) => r.access === access && (!kind || r.kind === kind));
