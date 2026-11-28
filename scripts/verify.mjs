#!/usr/bin/env node
// Runs only the commands in a card's "## Verify" block, with a compact summary.
//   node scripts/verify.mjs AD-021 [--cwd <worktree>]
import { readCard } from "./lib/card.mjs";
import { run, summary } from "./lib/run.mjs";

const id = process.argv[2];
if (!id) { console.log("usage: node scripts/verify.mjs AD-xxx [--cwd <dir>]"); process.exit(2); }
const cwdIdx = process.argv.indexOf("--cwd");
const cwd = cwdIdx > 0 ? process.argv[cwdIdx + 1] : undefined;
const card = readCard(id);
if (!card.verify.length) { console.log(`FAIL ${id}: the card has no commands in its ## Verify block`); process.exit(1); }
const results = card.verify.map((line, i) => run(`${id}-verify-${i + 1}`, "bash", ["-lc", line], { cwd }));
results.forEach((r, i) => { r.name = `step ${i + 1}`; r.note = card.verify[i].slice(0, 60); });
console.log(summary(results));
process.exit(results.every((r) => r.ok) ? 0 : 1);
