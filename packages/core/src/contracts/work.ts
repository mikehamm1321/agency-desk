import { z } from "zod";
import { Language, Uuid } from "./common.ts";

// The facilitator principle (docs/PLAN.md): Agency Desk keeps a work list that points at records in the office's own
// systems. These shapes are all it keeps; details are read live through connectors and never stored.

export const ExternalSystem = z.enum(["qqcatalyst", "btis", "carrier", "email", "crosslink", "agency_desk"]);
export type ExternalSystem = z.infer<typeof ExternalSystem>;

export const WorkType = z.enum([
  "renewal",        // a policy renewal, tracked from the renewal offer or QQCatalyst
  "loss_runs",      // loss runs requested from or received from a carrier
  "application",    // a submission to BTIS or a carrier, through quote and bind
  "quote_request",  // a website or phone quote request (new business)
  "service",        // certificate, notice, policy change
  "agency_bill",    // an agency-bill invoice to check and pay
  "tax_season",     // a tax client's season: the paperwork checklist
]);
export type WorkType = z.infer<typeof WorkType>;

export const WorkStatus = z.enum(["open", "waiting_on_client", "waiting_on_carrier", "ready", "done", "closed"]);

/** A pointer to the real record. `externalId` is the other system's ID (QQCatalyst policy ID, BTIS submission no., email message ID). */
export const WorkRef = z.object({
  system: ExternalSystem,
  kind: z.string().regex(/^[a-z_]+$/).max(40),
  externalId: z.string().min(1).max(200),
  url: z.url().max(2000).optional(),
}).strict();
export type WorkRef = z.infer<typeof WorkRef>;

export const ChecklistItem = z.object({
  id: Uuid,
  /** What is expected: a form type ("W-2") or document kind ("loss_runs"). Never an amount. */
  expected: z.string().min(1).max(60),
  /** Who issues it: employer, payer or carrier name. */
  from: z.string().max(120).nullable(),
  status: z.enum(["expected", "requested", "received", "checked", "handed_off", "not_needed"]),
  updatedAt: z.string(),
}).strict();
export type ChecklistItem = z.infer<typeof ChecklistItem>;

export const WorkItem = z.object({
  id: Uuid,
  type: WorkType,
  status: WorkStatus,
  /** Short display label, usually the insured's or client's name. The only personal detail on the work list. */
  label: z.string().min(1).max(120),
  language: Language,
  dueOn: z.iso.date().nullable(),
  assignee: z.string().nullable(),
  nextStep: z.string().max(200).nullable(),
  /** A short plain label for what the work is about, for example a quote request's insurance line ("Auto",
   * "Workers comp"). Never personal data; the database refuses tax IDs here (AD-034). */
  topic: z.string().max(40).nullable().optional(),
  refs: z.array(WorkRef).max(20),
  checklist: z.array(ChecklistItem).max(60),
  /** Agency bills only: the agency's own money due, in cents. Never a client's tax or policy amounts. */
  amountDueCents: z.number().int().safe().nullable(),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
}).strict();
export type WorkItem = z.infer<typeof WorkItem>;

/** What may sit in transit (encrypted, with an expiry) and why. Deleted on hand-off or expiry, whichever comes first. */
export const TransitPurpose = z.enum(["tax_document", "quote_request", "email_attachment"]);
export const TRANSIT_MAX_DAYS: Record<z.infer<typeof TransitPurpose>, number> = {
  tax_document: 7,
  quote_request: 3,
  email_attachment: 1,
};

/** A connection to a system that has a login we hold: the mailbox, QQCatalyst, a quoting API (AD-016). BTIS, carriers and
 * CrossLink have no API, so they never get a connection. Tokens are stored encrypted, never returned. */
export const ConnectionSystem = z.enum(["email", "qqcatalyst", "quoting"]);
export const ConnectionStatus = z.enum(["pending", "active", "expired", "revoked", "error"]);

/** Who wrote an activity row: a staff member, the server on its own (scan, purge), or a client through an upload link. */
export const ActorKind = z.enum(["staff", "system", "client"]);

/** A client's personal upload link lives at most one tax season. Offices may set it shorter, never longer. */
export const UPLOAD_LINK_MAX_DAYS = 120;

/** What the desk may change on a work item (AD-022, AD-024). Nothing else is patchable. */
export const WorkPatch = z.object({
  status: WorkStatus.optional(),
  dueOn: z.iso.date().nullable().optional(),
  assignee: z.string().nullable().optional(),
  nextStep: z.string().max(200).nullable().optional(),
  /** Agency bills only (the server refuses it on other types): the agency's own money due. */
  amountDueCents: z.number().int().safe().nonnegative().nullable().optional(),
  checklist: z.array(ChecklistItem.pick({ id: true, status: true }).strict()).min(1).optional(),
  /** New references, for example a payment confirmation number. References are never edited, only added. */
  addRefs: z.array(WorkRef).min(1).max(5).optional(),
}).strict().refine((p) => Object.keys(p).length > 0, "empty patch");
export type WorkPatch = z.infer<typeof WorkPatch>;

/** Creating a work item from the desk (a renewal, a service item). Ids and timestamps come from the server. */
export const WorkCreate = z.object({
  type: WorkType,
  label: z.string().min(1).max(120),
  language: Language,
  dueOn: z.iso.date().nullable(),
  nextStep: z.string().max(200).nullable(),
  /** See WorkItem.topic. */
  topic: z.string().max(40).nullable().optional(),
  refs: z.array(WorkRef).max(20),
  checklist: z.array(ChecklistItem.pick({ expected: true, from: true, status: true }).strict()).max(60),
}).strict();
export type WorkCreate = z.infer<typeof WorkCreate>;

/** Adding one checklist item to an existing work item. */
export const ChecklistAdd = ChecklistItem.pick({ expected: true, from: true, status: true }).strict();
