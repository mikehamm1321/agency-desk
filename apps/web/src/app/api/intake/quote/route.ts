// POST /api/intake/quote: a quote request from the public calculator (or phone mode at the desk) -> the office
// mailbox and one work item. The rules and answers are in lib/intake/handler.ts; deps in lib/intake/server.ts.
import "server-only";
import { handleIntakeOptions, handleQuoteIntake } from "@/lib/intake/handler";
import { intakeRuntime, notConfigured } from "@/lib/intake/server";

export async function POST(request: Request): Promise<Response> {
  const rt = intakeRuntime();
  return rt ? handleQuoteIntake(request, rt.deps) : notConfigured();
}

export function OPTIONS(request: Request): Response {
  return handleIntakeOptions(request);
}
