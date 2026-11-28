// POST /u/upload: one client file, for the link in the upload cookie (Path=/u, so it lives under /u). The token is
// never in this URL or the body. See lib/upload/handler.ts for the contract.
import { handleUpload } from "@/lib/upload/handler";
import { notConfigured, tryUploadDeps } from "@/lib/upload/server";

export async function POST(request: Request): Promise<Response> {
  const deps = tryUploadDeps();
  return deps ? handleUpload(request, deps) : notConfigured();
}
