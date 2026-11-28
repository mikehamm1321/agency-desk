// POST /api/desk/work/:id/checklist (ChecklistAdd) -> { item: WorkItem } (AD-024).
import { addChecklistItem } from "@agency/db";
import { deskRoute, json, readJson } from "@/lib/server/desk-api";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return deskRoute(request, "POST work/:id/checklist", async (claims) => {
    const { id } = await ctx.params;
    return json(200, { item: await addChecklistItem(claims, id, await readJson(request)) });
  });
}
