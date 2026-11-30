// The live transport, against a fake fetch: checks the exact request the SDK would send and the record mode.
// Nothing here leaves the process.
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toWire } from "../src/wire.ts";
import type { ReadValues } from "../src/values.ts";
import { loadFile } from "../src/files.ts";
import { FALLBACK_BETA } from "../src/model.ts";
import { readForm } from "../src/read.ts";
import { liveTransport, Recording, recordingTransport, transportFromEnv } from "../src/transport.ts";
import { fakeFetch, goodReply, type Captured } from "./fakes.ts";
import { partsOf, SAMPLES_DIR } from "./helpers.ts";

const file = loadFile(join(SAMPLES_DIR, "1099nec-001.pdf"));
const read = partsOf("1099nec-001")[0]?.read;

describe("live request shape (fake fetch)", () => {
  it("sends the model, adaptive thinking, high effort, structured output, fallbacks, file before text", async () => {
    const ff = fakeFetch(goodReply(JSON.stringify(toWire(read as ReadValues))));
    const t = liveTransport({ apiKey: "test-key", fetch: ff.fetch, baseURL: "http://reader.test" });
    const r = await readForm({ transport: t }, file, "1099-NEC");
    expect(r.ok).toBe(true);
    expect(ff.seen).toHaveLength(1);
    const { url, headers, body } = ff.seen[0] as Captured;
    expect(url.split("?")[0]).toBe("http://reader.test/v1/messages");
    expect(headers.get("anthropic-beta")).toContain(FALLBACK_BETA);
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.max_tokens).toBe(16000);
    expect(body.thinking).toEqual({ type: "adaptive" });
    expect(body.fallbacks).toBe("default");
    expect(body.output_config).toMatchObject({ effort: "high", format: { type: "json_schema" } });
    expect(body).not.toHaveProperty("tool_choice");
    expect(body).not.toHaveProperty("tools");
    expect(body).not.toHaveProperty("betas");
    const messages = body.messages as Array<{ role: string; content: Array<{ type: string; source?: { media_type: string } }> }>;
    expect(messages).toHaveLength(1); // no assistant prefill
    expect(messages[0]?.role).toBe("user");
    expect(messages[0]?.content.map((c) => c.type)).toEqual(["document", "text"]);
    expect(messages[0]?.content[0]?.source?.media_type).toBe("application/pdf");
  });
  it("a photo goes as a base64 image block", async () => {
    const ff = fakeFetch(goodReply(JSON.stringify(toWire(read as ReadValues))));
    const photo = loadFile(join(SAMPLES_DIR, "1099nec-001.photo-1.jpg"));
    await readForm({ transport: liveTransport({ apiKey: "k", fetch: ff.fetch, baseURL: "http://reader.test" }) }, photo, "1099-NEC");
    const content = ((ff.seen[0]?.body.messages as Array<{ content: Array<{ type: string; source: { type: string; media_type: string } }> }>)[0]?.content) ?? [];
    expect(content[0]).toMatchObject({ type: "image", source: { type: "base64", media_type: "image/jpeg" } });
  });
  it("record mode saves the reply under its key, without the request body", async () => {
    const dir = mkdtempSync(join(tmpdir(), "extract-rec-"));
    const ff = fakeFetch(goodReply(JSON.stringify(toWire(read as ReadValues))));
    const t = recordingTransport(liveTransport({ apiKey: "k", fetch: ff.fetch, baseURL: "http://reader.test" }), dir);
    await readForm({ transport: t }, file, "1099-NEC");
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    const text = readFileSync(join(dir, files[0] as string), "utf8");
    const rec = Recording.parse(JSON.parse(text));
    expect(rec.synthetic).toBe(false);
    expect(rec.meta).toMatchObject({ purpose: "read", formType: "1099-NEC", readIndex: 1, maxTokens: 16000 });
    const data = ((ff.seen[0]?.body.messages as Array<{ content: Array<{ source?: { data: string } }> }>)[0]?.content[0]?.source?.data) as string;
    expect(text).not.toContain(data.slice(0, 64));
  });
  it("a 529 from the API is retried, a 401 is not", async () => {
    const overloaded = fakeFetch({ type: "error", error: { type: "overloaded_error", message: "x" } }, 529);
    const r = await readForm({ transport: liveTransport({ apiKey: "k", fetch: overloaded.fetch, baseURL: "http://reader.test" }), retry: { sleep: async () => {}, maxAttempts: 3 } }, file, "1099-NEC");
    expect(r).toMatchObject({ ok: false, reason: "api_error", status: 529 });
    expect(overloaded.seen).toHaveLength(3);
    const denied = fakeFetch({ type: "error", error: { type: "authentication_error", message: "x" } }, 401);
    const r2 = await readForm({ transport: liveTransport({ apiKey: "k", fetch: denied.fetch, baseURL: "http://reader.test" }), retry: { sleep: async () => {} } }, file, "1099-NEC");
    expect(r2).toMatchObject({ ok: false, reason: "api_error", status: 401 });
    expect(denied.seen).toHaveLength(1);
  });
  it("without a key the live transport refuses; without RECORD=1 the default is replay", () => {
    expect(() => liveTransport({ apiKey: "" })).toThrow(/ANTHROPIC_API_KEY/);
    expect(transportFromEnv().mode).toBe("replay");
  });
});
