#!/usr/bin/env node
// Makes sure the official IRS PDFs the form fixtures are built from are in .cache/irs and match the manifest,
// downloading only what is missing. Run by scripts/check.mjs before the unit tests, so no test touches the network.
import { readManifest, templateBytes } from "../tools/formgen/src/irs/templates.ts";

let fetched = 0;
for (const entry of readManifest()) {
  try {
    templateBytes(entry.file);
    fetched++;
  } catch (e) {
    console.log(`FAIL irs-cache: ${entry.file}.pdf: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
console.log(`PASS irs-cache: ${fetched} official PDFs present and matching the manifest`);
