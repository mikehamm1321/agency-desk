// Browser side of the calculator: ask the server for the estimate, then build and hand off the request.
// Nothing here prices anything; the page shows only what /api/quote/estimate returns.
import { QuoteIntake, type Language, type QuoteAnswers } from "@agency/core/contracts";
import type { QuoteEstimate } from "@agency/core/quote";

/** When to call back (`BestTime` in the quote contract). */
export type BestTime = "am" | "pm" | "text";

export type EstimateResult =
  | { ok: true; answers: QuoteAnswers; estimate: QuoteEstimate }
  | { ok: false; error: "invalid_answers" | "office_not_found" | "network" };

export async function fetchEstimate(office: string, answers: Record<string, unknown>): Promise<EstimateResult> {
  let res: Response;
  try {
    res = await fetch("/api/quote/estimate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ office, answers }),
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: "network" };
  }
  const body = (await res.json().catch(() => null)) as { estimate?: QuoteEstimate; error?: string } | null;
  if (res.ok && body?.estimate) return { ok: true, answers: answers as QuoteAnswers, estimate: body.estimate };
  if (body?.error === "invalid_answers" || body?.error === "office_not_found") return { ok: false, error: body.error };
  return { ok: false, error: "network" };
}

export interface IntakeInput {
  requestId: string;
  office: string;
  answers: QuoteAnswers;
  chosenCarrier: string | null;
  name: string;
  phone: string;
  best: BestTime;
  language: Language;
  turnstileToken: string;
}

/** The request the agency receives, checked against the shared contract. Contact details are typed, not looked up. */
export function buildIntake(i: IntakeInput) {
  return QuoteIntake.safeParse({
    requestId: i.requestId,
    office: i.office,
    answers: i.answers,
    chosenCarrier: i.chosenCarrier,
    contact: { name: i.name, phone: i.phone, best: i.best },
    language: i.language,
    source: "website",
    turnstileToken: i.turnstileToken,
  });
}
