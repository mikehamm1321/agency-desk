// POST /desk/tax/api/doc/<id>/reveal { path }: the full value of one tax ID field, logged by the store.
import { deskRoute, json, readJson } from "@/lib/tax-desk/http";
import { RevealBody } from "@/lib/tax-desk/schemas";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  return deskRoute(request, async ({ store, session }) => {
    const { path } = await readJson(request, RevealBody);
    return json(200, { path, value: await store.revealTin(session.actor, id, path) });
  });
}
