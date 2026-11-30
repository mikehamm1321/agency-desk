// stop_reason handling and reply parsing, on hand-made replies.
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { replyText } from "../src/call.ts";
import { loadFile } from "../src/files.ts";
import { MAX_TOKENS_STEPS } from "../src/model.ts";
import { classify, readForm } from "../src/read.ts";
import type { ReaderRequest, Transport } from "../src/transport.ts";
import type { ReadValues } from "../src/values.ts";
import { toWire } from "../src/wire.ts";
import { partsOf, SAMPLES_DIR } from "./helpers.ts";

const file = loadFile(join(SAMPLES_DIR, "1098e-001.pdf"));
const good = JSON.stringify(toWire(partsOf("1098e-001")[0]?.read as ReadValues));
const msg = (stop: string, text: string | null, extra: Record<string, unknown> = {}): BetaMessage => ({
  id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5",
  content: [{ type: "thinking", thinking: "", signature: "x" }, ...(text == null ? [] : [{ type: "text", text }])],
  stop_reason: stop, stop_sequence: null, stop_details: null, usage: { input_tokens: 10, output_tokens: 10 }, ...extra,
}) as unknown as BetaMessage;

function scripted(replies: BetaMessage[]): Transport & { requests: ReaderRequest[] } {
  const t = { mode: "replay" as const, requests: [] as ReaderRequest[], async send(r: ReaderRequest) { t.requests.push(r); return replies.shift() as BetaMessage; } };
  return t;
}

describe("stop_reason", () => {
  it("refusal: no value, the category is kept, no retry", async () => {
    const t = scripted([msg("refusal", null, { stop_details: { type: "refusal", category: "cyber", explanation: null } })]);
    const r = await readForm({ transport: t }, file, "1098-E");
    expect(r).toMatchObject({ ok: false, reason: "refusal", category: "cyber" });
    expect(t.requests).toHaveLength(1);
  });
  it("max_tokens: retried with more room, then succeeds", async () => {
    const t = scripted([msg("max_tokens", good.slice(0, 40)), msg("end_turn", good)]);
    const r = await readForm({ transport: t }, file, "1098-E");
    expect(r.ok).toBe(true);
    expect(t.requests.map((q) => q.params.max_tokens)).toEqual([...MAX_TOKENS_STEPS]);
    expect(new Set(t.requests.map((q) => q.key)).size).toBe(2);
    expect(r.usage.calls).toBe(2);
  });
  it("max_tokens twice: fails as max_tokens", async () => {
    const t = scripted([msg("max_tokens", "{"), msg("max_tokens", "{")]);
    expect(await readForm({ transport: t }, file, "1098-E")).toMatchObject({ ok: false, reason: "max_tokens" });
  });
  it("other stops and broken output fail without a value", async () => {
    for (const [stop, text, reason] of [
      ["model_context_window_exceeded", null, "context_window"], ["pause_turn", good, "unexpected_stop"],
      ["end_turn", null, "no_output"], ["end_turn", "{not json", "invalid_json"],
      ["end_turn", JSON.stringify({ ...JSON.parse(good), extra: 1 }), "schema_mismatch"],
      ["end_turn", JSON.stringify({ ...JSON.parse(good), formType: "W-2" }), "schema_mismatch"],
    ] as const) {
      const r = await readForm({ transport: scripted([msg(stop, text)]) }, file, "1098-E");
      expect(r, `${stop} ${reason}`).toMatchObject({ ok: false, reason });
    }
  });
  it("a missing box is a schema failure, never a silent blank", async () => {
    const v = JSON.parse(good);
    delete v.boxes.box1;
    expect(await readForm({ transport: scripted([msg("end_turn", JSON.stringify(v))]) }, file, "1098-E")).toMatchObject({ ok: false, reason: "schema_mismatch" });
  });
  it("classification of a photo must be exactly page 1", async () => {
    const photo = loadFile(join(SAMPLES_DIR, "1098e-001.photo-1.jpg"));
    const two = JSON.stringify({ pages: [{ page: 1, formType: "1098-E", copies: 1 }, { page: 2, formType: "OTHER", copies: 1 }] });
    expect(await classify({ transport: scripted([msg("end_turn", two)]) }, photo)).toMatchObject({ ok: false, reason: "schema_mismatch" });
  });
});

describe("replyText", () => {
  it("reads only the text after the last fallback block", () => {
    const m = msg("end_turn", null, {
      content: [
        { type: "text", text: "partial from the first model" },
        { type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "claude-opus-4-8" }, trigger: { type: "refusal", category: null } },
        { type: "thinking", thinking: "", signature: "x" }, { type: "text", text: "{\"a\":" }, { type: "text", text: "1}" },
      ],
    });
    expect(replyText(m)).toBe("{\"a\":1}");
  });
});
