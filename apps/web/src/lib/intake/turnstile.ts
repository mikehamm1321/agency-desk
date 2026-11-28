// Cloudflare Turnstile on the server (AD-031): every website quote request carries a token that siteverify must
// accept. The secret is TURNSTILE_SECRET (server only). Tests use Cloudflare's published test secrets with a mocked
// fetch and never reach the network. Nothing here logs; the token and the answer are never echoed.

export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare's published test secret keys (developers.cloudflare.com/turnstile/troubleshooting/testing). */
export const TURNSTILE_TEST_SECRETS = {
  pass: "1x0000000000000000000000000000000AA",
  fail: "2x0000000000000000000000000000000AA",
  spent: "3x0000000000000000000000000000000AA",
} as const;

/** The token Cloudflare's test site keys produce. Production secrets refuse it; only the demo verifier accepts it. */
export const TURNSTILE_DUMMY_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

export type TurnstileVerifier = (token: string, ip: string | null, requestId: string) => Promise<boolean>;

export interface VerifyOptions {
  secret: string;
  fetch?: typeof fetch;
  /** Lets the same token be checked again for the same request (a retry), as siteverify allows. */
  idempotencyKey?: string;
  timeoutMs?: number;
}

/** Asks siteverify about one token. False for any failure: refused, malformed, timed out or unreachable. */
export async function verifyTurnstile(token: string, ip: string | null, opts: VerifyOptions): Promise<boolean> {
  if (typeof token !== "string" || token.length < 1 || token.length > 2048 || !opts.secret) return false;
  const form = new URLSearchParams({ secret: opts.secret, response: token });
  if (ip && ip !== "unknown" && ip.length <= 64) form.set("remoteip", ip);
  if (opts.idempotencyKey) form.set("idempotency_key", opts.idempotencyKey);
  try {
    const res = await (opts.fetch ?? fetch)(SITEVERIFY_URL, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 5000),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { success?: unknown };
    return body?.success === true;
  } catch {
    return false;
  }
}

/** A verifier bound to a secret, checking each request with its request id as the idempotency key. */
export function createTurnstileVerifier(secret: string, fetchImpl?: typeof fetch): TurnstileVerifier {
  return (token, ip, requestId) => verifyTurnstile(token, ip, { secret, fetch: fetchImpl, idempotencyKey: requestId });
}

/**
 * Demo only (no TURNSTILE_SECRET, off production or AGENCY_DEMO=1): accepts exactly the token Cloudflare's test site
 * keys produce, without a network call, as Cloudflare's test secret would.
 */
export const demoTurnstileVerifier: TurnstileVerifier = async (token) => token === TURNSTILE_DUMMY_TOKEN;
