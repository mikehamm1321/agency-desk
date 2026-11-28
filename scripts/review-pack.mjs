#!/usr/bin/env node
// What the lead reads to review a worker's output, instead of whole files:
// changed files, any file outside the card's owned paths (refuses), diffstat, the verify summary, the done checklist.
//   node scripts/review-pack.mjs AD-021 --cwd <worktree>      (worker changes are uncommitted in its worktree)
//   node scripts/review-pack.mjs AD-021 --branch task/AD-021  (committed on a branch)
import { spawnSync } from "node:child_process";
import { readCard, isOwned } from "./lib/card.mjs";
import { ROOT } from "./lib/run.mjs";

const id = process.argv[2];
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const cwd = arg("--cwd") ?? ROOT;
const branch = arg("--branch");
if (!id) { console.log("usage: node scripts/review-pack.mjs AD-xxx (--cwd <worktree> | --branch <name>)"); process.exit(2); }
const git = (...a) => spawnSync("git", a, { cwd, encoding: "utf8" }).stdout.trim();

const card = readCard(id);
const base = branch ? git("merge-base", "HEAD", branch) : "HEAD";
const files = branch
  ? git("diff", "--name-only", `${base}...${branch}`).split("\n")
  : [...git("diff", "--name-only", "HEAD").split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")];
const changed = [...new Set(files.filter(Boolean))];
// The card itself is always the worker's to update (its Progress section).
const outside = changed.filter((f) => !isOwned(f, [...card.owns, `docs/tasks/${id}.md`]));
const stat = branch ? git("diff", "--shortstat", `${base}...${branch}`) : git("diff", "--shortstat", "HEAD");

console.log(`${id}: ${changed.length} files changed ${stat ? `(${stat})` : ""}`);
if (outside.length) {
  console.log(`REFUSE: ${outside.length} file(s) outside the card's owned paths:`);
  outside.slice(0, 10).forEach((f) => console.log(`  ${f}`));
  process.exit(1);
}
changed.slice(0, 12).forEach((f) => console.log(`  ${f}`));
if (changed.length > 12) console.log(`  ... ${changed.length - 12} more`);
const v = spawnSync("node", ["scripts/verify.mjs", id, "--cwd", cwd], { cwd: ROOT, encoding: "utf8" });
console.log(v.stdout.trim());
console.log("Done when (lead ticks each after reading the diff):");
card.done.forEach((d) => console.log(`  [ ] ${d}`));
process.exit(v.status ?? 1);
