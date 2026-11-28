// POST /desk/tax/api/doc/<id>/form-type { formType }: manual entry of a document the reader could not classify.
import { deskRoute, json, readJson } from "@/lib/tax-desk/http";
import { FormTypeBody } from "@/lib/tax-desk/schemas";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  return deskRoute(request, async ({ store, session }) => {
    const { formType } = await readJson(request, FormTypeBody);
    return json(200, await store.chooseFormType(session.actor, id, formType));
  });
}
