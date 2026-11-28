// GET  /api/desk/work?type=   -> { items: WorkItem[] }   the work list the signed-in staff member's office can see
// POST /api/desk/work (WorkCreate) -> { item: WorkItem }  a new work item in their office
// Bearer token required (401), two-step sign-in required (403), RLS decides what is visible (AD-024).
import { createWork, listWork } from "@agency/db";
import { deskRoute, json, readJson } from "@/lib/server/desk-api";

export async function GET(request: Request): Promise<Response> {
  return deskRoute(request, "GET work", async (claims) => {
    const type = new URL(request.url).searchParams.get("type");
    return json(200, { items: await listWork(claims, { type: type === "" ? null : type }) });
  });
}

export async function POST(request: Request): Promise<Response> {
  return deskRoute(request, "POST work", async (claims) => {
    const item = await createWork(claims, await readJson(request));
    return json(201, { item });
  });
}
