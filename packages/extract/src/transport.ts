// How requests reach Claude: live (the SDK), record (live, and each reply saved), or replay (saved replies only).
// Recordings are keyed by a hash of everything that shapes a reply: model, prompt version and prompt text, file
// hash, schema, and which call it is (purpose, page, read 1 or 2, max_tokens). A recording holds the reply and that
// key's parts: never the request body, so never the file or its base64.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import { sha256 } from "./files.ts";

export type Purpose = "classify" | "read";

/** The parts of a request key. All of it is safe to store: hashes, names and numbers. */
export interface RequestMeta {
  purpose: Purpose;
  model: string;
  promptVersion: string;
  promptHash: string;
  fileHash: string;
  schemaHash: string;
  formType: string | null;
  page: number;
  readIndex: number;
  maxTokens: number;
}

export interface ReaderRequest {
  key: string;
  meta: RequestMeta;
  params: MessageCreateParamsNonStreaming;
  timeoutMs: number;
}

export interface Transport {
  readonly mode: "live" | "record" | "replay";
  send(request: ReaderRequest): Promise<BetaMessage>;
}

export function requestKey(meta: RequestMeta): string {
  const ordered = Object.fromEntries(Object.entries(meta).sort(([a], [b]) => a.localeCompare(b)));
  return sha256(JSON.stringify(ordered));
}

const HERE = dirname(fileURLToPath(import.meta.url));
/** Real replies recorded with RECORD=1 (made-up fixtures only). */
export const RECORDINGS_DIR = join(HERE, "..", "recordings");
/** Synthetic replies built from the fixtures' expected values (see recordings/synthetic/README.md). */
export const SYNTHETIC_DIR = join(RECORDINGS_DIR, "synthetic");

export const RECORDING_FORMAT = "agency-extract-recording/1";

/** The fields of a reply the reader uses; a recording missing them is corrupt, not a silent blank. */
const RecordedMessage = z.object({
  id: z.string(),
  type: z.literal("message"),
  model: z.string(),
  content: z.array(z.object({ type: z.string() }).passthrough()),
  stop_reason: z.string().nullable(),
  stop_details: z.object({ type: z.literal("refusal"), category: z.string().nullable() }).passthrough().nullable().optional(),
  usage: z.object({ input_tokens: z.number().int(), output_tokens: z.number().int() }).passthrough(),
}).passthrough();

export const Recording = z.object({
  format: z.literal(RECORDING_FORMAT),
  key: z.string().regex(/^[0-9a-f]{64}$/),
  synthetic: z.boolean(),
  /** Synthetic only: what the reply is built to exercise ("second read wrong in box2"). */
  scenario: z.string().optional(),
  recordedAt: z.string(),
  meta: z.object({}).passthrough(),
  message: RecordedMessage,
}).strict();
export type Recording = z.infer<typeof Recording>;

export class ReplayMissingError extends Error {
  readonly key: string;
  readonly purpose: Purpose;
  constructor(key: string, purpose: Purpose) {
    super(`no recording for ${purpose} request k_${key.slice(0, 12)}: record it with RECORD=1 (made-up fixtures only)`);
    this.name = "ReplayMissingError";
    this.key = key;
    this.purpose = purpose;
  }
}

export interface LiveOptions {
  apiKey?: string;
  /** Tests pass a fake fetch; nothing then leaves the process. */
  fetch?: typeof fetch;
  baseURL?: string;
}

/** The live API. SDK retries are off (the reader retries itself, see retry.ts) and SDK logging is off. */
export function liveTransport(options: LiveOptions = {}): Transport {
  const apiKey = options.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set: the live reader needs a key Michael approved");
  const client = new Anthropic({
    apiKey, maxRetries: 0, logLevel: "off",
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.baseURL ? { baseURL: options.baseURL } : {}),
  });
  return {
    mode: "live",
    send: (request) => client.beta.messages.create(request.params, { timeout: request.timeoutMs, maxRetries: 0 }),
  };
}

export function saveRecording(dir: string, recording: Recording): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${recording.key}.json`);
  writeFileSync(path, `${JSON.stringify(Recording.parse(recording), null, 1)}\n`);
  return path;
}

/** Live, saving every reply (refusals and max_tokens cut-offs too) under `dir`. */
export function recordingTransport(inner: Transport, dir: string = RECORDINGS_DIR): Transport {
  return {
    mode: "record",
    async send(request) {
      const message = await inner.send(request);
      saveRecording(dir, {
        format: RECORDING_FORMAT, key: request.key, synthetic: false, recordedAt: new Date().toISOString(),
        meta: { ...request.meta }, message: RecordedMessage.parse(message),
      });
      return message;
    },
  };
}

export function loadRecording(dirs: readonly string[], key: string): Recording | null {
  for (const dir of dirs) {
    const path = join(dir, `${key}.json`);
    if (!existsSync(path)) continue;
    const rec = Recording.parse(JSON.parse(readFileSync(path, "utf8")));
    if (rec.key !== key) throw new Error(`recording k_${key.slice(0, 12)} holds another key`);
    return rec;
  }
  return null;
}

/** Replays saved replies, first match in `dirs` order; a missing recording is an error, never a live call. */
export function replayTransport(dirs: readonly string[] = [RECORDINGS_DIR, SYNTHETIC_DIR]): Transport {
  return {
    mode: "replay",
    async send(request) {
      const rec = loadRecording(dirs, request.key);
      if (!rec) throw new ReplayMissingError(request.key, request.meta.purpose);
      return rec.message as unknown as BetaMessage;
    },
  };
}

/** RECORD=1 records live replies; anything else replays. Tests never set RECORD. */
export function transportFromEnv(): Transport {
  return process.env.RECORD === "1" ? recordingTransport(liveTransport()) : replayTransport();
}
