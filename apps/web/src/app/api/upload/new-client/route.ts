// POST /api/upload/new-client: a pending new client for the office to confirm, and the upload cookie for the link
// they send documents through. Those files are held until the office confirms (lib/upload/store.ts).
import { handleNewClient } from "@/lib/upload/handler";
import { notConfigured, tryUploadDeps } from "@/lib/upload/server";

export async function POST(request: Request): Promise<Response> {
  const deps = tryUploadDeps();
  return deps ? handleNewClient(request, deps) : notConfigured();
}
