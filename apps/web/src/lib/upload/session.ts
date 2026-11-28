// The upload session cookie. Visiting /u/<token> checks the link, puts the token in this cookie and redirects (303)
// to /u/s, so the token leaves the address bar, the history and the page. The cookie is httpOnly (no script reads
// it), SameSite=Lax (no cross-site POST carries it), Path=/u (only the upload pages and /u/upload get it), two
// hours long, and Secure everywhere except plain http on localhost. Its value is the raw token: every request
// still resolves the link, so a revoked or used-up link stops working at once, and nothing in it is guessable.

export const UPLOAD_COOKIE = "ad_upload";
export const UPLOAD_COOKIE_MAX_AGE = 2 * 60 * 60;
export const SESSION_PATH = "/u/s";
export const GONE_PATH = "/u/gone";
export const UPLOAD_PATH = "/u/upload";

/** Secure unless the request is plain http to localhost (the local e2e server). */
export function cookieSecure(requestUrl: string): boolean {
  const u = new URL(requestUrl);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
  return !(u.protocol === "http:" && local);
}

export function sessionCookie(token: string, requestUrl: string): string {
  return [
    `${UPLOAD_COOKIE}=${token}`,
    "Path=/u",
    `Max-Age=${UPLOAD_COOKIE_MAX_AGE}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(cookieSecure(requestUrl) ? ["Secure"] : []),
  ].join("; ");
}

/** The upload cookie's value from a Cookie header, or null. */
export function tokenFromCookieHeader(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === UPLOAD_COOKIE) return part.slice(i + 1).trim() || null;
  }
  return null;
}
