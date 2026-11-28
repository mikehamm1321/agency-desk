#!/usr/bin/env node
// New task card from docs/tasks/TEMPLATE.md.
//   node scripts/new-card.mjs AD-021 "Form reader"
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib/run.mjs";
import { cardPath } from "./lib/card.mjs";

const [id, ...titleWords] = process.argv.slice(2);
if (!id || !/^AD-\d{3}$/.test(id) || !titleWords.length) { console.log('usage: node scripts/new-card.mjs AD-xxx "Title"'); process.exit(2); }
const path = cardPath(id);
if (existsSync(path)) { console.log(`REFUSE: ${id} already exists`); process.exit(1); }
const template = readFileSync(join(ROOT, "docs/tasks/TEMPLATE.md"), "utf8");
writeFileSync(path, template.replaceAll("AD-xxx", id).replace("<Title>", titleWords.join(" ")).replace("<date>", new Date().toISOString().slice(0, 10)));
console.log(`created docs/tasks/${id}.md`);
