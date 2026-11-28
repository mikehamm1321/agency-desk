// Request bodies the desk's route handlers accept. Strict: anything else is refused.
import { FormType, HandoffRoute } from "@agency/core/contracts";
import { z } from "zod";

const Path = z.string().min(1).max(60).regex(/^[A-Za-z][A-Za-z0-9]*(\.\d{1,2}\.[A-Za-z][A-Za-z0-9]*)?$/);

export const CorrectionsBody = z.object({
  changes: z.array(z.union([
    z.object({ path: Path, confirm: z.literal(true) }).strict(),
    z.object({ path: Path, value: z.union([z.string().max(300), z.boolean(), z.null()]) }).strict(),
  ])).min(1).max(50),
}).strict();

export const RevealBody = z.object({ path: Path }).strict();
export const FormTypeBody = z.object({ formType: FormType.exclude(["OTHER"]) }).strict();
export const HandoffBody = z.object({ route: HandoffRoute }).strict();
export const EmptyBody = z.object({}).strict();
export const SheetFormat = z.enum(["pdf", "csv"]);
