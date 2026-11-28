// GET /desk/tax/api/doc/<id>: the document with its values (tax IDs masked) and a new short-lived image address.
// Owner and preparer only; any other role gets { error: "not_allowed" }.
import { deskRoute, json } from "@/lib/tax-desk/http";
import { TaxDeskError } from "@/lib/tax-desk/types";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  return deskRoute(request, async ({ store, session }) => {
    const detail = await store.document(session.actor, id);
    if (!detail) throw new TaxDeskError("not_found");
    return json(200, detail);
  });
}
