// Record details, read live through a connector and never stored (AD-024). The desk asks for one reference at a time;
// the route has already checked, as the signed-in staff member, that the reference is on a work item their office
// can see (or is one of the connector's desk-level lists). Details go straight into the response: no cache, no
// database row, no log line.
//
// Real connectors (the office mailbox, QQCatalyst) arrive in wave 6. Until then the server reads AD-022's demo
// records, the same ones the desk's mock backend shows, through this interface.
import "server-only";
import { demoDetails, LISTS, refKey } from "@/lib/desk-store/index.mjs";

export interface DetailsRef { system: string; kind: string; externalId: string }

export interface DetailsConnector {
  /** True for reads that belong to a desk rather than to one work item (an inbox, a payment history). */
  isDeskList(ref: DetailsRef): boolean;
  /** The record's details for the office, or undefined when the connector has no such record. */
  read(officeId: string, ref: DetailsRef): Promise<unknown | undefined>;
}

const same = (a: DetailsRef, b: { system: string; kind: string; externalId: string }) =>
  a.system === b.system && a.kind === b.kind && a.externalId === b.externalId;

/** AD-022's sample records (fictional people and businesses). A fresh copy on every read. */
export const demoConnector: DetailsConnector = {
  isDeskList: (ref) => Object.values(LISTS).some((l) => same(ref, l)),
  async read(_officeId, ref) {
    return demoDetails().get(refKey(ref));
  },
};

export function detailsConnector(): DetailsConnector {
  return demoConnector;
}
