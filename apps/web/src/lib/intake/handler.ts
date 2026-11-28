// POST /api/intake/quote (AD-031), as plain functions over injected deps so it can be tested without a server.
//
// A QuoteIntake (JSON, at most MAX_INTAKE_BODY bytes) ->
//   200 { received: true, requestId }   taken; also for a repeat of the same request id (nothing new is made), and
//                                       when the office mailbox could not be reached (the work item then says
//                                       "Not delivered, call back from the desk" and the sealed copy expires in 3 days)
//   400 invalid_input     not a QuoteIntake, a carrier the office does not have, or a name the work list refuses
//   401 session_required  phone requests: no two-step staff session of that office
//   403 forbidden_origin  website requests: Origin is not the app's own and not in the office's `websites`
//   403 turnstile_failed  website requests: Cloudflare Turnstile did not accept the token
//   404 not_found         no such office
//   429 rate_limited      per client address, and per office
//   503 not_configured    the office has no intake mailbox, or the server has no store (see server.ts)
//   500 server_error      anything else
// Estimates are recomputed here with estimateQuote; the browser never sends a price. Nothing here logs anything of
// the request: a failure is logged as an error name and code only.
import { QuoteIntake, type QuoteIntake as QuoteIntakeT } from "@agency/core/contracts";
import { estimateQuote, type RateSettings } from "@agency/core/quote";
import { clientIp, type RateLimiter } from "../upload/rate-limit.ts";
import { quoteEmail } from "./email.ts";
import type { Mailer, MemoryMailer } from "./mailer.ts";
import type { Estimate, IntakeOffice, IntakeStore, MemoryIntakeStore } from "./store.ts";
import type { TurnstileVerifier } from "./turnstile.ts";

export interface IntakeDeps {
  store: IntakeStore;
  mailer: Mailer;
  verifyTurnstile: TurnstileVerifier;
  ipLimiter: RateLimiter;
  officeLimiter: RateLimiter;
  /** The office's rate settings, for the server's own estimates. */
  rates(office: IntakeOffice): RateSettings;
  /** The app's own public origins (APP_ORIGIN), besides the origin the request itself was made to. */
  appOrigins?: readonly string[];
}

/** Per client address and per office. A real request is one per visitor; the office cap stops a flood. */
export const INTAKE_LIMITS = {
  perIp: { limit: 10, windowMs: 10 * 60 * 1000 },
  perOffice: { limit: 300, windowMs: 60 * 60 * 1000 },
} as const;

/** A real request is under 2 KB; the Turnstile token is the largest part. */
export const MAX_INTAKE_BODY = 16 * 1024;

type Code = "invalid_input" | "session_required" | "forbidden_origin" | "turnstile_failed" | "not_found" | "rate_limited"
  | "not_configured" | "server_error";
const STATUS: Record<Code, number> = {
  invalid_input: 400, session_required: 401, forbidden_origin: 403, turnstile_failed: 403, not_found: 404, rate_limited: 429,
  not_configured: 503, server_error: 500,
};

const baseHeaders = (cors: string | null): Record<string, string> => ({
  "Cache-Control": "no-store",
  ...(cors ? { "Access-Control-Allow-Origin": cors, Vary: "Origin" } : {}),
});
const fail = (code: Code, cors: string | null = null) => Response.json({ error: code }, { status: STATUS[code], headers: baseHeaders(cors) });

class BadBody extends Error {}

async function readBody(request: Request): Promise<unknown> {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) throw new BadBody();
  if (Number(request.headers.get("content-length") ?? "0") > MAX_INTAKE_BODY) throw new BadBody();
  if (!request.body) throw new BadBody();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_INTAKE_BODY) {
      await reader.cancel().catch(() => undefined);
      throw new BadBody();
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new BadBody();
  }
}

/** The origins that are this app itself: where the request was sent, as http or https, and APP_ORIGIN. */
function ownOrigins(request: Request, extra: readonly string[] = []): Set<string> {
  const out = new Set<string>();
  try {
    out.add(new URL(request.url).origin);
  } catch { /* no url */ }
  const host = request.headers.get("host");
  if (host && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) {
    out.add(`https://${host.toLowerCase()}`);
    out.add(`http://${host.toLowerCase()}`);
  }
  for (const o of extra) out.add(o);
  return out;
}

/** The request's Origin when it is the app's own or one of the office's websites; null otherwise. */
export function allowedOrigin(request: Request, office: IntakeOffice, appOrigins: readonly string[] = []): string | null {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null" || origin.length > 300) return null;
  let normal: string;
  try {
    normal = new URL(origin).origin;
  } catch {
    return null;
  }
  if (normal !== origin.toLowerCase().replace(/\/$/, "")) return null;
  if (ownOrigins(request, appOrigins).has(normal)) return normal;
  return office.websites.includes(normal) ? normal : null;
}

/** The server's own ballparks for these answers, one per carrier. */
export function serverEstimates(answers: QuoteIntakeT["answers"], rates: RateSettings): Estimate[] {
  return estimateQuote(answers, rates).carriers.map((c) => ({ carrier: c.carrier, cents: c.cents, period: c.period }));
}

const errName = (e: unknown) => (e instanceof Error ? e.name : typeof e);
const errCode = (e: unknown) => {
  const c = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
  return /^[A-Za-z0-9_]{1,40}$/.test(c) ? c : "";
};

export async function handleQuoteIntake(request: Request, deps: IntakeDeps): Promise<Response> {
  let cors: string | null = null;
  try {
    if (!(await deps.ipLimiter.take(`ip:${clientIp(request.headers)}`))) return fail("rate_limited");
    let parsed: QuoteIntakeT;
    try {
      const r = QuoteIntake.safeParse(await readBody(request));
      if (!r.success) return fail("invalid_input");
      parsed = r.data;
    } catch {
      return fail("invalid_input");
    }
    const intake = parsed;
    const office = await deps.store.findOffice(intake.office);
    if (!office) return fail("not_found");
    if (!(await deps.officeLimiter.take(`office:${office.id}`))) return fail("rate_limited");
    if (!office.intakeEmail) return fail("not_configured");

    if (intake.source === "website") {
      const origin = allowedOrigin(request, office, deps.appOrigins);
      if (!origin) return fail("forbidden_origin");
      cors = ownOrigins(request, deps.appOrigins).has(origin) ? null : origin;
      const ip = clientIp(request.headers);
      if (!(await deps.verifyTurnstile(intake.turnstileToken ?? "", ip === "unknown" ? null : ip, intake.requestId))) {
        return fail("turnstile_failed", cors);
      }
    } else if (!(await deps.store.staffMayPost(request.headers.get("authorization"), office.id))) {
      return fail("session_required");
    }

    const estimates = serverEstimates(intake.answers, deps.rates(office));
    if (intake.chosenCarrier !== null && !estimates.some((e) => e.carrier === intake.chosenCarrier)) return fail("invalid_input", cors);

    const accepted = await deps.store.accept(office, intake, estimates);
    if (accepted.created && accepted.transitId) {
      let messageId: string | null = null;
      try {
        messageId = (await deps.mailer.send(quoteEmail({ to: office.intakeEmail, officeName: office.name, intake, estimates }))).id;
      } catch {
        messageId = null;
      }
      try {
        if (messageId) await deps.store.markDelivered(office.id, accepted.transitId, messageId);
        else await deps.store.markNotDelivered(office.id, accepted.workItemId);
      } catch (e) {
        // The request is taken either way: the sealed copy expires on its own.
        console.error(`intake quote: delivery record failed: ${errName(e)} ${errCode(e)}`.trim());
      }
    }
    return Response.json({ received: true, requestId: accepted.requestId }, { status: 200, headers: baseHeaders(cors) });
  } catch (e) {
    const name = errName(e);
    if (name === "DeskError" && errCode(e) === "invalid_input") return fail("invalid_input", cors);
    if (name === "DbNotConfigured" || name === "TransitNotConfigured" || name === "TransitKeyInvalid") return fail("not_configured", cors);
    console.error(`intake quote: ${name} ${errCode(e)}`.trim());
    return fail("server_error", cors);
  }
}

/**
 * CORS preflight for an agency's own site posting directly. The office is in the body, which a preflight does not
 * carry, so any https origin may ask; the POST itself refuses origins that are not the office's own.
 */
export function handleIntakeOptions(request: Request): Response {
  const origin = request.headers.get("origin");
  let ok: string | null = null;
  try {
    if (origin && new URL(origin).protocol === "https:" && new URL(origin).origin === origin) ok = origin;
  } catch { /* not an origin */ }
  return new Response(null, {
    status: 204,
    headers: {
      "Cache-Control": "no-store",
      Allow: "POST, OPTIONS",
      ...(ok ? {
        "Access-Control-Allow-Origin": ok, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "content-type",
        "Access-Control-Max-Age": "600", Vary: "Origin",
      } : {}),
    },
  });
}

/**
 * Demo only: what the in-memory store and mailer hold for one request id, as counts (no names, phones or answers).
 * GET /api/intake/demo?requestId=<uuid> -> { workItems, transit, delivered, emails }.
 */
export function handleDemoStatus(request: Request, store: MemoryIntakeStore, mailer: MemoryMailer): Response {
  const id = new URL(request.url).searchParams.get("requestId") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return fail("invalid_input");
  const emails = mailer.sent.filter((m) => m.idempotencyKey === `quote-request/${id}`).length;
  return Response.json({ ...store.status(id), emails }, { headers: baseHeaders(null) });
}
