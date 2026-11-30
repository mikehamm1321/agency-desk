// The tax desk's browser tests run against their own `next start` of the build check.mjs just made (the pattern of
// tests/e2e/upload/servers.ts), so they do not depend on how the shared e2e server is configured:
//   demoTest   AGENCY_DEMO=1: the sample sign-in and the in-memory sample season
//   bareTest   AGENCY_DEMO unset: a production server with no sign-in set up (a real deployment today)
// One server per worker and kind, on a free port, stopped when the worker ends.
import { test as base } from "@playwright/test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { resolve } from "node:path";

const WEB = resolve(__dirname, "../../../apps/web");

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

export async function startServer(demo: boolean): Promise<{ url: string; stop: () => void }> {
  const port = await freePort();
  const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: "production" };
  if (demo) env.AGENCY_DEMO = "1";
  else delete env.AGENCY_DEMO;
  const child = spawn("pnpm", ["exec", "next", "start", "--port", String(port)], { cwd: WEB, env, detached: true, stdio: "ignore" });
  const stop = () => { try { process.kill(-child.pid!, "SIGTERM"); } catch { /* already gone */ } };
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url, { redirect: "manual" });
      return { url, stop };
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  stop();
  throw new Error("tax desk test server did not start");
}

// Each kind has its own fixture name: a worker that runs both kinds must not reuse one kind's server for the other.
export const demoTest = base.extend<object, { taxDemoServer: string }>({
  taxDemoServer: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const s = await startServer(true);
      try { await use(s.url); } finally { s.stop(); }
    },
    { scope: "worker" },
  ],
  baseURL: async ({ taxDemoServer }, use) => use(taxDemoServer),
});

export const bareTest = base.extend<object, { taxBareServer: string }>({
  taxBareServer: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const s = await startServer(false);
      try { await use(s.url); } finally { s.stop(); }
    },
    { scope: "worker" },
  ],
  baseURL: async ({ taxBareServer }, use) => use(taxBareServer),
});

export { expect } from "@playwright/test";
