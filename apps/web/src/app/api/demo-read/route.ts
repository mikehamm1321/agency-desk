// POST /api/demo-read: demo mode only (AGENCY_DEMO=1; 404 otherwise). Reads one of the demo's built-in sample
// documents, live with Claude when the server has ANTHROPIC_API_KEY (capped and rate limited), else the recorded
// reply. See lib/upload/demo-read.ts for the contract.
import "server-only";
import { demoReadDeps, handleDemoRead } from "@/lib/upload/demo-read";

/** A live read is three calls to the reader (find the form, then two independent reads). */
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  return handleDemoRead(request, demoReadDeps());
}
