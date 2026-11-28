// The fill payload: what the browser extension (AD-054) and the Windows helper (AD-055) read to fill CrossLink's
// screens by field label. Per form, the entries in order with the value to type. Tax ID numbers are in it only when
// the caller passes includeTins: true; such a payload lives only in memory or in the encrypted transit record.
import { buildSheet } from "./sheet.ts";
import type { EntryOrder } from "./entryOrder.ts";
import type { EntryMode, FormKey, HandoffDocument } from "./types.ts";

export const FILL_PAYLOAD_KIND = "agency-desk/crosslink-fill";
export const FILL_PAYLOAD_VERSION = 1;

export interface FillEntry {
  /** Field path in the document ("box1", "states.0.box16", "fixed.0"). */
  path: string;
  crosslinkLabel: string;
  /** "crosslink": the research gives this label as CrossLink shows it; "form": the printed label (verify on screen). */
  labelFrom: "crosslink" | "form";
  box: string;
  /** What to type ("52340.18", "X"). Null only for a tax ID left out of the payload. */
  value: string | null;
  /** type: fill it. check: CrossLink fills or calculates it; read the screen and compare. */
  mode: EntryMode;
  /** A preparer must have checked this field against the photo. */
  flagged: boolean;
  /** Set when the value is a tax ID that was left out (includeTins was not set). */
  withheld?: "tin";
}

export interface FillForm {
  formType: FormKey;
  crosslinkForm: string | null;
  taxYear: string | null;
  corrected: boolean;
  orderSource: string;
  orderPending: boolean;
  entries: FillEntry[];
}

export interface FillPayload {
  kind: typeof FILL_PAYLOAD_KIND;
  version: typeof FILL_PAYLOAD_VERSION;
  includesTins: boolean;
  forms: FillForm[];
}

export interface FillOptions {
  includeTins?: boolean;
  /** Replacement entry orders by form type (an office capture), checked before use. */
  orders?: Partial<Record<FormKey, EntryOrder>>;
}

/** The fill payload for one or more checked documents. Blank fields are left out (nothing to type). */
export function fillPayload(docs: HandoffDocument | readonly HandoffDocument[], options: FillOptions = {}): FillPayload {
  const list = Array.isArray(docs) ? (docs as readonly HandoffDocument[]) : [docs as HandoffDocument];
  const includeTins = options.includeTins === true;
  const forms = list.map((doc): FillForm => {
    const order = options.orders?.[doc.formType];
    const sheet = buildSheet(doc, { reveal: includeTins, ...(order ? { order } : {}) });
    const entries: FillEntry[] = [];
    for (const r of sheet.rows) {
      if (r.value === "") continue;
      const base = { path: r.path, crosslinkLabel: r.label, labelFrom: r.labelFrom, box: r.box, mode: r.mode, flagged: r.flagged };
      if (r.tin && !includeTins) entries.push({ ...base, value: null, withheld: "tin" });
      else entries.push({ ...base, value: r.typed });
    }
    return {
      formType: sheet.formType, crosslinkForm: sheet.crosslinkForm, taxYear: sheet.taxYear, corrected: sheet.corrected,
      orderSource: sheet.orderSource, orderPending: sheet.orderPending, entries,
    };
  });
  return { kind: FILL_PAYLOAD_KIND, version: FILL_PAYLOAD_VERSION, includesTins: includeTins, forms };
}
