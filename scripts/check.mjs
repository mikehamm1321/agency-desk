#!/usr/bin/env node
// The one check before any merge. Prints at most 20 lines; full output of each step is in .logs/<step>.log.
//   node scripts/check.mjs          split-desk, typecheck, lint, unit tests, RLS tests
//   node scripts/check.mjs --full   adds next build and Playwright (takes the build lock)
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { run, summary, ROOT } from "./lib/run.mjs";
import { take, release } from "./lock.mjs";

const full = process.argv.includes("--full");
const results = [];
const step = (r, note) => { if (note) r.note = note; results.push(r); return r; };

step(run("split-desk", "node", ["scripts/split-desk.mjs", "--verify"]));
step(run("irs-cache", "node", ["scripts/fetch-irs.mjs"]));
step(run("typecheck", "pnpm", ["-s", "typecheck"]));
step(run("lint", "pnpm", ["-s", "lint"]));

// The db unit tests need the local PostgreSQL running; start it first so they run instead of skipping.
if (existsSync(join(ROOT, "supabase/migrations"))) step(run("pg-start", "node", ["scripts/pg-test.mjs", "start"]));
const vt = run("unit", "pnpm", ["-s", "exec", "vitest", "run", "--reporter=dot"]);
const counts = vt.out.match(/Tests\s+(.+?)\s*\(/);
step(vt, counts ? counts[1].trim() : "");

const migrations = join(ROOT, "supabase/migrations");
if (existsSync(migrations) && readdirSync(migrations).some((f) => f.endsWith(".sql"))) {
  step(run("rls", "node", ["scripts/pg-test.mjs", "run"]));
} else {
  results.push({ name: "rls", skipped: "no migrations yet" });
}

if (full) {
  // WAIT_LOCK=<minutes> waits for the build lock instead of failing (merge-card sets it). Never clears a lock.
  const waitMin = Number(process.env.WAIT_LOCK ?? 0);
  const deadline = Date.now() + waitMin * 60_000;
  let held = take("check --full", process.env.CARD ?? "lead");
  while (!held.ok && Date.now() < deadline) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10_000);
    held = take("check --full", process.env.CARD ?? "lead");
  }
  if (!held.ok) {
    results.push({ name: "build", ok: false, code: 1, secs: "0", out: "", note: held.message, log: "(not run: lock)" });
  } else {
    try {
      step(run("build", "pnpm", ["-s", "build"]));
      const e2eDir = join(ROOT, "tests/e2e");
      const hasE2E = existsSync(e2eDir) && readdirSync(e2eDir, { recursive: true }).some((f) => String(f).endsWith(".spec.ts"));
      if (hasE2E) step(run("e2e", "pnpm", ["-s", "e2e"]));
      else results.push({ name: "e2e", skipped: "no specs yet" });
    } finally {
      release();
    }
  }
}

console.log(summary(results));
process.exit(results.some((r) => !r.ok && !r.skipped) ? 1 : 0);
