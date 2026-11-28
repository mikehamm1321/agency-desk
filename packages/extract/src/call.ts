// One structured call: build the request, send it (with retries), check stop_reason, then parse and validate the
// reply with the same zod schema the API was given. A reply is never trusted just because the API constrained it.
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaMessage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { z } from "zod";
import { addUsage, emptyUsage, usageOf, type Usage } from "./cost.ts";
import { fileBlock, fileHash, isReadable, sha256, type ReaderFile } from "./files.ts";
import { emit, shortKey, type ReaderLogger } from "./log.ts";
import { EFFORT, FALLBACK_BETA, MAX_TOKENS_STEPS, PROMPT_VERSION, READER_MODEL, TIMEOUT_MS } from "./model.ts";
import { promptHash, SYSTEM_PROMPT } from "./prompts.ts";
import { ApiFailure, withRetry, type RetryOptions } from "./retry.ts";
import { requestKey, type Purpose, type ReaderRequest, type RequestMeta, type Transport } from "./transport.ts";

/** Why a call produced no value. `refusal` sends the document to manual entry; so does every other failure. */
export type FailReason =
  | "refusal" | "max_tokens" | "context_window" | "unexpected_stop" | "no_output" | "invalid_json" | "schema_mismatch"
  | "api_error" | "unsupported_file";

export type CallResult<T> =
  | { ok: true; value: T; usage: Usage; model: string }
  | { ok: false; reason: FailReason; usage: Usage; category?: string | null; status?: number | null; errorClass?: string };

export interface CallContext {
  transport: Transport;
  logger?: ReaderLogger;
  retry?: RetryOptions;
}

export interface CallSpec<S extends z.ZodType> {
  purpose: Purpose;
  file: ReaderFile;
  schema: S;
  text: string;
  formType: string | null;
  page: number;
  readIndex: number;
}

const PROMPT_HASH = promptHash();
const schemaJson = new WeakMap<z.ZodType, { schema: Record<string, unknown>; hash: string }>();

/** The JSON schema the SDK sends for a zod schema (betaZodOutputFormat), and its hash for the request key. */
export function outputSchema(schema: z.ZodType): { schema: Record<string, unknown>; hash: string } {
  let hit = schemaJson.get(schema);
  if (!hit) {
    const format = betaZodOutputFormat(schema);
    hit = { schema: format.schema, hash: sha256(JSON.stringify(format.schema)) };
    schemaJson.set(schema, hit);
  }
  return hit;
}

/** The request for one attempt. The file block comes before the text; no assistant prefill, no tool_choice. */
export function buildRequest<S extends z.ZodType>(spec: CallSpec<S>, maxTokens: number): ReaderRequest {
  const out = outputSchema(spec.schema);
  const meta: RequestMeta = {
    purpose: spec.purpose, model: READER_MODEL, promptVersion: PROMPT_VERSION, promptHash: PROMPT_HASH,
    fileHash: fileHash(spec.file), schemaHash: out.hash, formType: spec.formType, page: spec.page,
    readIndex: spec.readIndex, maxTokens,
  };
  const params: MessageCreateParamsNonStreaming = {
    model: READER_MODEL,
    max_tokens: maxTokens,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: EFFORT, format: { type: "json_schema", schema: out.schema } },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: [fileBlock(spec.file), { type: "text", text: spec.text }] }],
  };
  return { key: requestKey(meta), meta, params, timeoutMs: TIMEOUT_MS[maxTokens] ?? 900_000 };
}

/** The reply's text: text blocks after the last `fallback` block (what the model that finished wrote). */
export function replyText(message: BetaMessage): string | null {
  const content = message.content;
  let start = 0;
  content.forEach((b, i) => { if (b.type === "fallback") start = i + 1; });
  const texts = content.slice(start).flatMap((b) => (b.type === "text" ? [b.text] : []));
  return texts.length ? texts.join("") : null;
}

export async function structuredCall<S extends z.ZodType>(ctx: CallContext, spec: CallSpec<S>): Promise<CallResult<z.infer<S>>> {
  let usage = emptyUsage();
  if (!isReadable(spec.file)) {
    emit(ctx.logger, "call", { purpose: spec.purpose, reason: "unsupported_file" });
    return { ok: false, reason: "unsupported_file", usage };
  }
  for (const [i, maxTokens] of MAX_TOKENS_STEPS.entries()) {
    const request = buildRequest(spec, maxTokens);
    const started = Date.now();
    let message: BetaMessage;
    try {
      message = await withRetry(() => ctx.transport.send(request), { ...ctx.retry, logger: ctx.logger });
    } catch (e) {
      if (!(e instanceof ApiFailure)) throw e;
      emit(ctx.logger, "call", { purpose: spec.purpose, key: shortKey(request.key), reason: "api_error", errorClass: e.errorClass, status: e.status, attempts: e.attempts });
      return { ok: false, reason: "api_error", usage, status: e.status, errorClass: e.errorClass };
    }
    const u = usageOf(message.usage, message.model);
    usage = addUsage(usage, u);
    const servedByFallback = message.content.some((b) => b.type === "fallback");
    emit(ctx.logger, "call", {
      purpose: spec.purpose, key: shortKey(request.key), mode: ctx.transport.mode, model: message.model,
      stopReason: message.stop_reason ?? "none", fallback: servedByFallback, readIndex: spec.readIndex, maxTokens,
      ms: Date.now() - started, inputTokens: u.inputTokens, outputTokens: u.outputTokens,
      cacheReadTokens: u.cacheReadTokens, cacheWriteTokens: u.cacheWriteTokens, cost: u.cost,
    });
    switch (message.stop_reason) {
      case "refusal":
        return { ok: false, reason: "refusal", usage, category: message.stop_details?.category ?? null };
      case "max_tokens":
        if (i < MAX_TOKENS_STEPS.length - 1) continue; // retry with more room
        return { ok: false, reason: "max_tokens", usage };
      case "model_context_window_exceeded":
        return { ok: false, reason: "context_window", usage };
      case "end_turn":
        break;
      default:
        return { ok: false, reason: "unexpected_stop", usage };
    }
    const text = replyText(message);
    if (text == null) return { ok: false, reason: "no_output", usage };
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      emit(ctx.logger, "call", { purpose: spec.purpose, key: shortKey(request.key), reason: "invalid_json" });
      return { ok: false, reason: "invalid_json", usage };
    }
    const parsed = spec.schema.safeParse(json);
    if (!parsed.success) {
      // Issue paths name boxes only; issue messages are not logged (they can echo what was received).
      emit(ctx.logger, "call", { purpose: spec.purpose, key: shortKey(request.key), reason: "schema_mismatch", issues: parsed.error.issues.length });
      return { ok: false, reason: "schema_mismatch", usage };
    }
    return { ok: true, value: parsed.data, usage, model: message.model };
  }
  return { ok: false, reason: "max_tokens", usage };
}
