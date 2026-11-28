// Retries for the live API: rate limits, 5xx and connection failures back off and try again; any other 4xx is final.
import { APIConnectionError, APIError, InternalServerError, RateLimitError } from "@anthropic-ai/sdk";
import { emit, type ReaderLogger } from "./log.ts";

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  logger?: ReaderLogger;
  /** Jitter source; tests pass () => 0. */
  random?: () => number;
}

/** A request that failed for good, carrying only what is safe to log: the error class and HTTP status. */
export class ApiFailure extends Error {
  readonly errorClass: string;
  readonly status: number | null;
  readonly retryable: boolean;
  readonly attempts: number;
  constructor(errorClass: string, status: number | null, retryable: boolean, attempts: number) {
    super(`API request failed: ${errorClass}${status ? ` (${status})` : ""} after ${attempts} attempt(s)`);
    this.name = "ApiFailure";
    this.errorClass = errorClass;
    this.status = status;
    this.retryable = retryable;
    this.attempts = attempts;
  }
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Most specific first: rate limit, server errors (500, 529 overloaded...), connection errors, then other API errors. */
export function classifyError(e: unknown): { retry: boolean; errorClass: string; status: number | null; retryAfterMs: number | null } | null {
  if (e instanceof RateLimitError) return { retry: true, errorClass: "RateLimitError", status: 429, retryAfterMs: retryAfter(e) };
  if (e instanceof InternalServerError) return { retry: true, errorClass: e.constructor.name, status: e.status ?? null, retryAfterMs: retryAfter(e) };
  if (e instanceof APIConnectionError) return { retry: true, errorClass: e.constructor.name, status: null, retryAfterMs: null };
  if (e instanceof APIError) {
    const status = typeof e.status === "number" ? e.status : null;
    // 408 and 409 are transient by HTTP meaning; every other 4xx is a problem with the request itself.
    return { retry: status === 408 || status === 409, errorClass: e.constructor.name, status, retryAfterMs: null };
  }
  return null;
}

function retryAfter(e: APIError): number | null {
  const v = e.headers?.get?.("retry-after");
  if (!v) return null;
  const s = Number(v);
  return Number.isFinite(s) && s >= 0 ? Math.min(s * 1000, 60_000) : null;
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 4;
  const base = options.baseDelayMs ?? 1000;
  const sleep = options.sleep ?? realSleep;
  const random = options.random ?? Math.random;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const c = classifyError(e);
      if (!c) throw e; // not an API error (a missing recording, a bug): never swallowed
      if (!c.retry || attempt >= maxAttempts) throw new ApiFailure(c.errorClass, c.status, c.retry, attempt);
      const delay = c.retryAfterMs ?? Math.round(base * 2 ** (attempt - 1) * (1 + random() * 0.25));
      emit(options.logger, "retry", { errorClass: c.errorClass, status: c.status, attempt, delayMs: delay });
      await sleep(delay);
    }
  }
}
