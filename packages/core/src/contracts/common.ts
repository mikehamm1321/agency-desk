import { z } from "zod";

export const Language = z.enum(["en", "es"]);
export type Language = z.infer<typeof Language>;

export const Uuid = z.uuid();
export const IsoDate = z.iso.date();
export const IsoDateTime = z.iso.datetime({ offset: true });
export const Email = z.email().max(254);
export const UsZip = z.string().regex(/^\d{5}$/, "5-digit ZIP");
/** US phone as typed; stored digits only, 10 digits (leading 1 dropped). */
export const UsPhone = z
  .string()
  .max(32)
  .transform((s) => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""))
  .pipe(z.string().regex(/^\d{10}$/, "10-digit US phone"));
export const Cents = z.number().int().safe();
export const OfficeSlug = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/);

/** Every API error is this shape; codes are stable strings the UI translates. */
export const ApiError = z.object({ error: z.string().regex(/^[a-z_]+$/) });
export type ApiError = z.infer<typeof ApiError>;

export const StaffRole = z.enum(["owner", "agent", "preparer", "front_desk"]);
export type StaffRole = z.infer<typeof StaffRole>;
