// POST /desk/tax/api/doc/<id>/corrections { changes: [{ path, confirm: true } | { path, value }] }: confirms or
// corrects fields and re-runs the code checks. Returns the document as the check screen shows it.
import { deskRoute, json, readJson } from "@/lib/tax-desk/http";
import { CorrectionsBody } from "@/lib/tax-desk/schemas";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  return deskRoute(request, async ({ store, session }) => {
    const body = await readJson(request, CorrectionsBody);
    return json(200, await store.saveCorrections(session.actor, id, body.changes));
  });
}
