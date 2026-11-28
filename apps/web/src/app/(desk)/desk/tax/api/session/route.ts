// POST /desk/tax/api/session (form: role, lang, next): the sample sign-in. Until staff accounts exist the desk's role
// is a choice kept in a cookie; nothing real is behind it (sample documents only). Then back to the page.
import { sameOrigin } from "@/lib/tax-desk/http";
import { isRole, LANG_COOKIE, ROLE_COOKIE, sampleAllowed } from "@/lib/tax-desk/session";

export async function POST(request: Request): Promise<Response> {
  // Never on a real deployment: no sample sign-in, no cookie (see sampleAllowed).
  if (!sampleAllowed()) return Response.json({ error: "not_configured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!sameOrigin(request)) return Response.json({ error: "not_allowed" }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const role = form?.get("role");
  const lang = form?.get("lang");
  const next = String(form?.get("next") ?? "");
  // Only a path on the desk itself: never another site.
  const back = /^\/desk\/tax(\/[A-Za-z0-9/_-]*)?(\?[A-Za-z0-9=&_-]*)?$/.test(next) ? next : "/desk/tax";
  const headers = new Headers({ Location: back, "Cache-Control": "no-store" });
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const cookie = (k: string, v: string) => `${k}=${v}; Path=/desk/tax; HttpOnly; SameSite=Strict; Max-Age=43200${secure}`;
  if (isRole(role)) headers.append("Set-Cookie", cookie(ROLE_COOKIE, role));
  if (lang === "en" || lang === "es") headers.append("Set-Cookie", cookie(LANG_COOKIE, lang));
  return new Response(null, { status: 303, headers });
}
