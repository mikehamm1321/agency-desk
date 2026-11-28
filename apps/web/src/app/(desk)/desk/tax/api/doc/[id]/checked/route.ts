// POST /desk/tax/api/doc/<id>/checked {}: "Checked against the document". Refused while a flag is open.
import { deskRoute, json, readJson } from "@/lib/tax-desk/http";
import { EmptyBody } from "@/lib/tax-desk/schemas";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  return deskRoute(request, async ({ store, session }) => {
    await readJson(request, EmptyBody);
    return json(200, await store.markChecked(session.actor, id));
  });
}
