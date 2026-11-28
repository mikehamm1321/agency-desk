// Fakes for the live transport: a fetch that never leaves the process.
import { READER_MODEL } from "../src/model.ts";

export interface Captured { url: string; headers: Headers; body: Record<string, unknown> }

/** A fetch that answers every request with one reply and keeps what was sent. */
export function fakeFetch(reply: unknown, status = 200): { fetch: typeof fetch; seen: Captured[] } {
  const seen: Captured[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    return new Response(JSON.stringify(reply), { status, headers: { "content-type": "application/json", "request-id": "req_test" } });
  }) as typeof fetch;
  return { fetch: f, seen };
}

export const goodReply = (text: string) => ({
  id: "msg_fake", type: "message", role: "assistant", model: READER_MODEL,
  content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text }],
  stop_reason: "end_turn", stop_sequence: null, stop_details: null,
  usage: { input_tokens: 3000, output_tokens: 900, cache_creation_input_tokens: 2600, cache_read_input_tokens: 0 },
});
