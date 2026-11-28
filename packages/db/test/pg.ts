// Test databases on the local PostgreSQL 16 that scripts/pg-test.mjs runs (AD-024). Each call makes its own database,
// applies the same files in the same order as pg-test.mjs (supabase/tests/_setup/*.sql, then supabase/migrations/*.sql),
// seeds the shared fixtures (tests.seed(): offices a and b, one user per staff role, a stranger) and clears the
// fixture work list so tests start from an empty one. Used by packages/db/test and tests/e2e/api.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

// The repo root: the nearest folder up from the working directory with pnpm-workspace.yaml. (Not import.meta: the
// Playwright specs that import this file load it as CommonJS.)
const findRoot = (dir: string): string =>
  existsSync(join(dir, "pnpm-workspace.yaml")) || dirname(dir) === dir ? dir : findRoot(dirname(dir));
export const ROOT = findRoot(process.cwd());
const DIR = process.env.PG_TEST_DIR ?? "/var/lib/postgresql/agency-desk-test";
const PORT = process.env.PG_TEST_PORT ?? "54329";

const psql = (db: string, args: string[]) =>
  spawnSync("psql", ["-h", DIR, "-p", PORT, "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-qAt", ...args], { encoding: "utf8" });

/** True when the local test PostgreSQL answers (start it with `node scripts/pg-test.mjs start`). */
export function pgAvailable(): boolean {
  if (!existsSync(join(DIR, `.s.PGSQL.${PORT}`))) return false;
  const r = psql("postgres", ["-c", "select 1"]);
  return r.status === 0 && r.stdout.trim() === "1";
}

const sqlFiles = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => join(dir, f)) : []);

/** The fixtures' stable ids, as tests.id(name) computes them in SQL. */
export function tid(name: string): string {
  const h = createHash("md5").update(`agency-desk-test:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface TestDb { name: string; url: string; drop(): void; psql(sql: string): string }

/** A fresh, migrated and seeded database. `tag` is a short lowercase word naming the suite. */
export function createTestDb(tag: string): TestDb {
  const name = `agency_${tag}_${createHash("sha1").update(ROOT).digest("hex").slice(0, 6)}_${randomBytes(3).toString("hex")}`;
  const admin = (sql: string) => psql("postgres", ["-c", sql]);
  const c = admin(`create database ${name}`);
  if (c.status !== 0) throw new Error(`could not create ${name}: ${c.stderr.trim()}`);
  const drop = () => { admin(`drop database if exists ${name} with (force)`); };
  try {
    for (const f of [...sqlFiles(join(ROOT, "supabase/tests/_setup")), ...sqlFiles(join(ROOT, "supabase/migrations"))]) {
      const r = psql(name, ["-f", f]);
      if (r.status !== 0) throw new Error(`${f.slice(ROOT.length + 1)}: ${r.stderr.split("\n")[0]}`);
    }
    // The fixture work items have ids made by md5 (tests.id), which are not RFC 9562 UUIDs as the WorkItem contract
    // requires; real rows get gen_random_uuid(). Keep the offices, staff and users; start with an empty work list.
    const seed = psql(name, ["-c", `select tests.seed();
      delete from public.upload_links; delete from public.transit_records; delete from public.work_items;`]);
    if (seed.status !== 0) throw new Error(`seed: ${seed.stderr.split("\n")[0]}`);
  } catch (e) {
    drop();
    throw e;
  }
  return {
    name,
    url: `postgres://postgres@localhost/${name}?host=${encodeURIComponent(DIR)}&port=${PORT}`,
    drop,
    psql(sql: string) {
      const r = psql(name, ["-c", sql]);
      if (r.status !== 0) throw new Error(r.stderr.split("\n")[0]);
      return r.stdout.trim();
    },
  };
}
