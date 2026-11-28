#!/usr/bin/env node
// Golden outputs of the legacy desk helpers (AD-010): runs each split desk page's own copy of the shared helpers in a
// vm over a grid of inputs and writes tests/golden/desk.golden.json, listing any helper whose copies differ.
//   node scripts/golden-desk.mjs          write the JSON and print the per-helper table
//   node scripts/golden-desk.mjs --check  rebuild in memory; exit 1 if the file on disk differs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDeskGolden, serialize, DESK_GOLDEN } from "../tests/golden/build.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = join(ROOT, DESK_GOLDEN);
const check = process.argv.includes("--check");

const golden = buildDeskGolden();
const text = serialize(golden, "cases");
const pad = (s, n) => String(s).padEnd(n);
const short = { renewals: "R", service: "S", bills: "B" };
console.log(`${pad("helper", 21)}${pad("cases", 7)}${pad("pages", 7)}copies`);
for (const [name, h] of Object.entries(golden.helpers)) {
  const same = h.sameSource && !h.outputsDiffer ? "same" : `DIFFER (source ${h.sameSource ? "same" : "differs"}, ${h.outputsDiffer} outputs)`;
  console.log(`${pad(name, 21)}${pad(h.cases, 7)}${pad(h.pages.map((p) => short[p]).join(""), 7)}${h.pages.length > 1 ? same : "one page"}`);
}
console.log(`total ${golden.count} cases; ${golden.differences.length} differences between page copies`);

if (check) {
  const same = existsSync(file) && readFileSync(file, "utf8") === text;
  console.log(same ? `PASS ${DESK_GOLDEN} is up to date` : `FAIL ${DESK_GOLDEN} differs from a fresh run (run node scripts/golden-desk.mjs)`);
  process.exit(same ? 0 : 1);
}
writeFileSync(file, text);
console.log(`wrote ${DESK_GOLDEN} (${(text.length / 1024).toFixed(0)} KB)`);
