// GET /api/intake/demo?requestId=<uuid>: demo mode only, counts of what the in-memory intake holds for one request
// (work items, sealed copies, deliveries, emails). Never a name, phone or answer. 404 outside demo mode.
import "server-only";
import { handleDemoStatus } from "@/lib/intake/handler";
import { intakeRuntime } from "@/lib/intake/server";

export function GET(request: Request): Response {
  const demo = intakeRuntime()?.demo;
  if (!demo) return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return handleDemoStatus(request, demo.store, demo.mailer);
}
