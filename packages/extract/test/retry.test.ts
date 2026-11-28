// Retry and error paths with mocked SDK errors: nothing here reaches the network.
import { APIConnectionError, AuthenticationError, BadRequestError, InternalServerError, OverloadedError, RateLimitError } from "@anthropic-ai/sdk";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadFile } from "../src/files.ts";
import { readForm } from "../src/read.ts";
import { ApiFailure, withRetry } from "../src/retry.ts";
import { loadRecording, SYNTHETIC_DIR, type ReaderRequest, type Transport } from "../src/transport.ts";
import { SAMPLES_DIR } from "./helpers.ts";

const headers = (h: Record<string, string> = {}) => new Headers(h);
const rateLimit = (retryAfter?: string) => new RateLimitError(429, { type: "error" }, "rate limited", headers(retryAfter ? { "retry-after": retryAfter } : {}));
const server = (status: number) => (status === 529 ? new OverloadedError(529, { type: "error" }, "overloaded", headers()) : new InternalServerError(status, { type: "error" }, "server", headers()));

function noSleep() {
  const waits: number[] = [];
  return { waits, sleep: async (ms: number) => { waits.push(ms); } };
}

describe("withRetry", () => {
  it("retries a rate limit with exponential backoff, then succeeds", async () => {
    const s = noSleep();
    let n = 0;
    const out = await withRetry(async () => { if (++n < 3) throw rateLimit(); return "ok"; }, { sleep: s.sleep, random: () => 0 });
    expect(out).toBe("ok");
    expect(s.waits).toEqual([1000, 2000]);
  });
  it("honors retry-after", async () => {
    const s = noSleep();
    let n = 0;
    await withRetry(async () => { if (++n < 2) throw rateLimit("7"); return 1; }, { sleep: s.sleep });
    expect(s.waits).toEqual([7000]);
  });
  it("retries 500, 503 and 529 and connection errors", async () => {
    for (const e of [server(500), server(503), server(529), new APIConnectionError({ message: "reset" })]) {
      const s = noSleep();
      let n = 0;
      await withRetry(async () => { if (++n < 2) throw e; return 1; }, { sleep: s.sleep, random: () => 0 });
      expect(s.waits, e.constructor.name).toEqual([1000]);
    }
  });
  it("gives up after the last attempt", async () => {
    const s = noSleep();
    const p = withRetry(async () => { throw server(529); }, { sleep: s.sleep, random: () => 0, maxAttempts: 3 });
    await expect(p).rejects.toMatchObject({ name: "ApiFailure", errorClass: "OverloadedError", status: 529, attempts: 3, retryable: true });
    expect(s.waits).toEqual([1000, 2000]);
  });
  it("never retries other 4xx", async () => {
    for (const e of [new BadRequestError(400, { type: "error" }, "bad", headers()), new AuthenticationError(401, { type: "error" }, "auth", headers())]) {
      const s = noSleep();
      let n = 0;
      await expect(withRetry(async () => { n++; throw e; }, { sleep: s.sleep })).rejects.toBeInstanceOf(ApiFailure);
      expect(n).toBe(1);
      expect(s.waits).toEqual([]);
    }
  });
  it("does not swallow errors that are not API errors", async () => {
    await expect(withRetry(async () => { throw new TypeError("bug"); })).rejects.toBeInstanceOf(TypeError);
  });
});

describe("readForm on API errors", () => {
  const file = loadFile(join(SAMPLES_DIR, "w2-001.pdf"));
  /** Throws the given errors in turn, then replays the synthetic recording. */
  function flaky(errors: Error[]): Transport & { sent: number } {
    const t = {
      mode: "replay" as const, sent: 0,
      async send(req: ReaderRequest): Promise<BetaMessage> {
        t.sent++;
        const e = errors.shift();
        if (e) throw e;
        const rec = loadRecording([SYNTHETIC_DIR], req.key);
        if (!rec) throw new Error("missing recording");
        return rec.message as unknown as BetaMessage;
      },
    };
    return t;
  }
  const retry = { sleep: async () => {}, random: () => 0 };

  it("429 then 529 then success reads the form", async () => {
    const t = flaky([rateLimit(), server(529)]);
    const r = await readForm({ transport: t, retry }, file, "W-2");
    expect(r.ok).toBe(true);
    expect(t.sent).toBe(3);
  });
  it("a 400 fails the read at once (the document goes to manual entry)", async () => {
    const t = flaky([new BadRequestError(400, { type: "error" }, "bad", headers())]);
    const r = await readForm({ transport: t, retry }, file, "W-2");
    expect(r).toMatchObject({ ok: false, reason: "api_error", status: 400, errorClass: "BadRequestError" });
    expect(t.sent).toBe(1);
  });
  it("HEIC is refused before any request", async () => {
    const t = flaky([]);
    const r = await readForm({ transport: t, retry }, { ...file, mimeType: "image/heic" }, "W-2");
    expect(r).toMatchObject({ ok: false, reason: "unsupported_file" });
    expect(t.sent).toBe(0);
  });
});
