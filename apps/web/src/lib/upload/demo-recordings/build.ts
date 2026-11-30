// Builds the demo's recorded replies: one JSON file per sample document (w2.json, 1099-nec.json, 1099-int.json).
// These are SYNTHETIC, not model output: each reply is what a perfect reader returns for the sample, built from the
// values printed on it (../sample-values.ts). No model produced them and no API was called. The demo serves them when
// the server has no ANTHROPIC_API_KEY, or the live reader's limits are reached, and the page says "recorded read".
// Run after changing a sample photo (tools/formgen/src/demo-samples.ts), a prompt, a schema or the model:
//   node apps/web/src/lib/upload/demo-recordings/build.ts
// It drives the real pipeline (extract) with a transport that answers from the known values, so every request key is
// exactly the one the reader computes for that photo.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { extract, READER_MODEL, Recording, RECORDING_FORMAT, toWire, type ReaderRequest, type Transport } from "@agency/extract";
import { SAMPLE_IDS, SAMPLE_READS, type SampleId } from "../sample-values.ts";
import { DEMO_RECORDING_FORMAT, SAMPLE_FILES } from "./format.ts";

type BetaMessage = Awaited<ReturnType<Transport["send"]>>;

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DEMO = join(HERE, "..", "..", "..", "..", "public", "demo");

function message(req: ReaderRequest, text: string): BetaMessage {
  const first = req.meta.purpose === "classify";
  return {
    id: `msg_synthetic_${req.key.slice(0, 20)}`, type: "message", role: "assistant", model: READER_MODEL,
    content: [{ type: "thinking", thinking: "", signature: "synthetic" }, { type: "text", text, citations: null }],
    stop_reason: "end_turn", stop_sequence: null, stop_details: null, container: null, context_management: null,
    usage: {
      input_tokens: 900 + (first ? 150 : 700), output_tokens: Math.ceil(text.length / 3.5) + 600,
      cache_creation_input_tokens: first ? 1600 : 0, cache_read_input_tokens: first ? 0 : 1600,
    },
  } as unknown as BetaMessage;
}

async function build(id: SampleId): Promise<number> {
  const name = SAMPLE_FILES[id];
  const bytes = new Uint8Array(readFileSync(join(PUBLIC_DEMO, name)));
  const read = SAMPLE_READS[id];
  const recordings: Recording[] = [];
  const transport: Transport = {
    mode: "replay",
    async send(req) {
      const text = req.meta.purpose === "classify"
        ? JSON.stringify({ pages: [{ page: 1, formType: read.formType, copies: 1 }] })
        : JSON.stringify(toWire(read));
      const msg = message(req, text);
      recordings.push(Recording.parse({
        format: RECORDING_FORMAT, key: req.key, synthetic: true, scenario: "demo_sample_clean",
        recordedAt: "2026-11-30T00:00:00.000Z", meta: { ...req.meta }, message: msg,
      }));
      return msg;
    },
  };
  const result = await extract({ name, mimeType: "image/jpeg", bytes }, { transport, logger: { log: () => {} } });
  if (result.status !== "read") throw new Error(`${id}: the pipeline did not read the sample (${result.reason ?? "?"})`);
  const file = {
    format: DEMO_RECORDING_FORMAT,
    synthetic: true,
    note: "Synthetic replies built from the sample's printed values by build.ts. Not model output; no API was called.",
    sample: id,
    file: name,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
    recordings,
  };
  writeFileSync(join(HERE, `${id}.json`), `${JSON.stringify(file, null, 1)}\n`);
  return recordings.length;
}

let total = 0;
for (const id of SAMPLE_IDS) total += await build(id);
console.log(`demo recordings: ${total} synthetic replies for ${SAMPLE_IDS.length} samples`);
