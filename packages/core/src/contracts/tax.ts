import { z } from "zod";
import { Language, Uuid, OfficeSlug } from "./common.ts";
import { FormType } from "./tax-forms.ts";

export const SeasonStatus = z.enum(["invited", "waiting", "documents_in", "checked", "handed_off"]);
export const DocumentStatus = z.enum([
  "uploaded",      // file stored, not read yet
  "reading",       // reader queue has it
  "needs_check",   // read; waiting for a preparer
  "checked",       // a preparer checked every flagged field against the photo
  "handed_off",    // in CrossLink (sheet printed, or filled by the extension or helper)
  "manual",        // the reader declined or failed; the preparer enters it by hand
  "rejected",      // not a tax document, or a duplicate
]);
export type DocumentStatus = z.infer<typeof DocumentStatus>;

export const HandoffRoute = z.enum(["sheet", "extension", "helper"]);

/** Why a field is shown to the preparer before anything else. Nothing flagged can be handed off unchecked. */
export const FieldFlag = z.enum([
  "reads_disagree",  // the two independent reads differ
  "unreadable",      // the reader said it could not read it with confidence
  "check_failed",    // a code check failed (arithmetic, wage cap, format)
  "not_parsed",      // text could not be parsed as its kind (for example, not an amount)
]);

export const UploadSource = z.enum(["client_link", "new_client_form", "front_desk", "staff_upload"]);

/** Client upload: what the upload page posts per file, before the file bytes go to storage. */
export const UploadStart = z.object({
  token: z.string().min(32).max(128),
  fileName: z.string().min(1).max(200),
  mimeType: z.enum(["image/jpeg", "image/png", "image/heic", "application/pdf"]),
  bytes: z.number().int().min(1).max(20 * 1024 * 1024),
  language: Language,
}).strict();
export type UploadStart = z.infer<typeof UploadStart>;

/** A tax document as the desk reads it. Tax ID numbers never appear here: only their last four. */
export const TaxDocumentView = z.object({
  id: Uuid,
  office: OfficeSlug,
  clientId: Uuid,
  taxYear: z.number().int().min(2020).max(2100),
  formType: FormType.nullable(),
  status: DocumentStatus,
  source: UploadSource,
  issuer: z.string().nullable(),
  tinLast4: z.record(z.string(), z.string().regex(/^\d{4}$/)),
  flags: z.record(z.string(), z.array(FieldFlag)),
  checkedBy: z.string().nullable(),
  checkedAt: z.string().nullable(),
  handoff: z.object({ route: HandoffRoute, at: z.string(), by: z.string() }).nullable(),
  createdAt: z.string(),
});
export type TaxDocumentView = z.infer<typeof TaxDocumentView>;
