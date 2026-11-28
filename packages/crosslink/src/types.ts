// Shapes shared by the hand-off: what goes in (a checked document) and what comes out (the data sheet).
import type { FormSpec } from "@agency/core";

export type FormKey = FormSpec["type"];
export type Value = string | boolean | null;
export type Row = Record<string, Value>;

/** Why a sheet row is marked for the preparer: the reader's flags plus what this package found. */
export type RowFlag = "reads_disagree" | "unreadable" | "check_failed" | "not_parsed";

/**
 * One checked form, as the reader returns it (ExtractedDocument.values plus its flags). Values are the text as
 * printed (money too: "52,340.18"). Tax ID numbers may be full here: this object lives only in memory or in the
 * encrypted transit record, and every output masks them unless the caller asks to reveal them.
 */
export interface HandoffDocument {
  formType: FormKey;
  taxYear: string | null;
  corrected: boolean;
  boxes: Record<string, Value>;
  groups: Record<string, Row[]>;
  /** Per field path ("box4", "states.0.box16"): why a preparer must look at it. */
  flags?: Record<string, readonly string[]>;
  /** Paths the reader could see but not read with confidence. */
  unreadable?: readonly string[];
  /** Display name of the issuer; when absent it is the first line of the issuer's name box. */
  issuer?: string | null;
  checkedBy?: string | null;
  /** ISO date or date-time. */
  checkedAt?: string | null;
}

export type EntryMode = "type" | "check";

/** Copy shown to the preparer, in both languages. */
export interface Note {
  en: string;
  es: string;
}

export interface SheetRow {
  /** Field path ("box1", "states.0.box16", "employerName"), or "fixed.<n>" for a value CrossLink asks for that is not on the form. */
  path: string;
  /** Which line of a name and address box this row is, when CrossLink asks for the lines separately. */
  part?: string;
  /** What to look for on the CrossLink screen (or the printed label while the order is pending). */
  label: string;
  /** Box as printed on the form ("1", "12", "b"); "" for unnumbered fields. */
  box: string;
  /** As printed: money "52,340.18", checkbox "X", tax IDs masked to the last four unless revealed. "" when blank. */
  value: string;
  /** The value without separators, the way it is typed: "52340.18", "986191904". "" when blank. */
  typed: string;
  flagged: boolean;
  flags: RowFlag[];
  /** type: the preparer enters it. check: CrossLink fills or calculates it; compare only. */
  mode: EntryMode;
  note?: Note;
  /** The row holds a tax ID number (or text that contains one, like the SSA claim number). */
  tin: boolean;
  /** The label is CrossLink's own wording (from the research) rather than the form's. */
  labelFrom: "crosslink" | "form";
}

export interface Sheet {
  formType: FormKey;
  title: string;
  /** Issuer role from the form ("Employer", "Payer") and its name. */
  issuerRole: string | null;
  issuer: string | null;
  taxYear: string | null;
  corrected: boolean;
  /** The CrossLink form to add ("FRM W-2"), or null while it is not known. */
  crosslinkForm: string | null;
  orderSource: string;
  orderPending: boolean;
  orderNote?: Note;
  /** True only when the caller asked for full tax ID numbers. */
  revealed: boolean;
  checked: { by: string; at: string } | null;
  rows: SheetRow[];
}
