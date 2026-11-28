// What the Tax documents desk reads and sends. Shapes only, safe for the browser.
import type { ChecklistItem, FieldFlag as FieldFlagSchema, HandoffRoute as HandoffRouteSchema, Language, StaffRole, TaxDocumentView } from "@agency/core/contracts";
import type { z } from "zod";
import type { DocValues, FieldKind, FormKey, Value } from "./fields.ts";

export type FieldFlag = z.infer<typeof FieldFlagSchema>;
export type HandoffRoute = z.infer<typeof HandoffRouteSchema>;

/** Who is asking. Every store call takes one; values and images go to owner and preparer only. */
export interface Actor {
  staffId: string;
  name: string;
  role: StaffRole;
}

export interface ClientRef {
  id: string;
  /** "Last, First": the work list's label for the client. */
  label: string;
  language: Language;
}

/** A row of the Today list. For roles that may not open values, `view.issuer` and `view.tinLast4` are empty. */
export interface TodayRow {
  view: TaxDocumentView;
  client: ClientRef;
  /** Flagged fields not yet confirmed or corrected. */
  openFlags: number;
}

export interface MissingRow {
  client: ClientRef;
  /** Expected this season (from last season's checklist and this one) and not in yet. */
  missing: { expected: string; from: string | null; lastSeason: boolean }[];
  link: { sentAt: string; uses: number } | null;
  /** A link was sent and never opened. */
  linkUnused: boolean;
}

/** Why a field is flagged, for the copy: the flag plus the check that raised it (check_failed and not_parsed). */
export interface Reason {
  flag: FieldFlag;
  check?: string;
}

export interface FieldState {
  path: string;
  kind: FieldKind;
  label: string;
  box: string;
  section: string;
  row?: number;
  /** As printed. Tax IDs are masked to the last four ("***-**-6324") and text that repeats one is masked too. */
  value: Value;
  /** The value is a masked tax ID: the full number comes only from revealTin, one field at a time. */
  masked: boolean;
  /** Every flag on the field now (resolved or not). */
  flags: FieldFlag[];
  /** Reasons still open: the field must be confirmed or corrected before the document can be checked. */
  open: Reason[];
  /** Reasons the preparer already resolved. */
  resolved: Reason[];
  resolution: "confirmed" | "corrected" | null;
}

export interface DocumentDetail {
  view: TaxDocumentView;
  client: ClientRef;
  /** The fields in box order (null while a manual document has no form type yet). */
  fields: FieldState[] | null;
  openCount: number;
  /** Why the reader declined, when status is manual (a code like read2_refusal, never a value). */
  manualReason: string | null;
  /** A short-lived address of the document's file; only for owner and preparer. */
  image: { url: string; mimeType: string; expiresAt: string } | null;
  checklist: ChecklistItem[];
  /** Name of the staff member who checked it (view.checkedBy holds the staff id). */
  checkedByName: string | null;
  /** File name for the return's Document Archive, once checked. */
  archiveName: string | null;
}

/** One change on the check screen: confirm a flagged field as it is, or correct its value. */
export type FieldChange = { path: string; confirm: true } | { path: string; value: Value };

export interface HandoffResult {
  checklistItem: ChecklistItem | null;
  checklist: ChecklistItem[];
  client: ClientRef;
}

/** The hand-off input for @agency/crosslink: full values (server only), the client and who checked it. */
export interface HandoffSource {
  formType: FormKey;
  values: DocValues;
  flags: Record<string, FieldFlag[]>;
  client: ClientRef;
  office: { slug: string; name: string };
  issuer: string | null;
  checkedByName: string;
  checkedAt: string;
}

/**
 * The desk's data layer. The in-memory mock (mock.ts) implements it for now; the lead implements it on Supabase
 * (transit_records, transit_payload, delete_transit, work_items). Every method checks the actor's role itself:
 * values, images, reveals and every change are for owner and preparer only (TaxDeskError "not_allowed").
 */
export interface TaxDeskStore {
  /** Documents in transit, newest first (status only for roles that may not open values). Any staff role. */
  today(actor: Actor): Promise<TodayRow[]>;
  /** Clients still missing documents, compared with last season's checklist; unused upload links. Any staff role. */
  missing(actor: Actor): Promise<MissingRow[]>;
  /** One document's status, without values. Any staff role. Null when it is gone. */
  status(actor: Actor, id: string): Promise<TodayRow | null>;
  /** One document with its values (tax IDs masked) and a short-lived image URL. Owner and preparer. */
  document(actor: Actor, id: string): Promise<DocumentDetail | null>;
  /** The file behind a short-lived image token, if it is still valid for this actor. Owner and preparer. */
  image(actor: Actor, token: string): Promise<{ bytes: Uint8Array; mimeType: string } | null>;
  /** The full value of one tax ID field. Logged (path and who, never the value). Owner and preparer. */
  revealTin(actor: Actor, id: string, path: string): Promise<string | null>;
  /** Manual entry: which form this is, when the reader could not tell. Owner and preparer. */
  chooseFormType(actor: Actor, id: string, formType: FormKey): Promise<DocumentDetail>;
  /** Confirms or corrects fields, then re-runs the code checks. A checked document goes back to its check. */
  saveCorrections(actor: Actor, id: string, changes: FieldChange[]): Promise<DocumentDetail>;
  /** "Checked against the document". Refused while any flag is open (TaxDeskError "unresolved_flags"). */
  markChecked(actor: Actor, id: string): Promise<DocumentDetail>;
  /** The values for the data sheet. Checked documents only. Owner and preparer. */
  handoffSource(actor: Actor, id: string): Promise<HandoffSource>;
  /** Entered in CrossLink: deletes the transit record and its file, and marks the checklist item handed off. */
  handOff(actor: Actor, id: string, route: HandoffRoute): Promise<HandoffResult>;
  /** A client's checklist (work-list fields only). Any staff role. */
  checklist(actor: Actor, clientId: string): Promise<ChecklistItem[]>;
}

export type TaxDeskErrorCode =
  | "not_allowed" | "not_found" | "bad_path" | "bad_value" | "nothing_to_confirm" | "unresolved_flags" | "wrong_status"
  | "form_type_needed" | "bad_request" | "not_configured";

const STATUS: Record<TaxDeskErrorCode, number> = {
  not_allowed: 403, not_found: 404, bad_path: 400, bad_value: 400, nothing_to_confirm: 400, unresolved_flags: 409,
  wrong_status: 409, form_type_needed: 409, bad_request: 400, not_configured: 503,
};

const BRAND = Symbol.for("agency-desk.TaxDeskError");

/** A refusal with a stable code. The message is the code: never a value, a name or a tax ID. */
export class TaxDeskError extends Error {
  readonly code: TaxDeskErrorCode;
  readonly status: number;
  readonly [BRAND] = true;
  constructor(code: TaxDeskErrorCode) {
    super(code);
    this.name = "TaxDeskError";
    this.code = code;
    this.status = STATUS[code];
  }

  /**
   * Whether a thrown value is a TaxDeskError. Not instanceof: the store lives on globalThis and the app's pages and
   * route handlers are separate bundles, each with its own copy of this class.
   */
  static is(e: unknown): e is TaxDeskError {
    return typeof e === "object" && e !== null && (e as Record<symbol, unknown>)[BRAND] === true;
  }
}
