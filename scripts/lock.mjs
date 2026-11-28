#!/usr/bin/env node
// One build-and-test lock for this machine: whoever runs next build or Playwright takes it first.
//   node scripts/lock.mjs take <owner> <card>   exit 1 if held by someone else and not stale
//   node scripts/lock.mjs release <owner> <card>   only removes a lock held for that card
//   node scripts/lock.mjs status
//   node scripts/lock.mjs clear-stale           only clears a lock older than STALE_MIN; logs it
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { isAbsolute } from "node:path";
import { ROOT } from "./lib/run.mjs";

// One lock for the whole machine: it lives in the git common dir, so every worktree of this repo shares it.
const common = spawnSync("git", ["rev-parse", "--git-common-dir"], { cwd: ROOT, encoding: "utf8" }).stdout.trim() || ".git";
const DIR = join(isAbsolute(common) ? common : join(ROOT, common), "agency-lock");
const FILE = join(DIR, "build.json");
const STALE_MIN = 20;

export function status() {
  if (!existsSync(FILE)) return { held: false };
  const lock = JSON.parse(readFileSync(FILE, "utf8"));
  const ageMin = (Date.now() - Date.parse(lock.since)) / 60000;
  // A lock whose process is gone (a stopped run) is dead: it may be taken over at once, and the takeover is logged.
  let dead = false;
  try { process.kill(lock.pid, 0); } catch (e) { dead = e.code === "ESRCH"; }
  return { held: true, lock, ageMin, stale: ageMin > STALE_MIN, dead };
}

export function take(owner, card) {
  const s = status();
  if (s.held && s.dead) {
    mkdirSync(DIR, { recursive: true });
    appendFileSync(join(DIR, "cleared.log"), `${new Date().toISOString()} took over dead-pid lock ${JSON.stringify(s.lock)}\n`);
  } else if (s.held && s.lock.pid !== process.pid) {
    return { ok: false, message: `lock held by ${s.lock.owner} (${s.lock.card}) for ${s.ageMin.toFixed(0)} min${s.stale ? ", STALE: check nothing is running, then clear-stale" : ""}` };
  }
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify({ owner, card, since: new Date().toISOString(), pid: process.pid }));
  return { ok: true, message: "lock taken" };
}

/** Removes the lock only if this process holds it, or the caller names the card that holds it (CLI). */
export function release(card) {
  const s = status();
  if (!s.held) return;
  if (s.lock.pid === process.pid || (card && s.lock.card === card)) rmSync(FILE);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, owner = "unknown", card = "-"] = process.argv.slice(2);
  if (cmd === "take") {
    const r = take(owner, card);
    console.log(r.message);
    process.exit(r.ok ? 0 : 1);
  } else if (cmd === "release") {
    // From the CLI the pid differs from the taker's, so the card must match: `release <owner> <card>`.
    const before = status();
    release(card);
    const after = status();
    console.log(before.held && after.held ? `not released: held by ${before.lock.owner} (${before.lock.card}), not ${card}` : "lock released");
    if (before.held && after.held) process.exit(1);
  } else if (cmd === "clear-stale") {
    const s = status();
    if (!s.held) console.log("no lock");
    else if (!s.stale) { console.log(`lock is ${s.ageMin.toFixed(0)} min old, not stale; not cleared`); process.exit(1); }
    else {
      rmSync(FILE);
      mkdirSync(DIR, { recursive: true });
      appendFileSync(join(DIR, "cleared.log"), `${new Date().toISOString()} cleared stale lock ${JSON.stringify(s.lock)}\n`);
      console.log(`stale lock cleared and logged in ${join(DIR, "cleared.log")}`);
    }
  } else {
    const s = status();
    console.log(s.held ? `held by ${s.lock.owner} (${s.lock.card}) for ${s.ageMin.toFixed(0)} min${s.stale ? ", STALE" : ""}` : "free");
  }
}
