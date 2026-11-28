// The one Postgres pool (AD-024). Server only: it reads DATABASE_URL from the server's environment and must never be
// bundled into a browser page (packages/db/test/client-import.test.ts fails if client code imports @agency/db).
//
// Every staff request runs inside asStaff (./tx.ts), which drops to the `authenticated` role and sets the verified
// token's claims, so the row-level security policies in supabase/migrations decide what the query can see and change.
import postgres from "postgres";

export type Sql = postgres.Sql;
/** The scoped connection handed to asStaff / asService callbacks: one transaction, tagged templates only. */
export type TxSql = postgres.TransactionSql;

if (typeof window !== "undefined") {
  throw new Error("@agency/db is server-only and cannot run in a browser");
}

let pool: Sql | null = null;

/**
 * Opens the pool. `url` defaults to DATABASE_URL. Prepared statements are off so the pool also works through a
 * transaction-mode pooler (Supabase's port 6543); parameters are still sent separately from the SQL text.
 */
export function connect(url: string | undefined = process.env.DATABASE_URL): Sql {
  if (pool) return pool;
  if (!url) throw new DbNotConfigured();
  pool = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
    query_timeout: 15,
    onnotice: () => {},
    connection: { application_name: "agency-desk" },
  });
  return pool;
}

/** The pool, opened on first use from DATABASE_URL. */
export function db(): Sql {
  return pool ?? connect();
}

/** Closes the pool (tests and shutdown). */
export async function disconnect(): Promise<void> {
  const p = pool;
  pool = null;
  if (p) await p.end({ timeout: 5 });
}

/** DATABASE_URL is not set: the server cannot reach its database. */
export class DbNotConfigured extends Error {
  constructor() {
    super("DATABASE_URL is not set");
    this.name = "DbNotConfigured";
  }
}
