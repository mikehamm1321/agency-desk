// POST /api/quote/estimate { office, answers } -> { estimate }. The only place the calculator's prices come from.
// Stateless and cheap; answers are never logged or stored.
import { MAX_ESTIMATE_BODY_BYTES, handleEstimate } from "@/lib/quote/estimate-api";

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  // Refuse a body that says it is too big before reading it; handleEstimate checks the real size too.
  if (Number(request.headers.get("content-length") ?? "0") > MAX_ESTIMATE_BODY_BYTES) return json(413, { error: "too_large" });
  const { status, body } = handleEstimate(await request.text());
  return json(status, body);
}
