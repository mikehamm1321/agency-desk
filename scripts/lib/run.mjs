// Shared helpers for the repo scripts: run a command with its full output in .logs/, and print only a compact summary.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const LOGS = join(ROOT, ".logs");

// Lines worth showing from a failed run: file:line errors, failed test names, and error headers.
const INTERESTING = /(\S+\.(?:[cm]?[jt]sx?|sql|html|json)[:(]\d+|error|Error|FAIL|✗|×|failed|expected|Expected|Received|No files matching|went wrong|warning)/;

export function run(name, cmd, args, opts = {}) {
  mkdirSync(LOGS, { recursive: true });
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: opts.cwd ?? ROOT, encoding: "utf8", env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", ...opts.env }, maxBuffer: 64 * 1024 * 1024, shell: false });
  // eslint-disable-next-line no-control-regex -- strips ANSI color codes from tool output
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? `\n${r.error.message}` : ""}`.replace(/\u001b\[[0-9;]*m/g, "");
  const log = join(LOGS, `${name}.log`);
  writeFileSync(log, `$ ${cmd} ${args.join(" ")}\n${out}`);
  const code = r.status ?? 1;
  return { name, code, ok: code === 0, secs: ((Date.now() - t0) / 1000).toFixed(1), out, log: log.slice(ROOT.length + 1) };
}

export function errorLines(out, max = 5) {
  const seen = new Set();
  const lines = [];
  for (const raw of out.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim() || !INTERESTING.test(line) || seen.has(line)) continue;
    seen.add(line);
    lines.push(`    ${line.trim().slice(0, 160)}`);
    if (lines.length >= max) break;
  }
  return lines;
}

export function summary(results, extra = []) {
  const failed = results.filter((r) => !r.ok && !r.skipped);
  const lines = [failed.length ? `FAIL ${failed.length} of ${results.length} steps` : `PASS ${results.length} steps`];
  for (const r of results) {
    const state = r.skipped ? "SKIP" : r.ok ? "ok  " : "FAIL";
    lines.push(`  ${state} ${r.name.padEnd(12)} ${r.skipped ? r.skipped : `${r.secs}s${r.note ? `  ${r.note}` : ""}`}`);
    if (!r.ok && !r.skipped) lines.push(...errorLines(r.out), `    full log: ${r.log}`);
  }
  return [...lines, ...extra].slice(0, 20).join("\n");
}
