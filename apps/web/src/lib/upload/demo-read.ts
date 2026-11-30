// Server only. POST /api/demo-read (demo mode only): the tax office's reader runs on one of the demo's own sample
// documents, so a visitor sees what the office would see. Contract:
//   request   multipart/form-data: `sample` (a sample id, sample-values.ts) and `file` (that sample's photo, as the
//             page fetched it from /demo/). The file must be the built-in sample byte for byte (its sha256): the
//             demo never reads anything else, so a visitor's own file is never read here.
//   200       the reader's result (extract() from @agency/extract) with every tax ID cut to its last four, plus
//             { sample, live, why }: live true only when Claude read it just now; otherwise the recorded reply
//             (synthetic, demo-recordings/) and why: "no_key" (no ANTHROPIC_API_KEY on the server), "limit" (this
//             visitor's hourly reads or the server's daily reads are used up) or "live_failed" (the live read failed).
//   400/404/413/429  { error }: bad_request, unknown_sample, not_a_sample, not_found (not demo mode), too_large,
//             rate_limited. Never a value from the file.
// Nothing is stored. The limits are kept in this server instance's memory: a serverless instance that starts fresh
// starts its counts at zero, so they bound the cost per instance (60 live reads a day, 10 an hour per visitor);
// nothing else depends on memory, and every instance answers alike.
import { createHash } from "node:crypto";
import { maskTin } from "@agency/crosslink";
import { extract, liveTransport, type ExtractResult, type ReaderFile, type ReaderLogger, type Transport } from "@agency/extract";
import { DEMO_SAMPLES, demoReplayTransport } from "./demo-recordings/index.ts";
import { clientIp, createDailyCap, createMemoryRateLimiter, type DailyCap, type Limit, type RateLimiter } from "./rate-limit.ts";
import { isDemoMode } from "./samples.ts";
import { SAMPLE_IDS, type SampleId } from "./sample-values.ts";

export const DEMO_READ_PATH = "/api/demo-read";

export const DEMO_READ_LIMITS = {
  /** every request, live or recorded */
  requestsPerIp: { limit: 60, windowMs: 10 * 60 * 1000 },
  /** live reads per visitor */
  livePerIp: { limit: 10, windowMs: 60 * 60 * 1000 },
  /** live reads per server instance per UTC day */
  liveDailyCap: 60,
} as const satisfies { requestsPerIp: Limit; livePerIp: Limit; liveDailyCap: number };

/** The sample photos are about 100 KB; anything much larger is not one of them. */
export const MAX_SAMPLE_BYTES = 1024 * 1024;

export type DemoReadWhy = "no_key" | "limit" | "live_failed";

export interface DemoReadReply extends ExtractResult {
  sample: SampleId;
  live: boolean;
  /** why the reply is recorded; absent when live */
  why?: DemoReadWhy;
}

export interface DemoReadDeps {
  demo: boolean;
  /** ANTHROPIC_API_KEY, or null: then every read is the recorded one */
  apiKey: string | null;
  requestLimiter: RateLimiter;
  liveLimiter: RateLimiter;
  liveCap: DailyCap;
  /** the live transport for a key (tests pass one with a fake fetch) */
  live: (apiKey: string) => Transport;
  now: () => Date;
  /** a live read that takes longer is dropped for the recorded one (the route may run 300 s at most) */
  liveTimeoutMs: number;
  logger?: ReaderLogger;
}

type Env = Record<string, string | undefined>;

export function createDemoReadDeps(env: Env = process.env): DemoReadDeps {
  const key = env.ANTHROPIC_API_KEY?.trim();
  return {
    demo: isDemoMode(env),
    apiKey: key ? key : null,
    requestLimiter: createMemoryRateLimiter(DEMO_READ_LIMITS.requestsPerIp),
    liveLimiter: createMemoryRateLimiter(DEMO_READ_LIMITS.livePerIp),
    liveCap: createDailyCap(DEMO_READ_LIMITS.liveDailyCap),
    live: (apiKey) => liveTransport({ apiKey }),
    now: () => new Date(),
    liveTimeoutMs: 240_000,
  };
}

const KEY = Symbol.for("agency-desk.demo-read.deps.v1");
type Holder = { [KEY]?: DemoReadDeps };

/** One set per server instance (globalThis), from process.env. */
export function demoReadDeps(): DemoReadDeps {
  const g = globalThis as Holder;
  g[KEY] ??= createDemoReadDeps({ AGENCY_DEMO: process.env.AGENCY_DEMO, ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY });
  return g[KEY];
}

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE });

const isSampleId = (v: unknown): v is SampleId => typeof v === "string" && (SAMPLE_IDS as readonly string[]).includes(v);

/** Sets one field ("employeeTin", "states.0.stateId") of a read's values. */
function setPath(values: { boxes: Record<string, unknown>; groups: Record<string, Array<Record<string, unknown>>> }, path: string, f: (v: unknown) => unknown): void {
  const parts = path.split(".");
  if (parts.length === 1) {
    values.boxes[path] = f(values.boxes[path]);
    return;
  }
  const row = values.groups[parts[0] as string]?.[Number(parts[1])];
  if (row && parts[2]) row[parts[2]] = f(row[parts[2]]);
}

/** Every tax ID the reader found, cut to its last four ("***-**-6075"): the full number never leaves the server. */
export function maskResult(result: ExtractResult): ExtractResult {
  const out = structuredClone(result);
  for (const doc of out.documents) {
    if (!doc.values) continue;
    for (const path of doc.tinFields) setPath(doc.values as never, path, (v) => (typeof v === "string" ? maskTin(v) : v));
  }
  return out;
}

export async function handleDemoRead(request: Request, deps: DemoReadDeps): Promise<Response> {
  if (!deps.demo) return fail("not_found", 404);
  const ip = clientIp(request.headers);
  if (!(await deps.requestLimiter.take(ip))) return fail("rate_limited", 429);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return fail("bad_request", 400);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_SAMPLE_BYTES + 64 * 1024) return fail("too_large", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("bad_request", 400);
  }
  const sample = form.get("sample");
  if (!isSampleId(sample)) return fail("unknown_sample", 400);
  const file = form.get("file");
  if (!(file instanceof Blob)) return fail("bad_request", 400);
  if (file.size > MAX_SAMPLE_BYTES) return fail("too_large", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const known = DEMO_SAMPLES[sample];
  if (bytes.length !== known.bytes || createHash("sha256").update(bytes).digest("hex") !== known.sha256) return fail("not_a_sample", 400);

  const reader: ReaderFile = { name: known.file, mimeType: "image/jpeg", bytes };
  const reply = (result: ExtractResult, live: boolean, why?: DemoReadWhy) => {
    const body: DemoReadReply = { ...maskResult(result), sample, live, ...(why ? { why } : {}) };
    return Response.json(body, { headers: NO_STORE });
  };

  let why: DemoReadWhy = "no_key";
  if (deps.apiKey) {
    // The visitor's hourly reads first, so one visitor cannot use up the day's reads for everyone.
    const allowed = (await deps.liveLimiter.take(ip)) && deps.liveCap.take(deps.now());
    if (allowed) {
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), deps.liveTimeoutMs); });
        const inner = deps.live(deps.apiKey);
        // Diagnostics without document content: an API error's class, HTTP status and the API's own message (about the
        // request, never the file), and the pipeline's status and reason codes.
        const transport = { ...inner, send: async (request: Parameters<typeof inner.send>[0]) => {
          try { return await inner.send(request); } catch (e) {
            const err = e as { constructor?: { name?: string }; status?: number; error?: { error?: { type?: string; message?: string } } };
            console.warn(JSON.stringify({ event: "demo_read_api_error", name: err?.constructor?.name, status: err?.status,
              type: err?.error?.error?.type, message: String(err?.error?.error?.message ?? "").slice(0, 300) }));
            throw e;
          }
        } };
        const result = await Promise.race([extract(reader, { transport, logger: deps.logger }), late]);
        if (result && !(result.status === "read" && result.documents.some((d) => d.status === "needs_check"))) {
          console.warn(JSON.stringify({ event: "demo_read_live_not_read", status: result.status, reason: result.reason ?? null,
            documents: result.documents.map((d) => ({ status: d.status, reason: d.reason ?? null })) }));
        } else if (!result) console.warn(JSON.stringify({ event: "demo_read_live_timeout" }));
        clearTimeout(timer);
        if (result && result.status === "read" && result.documents.some((d) => d.status === "needs_check")) return reply(result, true);
      } catch (e) {
        // fall through to the recorded read; say why without any document content
        const err = e as { constructor?: { name?: string }; message?: string };
        console.warn(JSON.stringify({ event: "demo_read_live_error", name: err?.constructor?.name, message: String(err?.message ?? "").slice(0, 300) }));
      }
      why = "live_failed";
    } else {
      why = "limit";
    }
  }
  const recorded = await extract(reader, { transport: demoReplayTransport(sample), logger: deps.logger });
  return reply(recorded, false, why);
}
