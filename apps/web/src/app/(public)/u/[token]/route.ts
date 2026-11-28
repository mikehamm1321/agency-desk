// GET /u/<token>: a client's personal link. The link is checked on the server; if it works, the token moves into the
// httpOnly upload cookie and the visitor is sent (303) to /u/s, so the token is no longer in the address bar, the
// history or the page. Any link that does not work goes to /u/gone with nothing set. lib/upload/handler.ts.
import { handleLinkVisit } from "@/lib/upload/handler";
import { tryUploadDeps } from "@/lib/upload/server";

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  return handleLinkVisit(request, (await params).token, tryUploadDeps());
}
