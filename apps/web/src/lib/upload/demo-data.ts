// The demo office for the in-memory upload store. Every name is made up. These tokens open demo links only, in the
// memory store; a real office's links come from the real store and are never written down anywhere.
import type { ChecklistItem } from "@agency/core/contracts";

export const DEMO_OFFICE = {
  id: "4f1c2a8e-0b5d-4c3e-9a71-2d6e8f0a1b23",
  slug: "demo",
  name: "Sample Tax Office",
  /** made up: 555-01xx numbers are reserved for fiction */
  phone: "(555) 010-0100",
} as const;

export const DEMO_WORK_ITEM_ID = "9b2e4d61-7c3a-4f58-8e10-5a6b7c8d9e0f";

/** Demo links by what state they are in. Each is 43 base64url characters, like newToken(). */
export const DEMO_TOKENS = {
  /** for the page and the browser tests */
  valid: "demoLinkValid0000000000000000000000000000aa",
  /** for the API tests, so their uses and rate limits stay apart from the page's */
  api: "demoLinkApiTests000000000000000000000000aaa",
  /** Spanish by default */
  spanish: "demoLinkSpanish00000000000000000000000000aa",
  expired: "demoLinkExpired00000000000000000000000000aa",
  revoked: "demoLinkRevoked00000000000000000000000000aa",
  usedUp: "demoLinkUsedUp000000000000000000000000000aa",
} as const;

/**
 * The seeded demo link's checklist: the sample client Rosa Ejemplo (samples.ts). Lived-in: two forms already in, three
 * still to come (the three the sample documents match), one marked not needed (the page leaves it out).
 */
export function demoChecklist(updatedAt: string): ChecklistItem[] {
  return [
    { id: "0e7a3b52-1c4d-4e6f-8a9b-0c1d2e3f4a5b", expected: "W-2", from: "Valley Fresh Produce LLC", status: "received", updatedAt },
    { id: "1f8b4c63-2d5e-4f70-9bac-1d2e3f4a5b6c", expected: "1099-NEC", from: "Granite Arch Transport Co.", status: "requested", updatedAt },
    { id: "2a9c5d74-3e6f-4081-8cbd-2e3f4a5b6c7d", expected: "1099-INT", from: "Juniper Hollow Community Bank", status: "expected", updatedAt },
    { id: "3b0d6e85-4f70-4192-9dce-3f4a5b6c7d8e", expected: "1098-E", from: "Sample Student Loans", status: "not_needed", updatedAt },
    { id: "4c1e7f96-5081-42a3-8edf-4a5b6c7d8e9f", expected: "1098", from: "Sample Home Loans", status: "received", updatedAt },
    { id: "5d2f80a7-6192-43b4-9fe0-5b6c7d8e9fa0", expected: "W-2", from: "Harborlight Logistics LLC", status: "requested", updatedAt },
  ];
}
