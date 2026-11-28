#!/usr/bin/env node
// Golden outputs of the legacy quote calculator (AD-010): runs legacy/quote/index.html's own code in a vm over a grid
// of valid QuoteAnswers and writes tests/golden/quote.golden.json. Deterministic: no clock, no random.
//   node scripts/golden-quote.mjs          write the JSON and print the coverage table
//   node scripts/golden-quote.mjs --check  rebuild in memory; exit 1 if the file on disk differs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildQuoteGolden, serialize, QUOTE_GOLDEN } from "../tests/golden/build.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = join(ROOT, QUOTE_GOLDEN);
const check = process.argv.includes("--check");

const golden = buildQuoteGolden();
const text = serialize(golden, "cases");
const pad = (s, n) => String(s).padEnd(n);
console.log(`${pad("line", 9)}${pad("cases", 7)}${pad("en/es", 9)}${pad("options", 9)}${pad("min/max", 9)}pairs`);
for (const r of golden.coverage) console.log(`${pad(r.line, 9)}${pad(r.cases, 7)}${pad(`${r.en}/${r.es}`, 9)}${pad(r.options, 9)}${pad(r.ends, 9)}${r.pairs}`);
const gaps = golden.coverage.reduce((n, r) => n + r.missing, 0);
console.log(`total ${golden.count} cases, ${gaps} coverage gaps`);
if (gaps || golden.count < 500) { console.log("FAIL coverage: need 500+ cases and no gaps"); process.exit(1); }

if (check) {
  const same = existsSync(file) && readFileSync(file, "utf8") === text;
  console.log(same ? `PASS ${QUOTE_GOLDEN} is up to date` : `FAIL ${QUOTE_GOLDEN} differs from a fresh run (run node scripts/golden-quote.mjs)`);
  process.exit(same ? 0 : 1);
}
writeFileSync(file, text);
console.log(`wrote ${QUOTE_GOLDEN} (${(text.length / 1024).toFixed(0)} KB)`);
