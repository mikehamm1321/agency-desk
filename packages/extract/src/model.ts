// Reader settings. Changing PROMPT_VERSION, a prompt, the model or a schema changes every request key, so old
// recordings stop matching and must be recorded again (RECORD=1) or regenerated (synthetic ones).
export const READER_MODEL = "claude-opus-5-5" as const;
export const PROMPT_VERSION = "reader-2026-11-30.1";
/** This model defaults to medium effort; reading tax forms is set explicitly to high. */
export const EFFORT = "high" as const;
/** Server-side refusal fallback (installed SDK: beta messages only, `fallbacks` + this beta header). */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01" as const;
/** max_tokens per attempt: a reply cut off at max_tokens is retried once with more room. */
export const MAX_TOKENS_STEPS = [16_000, 32_000] as const;
/**
 * Explicit request timeouts. The SDK refuses non-streaming requests whose max_tokens implies more than 10 minutes
 * unless a timeout is given, so each step carries its own.
 */
export const TIMEOUT_MS: Record<number, number> = { 16_000: 600_000, 32_000: 900_000 };
