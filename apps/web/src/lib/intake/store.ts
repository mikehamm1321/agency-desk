// Where the intake keeps its work-list row and the short-lived sealed copy (AD-031). Two stores behind one interface:
//   Postgres (pg-store.ts): @agency/db on the service path, the real one.
//   memory (here):          the demo office only, in this process, for the demo and tests. The copy is sealed the same
//                           way (AES-256-GCM, the office id bound in) with a key made when the process starts.
import { randomBytes, randomUUID } from "node:crypto";
import type { QuoteIntake } from "@agency/core/contracts";

export interface IntakeOffice {
  id: string;
  slug: string;
  name: string;
  /** https origins allowed to post requests (settings.websites) */
  websites: string[];
  /** the office mailbox for requests (settings.intake_email); null when not set */
  intakeEmail: string | null;
}

export interface Accepted {
  requestId: string;
  workItemId: string;
  transitId: string | null;
  created: boolean;
}

/** One carrier's ballpark, as the server computed it (CarrierEstimate in the quote contract). */
export type Estimate = { carrier: string; cents: number; period: "month" | "year" | "event" };

export interface IntakeStore {
  findOffice(slug: string): Promise<IntakeOffice | null>;
  /** True when the Authorization header is a two-step staff session of this office (phone requests). */
  staffMayPost(authorization: string | null, officeId: string): Promise<boolean>;
  accept(office: IntakeOffice, intake: QuoteIntake, estimates: Estimate[]): Promise<Accepted>;
  markDelivered(officeId: string, transitId: string, messageId: string): Promise<boolean>;
  markNotDelivered(officeId: string, workItemId: string): Promise<void>;
}

/** The demo office's fixed id (it is not in any database). */
export const DEMO_OFFICE_ID = "00000000-0000-4000-8000-00000000de30";

interface MemoryItem {
  workItemId: string;
  officeId: string;
  requestId: string;
  label: string;
  nextStep: string;
  refs: { system: string; kind: string; externalId: string }[];
}

export interface MemoryIntakeStore extends IntakeStore {
  /** Counts only, by request id: what the demo and tests may look at. No names, phones or answers. */
  status(requestId: string): { workItems: number; transit: number; delivered: number };
  /** Everything held (tests): the sealed copies are bytes. */
  inspect(): { items: MemoryItem[]; transit: Map<string, { officeId: string; workItemId: string; sealed: Buffer; expiresAt: Date }> };
}

/**
 * The demo store. `seal` comes from @agency/db's transit module (passed in so this file stays free of the database
 * package); offices are the ones given.
 */
export function createMemoryIntakeStore(opts: {
  offices: IntakeOffice[];
  seal: (json: unknown, key: Uint8Array, officeId: string) => Buffer;
  now?: () => Date;
}): MemoryIntakeStore {
  const key = randomBytes(32);
  const now = opts.now ?? (() => new Date());
  const items: MemoryItem[] = [];
  const transit = new Map<string, { officeId: string; workItemId: string; sealed: Buffer; expiresAt: Date }>();
  const offices = new Map(opts.offices.map((o) => [o.slug, o]));
  const live = (id: string | null) => {
    const t = id ? transit.get(id) : undefined;
    if (t && t.expiresAt <= now()) transit.delete(id!);
    return id && transit.has(id) ? id : null;
  };
  return {
    async findOffice(slug) {
      return offices.get(slug) ?? null;
    },
    async staffMayPost() {
      return false;
    },
    async accept(office, intake, estimates) {
      const known = items.find((i) => i.officeId === office.id && i.requestId === intake.requestId);
      if (known) {
        const t = [...transit.entries()].find(([, v]) => v.workItemId === known.workItemId)?.[0] ?? null;
        return { requestId: intake.requestId, workItemId: known.workItemId, transitId: live(t), created: false };
      }
      const workItemId = randomUUID();
      items.push({
        workItemId, officeId: office.id, requestId: intake.requestId, label: intake.contact.name, nextStep: "Call back",
        refs: [{ system: "agency_desk", kind: "quote_request", externalId: intake.requestId }],
      });
      const transitId = randomUUID();
      const payload = { v: 1, requestId: intake.requestId, office: office.slug, contact: intake.contact, answers: intake.answers, estimates };
      transit.set(transitId, {
        officeId: office.id, workItemId, sealed: opts.seal(payload, key, office.id),
        expiresAt: new Date(now().getTime() + 3 * 24 * 3600 * 1000),
      });
      return { requestId: intake.requestId, workItemId, transitId, created: true };
    },
    async markDelivered(officeId, transitId, messageId) {
      const t = transit.get(transitId);
      if (!t || t.officeId !== officeId) return false;
      items.find((i) => i.workItemId === t.workItemId)?.refs.push({ system: "email", kind: "intake_delivery", externalId: messageId });
      transit.delete(transitId);
      return true;
    },
    async markNotDelivered(officeId, workItemId) {
      const item = items.find((i) => i.workItemId === workItemId && i.officeId === officeId);
      if (item) item.nextStep = "Not delivered, call back from the desk";
    },
    status(requestId) {
      const mine = items.filter((i) => i.requestId === requestId);
      const ids = new Set(mine.map((i) => i.workItemId));
      return {
        workItems: mine.length,
        transit: [...transit.values()].filter((t) => ids.has(t.workItemId)).length,
        delivered: mine.filter((i) => i.refs.some((r) => r.kind === "intake_delivery")).length,
      };
    },
    inspect() {
      return { items, transit };
    },
  };
}
