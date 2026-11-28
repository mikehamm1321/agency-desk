// The real intake store (AD-031): @agency/db on the service path. Server only.
import { verifyStaffToken } from "@agency/db";
import {
  acceptQuoteRequest, findIntakeOffice, markDelivered, markNotDelivered, staffOfOffice,
} from "@agency/db";
import type { IntakeStore } from "./store.ts";

export function createPgIntakeStore(opts: { key: Uint8Array }): IntakeStore {
  return {
    findOffice: (slug) => findIntakeOffice(slug),
    async staffMayPost(authorization, officeId) {
      let claims;
      try {
        claims = await verifyStaffToken(authorization);
      } catch {
        return false;
      }
      return claims.aal === "aal2" && staffOfOffice(claims, officeId);
    },
    accept: (office, intake, estimates) => acceptQuoteRequest(office.id, intake, estimates, { key: opts.key, officeSlug: office.slug }),
    markDelivered: (officeId, transitId, messageId) => markDelivered(officeId, transitId, messageId),
    markNotDelivered: (officeId, workItemId) => markNotDelivered(officeId, workItemId),
  };
}
