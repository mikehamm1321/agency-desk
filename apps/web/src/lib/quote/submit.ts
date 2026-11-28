// The hand-off of a finished request (AD-031): POST /api/intake/quote. The server checks Turnstile and the origin,
// recomputes every estimate and answers { received: true, requestId }; it never trusts a price from here.
import type { QuoteIntake } from "@agency/core/contracts";
import { getTurnstileToken } from "../intake/turnstile-client.ts";

/**
 * Kept so the calculator's existing call compiles: the value only satisfies the contract while the request is being
 * built. submitIntake always replaces it with a fresh Turnstile token (getTurnstileToken) before anything is sent.
 * @deprecated the calculator no longer needs it; the lead removes the call from QuoteCalculator.tsx, then this export.
 */
export const turnstileTokenStub = () => "turnstile-pending";

export type SubmitError = "turnstile" | "network" | "invalid_input" | "forbidden_origin" | "turnstile_failed" | "not_found"
  | "rate_limited" | "not_configured" | "session_required" | "server_error";

export type SubmitResult =
  | { ok: true; requestId: string; sent: true }
  | { ok: false; requestId: string; error: SubmitError };

export interface SubmitOptions {
  fetch?: typeof fetch;
  /** Where the token comes from (tests). Default: Cloudflare Turnstile in this page. */
  token?: (language: QuoteIntake["language"]) => Promise<string | null>;
  endpoint?: string;
}

const KNOWN = new Set<SubmitError>(["invalid_input", "forbidden_origin", "turnstile_failed", "not_found", "rate_limited",
  "not_configured", "session_required", "server_error"]);

const submitted = new Map<string, Promise<SubmitResult>>();

async function send(intake: QuoteIntake, opts: SubmitOptions): Promise<SubmitResult> {
  const requestId = intake.requestId;
  let body: QuoteIntake = intake;
  if (intake.source === "website") {
    const token = await (opts.token ?? ((language) => getTurnstileToken({ language })))(intake.language);
    if (!token) return { ok: false, requestId, error: "turnstile" };
    body = { ...intake, turnstileToken: token };
  }
  let res: Response;
  try {
    res = await (opts.fetch ?? fetch)(opts.endpoint ?? "/api/intake/quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    return { ok: false, requestId, error: "network" };
  }
  const json = (await res.json().catch(() => null)) as { received?: unknown; requestId?: unknown; error?: unknown } | null;
  if (res.ok && json?.received === true) return { ok: true, requestId, sent: true };
  const code = typeof json?.error === "string" && KNOWN.has(json.error as SubmitError) ? (json.error as SubmitError) : "network";
  return { ok: false, requestId, error: code };
}

/**
 * Sends the request. The same request id gives back the first result while it is in flight or after it succeeded,
 * so a double tap never makes two requests (the server is idempotent by request id as well). A failed send can be
 * tried again with the same id. Never throws.
 */
export function submitIntake(intake: QuoteIntake, opts: SubmitOptions = {}): Promise<SubmitResult> {
  const known = submitted.get(intake.requestId);
  if (known) return known;
  const p = send(intake, opts).catch((): SubmitResult => ({ ok: false, requestId: intake.requestId, error: "network" }));
  submitted.set(intake.requestId, p);
  void p.then((r) => {
    if (!r.ok && submitted.get(intake.requestId) === p) submitted.delete(intake.requestId);
  });
  return p;
}

/** How many distinct requests are in flight or were sent from this page (tests). */
export const stubRequestCount = () => submitted.size;
