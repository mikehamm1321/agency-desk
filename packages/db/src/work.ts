// The work list (AD-024): what the desk reads and changes, always as the signed-in staff member (asStaff), so the
// RLS policies in supabase/migrations/0003_work_list.sql decide which office's rows a call can see or touch.
// Nothing here checks offices or roles itself. Every result is parsed with the contract before it is returned.
import {
  ChecklistAdd, ExternalSystem, WorkCreate, WorkItem, WorkPatch, WorkType,
  type WorkRef,
} from "@agency/core";
import type { StaffClaims } from "./auth.ts";
import type { Fragment } from "postgres";
import type { TxSql } from "./client.ts";
import { DeskError, deskErrorFrom } from "./errors.ts";
import { asStaff } from "./tx.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** asStaff, with database errors the caller caused turned into DeskErrors. */
async function staff<T>(claims: StaffClaims, fn: (sql: TxSql) => Promise<T>): Promise<T> {
  try {
    return await asStaff(claims, fn);
  } catch (e) {
    throw deskErrorFrom(e) ?? e;
  }
}

function parse<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new DeskError("invalid_input");
  return r.data;
}

const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

interface ItemRow {
  id: string; type: string; status: string; label: string; language: string; due_on: string | null;
  assignee: string | null; next_step: string | null; topic: string | null; amount_due_cents: string | null; created_at: Date; closed_at: Date | null;
}
interface RefRow { work_item_id: string; system: string; kind: string; external_id: string; url: string | null }
interface CheckRow { id: string; work_item_id: string; expected: string; from_name: string | null; status: string; updated_at: Date }

/** Work items matching `where` (a fragment), with their refs and checklists, in due-date order. */
async function load(sql: TxSql, where: Fragment): Promise<WorkItem[]> {
  const rows = await sql<ItemRow[]>`
    select w.id, w.type, w.status, w.label, w.language, w.due_on::text as due_on, s.name as assignee, w.next_step, w.topic,
           w.amount_due_cents::text as amount_due_cents, w.created_at, w.closed_at
      from public.work_items w
      left join public.staff s on s.office_id = w.office_id and s.id = w.assignee_id
     where ${where}
     order by w.due_on asc nulls last, w.created_at, w.id`;
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [refs, checks] = await Promise.all([
    sql<RefRow[]>`select work_item_id, system, kind, external_id, url from public.work_refs
                   where work_item_id = any(${ids}::uuid[]) order by created_at, id`,
    sql<CheckRow[]>`select id, work_item_id, expected, from_name, status, updated_at from public.checklist_items
                     where work_item_id = any(${ids}::uuid[]) order by created_at, id`,
  ]);
  return rows.map((r) => WorkItem.parse({
    id: r.id,
    type: r.type,
    status: r.status,
    label: r.label,
    language: r.language,
    dueOn: r.due_on,
    assignee: r.assignee,
    nextStep: r.next_step,
    topic: r.topic,
    refs: refs.filter((x) => x.work_item_id === r.id).map((x) => ({
      system: x.system, kind: x.kind, externalId: x.external_id, ...(x.url ? { url: x.url } : {}),
    })),
    checklist: checks.filter((x) => x.work_item_id === r.id).map((x) => ({
      id: x.id, expected: x.expected, from: x.from_name, status: x.status, updatedAt: iso(x.updated_at),
    })),
    amountDueCents: r.amount_due_cents == null ? null : Number(r.amount_due_cents),
    createdAt: iso(r.created_at),
    closedAt: iso(r.closed_at),
  }));
}

async function loadOne(sql: TxSql, id: string): Promise<WorkItem> {
  const [item] = await load(sql, sql`w.id = ${id}`);
  if (!item) throw new DeskError("not_found");
  return item;
}

/** The one office the caller is active staff of (after two-step sign-in), as RLS shows it. */
async function myOffice(sql: TxSql): Promise<string> {
  const rows = await sql<{ office_id: string }[]>`
    select office_id from public.staff where user_id = auth.uid() and active`;
  if (rows.length === 0) throw new DeskError("not_staff");
  if (rows.length > 1) throw new DeskError("office_ambiguous");
  return rows[0]!.office_id;
}

/** An assignee given as a staff member's name or id: one active staff member of the item's office, or invalid. */
async function resolveAssignee(sql: TxSql, officeId: string, assignee: string | null): Promise<string | null> {
  if (assignee === null) return null;
  const rows = await sql<{ id: string }[]>`
    select id from public.staff
     where office_id = ${officeId} and active and (name = ${assignee} or id::text = ${assignee.toLowerCase()})`;
  if (rows.length !== 1) throw new DeskError("invalid_input");
  return rows[0]!.id;
}

const refRow = (officeId: string, workItemId: string, r: WorkRef) => ({
  office_id: officeId, work_item_id: workItemId, system: r.system, kind: r.kind, external_id: r.externalId, url: r.url ?? null,
});

async function log(sql: TxSql, officeId: string, action: string, workItemId: string, table: string, subjectId: string) {
  await sql`insert into public.activity (office_id, action, work_item_id, subject_table, subject_id)
            values (${officeId}, ${action}, ${workItemId}, ${table}, ${subjectId})`;
}

/** The work list the caller may see, optionally of one type. */
export async function listWork(claims: StaffClaims, opts: { type?: string | null } = {}): Promise<WorkItem[]> {
  const type = opts.type == null ? null : parse(WorkType, opts.type);
  return staff(claims, (sql) => load(sql, type ? sql`w.type = ${type}` : sql`true`));
}

/** One work item, or DeskError("not_found") when it does not exist or belongs to an office the caller is not in. */
export async function getWork(claims: StaffClaims, id: string): Promise<WorkItem> {
  if (!UUID.test(id)) throw new DeskError("not_found");
  return staff(claims, (sql) => loadOne(sql, id));
}

/** A topic as stored: trimmed, and null when there is none (the database refuses empty or padded text). */
const topicOf = (topic: string | null | undefined): string | null => topic?.trim() || null;

/** Creates a work item (with its refs and checklist) in the caller's office. */
export async function createWork(claims: StaffClaims, input: unknown): Promise<WorkItem> {
  const w = parse(WorkCreate, input);
  return staff(claims, async (sql) => {
    const officeId = await myOffice(sql);
    const [row] = await sql<{ id: string }[]>`
      insert into public.work_items (office_id, type, label, language, due_on, next_step, topic)
      values (${officeId}, ${w.type}, ${w.label}, ${w.language}, ${w.dueOn}, ${w.nextStep}, ${topicOf(w.topic)})
      returning id`;
    const id = row!.id;
    if (w.refs.length) {
      await sql`insert into public.work_refs ${sql(w.refs.map((r) => refRow(officeId, id, r)),
        "office_id", "work_item_id", "system", "kind", "external_id", "url")}`;
    }
    if (w.checklist.length) {
      await sql`insert into public.checklist_items ${sql(w.checklist.map((c) => ({
        office_id: officeId, work_item_id: id, expected: c.expected, from_name: c.from, status: c.status,
      })), "office_id", "work_item_id", "expected", "from_name", "status")}`;
    }
    await log(sql, officeId, "work.created", id, "work_items", id);
    return loadOne(sql, id);
  });
}

/**
 * Applies a WorkPatch: work-list fields, checklist status changes (updatedAt stamped by the database when a status
 * really changes), new refs appended. closedAt follows status (set on done or closed, cleared on reopen) by the
 * database trigger. amountDueCents is refused unless the item is an agency bill.
 */
export async function patchWork(claims: StaffClaims, id: string, input: unknown): Promise<WorkItem> {
  if (!UUID.test(id)) throw new DeskError("not_found");
  const p = parse(WorkPatch, input);
  return staff(claims, async (sql) => {
    const [item] = await sql<{ office_id: string; type: string }[]>`
      select office_id, type from public.work_items where id = ${id} for update`;
    if (!item) throw new DeskError("not_found");
    if (p.amountDueCents !== undefined && item.type !== "agency_bill") throw new DeskError("invalid_input");

    const set: Record<string, unknown> = {};
    if (p.status !== undefined) set.status = p.status;
    if (p.dueOn !== undefined) set.due_on = p.dueOn;
    if (p.nextStep !== undefined) set.next_step = p.nextStep;
    if (p.amountDueCents !== undefined) set.amount_due_cents = p.amountDueCents;
    if (p.assignee !== undefined) set.assignee_id = await resolveAssignee(sql, item.office_id, p.assignee);
    const keys = Object.keys(set);
    if (keys.length) await sql`update public.work_items set ${sql(set, keys)} where id = ${id}`;

    if (p.checklist) {
      const ids = p.checklist.map((c) => c.id.toLowerCase());
      if (new Set(ids).size !== ids.length) throw new DeskError("invalid_input");
      const have = await sql<{ id: string }[]>`select id from public.checklist_items where work_item_id = ${id}`;
      const known = new Set(have.map((r) => r.id));
      if (ids.some((x) => !known.has(x))) throw new DeskError("invalid_input");
      for (const c of p.checklist) {
        await sql`update public.checklist_items set status = ${c.status}
                   where id = ${c.id} and work_item_id = ${id} and status <> ${c.status}`;
      }
    }

    if (p.addRefs) {
      for (const r of p.addRefs) {
        const v = refRow(item.office_id, id, r);
        await sql`insert into public.work_refs ${sql(v, "office_id", "work_item_id", "system", "kind", "external_id", "url")}
                  on conflict (work_item_id, system, kind, external_id) do nothing`;
      }
    }
    await log(sql, item.office_id, "work.updated", id, "work_items", id);
    return loadOne(sql, id);
  });
}

/** Adds one checklist item to a work item the caller can see. */
export async function addChecklistItem(claims: StaffClaims, id: string, input: unknown): Promise<WorkItem> {
  if (!UUID.test(id)) throw new DeskError("not_found");
  const c = parse(ChecklistAdd, input);
  return staff(claims, async (sql) => {
    const [item] = await sql<{ office_id: string }[]>`select office_id from public.work_items where id = ${id}`;
    if (!item) throw new DeskError("not_found");
    const [row] = await sql<{ id: string }[]>`
      insert into public.checklist_items (office_id, work_item_id, expected, from_name, status)
      values (${item.office_id}, ${id}, ${c.expected}, ${c.from}, ${c.status})
      returning id`;
    await log(sql, item.office_id, "work.checklist_added", id, "checklist_items", row!.id);
    return loadOne(sql, id);
  });
}

/** A reference to read details for: a work item's ref or a desk-level list. `kind` is required. */
export interface DetailsRef { system: string; kind: string; externalId: string }

/** What a details read may fetch: the exact reference row RLS showed the caller, and its office. */
export interface DetailsTarget { officeId: string; system: string; kind: string; externalId: string }

/** Desk-level lists (payment history, renewals inbox, decline log) are for these roles only. */
const DESK_LIST_ROLES = ["owner", "agent"];

/**
 * What the caller may read details for, decided in the database as the caller:
 *  - a work item's reference: the work_refs row with exactly this system, kind and id on work the caller's office can
 *    see (RLS); a ref of another kind with the same id does not count;
 *  - a desk-level list (`deskList`): the caller's own office, and only when app.has_role says owner or agent.
 * Null when the caller may not read it.
 */
export async function officeForDetails(claims: StaffClaims, ref: DetailsRef, deskList: boolean): Promise<DetailsTarget | null> {
  const system = ExternalSystem.safeParse(ref.system);
  if (!system.success || typeof ref.kind !== "string" || !/^[a-z_]{1,40}$/.test(ref.kind)
    || typeof ref.externalId !== "string" || !ref.externalId || ref.externalId.length > 200) return null;
  return staff(claims, async (sql) => {
    if (deskList) {
      let officeId: string;
      try {
        officeId = await myOffice(sql);
      } catch (e) {
        if (e instanceof DeskError && e.code === "not_staff") return null;
        throw e;
      }
      const [r] = await sql<{ ok: boolean }[]>`select app.has_role(${officeId}::uuid, ${DESK_LIST_ROLES}::text[]) as ok`;
      return r?.ok ? { officeId, system: system.data, kind: ref.kind, externalId: ref.externalId } : null;
    }
    const rows = await sql<{ office_id: string; system: string; kind: string; external_id: string }[]>`
      select distinct office_id, system, kind, external_id from public.work_refs
       where system = ${system.data} and kind = ${ref.kind} and external_id = ${ref.externalId}`;
    if (rows.length > 1) throw new DeskError("office_ambiguous");
    const row = rows[0];
    return row ? { officeId: row.office_id, system: row.system, kind: row.kind, externalId: row.external_id } : null;
  });
}
