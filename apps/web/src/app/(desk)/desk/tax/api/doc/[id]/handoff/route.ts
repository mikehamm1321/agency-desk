// POST /desk/tax/api/doc/<id>/handoff { route }: entered in CrossLink. Deletes the transit copy (values and file)
// and marks the checklist item; returns the client's checklist.
import { deskRoute, json, readJson } from "@/lib/tax-desk/http";
import { HandoffBody } from "@/lib/tax-desk/schemas";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  return deskRoute(request, async ({ store, session }) => {
    const { route } = await readJson(request, HandoffBody);
    return json(200, await store.handOff(session.actor, id, route));
  });
}
