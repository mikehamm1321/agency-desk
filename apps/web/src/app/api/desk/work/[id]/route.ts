// PATCH /api/desk/work/:id (WorkPatch) -> { item: WorkItem }. Another office's id, or an unknown one, is a 404 (AD-024).
import { patchWork } from "@agency/db";
import { deskRoute, json, readJson } from "@/lib/server/desk-api";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return deskRoute(request, "PATCH work/:id", async (claims) => {
    const { id } = await ctx.params;
    return json(200, { item: await patchWork(claims, id, await readJson(request)) });
  });
}
