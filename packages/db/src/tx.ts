// The two ways into the database (AD-024).
//   asStaff:   every staff request. One transaction as the `authenticated` role with the verified token's claims in
//              request.jwt.claims, exactly as PostgREST and the RLS tests (tests.act_as) do. The policies decide.
//   asService: named server jobs only (intake, uploads, purge). One transaction as service_role, which bypasses RLS,
//              so every use writes an activity row saying which job ran for which office.
// Both are transaction-local (`set local`, set_config(..., true)): when the transaction ends the pooled connection is
// back to its login role with no claims. SQL is tagged templates only; values never become SQL text.
import { z } from "zod";
import { StaffClaims } from "./auth.ts";
import { db, type TxSql } from "./client.ts";

/** The claims are not a staff session (no user id, not the authenticated role): refuse before touching the database. */
export class NotStaffClaims extends Error {
  constructor() {
    super("not staff claims");
    this.name = "NotStaffClaims";
  }
}

/** A session setting in the database did not come out as the claims asked for: the transaction is aborted. */
export class SessionMismatch extends Error {
  constructor() {
    super("database session does not match the claims");
    this.name = "SessionMismatch";
  }
}

/**
 * Sets this transaction's role and claims and reads them back as the policies will see them. auth.uid() reads
 * request.jwt.claim.sub before request.jwt.claims, and auth.jwt() reads request.jwt.claim first (the old PostgREST
 * settings), so those are blanked for the transaction too: a stale session-level value left on a pooled connection
 * can never stand in for the caller.
 */
async function enter(sql: TxSql, role: "authenticated" | "service_role", claimsJson: string) {
  if (role === "authenticated") await sql`set local role authenticated`;
  else await sql`set local role service_role`;
  await sql`select set_config('request.jwt.claim', '', true), set_config('request.jwt.claim.sub', '', true),
                    set_config('request.jwt.claim.role', '', true), set_config('request.jwt.claims', ${claimsJson}, true)`;
  // Read back in a separate statement, after the settings are in place.
  const [now] = await sql<{ role: string; uid: string | null; aal: string | null; jrole: string | null }[]>`
    select current_user::text as role, auth.uid()::text as uid, auth.jwt() ->> 'aal' as aal, auth.role() as jrole`;
  return now!;
}

/** Runs `fn` in one transaction as the signed-in staff member described by verified claims (see verifyStaffToken). */
export async function asStaff<T>(claims: StaffClaims, fn: (sql: TxSql) => Promise<T>): Promise<T> {
  const parsed = StaffClaims.safeParse(claims);
  if (!parsed.success) throw new NotStaffClaims();
  const c = parsed.data;
  const result = await db().begin(async (sql) => {
    const who = await enter(sql, "authenticated", JSON.stringify(c));
    if (who.role !== "authenticated" || who.uid !== c.sub.toLowerCase() || who.aal !== c.aal || who.jrole !== "authenticated") {
      throw new SessionMismatch();
    }
    return fn(sql);
  });
  return result as T;
}

/** A server job's name, written to the activity log as `system.<job>`. */
const ServiceJob = z.object({
  job: z.string().max(53).regex(/^[a-z][a-z_]*(\.[a-z_]+)*$/),
  officeId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
}).strict();
export type ServiceJob = z.infer<typeof ServiceJob>;

/**
 * Runs `fn` in one transaction as service_role, for a named server job acting for one office. The job's name goes to
 * the activity log in the same transaction, so a job's changes and its log row commit or roll back together.
 * Not for staff requests: nothing in the desk API uses it.
 */
export async function asService<T>(reason: ServiceJob, fn: (sql: TxSql) => Promise<T>): Promise<T> {
  const { job, officeId } = ServiceJob.parse(reason);
  const action = `system.${job}`;
  const result = await db().begin(async (sql) => {
    const who = await enter(sql, "service_role", JSON.stringify({ role: "service_role" }));
    if (who.role !== "service_role" || who.uid !== null || who.aal !== null || who.jrole !== "service_role") {
      throw new SessionMismatch();
    }
    await sql`insert into public.activity (office_id, action) values (${officeId}, ${action})`;
    return fn(sql);
  });
  return result as T;
}
