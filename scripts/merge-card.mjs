#!/usr/bin/env node
// Serial merge of one reviewed card into the working branch: merge without committing, full check under the lock,
// then commit, or abort the merge and print why. Never merge two branches between test runs.
//   node scripts/merge-card.mjs AD-021 task/AD-021 "AD-021: form reader"
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib/run.mjs";

const [id, branch, message] = process.argv.slice(2);
if (!id || !branch) { console.log('usage: node scripts/merge-card.mjs AD-xxx <branch> "<commit message>"'); process.exit(2); }
const git = (...a) => spawnSync("git", a, { cwd: ROOT, encoding: "utf8" });

if (git("status", "--porcelain").stdout.trim()) { console.log("REFUSE: working tree not clean; commit or stash first"); process.exit(1); }
const m = git("merge", "--no-ff", "--no-commit", branch);
if (m.status !== 0) {
  git("merge", "--abort");
  console.log(`REFUSE: ${branch} does not merge cleanly; rebase it on the working branch first\n${(m.stdout + m.stderr).split("\n").slice(0, 8).join("\n")}`);
  process.exit(1);
}
const c = spawnSync("node", ["scripts/check.mjs", "--full"], { cwd: ROOT, encoding: "utf8", env: { ...process.env, CARD: id, WAIT_LOCK: process.env.WAIT_LOCK ?? "15" } });
console.log(c.stdout.trim());
if (c.status !== 0) {
  git("merge", "--abort");
  // The build ran on the merged tree; its .next output would point at files that are gone after the abort.
  rmSync(join(ROOT, "apps/web/.next"), { recursive: true, force: true });
  console.log(`NOT MERGED: ${id} fails the full check; sent back`);
  process.exit(1);
}
const body = `${message ?? `${id}: merge ${branch}`}\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
const commit = git("commit", "-q", "-m", body);
if (commit.status !== 0) { console.log(commit.stderr); process.exit(1); }
console.log(`MERGED ${id} as ${git("rev-parse", "--short", "HEAD").stdout.trim()}`);
