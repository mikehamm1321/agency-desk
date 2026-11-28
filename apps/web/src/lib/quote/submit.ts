// The hand-off of a finished request. AD-031 replaces this file's body with the real intake call.
import type { QuoteIntake } from "@agency/core/contracts";

/**
 * Placeholder until the intake (AD-031) adds Cloudflare Turnstile to the page. The contract requires a token for
 * website requests; the server is what checks it, so this value is never trusted.
 */
export const turnstileTokenStub = () => "turnstile-not-wired";

export type SubmitResult = { ok: true; requestId: string; sent: false };

const submitted = new Map<string, Promise<SubmitResult>>();

/**
 * STUB until AD-031 builds POST /api/intake/quote. Resolves without sending anything. The same request id gives
 * back the first result, so a double tap never makes two requests (the real intake does the same on the server).
 */
export function submitIntake(intake: QuoteIntake): Promise<SubmitResult> {
  const known = submitted.get(intake.requestId);
  if (known) return known;
  const p = Promise.resolve({ ok: true, requestId: intake.requestId, sent: false } as const);
  submitted.set(intake.requestId, p);
  return p;
}

/** How many distinct requests the stub has taken (for tests). */
export const stubRequestCount = () => submitted.size;
