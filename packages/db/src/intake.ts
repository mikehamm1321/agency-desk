// The quote intake's data calls (AD-031), on the service path (asService: service_role, one transaction, a
// system.<job> activity row). A request becomes one quote_request work item (label = the person's name, topic = the
// insurance line in plain English) with a reference to the request id; the contact and answers live only in a sealed
// transit record (purpose quote_request, 3 days) until the office mailbox has them, then that record is deleted.
// Nothing here logs.
import {
  CarrierEstimate, QuoteIntake, TRANSIT_MAX_DAYS, type QuoteIntake as QuoteIntakeT, type QuoteLine,
} from "@agency/core";
import { z } from "zod";
import { db } from "./client.ts";
import { deskErrorFrom } from "./errors.ts";
import { deleteTransit, putTransit, transitKey } from "./transit.ts";
import { asService, asStaff } from "./tx.ts";
import type { StaffClaims } from "./auth.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The work item's next step when the request is taken, and when the office mailbox did not get it. */
export const NEXT_STEP_CALL_BACK = "Call back";
export const NEXT_STEP_NOT_DELIVERED = "Not delivered, call back from the desk";

/** The work item's topic for each insurance line: plain English words, the same on every desk (AD-034). */
export const LINE_TOPIC: Record<QuoteLine, string> = {
  auto: "Auto", home: "Home", renters: "Renters", life: "Life", gl: "General liability", wc: "Workers comp",
  cauto: "Commercial auto", event: "Special event",
};

/**
 * The same test as app.no_tax_id in supabase/migrations/0001: true when text holds something shaped like an SSN or
 * an EIN (9 digits on their own, 3-2-4 or 2-7 digit groups). Reference columns refuse such text.
 */
export function looksLikeTaxId(text: string): boolean {
  // Mirrors app.no_tax_id (migration 0009): a value that is exactly a UUID is never a tax ID.
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return false;
  return /(^|[^0-9])[0-9]{3}[^0-9]?[0-9]{2}[^0-9]?[0-9]{4}([^0-9]|$)/.test(text)
    || /(^|[^0-9])[0-9]{2}[^0-9][0-9]{7}([^0-9]|$)/.test(text);
}

/**
 * An id as work_refs.external_id stores it. About 4 in 100 random UUIDs contain digit runs that app.no_tax_id
 * refuses (for example "...-12-3456789a..."); those are stored with their digits spelled as letters (0 -> g ... 9 -> p),
 * which is reversible and never looks like a tax ID. Every other id is stored as it is. Deterministic, so a lookup
 * computes the same form.
 */
export function refExternalId(id: string): string {
  return looksLikeTaxId(id) ? id.replace(/[0-9]/g, (d) => String.fromCharCode(103 + Number(d))) : id;
}

/** The office the public intake posts to, as server code needs it. Never sent to a browser. */
export interface IntakeOffice {
  id: string;
  slug: string;
  name: string;
  /** The agency's own https origins allowed to post requests (settings.websites), as URL origins. */
  websites: string[];
  /** The office mailbox that receives requests (settings.intake_email), or null when not set. */
  intakeEmail: string | null;
}

const OriginList = z.array(z.string().max(300)).max(20);
const Mailbox = z.email().max(254);

/** settings.websites as https origins; anything unparseable or not https is dropped. */
function websitesOf(settings: unknown): string[] {
  const raw = settings && typeof settings === "object" ? (settings as Record<string, unknown>).websites : undefined;
  const list = OriginList.safeParse(raw);
  if (!list.success) return [];
  const out = new Set<string>();
  for (const w of list.data) {
    try {
      const u = new URL(w);
      if (u.protocol === "https:" && !u.username && !u.password) out.add(u.origin);
    } catch { /* not a URL */ }
  }
  return [...out];
}

function intakeEmailOf(settings: unknown): string | null {
  const raw = settings && typeof settings === "object" ? (settings as Record<string, unknown>).intake_email : undefined;
  const r = Mailbox.safeParse(raw);
  return r.success ? r.data : null;
}

/**
 * The office with this slug, read as service_role (offices are not public). Read only: no activity row, since a
 * public lookup of an unknown slug has no office to log against.
 */
export async function findIntakeOffice(slug: string): Promise<IntakeOffice | null> {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(slug)) return null;
  const rows = await db().begin(async (sql) => {
    await sql`set local role service_role`;
    return sql<{ id: string; slug: string; name: string; settings: unknown }[]>`
      select id, slug, name, settings from public.offices where slug = ${slug}`;
  });
  const r = (rows as { id: string; slug: string; name: string; settings: unknown }[])[0];
  if (!r) return null;
  return { id: r.id, slug: r.slug, name: r.name, websites: websitesOf(r.settings), intakeEmail: intakeEmailOf(r.settings) };
}

/** True when the signed-in staff member (verified claims, two-step) is active staff of this office. */
export async function staffOfOffice(claims: StaffClaims, officeId: string): Promise<boolean> {
  if (!UUID.test(officeId)) return false;
  return asStaff(claims, async (sql) => {
    const [r] = await sql<{ ok: boolean }[]>`select app.is_member(${officeId}::uuid) as ok`;
    return r?.ok === true;
  });
}

/** What acceptQuoteRequest did. `created` is false for a repeat of a request id this office already has. */
export interface QuoteAccepted {
  requestId: string;
  workItemId: string;
  /** The sealed copy waiting for delivery, or null (a repeat whose copy was already delivered or has expired). */
  transitId: string | null;
  created: boolean;
}

/** What the transit record holds: the request as the server checked it, with the server's own estimates. */
export interface QuoteTransitPayload {
  v: 1;
  requestId: string;
  office: string;
  receivedAt: string;
  source: "website" | "phone";
  language: "en" | "es";
  contact: QuoteIntakeT["contact"];
  answers: QuoteIntakeT["answers"];
  chosenCarrier: string | null;
  notes: string | null;
  estimates: z.infer<typeof CarrierEstimate>[];
}

const Estimates = z.array(CarrierEstimate).min(1).max(20);

/** Database errors the caller caused as DeskErrors (400 invalid_input); anything else unchanged. */
async function mapped<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    throw deskErrorFrom(e) ?? e;
  }
}

/**
 * Takes a checked request for an office: in one service transaction, the quote_request work item, its reference
 * (agency_desk / quote_request / the request id) and the sealed transit copy, expiring in 3 days. Idempotent by
 * request id: a repeat (also a concurrent one: the transaction holds a lock on office and request id) creates
 * nothing and returns the first result.
 */
export async function acceptQuoteRequest(
  officeId: string, intake: QuoteIntakeT, estimates: z.infer<typeof CarrierEstimate>[],
  opts: { key?: Uint8Array; officeSlug?: string } = {},
): Promise<QuoteAccepted> {
  const q = QuoteIntake.parse(intake);
  const est = Estimates.parse(estimates);
  const key = opts.key ?? transitKey();
  const ref = refExternalId(q.requestId.toLowerCase());
  return mapped(asService({ job: "intake.quote", officeId }, async (sql) => {
    await sql`select pg_advisory_xact_lock(hashtextextended(${`quote_request:${officeId}:${ref}`}, 0))`;
    const [known] = await sql<{ work_item_id: string }[]>`
      select work_item_id from public.work_refs
       where office_id = ${officeId} and system = 'agency_desk' and kind = 'quote_request' and external_id = ${ref}
       order by created_at limit 1`;
    if (known) {
      const [t] = await sql<{ id: string }[]>`
        select id from public.transit_records
         where office_id = ${officeId} and work_item_id = ${known.work_item_id} and purpose = 'quote_request'
           and expires_at > now()
         order by created_at limit 1`;
      return { requestId: q.requestId, workItemId: known.work_item_id, transitId: t?.id ?? null, created: false };
    }
    const [item] = await sql<{ id: string }[]>`
      insert into public.work_items (office_id, type, label, language, next_step, topic)
      values (${officeId}, 'quote_request', ${q.contact.name}, ${q.language}, ${NEXT_STEP_CALL_BACK},
              ${LINE_TOPIC[q.answers.line]})
      returning id`;
    const workItemId = item!.id;
    await sql`insert into public.work_refs (office_id, work_item_id, system, kind, external_id)
              values (${officeId}, ${workItemId}, 'agency_desk', 'quote_request', ${ref})`;
    await sql`insert into public.activity (office_id, action, work_item_id, subject_table, subject_id)
              values (${officeId}, 'work.created', ${workItemId}, 'work_items', ${workItemId})`;
    const payload: QuoteTransitPayload = {
      v: 1, requestId: q.requestId, office: opts.officeSlug ?? q.office, receivedAt: new Date().toISOString(),
      source: q.source, language: q.language, contact: q.contact, answers: q.answers,
      chosenCarrier: q.chosenCarrier, notes: q.notes ?? null, estimates: est,
    };
    const t = await putTransit(sql, {
      officeId, purpose: "quote_request", workItemId, payload, key, days: TRANSIT_MAX_DAYS.quote_request,
    });
    return { requestId: q.requestId, workItemId, transitId: t.id, created: true };
  }));
}

/**
 * The office mailbox has the request: records the provider's message id on the work item (email / intake_delivery)
 * and deletes the transit copy (handed off). Returns false when the copy was already gone; the reference is still
 * added when its work item can be found.
 */
export async function markDelivered(officeId: string, transitId: string, messageId: string): Promise<boolean> {
  if (!UUID.test(transitId)) return false;
  const ref = refExternalId(String(messageId).slice(0, 200));
  if (!ref) return false;
  return mapped(asService({ job: "intake.delivered", officeId }, async (sql) => {
    const [t] = await sql<{ work_item_id: string | null }[]>`
      select work_item_id from public.transit_records
       where id = ${transitId} and office_id = ${officeId} and purpose = 'quote_request'
       for update`;
    if (!t) return false;
    if (t.work_item_id) {
      await sql`insert into public.work_refs (office_id, work_item_id, system, kind, external_id)
                values (${officeId}, ${t.work_item_id}, 'email', 'intake_delivery', ${ref})
                on conflict (work_item_id, system, kind, external_id) do nothing`;
      await sql`insert into public.activity (office_id, action, work_item_id, ref_system, ref_external_id)
                values (${officeId}, 'intake.delivered', ${t.work_item_id}, 'email', ${ref})`;
    }
    return deleteTransit(sql, { officeId, id: transitId, purpose: "quote_request", reason: "handed_off" });
  }));
}

/**
 * The office mailbox did not get the request: the work item says so. The transit copy stays until it expires, so
 * staff can open it from the desk and call back.
 */
export async function markNotDelivered(officeId: string, workItemId: string): Promise<void> {
  if (!UUID.test(workItemId)) return;
  await mapped(asService({ job: "intake.not_delivered", officeId }, async (sql) => {
    const done = await sql`update public.work_items set next_step = ${NEXT_STEP_NOT_DELIVERED}
                            where id = ${workItemId} and office_id = ${officeId} and type = 'quote_request'`;
    if (done.count > 0) {
      await sql`insert into public.activity (office_id, action, work_item_id, subject_table, subject_id)
                values (${officeId}, 'intake.not_delivered', ${workItemId}, 'work_items', ${workItemId})`;
    }
  }));
}
