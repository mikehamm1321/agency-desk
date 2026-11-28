// Proxy (Next 16's middleware): for the public pages only, decide the page language on the server and pass it to the
// root layout in a request header, so <html lang> is right in the HTML itself, not only after a script runs.
// Order: ?lang=, then the language cookie, then Accept-Language (the same pageLanguage the pages use). The upload
// page's link language (/u/s) is applied by the page itself; this sets the starting value.
import { NextResponse, type NextRequest } from "next/server";
import { LANG_COOKIE, pageLanguage } from "@/lib/quote/copy";

export const LANG_HEADER = "x-agency-lang";

export function proxy(request: NextRequest) {
  const lang = pageLanguage({
    query: request.nextUrl.searchParams.get("lang"),
    cookie: request.cookies.get(LANG_COOKIE)?.value,
    accept: request.headers.get("accept-language"),
  });
  const headers = new Headers(request.headers);
  headers.set(LANG_HEADER, lang);
  return NextResponse.next({ request: { headers } });
}

// Pages only. Never /u/upload: the proxy buffers request bodies (and caps their size), which would cut off a large
// upload before the route's own 20 MB check could answer 413.
export const config = { matcher: ["/q/:path*", "/u/((?!upload$|upload/).*)"] };
