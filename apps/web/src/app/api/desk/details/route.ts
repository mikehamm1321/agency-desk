// GET /api/desk/details?system=&kind=&id= -> { details }: a record's details, read live through a connector.
// All three are required (400 invalid_input otherwise). Desk-level lists are for owners and agents only.
// Only for a reference on a work item the caller's office can see (checked as the caller, under RLS), or one of the
// connector's desk-level lists. Details are returned with Cache-Control: no-store and never written anywhere (AD-024).
import { DeskError, officeForDetails } from "@agency/db";
import { deskRoute, json } from "@/lib/server/desk-api";
import { detailsConnector } from "@/lib/server/details";

const SYSTEMS = new Set(["qqcatalyst", "btis", "carrier", "email", "crosslink", "agency_desk"]);

export async function GET(request: Request): Promise<Response> {
  return deskRoute(request, "GET details", async (claims) => {
    const q = new URL(request.url).searchParams;
    const system = q.get("system") ?? "", externalId = q.get("id") ?? "", kind = q.get("kind") ?? "";
    if (!SYSTEMS.has(system) || !externalId || externalId.length > 200 || !/^[a-z_]{1,40}$/.test(kind)) {
      throw new DeskError("invalid_input");
    }
    const connector = detailsConnector();
    // Only the exact row the database showed the caller goes to the connector, never the request's own values.
    const target = await officeForDetails(claims, { system, kind, externalId }, connector.isDeskList({ system, kind, externalId }));
    if (!target) throw new DeskError("not_found");
    const details = await connector.read(target.officeId, { system: target.system, kind: target.kind, externalId: target.externalId });
    if (details === undefined) throw new DeskError("not_found");
    return json(200, { details });
  });
}
