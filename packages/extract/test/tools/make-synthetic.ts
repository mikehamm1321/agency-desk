// Builds the synthetic recordings in packages/extract/recordings/synthetic/ from the samples' expected values.
// These are NOT model output: they are what a perfect reader would return, with a few deliberate faults so the
// comparison, the checks and the error paths are exercised. Run: node packages/extract/test/tools/make-synthetic.ts
// It drives the real pipeline with a transport that answers from the expected files, so every request key is
// exactly the one the reader computes.
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { loadFile } from "../../src/files.ts";
import { extract } from "../../src/pipeline.ts";
import { RECORDING_FORMAT, saveRecording, SYNTHETIC_DIR, type ReaderRequest, type Transport } from "../../src/transport.ts";
import { READER_MODEL } from "../../src/model.ts";
import type { ReadValues } from "../../src/values.ts";
import { toWire } from "../../src/wire.ts";
import { expectedOf, inputFiles, partsOf, photoPage, SAMPLES_DIR, sampleIndex } from "../helpers.ts";

/** Deliberate faults, by input file. Every other file gets two correct reads. */
export const SCENARIOS: Record<string, string> = {
  "w2-001.photo-1.jpg": "read2_wrong_box2",
  "w2-004.photo-1.jpg": "read2_drops_box14a_row",
  "1098-001.photo-2.jpg": "both_unreadable_box2",
  "1099misc-001.photo-1.jpg": "both_letter_O_in_amount",
  "1099int-002.photo-1.jpg": "both_same_wrong_box1",
  "1099r-001.photo-2.jpg": "read1_max_tokens_then_ok",
  "1099k-001.pdf": "read2_served_by_fallback",
  "1095a-002.photo-1.jpg": "read2_refusal",
  "id-002.photo-2.jpg": "classify_refusal",
};

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Changes one digit of an amount: "3,438.39" -> "3,488.39" (second digit +5 mod 10). */
export function wrongDigit(v: string): string {
  let seen = 0;
  return v.replace(/\d/g, (d) => (++seen === 2 ? String((Number(d) + 5) % 10) : d));
}

function firstMoney(read: ReadValues, prefer: string[]): string {
  for (const k of prefer) if (typeof read.boxes[k] === "string") return k;
  throw new Error("no money box to alter");
}

function answer(read: ReadValues, scenario: string | undefined, req: ReaderRequest): { text: string; stop: string; model: string; fallback: boolean } {
  const r = clone(read);
  const idx = req.meta.readIndex;
  let model: string = READER_MODEL;
  let fallback = false;
  switch (scenario) {
    case "read2_wrong_box2":
      if (idx === 2) r.boxes.box2 = wrongDigit(String(r.boxes.box2));
      break;
    case "read2_drops_box14a_row":
      if (idx === 2) r.groups.box14a = (r.groups.box14a ?? []).slice(0, -1);
      break;
    case "both_unreadable_box2":
      r.unreadable = ["box2"];
      break;
    case "both_letter_O_in_amount": {
      const k = firstMoney(r, ["box1", "box3", "box6", "box4"]);
      r.boxes[k] = String(r.boxes[k]).replace(/0/, "O");
      if (!/O/.test(String(r.boxes[k]))) r.boxes[k] = `O${String(r.boxes[k])}`;
      break;
    }
    case "both_same_wrong_box1":
      r.boxes.box1 = wrongDigit(String(r.boxes.box1));
      break;
    case "read1_max_tokens_then_ok":
      if (idx === 1 && req.meta.maxTokens === 16_000) {
        const full = JSON.stringify(toWire(r));
        return { text: full.slice(0, Math.floor(full.length / 2)), stop: "max_tokens", model, fallback };
      }
      break;
    case "read2_served_by_fallback":
      if (idx === 2) { model = "claude-opus-4-8"; fallback = true; }
      break;
    case "read2_refusal":
      if (idx === 2) return { text: "", stop: "refusal", model, fallback };
      break;
    default:
      break;
  }
  return { text: JSON.stringify(toWire(r)), stop: "end_turn", model, fallback };
}

function message(req: ReaderRequest, a: { text: string; stop: string; model: string; fallback: boolean }, pages: number): BetaMessage {
  const isPdf = req.params.messages[0]?.content instanceof Array && (req.params.messages[0].content[0] as { type: string }).type === "document";
  const fileTokens = isPdf ? 2600 * pages : 1600;
  const promptTokens = 900 + (req.meta.purpose === "read" ? 700 : 150);
  const first = req.meta.purpose === "classify";
  const content: Array<Record<string, unknown>> = [];
  if (a.fallback) content.push({ type: "fallback", from: { model: READER_MODEL }, to: { model: a.model }, trigger: { type: "refusal", category: null } });
  content.push({ type: "thinking", thinking: "", signature: "synthetic" });
  if (a.text) content.push({ type: "text", text: a.text, citations: null });
  return {
    id: `msg_synthetic_${req.key.slice(0, 20)}`, type: "message", role: "assistant", model: a.model, content,
    stop_reason: a.stop, stop_sequence: null,
    stop_details: a.stop === "refusal" ? { type: "refusal", category: null, explanation: null } : null,
    container: null, context_management: null, diagnostics: null,
    usage: {
      input_tokens: promptTokens, output_tokens: Math.ceil(a.text.length / 3.5) + 600,
      cache_creation_input_tokens: first ? fileTokens : 0, cache_read_input_tokens: first ? 0 : fileTokens,
    },
  } as unknown as BetaMessage;
}

export async function makeSynthetic(outDir: string = SYNTHETIC_DIR): Promise<number> {
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(outDir)) if (f.endsWith(".json")) rmSync(join(outDir, f));
  let written = 0;
  for (const doc of sampleIndex()) {
    const parts = partsOf(doc.id);
    const cls = expectedOf(doc.id).meta.classification;
    for (const name of inputFiles(doc)) {
      const isPdf = name.endsWith(".pdf");
      const scenario = SCENARIOS[name];
      const page = isPdf ? null : photoPage(doc.id, name);
      const transport: Transport = {
        mode: "replay",
        async send(req) {
          let a: { text: string; stop: string; model: string; fallback: boolean };
          if (req.meta.purpose === "classify") {
            const value = isPdf ? cls : { pages: cls.pages.filter((p) => p.page === page).map((p) => ({ ...p, page: 1 })) };
            a = scenario === "classify_refusal"
              ? { text: "", stop: "refusal", model: READER_MODEL, fallback: false }
              : { text: JSON.stringify(value), stop: "end_turn", model: READER_MODEL, fallback: false };
          } else {
            const pdfPage = isPdf ? req.meta.page : (page as number);
            const part = parts.find((p) => p.pages.includes(pdfPage));
            if (!part) throw new Error(`${doc.id}: no expected form on page ${pdfPage}`);
            a = answer(part.read, scenario, req);
          }
          const msg = message(req, a, cls.pages.length);
          saveRecording(outDir, {
            format: RECORDING_FORMAT, key: req.key, synthetic: true, scenario: scenario ?? "clean",
            recordedAt: "2026-11-28T00:00:00.000Z", meta: { ...req.meta }, message: msg as never,
          });
          written++;
          return msg;
        },
      };
      await extract(loadFile(join(SAMPLES_DIR, name)), { transport });
    }
  }
  return written;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  makeSynthetic().then((n) => console.log(`synthetic recordings: ${n} written to packages/extract/recordings/synthetic`));
}
