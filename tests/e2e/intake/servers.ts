// The intake browser and API tests run against their own `next start` of the build check.mjs just made, with its
// output captured so a test can check that nothing of a request reached the server's logs:
//   test      AGENCY_DEMO=1: the demo office, the memory store and the memory mailer (counts at /api/intake/demo)
//   bareTest  production with no intake settings: every request is 503 not_configured
// One server per worker and kind, on a free port, stopped when the worker ends.
import { test as base } from "@playwright/test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { resolve } from "node:path";

const WEB = resolve(__dirname, "../../../apps/web");
const INTAKE_ENV = ["AGENCY_DEMO", "DATABASE_URL", "TRANSIT_KEY", "TURNSTILE_SECRET", "RESEND_API_KEY", "INTAKE_FROM", "APP_ORIGIN"];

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

export interface IntakeServer {
  url: string;
  /** Everything the server has printed so far. */
  logs(): string;
}

async function startServer(demo: boolean): Promise<IntakeServer & { stop(): void }> {
  const port = await freePort();
  const env = { ...process.env };
  for (const k of INTAKE_ENV) delete env[k];
  if (demo) env.AGENCY_DEMO = "1";
  let out = "";
  const child = spawn("pnpm", ["exec", "next", "start", "--port", String(port)], { cwd: WEB, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout!.on("data", (d) => { out += d; });
  child.stderr!.on("data", (d) => { out += d; });
  const stop = () => { try { process.kill(-child.pid!, "SIGTERM"); } catch { /* already gone */ } };
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url, { redirect: "manual" });
      return { url, logs: () => out, stop };
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  stop();
  throw new Error(`intake test server did not start:\n${out.slice(-2000)}`);
}

function withServer(demo: boolean) {
  return base.extend<{ server: IntakeServer }, { intakeServer: IntakeServer }>({
    intakeServer: [
      // eslint-disable-next-line no-empty-pattern
      async ({}, use) => {
        const s = await startServer(demo);
        try { await use(s); } finally { s.stop(); }
      },
      { scope: "worker" },
    ],
    server: async ({ intakeServer }, use) => use(intakeServer),
    baseURL: async ({ intakeServer }, use) => use(intakeServer.url),
  });
}

export const test = withServer(true);
export const bareTest = withServer(false);
export { expect } from "@playwright/test";
