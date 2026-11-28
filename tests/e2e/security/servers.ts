// AD-044: the security specs run against their own `next start` of the build check.mjs just made (the pattern of
// tests/e2e/tax/servers.ts), one per worker and kind, on a free port, with the server's output captured:
//   prod    NODE_ENV=production, AGENCY_DEMO unset, a token secret and SUPABASE_URL set: a configured real deployment
//   demo    NODE_ENV=production, AGENCY_DEMO=1, a token secret set: the sample stores, so pages render with content
//   nokeys  NODE_ENV=production, AGENCY_DEMO unset, no token secret: a deployment someone forgot to configure
// No database: no request in these specs gets past a refusal.
import { test as base } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";

export const ROOT = resolve(__dirname, "../../..");
const WEB = join(ROOT, "apps/web");
export const built = existsSync(join(WEB, ".next/BUILD_ID"));

/** The secret the prod and demo servers verify staff tokens with. Forged tokens use another one. */
export const SECRET = "ad044-security-test-secret-0123456789abcdef";
export const SUPABASE_URL = "https://sample-project.supabase.example";

export type Kind = "prod" | "demo" | "nokeys";
export interface Server { url: string; kind: Kind; logs: () => string; stop: () => void }

function freePort(): Promise<number> {
  return new Promise((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => ok(port));
    });
  });
}

async function startServer(kind: Kind): Promise<Server> {
  const port = await freePort();
  const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: "production", PORT: String(port) };
  for (const k of ["AGENCY_DEMO", "DATABASE_URL", "SUPABASE_JWKS_URL", "SUPABASE_JWT_SECRET", "SUPABASE_URL", "ANTHROPIC_API_KEY"]) delete env[k];
  if (kind === "demo") env.AGENCY_DEMO = "1";
  if (kind !== "nokeys") {
    env.SUPABASE_JWT_SECRET = SECRET;
    env.SUPABASE_URL = SUPABASE_URL;
  }
  let out = "";
  const child = spawn("pnpm", ["exec", "next", "start", "--port", String(port)], { cwd: WEB, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout!.on("data", (d) => { out += d; });
  child.stderr!.on("data", (d) => { out += d; });
  const stop = () => { try { process.kill(-child.pid!, "SIGTERM"); } catch { /* already gone */ } };
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url, { redirect: "manual" });
      return { url, kind, logs: () => out, stop };
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  stop();
  throw new Error(`security test server (${kind}) did not start:\n${out.slice(-2000)}`);
}

type Servers = { prodServer: Server; demoServer: Server; nokeysServer: Server };

const fixture = (kind: Kind) => [
  // eslint-disable-next-line no-empty-pattern
  async ({}, use: (s: Server) => Promise<void>) => {
    const s = await startServer(kind);
    try { await use(s); } finally { s.stop(); }
  },
  { scope: "worker" as const },
] as const;

/** All three servers, started on first use by a test that asks for them. API only: the desktop project runs these. */
export const test = base.extend<object, Servers>({
  prodServer: fixture("prod") as never,
  demoServer: fixture("demo") as never,
  nokeysServer: fixture("nokeys") as never,
});

export { expect } from "@playwright/test";

export interface Reply { status: number; headers: Headers; text: string; json: unknown }

/** One request with no redirects followed, the body read as text and as JSON when it is JSON. */
export async function call(base: string, method: string, path: string, init: { headers?: Record<string, string>; body?: string } = {}): Promise<Reply> {
  const res = await fetch(base + path, { method, redirect: "manual", headers: init.headers, body: init.body });
  const text = method === "HEAD" ? "" : await res.text();
  let json: unknown = undefined;
  if ((res.headers.get("content-type") ?? "").includes("application/json")) {
    try { json = JSON.parse(text); } catch { json = undefined; }
  }
  return { status: res.status, headers: res.headers, text, json };
}

/** Text that looks like a stack trace, a source location or an internal error message. */
export const STACKISH = /\bat [\w$.<>]+ \(|\bat (?:async )?\/|\.(?:ts|tsx|js|mjs):\d+|node_modules|webpack|turbopack|\bTypeError\b|\bReferenceError\b|SyntaxError|ECONNREFUSED|postgres|"stack"|\bdigest\b/i;
