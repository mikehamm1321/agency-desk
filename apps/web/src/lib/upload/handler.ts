// The public upload routes, as plain functions over a store and limiters so they can be tested without a server.
//
// GET /u/<token>[?lang=es]: checks the link. Works: 303 to /u/s with the token in the upload cookie (session.ts).
// Does not work (unknown, expired, revoked, used up, malformed): 303 to /u/gone and nothing is set.
//
// POST /u/upload, with the upload cookie, multipart/form-data with two parts:
//   meta: JSON { fileName, mimeType, bytes, language }: UploadStart without the token, which comes from the cookie
//   file: the bytes (one file, one form)
// -> 200 { received: true }, or { error } with 400 bad_request, 404 link_gone, 413 too_large, 415 wrong_type,
//    429 rate_limited, 500 server_error. link_gone is the one answer for a missing cookie and for unknown, expired,
//    revoked and used-up links.
//
// POST /api/upload/new-client, JSON { office, name, phone, email, language }
// -> 201 { created: true } with the upload cookie for the new client's link (its uploads are held until the office
//    confirms; store.ts), or { error }. The token never appears in the body.
//
// Demo mode (deps.demo, demo.ts): links made here are signed tokens any instance can check, files are checked in full
// and then discarded, and the items a browser's files ticked come back in a signed cookie. Without deps.demo (every
// real store) links resolve by token hash in the store, exactly as above.
//
// Nothing here logs. A failure is answered with a code and no detail; tokens, hashes, file names, file bytes and
// client details never go to the console, an error message or the response.
import { randomUUID } from "node:crypto";
import type { ChecklistItem } from "@agency/core/contracts";
import { Email, Language, OfficeSlug, UploadStart, UsPhone } from "@agency/core/contracts";
import { z } from "zod";
import { MAX_UPLOAD_BYTES, SNIFF_BYTES, sniffType } from "./filetype.ts";
import { LIMITS, clientIp, type RateLimiter } from "./rate-limit.ts";
import { GOT_COOKIE, type DemoUploads } from "./demo.ts";
import { DAY_MS, NEW_CLIENT_LINK_DAYS, NEW_CLIENT_LINK_MAX_USES, type ResolvedLink, type UploadStore } from "./store.ts";
import { GONE_PATH, SESSION_PATH, sessionCookie, tokenFromCookieHeader } from "./session.ts";
import { hashToken, newToken, tokenHashOf } from "./token.ts";

export interface UploadDeps {
  store: UploadStore;
  ipLimiter: RateLimiter;
  linkLimiter: RateLimiter;
  newClientLimiter: RateLimiter;
  now?: () => Date;
  /** Demo mode only (createUploadDeps with AGENCY_DEMO=1): signed links and ticks instead of process memory. */
  demo?: DemoUploads;
}

/** The link for a token: a signed demo link (demo mode only), else the store's lookup by hash. null: it does not work. */
export async function resolveToken(deps: UploadDeps, token: unknown, now: Date = (deps.now ?? (() => new Date()))()): Promise<ResolvedLink | null> {
  const hash = tokenHashOf(token);
  if (!hash) return null;
  const signed = deps.demo ? deps.demo.resolve(token as string, now) : null;
  return signed ?? deps.store.resolveLink(hash, now);
}

/** One cookie's value from a Cookie header, or null. */
export function cookieValue(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

export interface VisitorItem extends ChecklistItem {
  received: boolean;
}

const RECEIVED = new Set<ChecklistItem["status"]>(["received", "checked", "handed_off"]);

/**
 * What /u/s shows for the link in the upload cookie: the link and its checklist with what was received, or null for
 * a dead link. In demo mode the ticks cookie adds the items this browser's files ticked.
 */
export async function visitorView(deps: UploadDeps, token: string | null | undefined, gotCookie: string | null | undefined): Promise<{ link: ResolvedLink; items: VisitorItem[] } | null> {
  const link = await resolveToken(deps, token);
  if (!link) return null;
  const ticked = deps.demo ? deps.demo.ticks(gotCookie, token as string).items : [];
  const items = (await deps.store.checklist(link.workItemId)).map((c, i) => ({ ...c, received: RECEIVED.has(c.status) || ticked.includes(i) }));
  return { link, items };
}

/** Room for the multipart boundaries and the meta part around one file at the cap. */
export const MAX_UPLOAD_BODY = MAX_UPLOAD_BYTES + 64 * 1024;
export const MAX_NEW_CLIENT_BODY = 4 * 1024;

const NO_STORE = { "Cache-Control": "no-store" };
const json = (status: number, body: unknown) => Response.json(body, { status, headers: NO_STORE });
const fail = (status: number, error: string) => json(status, { error });

/** Reads at most `max` bytes of the body; null when it is bigger. */
async function readCapped(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

function declaredTooBig(request: Request, max: number): boolean {
  const n = Number(request.headers.get("content-length") ?? "0");
  return Number.isFinite(n) && n > max;
}

export async function handleUpload(request: Request, deps: UploadDeps): Promise<Response> {
  const now = (deps.now ?? (() => new Date()))();
  if (!(await deps.ipLimiter.take(clientIp(request.headers)))) return fail(429, "rate_limited");
  if (declaredTooBig(request, MAX_UPLOAD_BODY)) return fail(413, "too_large");
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) return fail(400, "bad_request");

  const body = await readCapped(request, MAX_UPLOAD_BODY);
  if (!body) return fail(413, "too_large");
  let form: FormData;
  try {
    form = await new Response(body, { headers: { "content-type": type } }).formData();
  } catch {
    return fail(400, "bad_request");
  }

  const metaRaw = form.get("meta");
  const file = form.get("file");
  if (typeof metaRaw !== "string" || metaRaw.length > 2048 || !(file instanceof Blob) || form.getAll("file").length !== 1) {
    return fail(400, "bad_request");
  }
  let metaJson: unknown;
  try {
    metaJson = JSON.parse(metaRaw);
  } catch {
    return fail(400, "bad_request");
  }
  // Size first, so an oversize file gets "too large" even though UploadStart also refuses it.
  if (file.size > MAX_UPLOAD_BYTES) return fail(413, "too_large");
  const token = tokenFromCookieHeader(request.headers.get("cookie"));
  const tokenHash = tokenHashOf(token);
  if (!tokenHash) return fail(404, "link_gone");
  if (!(await deps.linkLimiter.take(tokenHash))) return fail(429, "rate_limited");
  // The token comes only from the cookie; a meta that brings its own is refused.
  if (typeof metaJson !== "object" || metaJson === null || Array.isArray(metaJson) || "token" in metaJson) return fail(400, "bad_request");
  const meta = UploadStart.safeParse({ ...metaJson, token });
  if (!meta.success || meta.data.bytes !== file.size) return fail(400, "bad_request");

  const link = await resolveToken(deps, token, now);
  if (!link) return fail(404, "link_gone");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const real = sniffType(bytes.subarray(0, SNIFF_BYTES));
  if (!real) return fail(415, "wrong_type");

  if (!(await deps.store.recordUse(link.linkId, now))) return fail(404, "link_gone");
  let uploadId: string | null = null;
  try {
    const started = await deps.store.startUpload(link.linkId, {
      mimeType: real, bytes: bytes.byteLength, fileName: meta.data.fileName, language: meta.data.language, source: link.source,
    }, now);
    uploadId = started.uploadId;
    await deps.store.putFile(started.path, bytes, { contentType: real, expiresAt: started.expiresAt });
  } catch {
    if (uploadId) await deps.store.abortUpload(uploadId).catch(() => undefined);
    return fail(500, "server_error");
  }
  const res = json(200, { received: true });
  if (deps.demo && token) {
    const prev = deps.demo.ticks(cookieValue(request.headers.get("cookie"), GOT_COOKIE), token);
    const next = deps.demo.tick(prev, await deps.store.checklist(link.workItemId).catch(() => []), meta.data.fileName);
    res.headers.append("Set-Cookie", deps.demo.ticksCookie(next, token, request.url));
  }
  return res;
}

export const NewClientRequest = z.object({
  office: OfficeSlug,
  name: z.string().trim().min(1).max(120),
  phone: UsPhone,
  email: z.union([z.literal(""), Email]).nullable().optional(),
  language: Language,
}).strict();

export async function handleNewClient(request: Request, deps: UploadDeps): Promise<Response> {
  const now = (deps.now ?? (() => new Date()))();
  if (!(await deps.newClientLimiter.take(clientIp(request.headers)))) return fail(429, "rate_limited");
  if (declaredTooBig(request, MAX_NEW_CLIENT_BODY)) return fail(413, "too_large");
  const body = await readCapped(request, MAX_NEW_CLIENT_BODY);
  if (!body) return fail(413, "too_large");
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return fail(400, "bad_request");
  }
  const parsed = NewClientRequest.safeParse(raw);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "")))].filter((f) => ["name", "phone", "email"].includes(f));
    return json(400, { error: "invalid_fields", fields });
  }
  const office = await deps.store.officeBySlug(parsed.data.office);
  if (!office) return fail(404, "office_not_found");

  const expiresAt = new Date(now.getTime() + NEW_CLIENT_LINK_DAYS * DAY_MS);
  // Demo mode: the link is a signed token any instance can check (no name, phone or email in it).
  const token = deps.demo
    ? deps.demo.issue({ officeId: office.id, workItemId: randomUUID(), language: parsed.data.language, source: "new_client_form", awaitingConfirmation: true, expiresAt })
    : newToken();
  try {
    await deps.store.createNewClientRequest(office.id, {
      name: parsed.data.name, phone: parsed.data.phone, email: parsed.data.email || null, language: parsed.data.language,
    }, { tokenHash: hashToken(token), expiresAt, maxUses: NEW_CLIENT_LINK_MAX_USES });
  } catch {
    return fail(500, "server_error");
  }
  const res = json(201, { created: true });
  res.headers.append("Set-Cookie", sessionCookie(token, request.url));
  return res;
}

const seeOther = (location: string, cookie?: string) => {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  if (cookie) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
};

/** GET /u/<token>: the one place a token from an address is read. The answer never carries the token back. */
export async function handleLinkVisit(request: Request, token: string, deps: UploadDeps | null): Promise<Response> {
  const lang = new URL(request.url).searchParams.get("lang");
  const query = lang === "en" || lang === "es" ? `?lang=${lang}` : "";
  const link = deps ? await resolveToken(deps, token) : null;
  if (!link) return seeOther(`${GONE_PATH}${query}`);
  return seeOther(`${SESSION_PATH}${query}`, sessionCookie(token, request.url));
}

export { LIMITS };
