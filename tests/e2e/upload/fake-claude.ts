// A fake Claude Messages API for the demo reader's live path (AD-037), on 127.0.0.1 in the test worker. It knows the
// demo's sample photos by their sha256 (the demo recordings name it) and answers like a perfect reader: the classify
// call gets the form type, each read the sample's printed values. A test can make the second read differ, or every
// call fail. Nothing here reaches the real API.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { resolve } from "node:path";
import { SAMPLE_IDS, SAMPLE_READS, type SampleId } from "../../../apps/web/src/lib/upload/sample-values.ts";
import { toWire } from "../../../packages/extract/src/wire.ts";

export type FakeMode = "ok" | "second_read_differs" | "unauthorized";

export interface FakeClaude {
  url: string;
  mode: FakeMode;
  /** requests seen: the model each named and what it was for */
  calls: Array<{ model: string; purpose: "classify" | "read"; sample: SampleId | null }>;
  stop(): Promise<void>;
}

const RECORDINGS = resolve(__dirname, "../../../apps/web/src/lib/upload/demo-recordings");
const BY_HASH = new Map<string, SampleId>(SAMPLE_IDS.map((id) => [(JSON.parse(readFileSync(resolve(RECORDINGS, `${id}.json`), "utf8")) as { sha256: string }).sha256, id]));

/** What the fake changes in the second read when asked to differ: one digit of the main amount. */
export const DIFFER_IN: Record<SampleId, { path: string; value: string }> = {
  w2: { path: "box2", value: "2,817.33" },
  "1099-nec": { path: "box1a", value: "8,540.00" },
  "1099-int": { path: "box1", value: "172.84" },
};

interface Body {
  model?: string;
  output_config?: { format?: { schema?: { properties?: Record<string, unknown> } } };
  messages?: Array<{ content?: Array<{ type: string; source?: { data?: string } }> }>;
}

export async function startFakeClaude(): Promise<FakeClaude> {
  const reads = new Map<SampleId, number>();
  const state: FakeClaude = { url: "", mode: "ok", calls: [], stop: async () => {} };
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const reply = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json", "request-id": "req_fake" });
        res.end(JSON.stringify(body));
      };
      if (state.mode === "unauthorized") return reply(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Body;
      const data = body.messages?.[0]?.content?.[0]?.source?.data ?? "";
      const sample = BY_HASH.get(createHash("sha256").update(Buffer.from(data, "base64")).digest("hex")) ?? null;
      const purpose = body.output_config?.format?.schema?.properties?.pages ? "classify" : "read";
      state.calls.push({ model: body.model ?? "", purpose, sample });
      if (!sample) return reply(400, { type: "error", error: { type: "invalid_request_error", message: "not a sample" } });
      let text: string;
      if (purpose === "classify") {
        text = JSON.stringify({ pages: [{ page: 1, formType: SAMPLE_READS[sample].formType, copies: 1 }] });
      } else {
        const n = (reads.get(sample) ?? 0) + 1;
        reads.set(sample, n);
        const read = structuredClone(SAMPLE_READS[sample]);
        if (state.mode === "second_read_differs" && n % 2 === 0) read.boxes[DIFFER_IN[sample].path] = DIFFER_IN[sample].value;
        text = JSON.stringify(toWire(read)); // the model answers in the wire format (packages/extract/src/wire.ts)
      }
      reply(200, {
        id: "msg_fake", type: "message", role: "assistant", model: body.model,
        content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text }],
        stop_reason: "end_turn", stop_sequence: null, stop_details: null,
        usage: { input_tokens: 3000, output_tokens: 900, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      });
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  state.url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  state.stop = () => new Promise<void>((ok) => server.close(() => ok()));
  return state;
}
