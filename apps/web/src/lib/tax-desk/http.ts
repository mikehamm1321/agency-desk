// Server only. The desk's route handlers: session from cookies, same-origin writes, JSON bodies checked with zod,
// refusals as { error: code }. Nothing is logged: not bodies, not values, not error messages.
import { changesCookie, encodeChanges, MAX_CHANGES_COOKIE } from "./demo-changes.ts";
import { cookiesFromHeader, sampleAllowed, sessionFrom, storeFor, type DeskSession } from "./session.ts";
import { TaxDeskError, type TaxDeskStore } from "./types.ts";
import type { z } from "zod";

export const NO_STORE = { "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex" } as const;
const MAX_BODY = 64 * 1024;

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

export interface DeskContext {
  request: Request;
  session: DeskSession;
  store: TaxDeskStore;
}

/** A write must come from this site: an Origin header, when the browser sends one, has to match. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return request.headers.get("sec-fetch-site") !== "cross-site";
  try {
    const want = new URL(request.url);
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? want.host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function deskRoute(request: Request, run: (ctx: DeskContext) => Promise<Response>): Promise<Response> {
  try {
    // No sign-in on this server yet: refuse before reading anything, and set nothing.
    if (!sampleAllowed()) return json(503, { error: "not_configured" });
    if (request.method !== "GET" && request.method !== "HEAD" && !sameOrigin(request)) return json(403, { error: "not_allowed" });
    const session = sessionFrom(cookiesFromHeader(request.headers.get("cookie")));
    const store = await storeFor(session);
    const before = store.changes.length;
    const res = await run({ request, session, store });
    // Demo: a change made now joins the browser's changes cookie, so the next request (any instance) replays it.
    if (store.changes.length !== before) {
      const value = encodeChanges(store.changes);
      // The sample session is full (the cookie would be too big): the change is refused, nothing is kept.
      if (value.length > MAX_CHANGES_COOKIE) return json(400, { error: "bad_request" });
      res.headers.append("Set-Cookie", changesCookie(value, request.url));
    }
    return res;
  } catch (e) {
    if (TaxDeskError.is(e)) return json(e.status, { error: e.code });
    return json(500, { error: "server_error" });
  }
}

/** The request body as JSON matching the schema, or a bad_request refusal. */
export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) throw new TaxDeskError("bad_request");
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY) throw new TaxDeskError("bad_request");
  const text = await request.text();
  if (text.length > MAX_BODY) throw new TaxDeskError("bad_request");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new TaxDeskError("bad_request");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new TaxDeskError("bad_request");
  return parsed.data;
}
