// GET /desk/tax/api/image/<token>: the document's file behind a short-lived address made for this staff member.
// Owner and preparer only; never cached.
import { deskRoute, json, NO_STORE } from "@/lib/tax-desk/http";

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  return deskRoute(request, async ({ store, session }) => {
    const file = /^[0-9a-f]{48}$/.test(token) ? await store.image(session.actor, token) : null;
    if (!file) return json(404, { error: "not_found" });
    return new Response(file.bytes as BodyInit, {
      headers: { ...NO_STORE, "Content-Type": file.mimeType, "Content-Disposition": "inline", "Cross-Origin-Resource-Policy": "same-origin" },
    });
  });
}
