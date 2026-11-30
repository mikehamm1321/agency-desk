// The logging rule: no request body, base64, value or tax ID ever reaches a log. Logs are captured from the
// reader's logger, the default stderr logger, and console (the SDK's logger, here forced to debug).
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toWire } from "../src/wire.ts";
import type { ReadValues } from "../src/values.ts";
import { loadFile } from "../src/files.ts";
import { formatLog } from "../src/log.ts";
import { extract } from "../src/pipeline.ts";
import { readForm } from "../src/read.ts";
import { liveTransport, replayTransport, SYNTHETIC_DIR } from "../src/transport.ts";
import { fields } from "../src/values.ts";
import { inputFiles, partsOf, SAMPLES_DIR, sampleIndex } from "./helpers.ts";
import { fakeFetch, goodReply } from "./fakes.ts";

const FORBIDDEN: Array<[string, RegExp]> = [
  ["SSN", /\d{3}-\d{2}-\d{4}/], ["masked SSN", /[*X]{3}-[*X]{2}-\d{4}/], ["EIN", /\b\d{2}-\d{7}\b/], ["9 digits", /(?<![0-9a-f])\d{9}(?![0-9a-f])/],
  ["amount with cents", /\d[\d,]*\.\d{2}\b/], ["amount with commas", /\b\d{1,3}(,\d{3})+\b/], ["base64", /[A-Za-z0-9+/]{120,}/],
];

let lines: string[] = [];
beforeEach(() => {
  lines = [];
  const keep = (...a: unknown[]) => { lines.push(a.map(String).join(" ")); };
  for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation(keep);
  vi.spyOn(process.stderr, "write").mockImplementation(((chunk: unknown) => { lines.push(String(chunk)); return true; }) as typeof process.stderr.write);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** Every text value of the samples longer than 4 characters (names, addresses, amounts, IDs). */
const VALUES = [...new Set(sampleIndex().flatMap((d) => partsOf(d.id).flatMap((p) => fields(p.read)
  .map((f) => f.value).filter((v): v is string => typeof v === "string" && v.length > 4))))];

function assertClean(all: string[]) {
  expect(all.length).toBeGreaterThan(0);
  const text = all.join("\n");
  for (const [name, re] of FORBIDDEN) expect(re.test(text), `${name} in logs`).toBe(false);
  for (const v of VALUES) expect(text.includes(v), "a read value in logs").toBe(false);
}

describe("logs", () => {
  it("a full replay over every sample file logs only ids, timing, usage and flag counts", async () => {
    const log: string[] = [];
    const transport = replayTransport([SYNTHETIC_DIR]);
    for (const doc of sampleIndex()) {
      for (const name of inputFiles(doc)) await extract(loadFile(join(SAMPLES_DIR, name)), { transport, logger: { log: (l) => log.push(l) } });
    }
    expect(log.some((l) => l.includes("\"event\":\"call\""))).toBe(true);
    expect(log.some((l) => l.includes("\"reason\":\"refusal\"") || l.includes("classify_refusal"))).toBe(true);
    assertClean([...log, ...lines]);
  });
  it("the default logger (EXTRACT_LOG=1) and the SDK at debug level leak nothing on a live call", async () => {
    vi.stubEnv("EXTRACT_LOG", "1");
    vi.stubEnv("ANTHROPIC_LOG", "debug");
    const read = partsOf("w2-001")[0]?.read;
    const ff = fakeFetch(goodReply(JSON.stringify(toWire(read as ReadValues))));
    const file = loadFile(join(SAMPLES_DIR, "w2-001.pdf"));
    const r = await readForm({ transport: liveTransport({ apiKey: "k", fetch: ff.fetch, baseURL: "http://reader.test" }), logger: { log: (l) => lines.push(l) } }, file, "W-2");
    expect(r.ok).toBe(true);
    await extract(file, { transport: replayTransport([SYNTHETIC_DIR]) });
    assertClean(lines);
  });
  it("api errors and retries log the class and status only", async () => {
    const ff = fakeFetch({ type: "error", error: { type: "rate_limit_error", message: "123-45-6789 1,234.56" } }, 429);
    const log: string[] = [];
    await readForm({ transport: liveTransport({ apiKey: "k", fetch: ff.fetch, baseURL: "http://reader.test" }), logger: { log: (l) => log.push(l) }, retry: { sleep: async () => {}, maxAttempts: 2 } },
      loadFile(join(SAMPLES_DIR, "w2-001.pdf")), "W-2");
    expect(log.join("\n")).toContain("RateLimitError");
    assertClean([...log, ...lines]);
  });
  it("formatLog drops unknown string fields and unsafe strings", () => {
    const line = formatLog("call", { purpose: "read", name: "Begoña Pérez", reason: "123-45-6789", status: "12345", ms: 12.7, key: "k_0123456789ab", model: "claude-opus-5-5" });
    expect(JSON.parse(line)).toEqual({ event: "call", purpose: "read", name: "[redacted]", reason: "[redacted]", status: "[redacted]", ms: 13, key: "k_0123456789ab", model: "claude-opus-5-5" });
  });
});
