#!/usr/bin/env node
// Local PostgreSQL 16 for RLS tests, no Docker needed (AD-004 found it starts in about 2 seconds in the container).
//   node scripts/pg-test.mjs start | stop | run
// `run` creates a fresh database, applies supabase/tests/_setup/*.sql (the Supabase shim: roles, auth.uid()),
// then supabase/migrations/*.sql in order, then every supabase/tests/*.sql test file. A test fails by raising.
// Prints one line per test file; full output in .logs/rls-*.log.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { ROOT, run } from "./lib/run.mjs";

const BIN = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
const DIR = process.env.PG_TEST_DIR ?? "/var/lib/postgresql/agency-desk-test";
const PORT = process.env.PG_TEST_PORT ?? "54329";
// As root (the build container) use su; as a normal user with sudo (GitHub's runner) use sudo.
const asPg = (cmd) => process.getuid?.() === 0
  ? spawnSync("su", ["postgres", "-c", cmd], { encoding: "utf8" })
  : spawnSync("sudo", ["-u", "postgres", "bash", "-c", cmd], { encoding: "utf8" });

function start() {
  if (!existsSync(join(DIR, "data/PG_VERSION"))) {
    const r = asPg(`mkdir -p ${DIR} && ${BIN}/initdb -D ${DIR}/data -A trust -U postgres`);
    if (r.status !== 0) throw new Error(`initdb failed: ${r.stderr}`);
  }
  const s = asPg(`${BIN}/pg_ctl -D ${DIR}/data status`);
  if (s.status !== 0) {
    const r = asPg(`${BIN}/pg_ctl -D ${DIR}/data -o '-p ${PORT} -k ${DIR}' -l ${DIR}/log -w start`);
    if (r.status !== 0) throw new Error(`pg start failed: ${r.stderr}`);
  }
}

function stop() {
  asPg(`${BIN}/pg_ctl -D ${DIR}/data -m fast stop`);
}

const sqlFiles = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => join(dir, f)) : []);

function psql(name, db, file) {
  return run(name, "psql", ["-h", DIR, "-p", PORT, "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-q", "-f", file]);
}

function runAll() {
  start();
  // One database per worktree, so parallel workers never share a test database.
  const db = `agency_test_${createHash("sha1").update(ROOT).digest("hex").slice(0, 8)}`;
  const admin = (sql) => spawnSync("psql", ["-h", DIR, "-p", PORT, "-U", "postgres", "-d", "postgres", "-qc", sql], { encoding: "utf8" });
  admin(`drop database if exists ${db} with (force)`);
  const c = admin(`create database ${db}`);
  if (c.status !== 0) { console.log(`FAIL rls: could not create test database: ${c.stderr.trim()}`); return false; }
  const setup = [...sqlFiles(join(ROOT, "supabase/tests/_setup")), ...sqlFiles(join(ROOT, "supabase/migrations"))];
  for (const f of setup) {
    const r = psql(`rls-setup-${f.split("/").pop()}`, db, f);
    if (!r.ok) { console.log(`FAIL rls setup ${f.slice(ROOT.length + 1)} (log ${r.log})\n${r.out.split("\n").filter(Boolean).slice(0, 4).join("\n")}`); return false; }
  }
  let ok = true;
  for (const f of sqlFiles(join(ROOT, "supabase/tests"))) {
    const r = psql(`rls-${f.split("/").pop()}`, db, f);
    console.log(`${r.ok ? "ok  " : "FAIL"} ${f.slice(ROOT.length + 1)}${r.ok ? "" : `  ${r.out.split("\n").find((l) => /ERROR/.test(l)) ?? ""} (log ${r.log})`}`);
    ok &&= r.ok;
  }
  return ok;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cmd = process.argv[2];
  if (cmd === "start") { start(); console.log(`postgres on ${DIR} port ${PORT}`); }
  else if (cmd === "stop") { stop(); console.log("stopped"); }
  else if (cmd === "run") process.exit(runAll() ? 0 : 1);
  else { console.log("usage: node scripts/pg-test.mjs start|stop|run"); process.exit(2); }
}
