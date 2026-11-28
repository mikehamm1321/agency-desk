// The desk API's shared edge (AD-024): every /api/desk route runs through deskRoute, which
//   1. verifies the Supabase access token in the Authorization header   -> 401 { error: "session_required" }
//   2. refuses a session without two-step sign-in (aal1)                 -> 403 { error: "two_step_required" }
//   3. runs the handler, whose database calls all go through asStaff (RLS decides)
//   4. maps DeskErrors to their status and code (400 invalid_input, 404 not_found for other offices' ids, 413
//      too_large) and anything else to a 500 { error: "server_error" }
// Responses are JSON with Cache-Control: no-store. Logs carry the route and an error name only: never a token, a
// request body, a value or a database message.
import "server-only";
import { DeskError, NotStaffClaims, TokenConfigMissing, verifyStaffToken, type StaffClaims } from "@agency/db";

/** Desk requests are small: a patch, a new work item with at most 20 refs and 60 checklist items. */
export const MAX_DESK_BODY_BYTES = 64 * 1024;

export const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const failure = (route: string, e: unknown) => {
  const name = e instanceof Error ? e.name : typeof e;
  const code = e && typeof e === "object" && "code" in e && /^[A-Z0-9_]{1,40}$/.test(String((e as { code: unknown }).code)) ? ` ${String((e as { code: unknown }).code)}` : "";
  console.error(`desk api ${route}: ${name}${code}`);
};

export async function deskRoute(request: Request, route: string, handler: (claims: StaffClaims) => Promise<Response>): Promise<Response> {
  let claims: StaffClaims;
  try {
    claims = await verifyStaffToken(request.headers.get("authorization"));
  } catch (e) {
    if (e instanceof TokenConfigMissing) {
      failure(route, e);
      return json(500, { error: "server_error" });
    }
    return json(401, { error: "session_required" });
  }
  if (claims.aal !== "aal2") return json(403, { error: "two_step_required" });
  try {
    return await handler(claims);
  } catch (e) {
    if (e instanceof DeskError) return json(e.status, { error: e.code });
    if (e instanceof BodyTooLarge) return json(413, { error: "too_large" });
    if (e instanceof NotStaffClaims) return json(401, { error: "session_required" });
    failure(route, e);
    return json(500, { error: "server_error" });
  }
}

/**
 * The request's JSON body, or a DeskError: JSON only, at most MAX_DESK_BODY_BYTES. The body is read as a stream and
 * reading stops (and the stream is cancelled) as soon as it passes the limit, with or without a content-length.
 */
export async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(type)) throw new DeskError("invalid_input");
  if (Number(request.headers.get("content-length") ?? "0") > MAX_DESK_BODY_BYTES) throw new BodyTooLarge();
  const bytes = await readCapped(request.body, MAX_DESK_BODY_BYTES);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new DeskError("invalid_input");
  }
}

async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array> {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      throw new BodyTooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export class BodyTooLarge extends Error {
  constructor() {
    super("too_large");
    this.name = "BodyTooLarge";
  }
}
