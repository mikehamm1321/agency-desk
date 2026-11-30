// The upload browser and API tests run against their own `next start` of the build check.mjs just made, so they do
// not depend on how the shared e2e server is configured:
//   demo test   AGENCY_DEMO=1: the in-memory store with the demo office and links
//   bareTest    AGENCY_DEMO unset: a production server with no store configured (a real deployment before AD-041)
//   liveTest    AGENCY_DEMO=1 with ANTHROPIC_API_KEY set and ANTHROPIC_BASE_URL pointing at a fake Claude API in this
//               worker (fake-claude.ts), so the demo reader's live path runs for real and nothing leaves the machine
// One server per worker and kind, on a free port, stopped when the worker ends.
import { test as base } from "@playwright/test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { startFakeClaude, type FakeClaude } from "./fake-claude.ts";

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

export async function startServer(demo: boolean, extraEnv: Record<string, string> = {}): Promise<{ url: string; stop: () => void }> {
  const port = await freePort();
  const env: Record<string, string | undefined> = { ...process.env };
  // Tests never call paid APIs: the demo reader (/api/demo-read) serves its recorded replies without a key.
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_BASE_URL;
  if (demo) env.AGENCY_DEMO = "1";
  else delete env.AGENCY_DEMO;
  Object.assign(env, extraEnv);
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
  throw new Error("upload test server did not start");
}

// Each kind has its own fixture name: with one shared name, a worker that runs both kinds would reuse the first
// kind's server for the second (Playwright keys worker fixtures by name), so a bare test could hit a demo server.
export const test = base.extend<object, { uploadDemoServer: string }>({
  uploadDemoServer: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const s = await startServer(true);
      try { await use(s.url); } finally { s.stop(); }
    },
    { scope: "worker" },
  ],
  baseURL: async ({ uploadDemoServer }, use) => use(uploadDemoServer),
});

export const bareTest = base.extend<object, { uploadBareServer: string }>({
  uploadBareServer: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const s = await startServer(false);
      try { await use(s.url); } finally { s.stop(); }
    },
    { scope: "worker" },
  ],
  baseURL: async ({ uploadBareServer }, use) => use(uploadBareServer),
});

export const liveTest = base.extend<object, { fakeClaude: FakeClaude; uploadLiveServer: string }>({
  fakeClaude: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const fake = await startFakeClaude();
      try { await use(fake); } finally { await fake.stop(); }
    },
    { scope: "worker" },
  ],
  uploadLiveServer: [
    async ({ fakeClaude }, use) => {
      const s = await startServer(true, {
        ANTHROPIC_API_KEY: "test-key-not-real",
        ANTHROPIC_BASE_URL: fakeClaude.url,
        NO_PROXY: "127.0.0.1,localhost",
        no_proxy: "127.0.0.1,localhost",
      });
      try { await use(s.url); } finally { s.stop(); }
    },
    { scope: "worker" },
  ],
  baseURL: async ({ uploadLiveServer }, use) => use(uploadLiveServer),
});

export { expect } from "@playwright/test";
