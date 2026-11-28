// Who may open a tax document's values and photo: owner and preparer, as in public.transit_payload (0005). Front
// desk and agents see that a document exists and where it is in its check, never what it says.
import type { StaffRole } from "@agency/core/contracts";
import { TaxDeskError, type Actor } from "./types.ts";

export const VALUE_ROLES: readonly StaffRole[] = ["owner", "preparer"];

export function canOpenValues(role: StaffRole): boolean {
  return VALUE_ROLES.includes(role);
}

/** Throws not_allowed unless the actor may open values and images. Call it before reading a payload. */
export function requireValues(actor: Actor): void {
  if (!canOpenValues(actor.role)) throw new TaxDeskError("not_allowed");
}
